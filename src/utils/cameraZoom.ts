export const CAMERA_ZOOM_PRESETS = [0.5, 1, 2, 3] as const;

export type CameraZoomPreset = (typeof CAMERA_ZOOM_PRESETS)[number];

export interface CameraZoomState {
  /** Requested preset zoom (0.5, 1, 2, 3) */
  requested: number;
  /** Hardware zoom applied directly to MediaStreamTrack (if supported) */
  hardwareApplied: number | null;
  /** Additional digital scale needed on preview + canvas capture */
  digitalScale: number;
  /** True when user picked < 1x wide view so preview switches to uncropped fit */
  isWideView: boolean;
}

interface ZoomRangeCapability {
  min: number;
  max: number;
  step?: number;
}

interface MediaTrackCapabilitiesWithZoom extends MediaTrackCapabilities {
  zoom?: ZoomRangeCapability;
}

interface MediaTrackConstraintSetWithZoom extends MediaTrackConstraintSet {
  zoom?: number;
}

export function getZoomLabel(zoom: number): string {
  return zoom === 0.5 ? "0.5×" : `${zoom}×`;
}

export function getStreamZoomCapabilities(
  stream: MediaStream | null
): ZoomRangeCapability | null {
  if (!stream) return null;
  const track = stream.getVideoTracks()[0];
  if (!track || typeof track.getCapabilities !== "function") return null;
  try {
    const caps = track.getCapabilities() as MediaTrackCapabilitiesWithZoom;
    if (
      caps.zoom &&
      typeof caps.zoom.min === "number" &&
      typeof caps.zoom.max === "number" &&
      caps.zoom.max > caps.zoom.min
    ) {
      return caps.zoom;
    }
  } catch {
    // Browser does not expose zoom capabilities
  }
  return null;
}

/**
 * Applies the requested zoom level (e.g. 0.5, 1, 2, 3) using optical/hardware
 * camera zoom when available, and seamlessly computes any remaining digital
 * zoom scale for the video preview and frame capture.
 */
export async function applyCameraZoom(
  stream: MediaStream | null,
  requestedZoom: number
): Promise<CameraZoomState> {
  const safeRequested = Math.max(0.5, Math.min(5, Number(requestedZoom) || 1));
  const isWideView = safeRequested < 1;

  if (!stream) {
    return {
      requested: safeRequested,
      hardwareApplied: null,
      digitalScale: safeRequested > 1 ? safeRequested : 1,
      isWideView,
    };
  }

  const track = stream.getVideoTracks()[0];
  const caps = getStreamZoomCapabilities(stream);

  if (track && caps && typeof track.applyConstraints === "function") {
    const targetHardware = Math.max(caps.min, Math.min(caps.max, safeRequested));
    try {
      const constraint: MediaTrackConstraintSetWithZoom = { zoom: targetHardware };
      await track.applyConstraints({ advanced: [constraint] });
      const digitalRemainder =
        safeRequested > targetHardware ? safeRequested / targetHardware : 1;
      return {
        requested: safeRequested,
        hardwareApplied: targetHardware,
        digitalScale: Number(digitalRemainder.toFixed(3)),
        isWideView: isWideView && targetHardware >= 1,
      };
    } catch {
      // Fall back to pure digital zoom / wide framing
    }
  }

  return {
    requested: safeRequested,
    hardwareApplied: null,
    digitalScale: safeRequested > 1 ? safeRequested : 1,
    isWideView,
  };
}

/**
 * Draws the current video frame onto a canvas while applying the active
 * digital zoom via center cropping so AI analysis sees the exact zoomed area.
 */
export function drawZoomedVideoFrame(
  ctx: CanvasRenderingContext2D,
  videoEl: HTMLVideoElement,
  targetWidth: number,
  targetHeight: number,
  digitalScale = 1
): void {
  const vw = videoEl.videoWidth || targetWidth;
  const vh = videoEl.videoHeight || targetHeight;
  const safeScale = Math.max(1, Number(digitalScale) || 1);

  if (safeScale > 1.01) {
    const cropW = vw / safeScale;
    const cropH = vh / safeScale;
    const sx = (vw - cropW) / 2;
    const sy = (vh - cropH) / 2;
    ctx.drawImage(videoEl, sx, sy, cropW, cropH, 0, 0, targetWidth, targetHeight);
  } else {
    ctx.drawImage(videoEl, 0, 0, targetWidth, targetHeight);
  }
}

/**
 * Computes the CSS transform string for live video preview mirroring + zoom.
 */
export function getCameraVideoTransform(
  mirrored: boolean,
  digitalScale: number,
  isWideView: boolean
): string {
  const scale = isWideView ? 1 : Math.max(1, Number(digitalScale) || 1);
  if (mirrored) {
    return scale > 1.01 ? `scaleX(-1) scale(${scale})` : "scaleX(-1)";
  }
  return scale > 1.01 ? `scale(${scale})` : "none";
}
