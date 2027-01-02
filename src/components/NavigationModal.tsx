import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Bike,
  Compass,
  ExternalLink,
  Footprints,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  SwitchCamera,
  Volume2,
  VolumeX,
  Car,
  Eye,
  X,
} from "lucide-react";
import {
  fetchAmigoTtsAudio,
  sendVideoCallTurn,
} from "../services/amigoAgent";
import type { AgreementRule, AppLang, BrainPreference } from "../types";
import {
  CAMERA_ZOOM_PRESETS,
  applyCameraZoom,
  drawZoomedVideoFrame,
  getCameraVideoTransform,
  getZoomLabel,
  type CameraZoomState,
} from "../utils/cameraZoom";
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsLocationUrl,
  buildOpenStreetMapUrl,
  buildWazeNavigateUrl,
  fetchOsrmRoute,
  formatDistance,
  formatDuration,
  haversineMeters,
  headingToCardinal,
  reverseGeocodeGps,
  searchGeoPlaces,
  type GeoPlace,
  type GpsFix,
  type NavMode,
  type NavRoute,
} from "../utils/gpsNav";

interface NavigationModalProps {
  open: boolean;
  lang: AppLang;
  userName?: string;
  contextSummary: string;
  agreementRules: AgreementRule[];
  brainPreference: BrainPreference;
  gpsFix: GpsFix | null;
  gpsAddress: string;
  onUpdateGps: (fix: GpsFix, address?: string) => void;
  onDestinationChange?: (place: GeoPlace | null) => void;
  onClose: () => void;
}

