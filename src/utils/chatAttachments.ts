import type { ChatAttachmentPayload, ChatMessageAttachment } from "../types";
import { drawZoomedVideoFrame } from "./cameraZoom";

export const MAX_ATTACHMENTS_PER_MESSAGE = 3;
export const MAX_BINARY_ATTACHMENT_BYTES = Math.floor(2.8 * 1024 * 1024);
export const MAX_TEXT_ATTACHMENT_CHARS = 35_000;

export interface PreparedAttachment {
  payload: ChatAttachmentPayload;
  display: ChatMessageAttachment;
}

const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);

const ALLOWED_AUDIO_TYPES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/wav",
  "audio/wave",
  "audio/x-wav",
  "audio/aac",
  "audio/x-m4a",
  "audio/m4a",
  "audio/flac",
]);

const TEXT_EXTENSIONS = new Set([
  "txt",
  "md",
  "markdown",
  "csv",
  "json",
  "log",
  "xml",
  "yaml",
  "yml",
  "ts",
  "tsx",
  "js",
  "jsx",
  "py",
  "html",
  "css",
  "sql",
  "env",
  "ini",
  "conf",
]);

export function normalizeMimeType(raw: string): string {
  const base = raw.split(";")[0].trim().toLowerCase();
  if (base === "image/jpg") return "image/jpeg";
  if (base === "audio/x-m4a" || base === "audio/m4a") return "audio/mp4";
  if (base === "audio/x-wav" || base === "audio/wave") return "audio/wav";
  if (base === "audio/mp3") return "audio/mpeg";
  return base;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = String(Math.floor(safe / 60)).padStart(2, "0");
  const secs = String(safe % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf(".");
  if (idx < 0) return "";
  return name.slice(idx + 1).toLowerCase().trim();
}

function isTextFile(file: File, mime: string): boolean {
  if (
    mime.startsWith("text/") ||
    mime === "application/json" ||
    mime === "application/xml" ||
    mime === "application/javascript" ||
    mime === "application/typescript"
  ) {
    return true;
  }
  const ext = getFileExtension(file.name);
  return TEXT_EXTENSIONS.has(ext);
}

function readBlobAsBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read_failed"));
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

function createImageVariants(
  file: File,
  mime: string
): Promise<{
  base64Data: string;
  mimeType: string;
  sizeBytes: number;
  previewUrl: string;
}> {
  return new Promise((resolve, reject) => {
    if (mime === "image/gif") {
      void readBlobAsBase64(file)
        .then((base64Data) => {
          resolve({
            base64Data,
            mimeType: "image/gif",
            sizeBytes: file.size,
            previewUrl: URL.createObjectURL(file),
          });
        })
        .catch(reject);
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("image_decode_failed"));
    };
    img.onload = async () => {
      try {
        const maxDim = 1600;
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }

        const shouldReencode =
          file.size > 700 * 1024 ||
          img.naturalWidth > maxDim ||
          img.naturalHeight > maxDim;

        let outMime = mime;
        let outBase64 = "";
        let outSize = file.size;

        if (shouldReencode) {
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            outMime = mime === "image/png" && file.size < 900 * 1024 ? "image/png" : "image/jpeg";
            const dataUrl = canvas.toDataURL(outMime, 0.82);
            outBase64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
            outSize = Math.floor((outBase64.length * 3) / 4);
          }
        }

        if (!outBase64) {
          outBase64 = await readBlobAsBase64(file);
        }

        // Small thumbnail data URL (survives localStorage cleanly without bloating quota)
        const thumbMax = 420;
        let thumbW = img.naturalWidth || width;
        let thumbH = img.naturalHeight || height;
        if (thumbW > thumbMax || thumbH > thumbMax) {
          const tRatio = Math.min(thumbMax / thumbW, thumbMax / thumbH);
          thumbW = Math.max(1, Math.round(thumbW * tRatio));
          thumbH = Math.max(1, Math.round(thumbH * tRatio));
        }
        const thumbCanvas = document.createElement("canvas");
        thumbCanvas.width = thumbW;
        thumbCanvas.height = thumbH;
        const tCtx = thumbCanvas.getContext("2d");
        let previewUrl = "";
        if (tCtx) {
          tCtx.drawImage(img, 0, 0, thumbW, thumbH);
          previewUrl = thumbCanvas.toDataURL("image/jpeg", 0.72);
        }

        URL.revokeObjectURL(objectUrl);
        resolve({
          base64Data: outBase64,
          mimeType: outMime,
          sizeBytes: outSize,
          previewUrl,
        });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.src = objectUrl;
  });
}

export async function prepareFileAttachment(
  file: File
): Promise<
  | { ok: true; attachment: PreparedAttachment }
  | { ok: false; reason: "too_large" | "unsupported" }