export function NavigationModal({
  open,
  lang,
  userName,
  contextSummary,
  agreementRules,
  brainPreference,
  gpsFix,
  gpsAddress,
  onUpdateGps,
  onDestinationChange,
  onClose,
}: NavigationModalProps) {
  const isFr = lang === "fr";
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const lastGeocodeRef = useRef<{ lat: number; lng: number; at: number } | null>(
    null
  );
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const autoGuideTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(false);

  const [facingMode, setFacingMode] = useState<"environment" | "user">(
    "environment"
  );
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [zoomState, setZoomState] = useState<CameraZoomState>({
    requested: 1,
    hardwareApplied: null,
    digitalScale: 1,
    isWideView: false,
  });

  const [gpsStatus, setGpsStatus] = useState<
    "idle" | "locating" | "active" | "error"
  >("idle");
  const [gpsError, setGpsError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<GeoPlace[]>([]);
  const [destination, setDestination] = useState<GeoPlace | null>(null);
  const [navMode, setNavMode] = useState<NavMode>("driving");
  const [route, setRoute] = useState<NavRoute | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [autoGuide, setAutoGuide] = useState(false);
  const [guiding, setGuiding] = useState(false);
  const [guidanceText, setGuidanceText] = useState("");
  const [visualHint, setVisualHint] = useState("");

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) {
        try {
          t.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(
    async (targetFacing: "environment" | "user") => {
      stopCamera();
      setCameraError(null);
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setCameraError(
          isFr
            ? "Caméra indisponible sur cet appareil."
            : "الكاميرا غير متاحة على هذا الجهاز."
        );
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (!mountedRef.current) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraReady(true);
        const applied = await applyCameraZoom(stream, zoomState.requested);
        if (mountedRef.current) setZoomState(applied);
      } catch {
        setCameraError(
          isFr
            ? "Autorisez la caméra pour le guidage visuel en direct."
            : "يرجى السماح بالكاميرا لتفعيل التوجيه المرئي اللحظي."
        );
      }
    },
    [isFr, stopCamera, zoomState.requested]
  );

  const handlePosition = useCallback(
    (pos: GeolocationPosition) => {
      if (!mountedRef.current) return;
      const fix: GpsFix = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracyMeters: Number.isFinite(pos.coords.accuracy)
          ? pos.coords.accuracy
          : null,
        speedKmh:
          typeof pos.coords.speed === "number" &&
          Number.isFinite(pos.coords.speed) &&
          pos.coords.speed >= 0
            ? pos.coords.speed * 3.6
            : null,
        headingDeg:
          typeof pos.coords.heading === "number" &&
          Number.isFinite(pos.coords.heading) &&
          pos.coords.heading >= 0
            ? pos.coords.heading
            : null,
        timestamp: pos.timestamp || Date.now(),
      };
      setGpsStatus("active");
      setGpsError(null);
      onUpdateGps(fix);

      const prevGeo = lastGeocodeRef.current;
      const shouldGeocode =
        !prevGeo ||
        Date.now() - prevGeo.at > 20000 ||
        haversineMeters(prevGeo.lat, prevGeo.lng, fix.lat, fix.lng) > 60;
      if (shouldGeocode) {
        lastGeocodeRef.current = { lat: fix.lat, lng: fix.lng, at: Date.now() };
        void reverseGeocodeGps(fix.lat, fix.lng, lang).then((res) => {
          if (mountedRef.current && res?.shortLabel) {
            onUpdateGps(fix, res.shortLabel);
          }
        });
      }
    },
    [lang, onUpdateGps]
  );

  const startGpsWatch = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus("error");
      setGpsError(
        isFr
          ? "GPS non pris en charge par ce navigateur."
          : "ميزة GPS غير مدعومة في هذا المتصفح."
      );
      return;
    }
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setGpsStatus("locating");
    setGpsError(null);
    watchIdRef.current = navigator.geolocation.watchPosition(
      handlePosition,
      (err) => {
        if (!mountedRef.current) return;
        setGpsStatus("error");
        setGpsError(
          err.code === err.PERMISSION_DENIED
            ? isFr
              ? "Autorisez la localisation GPS dans le navigateur."
              : "يرجى السماح بصلاحية الموقع GPS في المتصفح."
            : isFr
              ? "Signal GPS introuvable pour l'instant."
              : "تعذّر التقاط إشارة GPS حالياً."
        );
      },
      {
        enableHighAccuracy: true,
        maximumAge: 4000,
        timeout: 12000,
      }
    );
  }, [handlePosition, isFr]);

  useEffect(() => {
    if (!open) return;
    mountedRef.current = true;
    startGpsWatch();
    void startCamera(facingMode);

    return () => {
      mountedRef.current = false;
      stopCamera();
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (autoGuideTimerRef.current !== null) {
        window.clearInterval(autoGuideTimerRef.current);
        autoGuideTimerRef.current = null;
      }
      if (audioRef.current) {
        try {
          audioRef.current.pause();
        } catch {
          // ignore
        }
        audioRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const calculateRoute = useCallback(
    async (place: GeoPlace, mode: NavMode, origin: GpsFix | null) => {
      if (!origin) {
        setRouteError(
          isFr
            ? "En attente du signal GPS..."
            : "بانتظار التقاط موقع GPS..."
        );
        return;
      }
      setRouteLoading(true);
      setRouteError(null);
      const { route: nextRoute, error } = await fetchOsrmRoute({
        fromLat: origin.lat,
        fromLng: origin.lng,
        toLat: place.lat,
        toLng: place.lng,
        mode,
        lang,
      });
      if (!mountedRef.current) return;
      setRouteLoading(false);
      if (error || !nextRoute) {
        setRouteError(error || (isFr ? "Route introuvable." : "تعذّر إيجاد المسار."));
        return;
      }
      setRoute(nextRoute);
    },
    [isFr, lang]
  );

  // Determine nearest upcoming route step based on live GPS fix
  const nextStep = useMemo(() => {
    if (!route || route.steps.length === 0) return null;
    if (!gpsFix) {
      const first = route.steps[1] ?? route.steps[0];
      return { ...first, distanceToStep: first.distanceMeters };
    }
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < route.steps.length; i++) {
      const s = route.steps[i];
      if (typeof s.lat !== "number" || typeof s.lng !== "number") continue;
      const d = haversineMeters(gpsFix.lat, gpsFix.lng, s.lat, s.lng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const candidate =
      route.steps[Math.min(route.steps.length - 1, bestIdx + 1)] ??
      route.steps[bestIdx];
    const distToStep =
      typeof candidate.lat === "number" && typeof candidate.lng === "number"
        ? haversineMeters(gpsFix.lat, gpsFix.lng, candidate.lat, candidate.lng)
        : candidate.distanceMeters;
    return { ...candidate, distanceToStep: distToStep };
  }, [gpsFix, route]);

  const remainingDistanceMeters = useMemo(() => {
    if (!destination || !gpsFix) return route?.distanceMeters ?? null;
    return (
      route?.distanceMeters ??
      haversineMeters(gpsFix.lat, gpsFix.lng, destination.lat, destination.lng)
    );
  }, [destination, gpsFix, route]);

  const captureFrameBase64 = useCallback((): string | null => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth) return null;
    if (!canvasRef.current) {
      canvasRef.current = document.createElement("canvas");
    }
    const canvas = canvasRef.current;
    const scale = Math.min(1, 640 / video.videoWidth);
    canvas.width = Math.max(200, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(150, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    drawZoomedVideoFrame(
      ctx,
      video,
      canvas.width,
      canvas.height,
      zoomState.digitalScale
    );
    const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
    const comma = dataUrl.indexOf(",");
    return comma >= 0 ? dataUrl.slice(comma + 1) : null;
  }, [facingMode, zoomState.digitalScale]);

  const runCameraGuidance = useCallback(async () => {
    if (guiding) return;
    setGuiding(true);
    try {
      const frame = captureFrameBase64();
      const gpsLines = [
        gpsFix
          ? isFr
            ? `GPS: ${gpsFix.lat.toFixed(5)}, ${gpsFix.lng.toFixed(5)}`
            : `موقع GPS: ${gpsFix.lat.toFixed(5)}, ${gpsFix.lng.toFixed(5)}`
          : "",
        gpsAddress ? (isFr ? `Rue: ${gpsAddress}` : `المكان: ${gpsAddress}`) : "",
        gpsFix?.speedKmh !== null && gpsFix?.speedKmh !== undefined
          ? `${Math.round(gpsFix.speedKmh)} km/h`
          : "",
        nextStep
          ? isFr
            ? `Prochaine étape GPS: ${nextStep.instruction} (${formatDistance(
                nextStep.distanceToStep ?? nextStep.distanceMeters,
                lang
              )})`
            : `الخطوة التالية GPS: ${nextStep.instruction} بعد ${formatDistance(
                nextStep.distanceToStep ?? nextStep.distanceMeters,
                lang
              )}`
          : "",
      ]
        .filter(Boolean)
        .join(" | ");

      const prompt = isFr
        ? `Guidage route en direct. ${gpsLines}. Observe la caméra devant et donne 1 instruction très courte et sûre.`
        : `توجيه طريق لحظي. ${gpsLines}. انظر للكاميرا أمامك وأعطِ توجيهاً واحداً قصيراً جداً وآمناً.`;

      const result = await sendVideoCallTurn({
        lang,
        focusMode: "decision",
        transcript: prompt,
        frameBase64: frame ?? undefined,
        frameMimeType: "image/jpeg",
        userName,
        contextSummary,
        agreementRules,
        brainPreference,
      });
      if (!mountedRef.current) return;
      if (result.error) {
        setGuidanceText(result.error);
        return;
      }
      const shortReply = result.reply || (isFr ? "Route dégagée." : "الطريق واضح.");
      setGuidanceText(shortReply);
      if (result.visualObservation) setVisualHint(result.visualObservation);

      if (voiceEnabled && shortReply) {
        try {
          if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current = null;
          }
          const audioBase64 = await fetchAmigoTtsAudio(shortReply, lang);
          if (audioBase64 && mountedRef.current) {
            const audio = new Audio(`data:audio/wav;base64,${audioBase64}`);
            audioRef.current = audio;
            await audio.play().catch(() => {});
          }
        } catch {
          // silent fallback to written guidance
        }
      }
    } finally {
      if (mountedRef.current) setGuiding(false);
    }
  }, [
    agreementRules,
    brainPreference,
    captureFrameBase64,
    contextSummary,
    gpsAddress,
    gpsFix,
    guiding,
    isFr,
    lang,
    nextStep,
    userName,
    voiceEnabled,
  ]);

  useEffect(() => {
    if (!open || !autoGuide) {
      if (autoGuideTimerRef.current !== null) {
        window.clearInterval(autoGuideTimerRef.current);
        autoGuideTimerRef.current = null;
      }
      return;
    }
    autoGuideTimerRef.current = window.setInterval(() => {
      if (mountedRef.current && cameraReady) {
        void runCameraGuidance();
      }
    }, 12000);
    return () => {
      if (autoGuideTimerRef.current !== null) {
        window.clearInterval(autoGuideTimerRef.current);
        autoGuideTimerRef.current = null;
      }
    };
  }, [autoGuide, cameraReady, open, runCameraGuidance]);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q.length < 2 || searching) return;
    setSearching(true);
    setRouteError(null);
    const results = await searchGeoPlaces(q, lang, gpsFix);
    if (!mountedRef.current) return;
    setSearching(false);
    setSearchResults(results);
    if (results.length === 0) {
      setRouteError(
        isFr ? "Aucun lieu trouvé." : "لم يُعثر على نتائج لهذا المكان."
      );
    }
  };

  const handleSelectPlace = (place: GeoPlace) => {
    setDestination(place);
    onDestinationChange?.(place);
    setSearchResults([]);
    setSearchQuery(place.name);
    void calculateRoute(place, navMode, gpsFix);
  };

  const handleModeChange = (nextMode: NavMode) => {
    setNavMode(nextMode);
    if (destination && gpsFix) {
      void calculateRoute(destination, nextMode, gpsFix);
    }
  };

  const handleSelectZoom = async (z: number) => {
    if (!streamRef.current) return;
    const applied = await applyCameraZoom(streamRef.current, z);
    if (mountedRef.current) setZoomState(applied);
  };

  const handleFlipCamera = () => {
    const next = facingMode === "environment" ? "user" : "environment";
    setFacingMode(next);
    void startCamera(next);
  };

  if (!open) return null;

  const targetCoords = destination ?? gpsFix;
  const googleMapsUrl = destination
    ? buildGoogleMapsDirectionsUrl(destination, gpsFix, navMode)
    : gpsFix
      ? buildGoogleMapsLocationUrl(gpsFix)
      : "https://www.google.com/maps";
  const wazeUrl = targetCoords
    ? buildWazeNavigateUrl(targetCoords)
    : "https://waze.com/ul";
  const osmUrl = targetCoords
    ? buildOpenStreetMapUrl(targetCoords, destination ? gpsFix : null, navMode)
    : "https://www.openstreetmap.org";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isFr ? "Navigation GPS & Caméra" : "الملاحة الحية GPS والكاميرا"}
      className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col overflow-hidden"
    >
      {/* 1. Unobstructed Live Road Camera Viewport */}
      <div className="relative flex-1 min-h-0 bg-slate-950 overflow-hidden flex items-center justify-center">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          style={{
            transform: getCameraVideoTransform(
              facingMode === "user",
              zoomState.digitalScale,
              zoomState.isWideView
            ),
          }}
          className={`w-full h-full transition-transform duration-150 ${
            zoomState.isWideView ? "object-contain bg-black" : "object-cover"
          } ${cameraReady ? "opacity-100" : "opacity-0"}`}
        />

        {!cameraReady && (
          <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center bg-slate-900">
            <Navigation className="w-10 h-10 text-sky-400 mb-3" />
            <p className="text-sm font-semibold text-white mb-1">
              {cameraError
                ? isFr
                  ? "Caméra non active"
                  : "الكاميرا غير مفعّلة"
                : isFr
                  ? "Démarrage de la caméra..."
                  : "جارٍ فتح الكاميرا..."}
            </p>
            {cameraError && (
              <p className="text-xs text-slate-300 max-w-xs">{cameraError}</p>
            )}
          </div>
        )}

        {/* Slim Top HUD Bar */}
        <div className="absolute top-0 inset-x-0 z-20 px-3 pt-2 pb-4 bg-gradient-to-b from-black/80 via-black/45 to-transparent flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-full bg-sky-600/90 border border-sky-300/40 flex items-center justify-center shrink-0">
              <Navigation className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-white truncate">
                  {isFr ? "Navigation GPS" : "الملاحة الحية"}
                </h2>
                <span
                  className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                    gpsStatus === "active"
                      ? "bg-emerald-400"
                      : gpsStatus === "locating"
                        ? "bg-amber-400 animate-pulse"
                        : "bg-rose-400"
                  }`}
                />
              </div>
              <p className="text-[11px] text-slate-200 font-mono truncate" dir="ltr">
                {gpsFix
                  ? `${gpsFix.speedKmh !== null ? `${Math.round(gpsFix.speedKmh)} km/h` : "0 km/h"}${
                      headingToCardinal(gpsFix.headingDeg, lang)
                        ? ` · ${headingToCardinal(gpsFix.headingDeg, lang)}`
                        : ""
                    }${
                      gpsFix.accuracyMeters !== null
                        ? ` · ±${Math.round(gpsFix.accuracyMeters)}m`
                        : ""
                    }`
                  : gpsStatus === "locating"
                    ? isFr
                      ? "Recherche GPS..."
                      : "جارٍ تحديد الموقع..."
                    : isFr
                      ? "GPS inactif"
                      : "لا توجد إشارة GPS"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleFlipCamera}
              aria-label={isFr ? "Changer de caméra" : "تبديل الكاميرا"}
              className="min-h-[38px] min-w-[38px] rounded-full bg-black/50 hover:bg-black/75 border border-white/20 flex items-center justify-center"
            >
              <SwitchCamera className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setVoiceEnabled((v) => !v)}
              aria-label={isFr ? "Voix de guidage" : "الصوت"}
              className={`min-h-[38px] min-w-[38px] rounded-full border flex items-center justify-center ${
                voiceEnabled
                  ? "bg-sky-600/85 border-sky-300 text-white"
                  : "bg-black/50 border-white/20 text-slate-300"
              }`}
            >
              {voiceEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isFr ? "Fermer" : "إغلاق"}
              className="min-h-[38px] min-w-[38px] rounded-full bg-black/50 hover:bg-black/75 border border-white/20 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Minimal Next-Turn Banner when route active */}
        {nextStep && (
          <div className="absolute top-16 inset-x-3 z-10 pointer-events-none flex justify-center">
            <div className="max-w-md w-full rounded-xl bg-sky-900/85 backdrop-blur-md border border-sky-300/40 px-3 py-2 flex items-center justify-between gap-2 shadow-lg">
              <div className="flex items-center gap-2 min-w-0">
                <Compass className="w-4 h-4 text-sky-300 shrink-0" />
                <span className="text-xs font-bold text-white truncate">
                  {nextStep.instruction}
                </span>
              </div>
              <span className="text-[11px] font-mono text-sky-200 shrink-0">
                {formatDistance(
                  nextStep.distanceToStep ?? nextStep.distanceMeters,
                  lang
                )}
              </span>
            </div>
          </div>
        )}

        {/* Compact Zoom Selector pinned at bottom edge of camera frame */}
        {cameraReady && (
          <div className="absolute bottom-2 inset-x-0 z-10 flex justify-center pointer-events-none">
            <div
              dir="ltr"
              className="pointer-events-auto inline-flex items-center gap-0.5 p-0.5 rounded-full bg-black/55 backdrop-blur-md border border-white/20"
            >
              {CAMERA_ZOOM_PRESETS.map((z) => {
                const active = zoomState.requested === z;
                return (
                  <button
                    key={z}
                    type="button"
                    onClick={() => void handleSelectZoom(z)}
                    className={`min-w-[38px] h-7 px-2 rounded-full text-[11px] font-mono font-bold transition-colors ${
                      active
                        ? "bg-amber-400 text-slate-950"
                        : "text-slate-100 hover:bg-white/15"
                    }`}
                  >
                    {getZoomLabel(z)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 2. Dedicated Bottom GPS, Route & Guidance Dock BELOW the Camera */}
      <div className="shrink-0 bg-slate-950 border-t border-white/15 px-3 pt-2.5 pb-safe space-y-2 z-20 max-h-[52vh] overflow-y-auto">
        {/* Current GPS Location Strip */}
        <div className="flex items-center justify-between gap-2 text-[11px] bg-slate-900 border border-white/10 rounded-xl px-2.5 py-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate text-slate-100">
              {gpsAddress ||
                (gpsFix
                  ? `${gpsFix.lat.toFixed(5)}, ${gpsFix.lng.toFixed(5)}`
                  : gpsError ||
                    (isFr ? "En attente du GPS..." : "جارٍ التقاط موقعك..."))}
            </span>
          </div>
          <button
            type="button"
            onClick={startGpsWatch}
            aria-label={isFr ? "Actualiser GPS" : "تحديث الموقع"}
            className="p-1 rounded-lg hover:bg-white/10 text-slate-300 shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Concise AI Camera Guidance Output */}
        {(guidanceText || visualHint) && (
          <div className="rounded-xl bg-emerald-950/60 border border-emerald-500/35 px-3 py-1.5 space-y-0.5">
            {visualHint && (
              <p className="text-[10px] text-emerald-300 flex items-center gap-1 truncate">
                <Eye className="w-3 h-3 shrink-0" />
                <span>{visualHint}</span>
              </p>
            )}
            {guidanceText && (
              <p className="text-xs font-semibold text-white leading-snug">
                {guidanceText}
              </p>
            )}
          </div>
        )}

        {/* Destination Search Form */}
        <form onSubmit={handleSearch} className="flex items-center gap-1.5">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isFr ? "Destination (rue, lieu...)" : "ابحث عن وجهة (شارع، مكان...)"
            }
            className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-white/20 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 min-h-[38px]"
          />
          <button
            type="submit"
            disabled={searching || searchQuery.trim().length < 2}
            aria-label={isFr ? "Rechercher" : "بحث"}
            className="min-h-[38px] min-w-[38px] rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-45 flex items-center justify-center shrink-0"
          >
            {searching ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
          </button>
        </form>

        {/* Search Results */}
        {searchResults.length > 0 && (
          <div className="rounded-xl bg-slate-900 border border-white/15 divide-y divide-white/10 max-h-32 overflow-y-auto">
            {searchResults.map((place) => (
              <button
                key={place.id}
                type="button"
                onClick={() => handleSelectPlace(place)}
                className="w-full text-start px-3 py-2 hover:bg-slate-800 transition-colors"
              >
                <p className="text-xs font-semibold text-white truncate">
                  {place.name}
                </p>
                <p className="text-[10px] text-slate-400 truncate">
                  {place.displayName}
                </p>
              </button>
            ))}
          </div>
        )}

        {/* Route Summary + Mode Selector */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-900 border border-white/15 gap-0.5">
            {(
              [
                { id: "driving" as NavMode, icon: Car, labelAr: "سيارة", labelFr: "Auto" },
                { id: "walking" as NavMode, icon: Footprints, labelAr: "مشي", labelFr: "Pied" },
                { id: "cycling" as NavMode, icon: Bike, labelAr: "دراجة", labelFr: "Vélo" },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              const active = navMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleModeChange(m.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium min-h-[30px] ${
                    active
                      ? "bg-sky-600 text-white"
                      : "text-slate-300 hover:bg-white/10"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{isFr ? m.labelFr : m.labelAr}</span>
                </button>
              );
            })}
          </div>

          {routeLoading ? (
            <span className="text-[11px] text-sky-300 inline-flex items-center gap-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{isFr ? "Calcul..." : "جارٍ الحساب..."}</span>
            </span>
          ) : route && remainingDistanceMeters !== null ? (
            <span className="text-xs font-mono font-bold text-emerald-300">
              {formatDistance(remainingDistanceMeters, lang)} ·{" "}
              {formatDuration(route.durationSeconds, lang)}
            </span>
          ) : routeError ? (
            <span className="text-[11px] text-amber-300">{routeError}</span>
          ) : null}
        </div>

        {/* Camera Guidance Trigger + Auto Toggle */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={guiding}
            onClick={() => void runCameraGuidance()}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-bold text-white min-h-[40px]"
          >
            {guiding ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <Eye className="w-4 h-4 shrink-0" />
            )}
            <span>
              {isFr ? "Guider avec la caméra" : "وجّهني الآن بالكاميرا"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setAutoGuide((prev) => !prev)}
            className={`px-3 py-2 rounded-xl border text-[11px] font-semibold min-h-[40px] whitespace-nowrap ${
              autoGuide
                ? "bg-amber-400 text-slate-950 border-amber-300"
                : "bg-slate-900 text-slate-200 border-white/15 hover:bg-slate-800"
            }`}
          >
            {autoGuide
              ? isFr
                ? "Auto: ON"
                : "تلقائي: مفعّل"
              : isFr
                ? "Auto: OFF"
                : "تلقائي"}
          </button>
        </div>

        {/* Sync External Navigation Apps (Zero API Key Deep Links!) */}
        <div className="grid grid-cols-3 gap-1.5 pb-1">
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1 px-2 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-[11px] font-semibold text-white min-h-[38px]"
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Google Maps</span>
          </a>
          <a
            href={wazeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1 px-2 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-[11px] font-semibold text-white min-h-[38px]"
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Waze</span>
          </a>
          <a
            href={osmUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1 px-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-[11px] font-semibold text-slate-100 min-h-[38px]"
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">OSM Map</span>
          </a>
        </div>
      </div>
    </div>
  );
}