> {
  const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const rawMime = file.type || "";
  const mime = normalizeMimeType(rawMime);
  const safeName = (file.name || "attachment").slice(0, 120);

  if (ALLOWED_IMAGE_TYPES.has(mime)) {
    if (file.size > 15 * 1024 * 1024) {
      return { ok: false, reason: "too_large" };
    }
    try {
      const processed = await createImageVariants(file, mime);
      if (processed.sizeBytes > MAX_BINARY_ATTACHMENT_BYTES) {
        return { ok: false, reason: "too_large" };
      }
      return {
        ok: true,
        attachment: {
          payload: {
            id,
            kind: "image",
            name: safeName,
            mimeType: processed.mimeType,
            sizeBytes: processed.sizeBytes,
            base64Data: processed.base64Data,
          },
          display: {
            id,
            kind: "image",
            name: safeName,
            mimeType: processed.mimeType,
            sizeBytes: processed.sizeBytes,
            previewUrl: processed.previewUrl,
          },
        },
      };
    } catch {
      return { ok: false, reason: "unsupported" };
    }
  }

  if (ALLOWED_AUDIO_TYPES.has(mime)) {
    if (file.size > MAX_BINARY_ATTACHMENT_BYTES) {
      return { ok: false, reason: "too_large" };
    }
    const base64Data = await readBlobAsBase64(file);
    const previewUrl = URL.createObjectURL(file);
    return {
      ok: true,
      attachment: {
        payload: {
          id,
          kind: "audio",
          name: safeName,
          mimeType: mime,
          sizeBytes: file.size,
          base64Data,
        },
        display: {
          id,
          kind: "audio",
          name: safeName,
          mimeType: mime,
          sizeBytes: file.size,
          previewUrl,
        },
      },
    };
  }

  if (mime === "application/pdf" || getFileExtension(safeName) === "pdf") {
    if (file.size > MAX_BINARY_ATTACHMENT_BYTES) {
      return { ok: false, reason: "too_large" };
    }
    const base64Data = await readBlobAsBase64(file);
    return {
      ok: true,
      attachment: {
        payload: {
          id,
          kind: "file",
          name: safeName,
          mimeType: "application/pdf",
          sizeBytes: file.size,
          base64Data,
        },
        display: {
          id,
          kind: "file",
          name: safeName,
          mimeType: "application/pdf",
          sizeBytes: file.size,
        },
      },
    };
  }

  if (isTextFile(file, mime)) {
    if (file.size > MAX_BINARY_ATTACHMENT_BYTES) {
      return { ok: false, reason: "too_large" };
    }
    const rawText = await file.text();
    const textContent = rawText.slice(0, MAX_TEXT_ATTACHMENT_CHARS);
    const outMime = mime && mime.startsWith("text/") ? mime : "text/plain";
    return {
      ok: true,
      attachment: {
        payload: {
          id,
          kind: "file",
          name: safeName,
          mimeType: outMime,
          sizeBytes: file.size,
          textContent,
        },
        display: {
          id,
          kind: "file",
          name: safeName,
          mimeType: outMime,
          sizeBytes: file.size,
          textPreview: textContent.slice(0, 180),
        },
      },
    };
  }

  return { ok: false, reason: "unsupported" };
}

export async function prepareRecordedVoice(
  blob: Blob,
  label: string
): Promise<
  | { ok: true; attachment: PreparedAttachment }
  | { ok: false; reason: "too_large" }
> {
  if (blob.size > MAX_BINARY_ATTACHMENT_BYTES) {
    return { ok: false, reason: "too_large" };
  }
  const id = `voice-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const normalizedMime = normalizeMimeType(blob.type || "audio/webm") || "audio/webm";
  const ext = normalizedMime.includes("mp4")
    ? "m4a"
    : normalizedMime.includes("ogg")
      ? "ogg"
      : "webm";
  const safeName = `${label}.${ext}`;
  const base64Data = await readBlobAsBase64(blob);
  const previewUrl = URL.createObjectURL(blob);

  return {
    ok: true,
    attachment: {
      payload: {
        id,
        kind: "audio",
        name: safeName,
        mimeType: normalizedMime,
        sizeBytes: blob.size,
        base64Data,
      },
      display: {
        id,
        kind: "audio",
        name: safeName,
        mimeType: normalizedMime,
        sizeBytes: blob.size,
        previewUrl,
      },
    },
  };
}

export function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const type of candidates) {
    if (
      typeof MediaRecorder.isTypeSupported === "function" &&
      MediaRecorder.isTypeSupported(type)
    ) {
      return type;
    }
  }
  return "";
}

export function prepareCameraSnapshotAttachment(
  videoEl: HTMLVideoElement | null,
  label: string,
  digitalScale = 1
): PreparedAttachment | null {
  if (!videoEl || videoEl.readyState < 2) return null;
  const vw = videoEl.videoWidth || 640;
  const vh = videoEl.videoHeight || 480;
  if (vw === 0 || vh === 0) return null;

  const targetWidth = Math.min(720, vw);
  const targetHeight = Math.max(1, Math.round((vh / vw) * targetWidth));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  drawZoomedVideoFrame(ctx, videoEl, targetWidth, targetHeight, digitalScale);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx < 0) return null;

  const base64Data = dataUrl.slice(commaIdx + 1);
  const sizeBytes = Math.floor((base64Data.length * 3) / 4);

  // Compact thumbnail for chat history display
  const thumbWidth = Math.min(320, targetWidth);
  const thumbHeight = Math.max(1, Math.round((targetHeight / targetWidth) * thumbWidth));
  const thumbCanvas = document.createElement("canvas");
  thumbCanvas.width = thumbWidth;
  thumbCanvas.height = thumbHeight;
  const tCtx = thumbCanvas.getContext("2d");
  let previewUrl = dataUrl;
  if (tCtx) {
    tCtx.drawImage(canvas, 0, 0, thumbWidth, thumbHeight);
    previewUrl = thumbCanvas.toDataURL("image/jpeg", 0.68);
  }

  const id = `cam-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const safeName = `${label || "camera"}.jpg`;
  return {
    payload: {
      id,
      kind: "image",
      name: safeName,
      mimeType: "image/jpeg",
      sizeBytes,
      base64Data,
    },
    display: {
      id,
      kind: "image",
      name: safeName,
      mimeType: "image/jpeg",
      sizeBytes,
      previewUrl,
    },
  };
}

