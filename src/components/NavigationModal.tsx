import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowLeft,
  ArrowUpDown,
  Bike,
  Camera,
  Car,
  ClipboardPaste,
  Compass,
  ExternalLink,
  Eye,
  Footprints,
  Layers,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  SwitchCamera,
  Volume2,
  VolumeX,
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
  buildGoogleMapsSearchUrl,
  buildOpenStreetMapUrl,
  buildWazeNavigateUrl,
  extractCoordsFromTextOrUrl,
  fetchOsrmRoute,
  formatDistance,
  formatDuration,
  haversineMeters,
  headingToCardinal,
  isShortOrExternalMapUrl,
  resolveMapInputToPlace,
  reverseGeocodeGps,
  searchGeoPlaces,
  searchGoogleMapsGrounded,
  type GeoPlace,
  type GpsFix,
  type NavMode,
  type NavRoute,
} from "../utils/gpsNav";
import { LiveOsmMap } from "./LiveOsmMap";

type NavPhase = "plan" | "active";
type NavViewMode = "map" | "camera" | "both";
type OriginMode = "gps" | "custom";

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
  const lastRoutedRef = useRef<{
    originLat: number;
    originLng: number;
    destId: string;
    mode: NavMode;
  } | null>(null);
  const lastSpokenStepKeyRef = useRef<string>("");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const autoGuideTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(false);

  const [navPhase, setNavPhase] = useState<NavPhase>("plan");
  const [viewMode, setViewMode] = useState<NavViewMode>("both");
  const [recenterSignal, setRecenterSignal] = useState(0);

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

  // Origin state (live GPS or custom searched start address)
  const [originMode, setOriginMode] = useState<OriginMode>("gps");
  const [customOrigin, setCustomOrigin] = useState<GeoPlace | null>(null);
  const [originQuery, setOriginQuery] = useState("");
  const [originSearching, setOriginSearching] = useState(false);
  const [originResults, setOriginResults] = useState<GeoPlace[]>([]);
  const [originError, setOriginError] = useState<string | null>(null);

  // Destination state
  const [destQuery, setDestQuery] = useState("");
  const [destSearching, setDestSearching] = useState(false);
  const [destResults, setDestResults] = useState<GeoPlace[]>([]);
  const [destination, setDestination] = useState<GeoPlace | null>(null);
  const [gmSearching, setGmSearching] = useState(false);
  const [gmLinks, setGmLinks] = useState<Array<{ name: string; url: string }>>([]);
  const [gmNotice, setGmNotice] = useState<string | null>(null);

  const [navMode, setNavMode] = useState<NavMode>("driving");
  const [route, setRoute] = useState<NavRoute | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [autoGuide, setAutoGuide] = useState(false);
  const [guiding, setGuiding] = useState(false);
  const [guidanceText, setGuidanceText] = useState("");
  const [visualHint, setVisualHint] = useState("");

  const effectiveOrigin = useMemo<{ lat: number; lng: number } | null>(() => {
    if (originMode === "custom" && customOrigin) {
      return { lat: customOrigin.lat, lng: customOrigin.lng };
    }
    return gpsFix ? { lat: gpsFix.lat, lng: gpsFix.lng } : null;
  }, [customOrigin, gpsFix, originMode]);

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      try {
        audioRef.current.pause();
      } catch {
        // ignore
      }
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, []);

  const speakText = useCallback(
    async (text: string) => {
      if (!voiceEnabled || !text.trim()) return;
      stopAudio();
      try {
        const audioBase64 = await fetchAmigoTtsAudio(text, lang);
        if (audioBase64 && mountedRef.current) {
          const audio = new Audio(`data:audio/wav;base64,${audioBase64}`);
          audioRef.current = audio;
          await audio.play().catch(() => {});
          return;
        }
      } catch {
        // fallback below
      }
      if (
        mountedRef.current &&
        typeof window !== "undefined" &&
        "speechSynthesis" in window
      ) {
        try {
          const utter = new SpeechSynthesisUtterance(text);
          utter.lang = isFr ? "fr-FR" : "ar-SA";
          utter.rate = 1.05;
          window.speechSynthesis.speak(utter);
        } catch {
          // ignore
        }
      }
    },
    [isFr, lang, stopAudio, voiceEnabled]
  );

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

  // Modal lifecycle & GPS watch
  useEffect(() => {
    if (!open) return;
    mountedRef.current = true;
    startGpsWatch();

    return () => {
      mountedRef.current = false;
      stopCamera();
      stopAudio();
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (autoGuideTimerRef.current !== null) {
        window.clearInterval(autoGuideTimerRef.current);
        autoGuideTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Camera lifecycle: only active during live guidance with camera or split view
  const needsCamera =
    open && navPhase === "active" && (viewMode === "camera" || viewMode === "both");
  useEffect(() => {
    if (!needsCamera) {
      stopCamera();
      return;
    }
    void startCamera(facingMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsCamera, facingMode]);

  const calculateRoute = useCallback(
    async (
      place: GeoPlace,
      mode: NavMode,
      origin: { lat: number; lng: number } | null
    ) => {
      if (!origin) {
        setRouteError(
          isFr
            ? "En attente du point de départ (GPS ou adresse)..."
            : "حدد موقع البداية أو انتظر إشارة GPS..."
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
        setRouteError(
          error || (isFr ? "Itinéraire introuvable." : "تعذّر إيجاد المسار.")
        );
        return;
      }
      setRoute(nextRoute);
      lastRoutedRef.current = {
        originLat: origin.lat,
        originLng: origin.lng,
        destId: place.id,
        mode,
      };
    },
    [isFr, lang]
  );

  // Auto-calculate or refresh route when origin, destination, or transport mode changes
  useEffect(() => {
    if (!open || !destination || !effectiveOrigin) return;
    const prev = lastRoutedRef.current;
    const sameDest = prev?.destId === destination.id;
    const sameMode = prev?.mode === navMode;
    const moved =
      !prev ||
      haversineMeters(
        prev.originLat,
        prev.originLng,
        effectiveOrigin.lat,
        effectiveOrigin.lng
      ) > 45;
    if (!prev || !sameDest || !sameMode || moved) {
      void calculateRoute(destination, navMode, effectiveOrigin);
    }
  }, [calculateRoute, destination, effectiveOrigin, navMode, open]);

  // Determine nearest upcoming route step based on live GPS fix (or start of route)
  const nextStep = useMemo(() => {
    if (!route || route.steps.length === 0) return null;
    const refPos = effectiveOrigin;
    if (!refPos) {
      const first = route.steps[1] ?? route.steps[0];
      return { ...first, distanceToStep: first.distanceMeters };
    }
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < route.steps.length; i++) {
      const s = route.steps[i];
      if (typeof s.lat !== "number" || typeof s.lng !== "number") continue;
      const d = haversineMeters(refPos.lat, refPos.lng, s.lat, s.lng);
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
        ? haversineMeters(refPos.lat, refPos.lng, candidate.lat, candidate.lng)
        : candidate.distanceMeters;
    return { ...candidate, distanceToStep: distToStep };
  }, [effectiveOrigin, route]);

  // Automatically announce new turn instructions by voice during active navigation
  useEffect(() => {
    if (!open || navPhase !== "active" || !voiceEnabled || !nextStep) return;
    const key = `${destination?.id || ""}:${navMode}:${nextStep.instruction}`;
    if (lastSpokenStepKeyRef.current === key) return;
    lastSpokenStepKeyRef.current = key;
    const distText = formatDistance(nextStep.distanceToStep, lang);
    const announcement = isFr
      ? `Dans ${distText}, ${nextStep.instruction}`
      : `بعد ${distText}، ${nextStep.instruction}`;
    void speakText(announcement);
  }, [destination?.id, isFr, lang, navMode, navPhase, nextStep, open, speakText, voiceEnabled]);

  const remainingDistanceMeters = useMemo(() => {
    if (!destination || !effectiveOrigin) return route?.distanceMeters ?? null;
    return (
      route?.distanceMeters ??
      haversineMeters(
        effectiveOrigin.lat,
        effectiveOrigin.lng,
        destination.lat,
        destination.lng
      )
    );
  }, [destination, effectiveOrigin, route]);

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
  }, [zoomState.digitalScale]);

  const runCameraGuidance = useCallback(async () => {
    if (guiding || !needsCamera) return;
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
        destination
          ? isFr
            ? `Destination: ${destination.name}`
            : `الوجهة: ${destination.name}`
          : "",
        gpsFix?.speedKmh !== null && gpsFix?.speedKmh !== undefined
          ? `${Math.round(gpsFix.speedKmh)} km/h`
          : "",
        nextStep
          ? isFr
            ? `Prochaine étape: ${nextStep.instruction} (${formatDistance(
                nextStep.distanceToStep,
                lang
              )})`
            : `الخطوة التالية: ${nextStep.instruction} بعد ${formatDistance(
                nextStep.distanceToStep,
                lang
              )}`
          : "",
      ]
        .filter(Boolean)
        .join(" | ");

      const prompt = isFr
        ? `Guidage route en direct (${navMode}). ${gpsLines}. Observe la caméra devant et donne 1 instruction très courte et sûre.`
        : `توجيه طريق لحظي (${navMode}). ${gpsLines}. انظر للكاميرا أمامك وأعطِ توجيهاً واحداً قصيراً جداً وآمناً.`;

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
      const shortReply =
        result.reply || (isFr ? "Route dégagée." : "الطريق واضح.");
      setGuidanceText(shortReply);
      if (result.visualObservation) setVisualHint(result.visualObservation);
      if (voiceEnabled && shortReply) {
        void speakText(shortReply);
      }
    } finally {
      if (mountedRef.current) setGuiding(false);
    }
  }, [
    agreementRules,
    brainPreference,
    captureFrameBase64,
    contextSummary,
    destination,
    gpsAddress,
    gpsFix,
    guiding,
    isFr,
    lang,
    navMode,
    needsCamera,
    nextStep,
    speakText,
    userName,
    voiceEnabled,
  ]);

  useEffect(() => {
    if (!open || !autoGuide || !needsCamera) {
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
  }, [autoGuide, cameraReady, needsCamera, open, runCameraGuidance]);

  const resolveOrSearchOrigin = async (rawValue: string) => {
    const q = rawValue.trim();
    if (q.length < 2 || originSearching) return;
    setOriginSearching(true);
    setOriginError(null);

    const resolved = await resolveMapInputToPlace(q, lang);
    if (!mountedRef.current) return;
    if (resolved.matchedCoords) {
      setOriginSearching(false);
      if (resolved.place) {
        handleSelectOrigin(resolved.place);
      } else {
        setOriginError(
          resolved.error ||
            (isFr ? "Coordonnées invalides." : "تعذّر قراءة الإحداثيات.")
        );
      }
      return;
    }

    const results = await searchGeoPlaces(q, lang, gpsFix);
    if (!mountedRef.current) return;
    setOriginSearching(false);
    setOriginResults(results);
    if (results.length === 0) {
      setOriginError(
        isFr
          ? "Adresse introuvable. Collez des coordonnées ou un lien Google Maps."
          : "لم يُعثر على العنوان. الصق الإحداثيات أو رابط Google Maps مباشرة."
      );
    }
  };

  const handleOriginSearch = async (e: FormEvent) => {
    e.preventDefault();
    await resolveOrSearchOrigin(originQuery);
  };

  const handlePasteOrigin = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) return;
      setOriginMode("custom");
      setOriginQuery(text.trim());
      await resolveOrSearchOrigin(text.trim());
    } catch {
      setOriginError(
        isFr
          ? "Collez manuellement dans le champ ci-dessus."
          : "اضغط مطولاً داخل الخانة واختر «لصق»."
      );
    }
  };

  const handleSelectOrigin = (place: GeoPlace) => {
    setOriginMode("custom");
    setCustomOrigin(place);
    setOriginQuery(place.name);
    setOriginResults([]);
    setOriginError(null);
    lastRoutedRef.current = null;
    if (destination) {
      void calculateRoute(destination, navMode, {
        lat: place.lat,
        lng: place.lng,
      });
    }
  };

  const resolveOrSearchDest = async (rawValue: string) => {
    const q = rawValue.trim();
    if (q.length < 2 || destSearching) return;
    setDestSearching(true);
    setRouteError(null);

    const resolved = await resolveMapInputToPlace(q, lang);
    if (!mountedRef.current) return;
    if (resolved.matchedCoords) {
      setDestSearching(false);
      if (resolved.place) {
        handleSelectDestination(resolved.place);
      } else {
        setRouteError(
          resolved.error ||
            (isFr ? "Coordonnées invalides." : "تعذّر قراءة الإحداثيات.")
        );
      }
      return;
    }

    const results = await searchGeoPlaces(q, lang, effectiveOrigin ?? gpsFix);
    if (!mountedRef.current) return;
    setDestSearching(false);
    setDestResults(results);
    if (results.length === 0) {
      setRouteError(
        isFr
          ? "Adresse introuvable. Collez des coordonnées ou un lien Google Maps."
          : "لم يُعثر على العنوان. الصق الإحداثيات أو رابط Google Maps مباشرة."
      );
    }
  };

  const handleDestSearch = async (e: FormEvent) => {
    e.preventDefault();
    await resolveOrSearchDest(destQuery);
  };

  const handlePasteDest = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) return;
      setDestQuery(text.trim());
      await resolveOrSearchDest(text.trim());
    } catch {
      setRouteError(
        isFr
          ? "Collez manuellement dans le champ ci-dessus."
          : "اضغط مطولاً داخل الخانة واختر «لصق»."
      );
    }
  };

  const handleSelectDestination = (place: GeoPlace) => {
    setDestination(place);
    onDestinationChange?.(place);
    setDestResults([]);
    setGmLinks([]);
    setGmNotice(null);
    setDestQuery(place.name);
    setRouteError(null);
    lastRoutedRef.current = null;
    if (effectiveOrigin) {
      void calculateRoute(place, navMode, effectiveOrigin);
    }
  };

  const handleGroundedGoogleSearch = async () => {
    const q = destQuery.trim();
    if (q.length < 2 || gmSearching) return;
    setGmSearching(true);
    setGmNotice(null);
    setGmLinks([]);
    const res = await searchGoogleMapsGrounded(q, lang, effectiveOrigin ?? gpsFix);
    if (!mountedRef.current) return;
    setGmSearching(false);
    if (res.error) {
      setGmNotice(res.error);
      return;
    }
    if (res.places.length > 0) {
      setDestResults((prev) => {
        const merged = [...res.places];
        for (const p of prev) {
          if (
            !merged.some(
              (m) =>
                Math.abs(m.lat - p.lat) < 0.0008 &&
                Math.abs(m.lng - p.lng) < 0.0008
            )
          ) {
            merged.push(p);
          }
        }
        return merged.slice(0, 8);
      });
    }
    if (res.links.length > 0) {
      setGmLinks(res.links);
    } else if (res.places.length === 0) {
      setGmNotice(
        isFr
          ? "Aucun résultat Google Maps trouvé. Essayez le bouton « Ouvrir dans Google Maps »."
          : "لم يُعثر على نتائج عبر Google Maps. جرّب زر «فتح في Google Maps»."
      );
    }
  };

  // Live debounced autocomplete for origin input (like Google Maps)
  useEffect(() => {
    if (!open || navPhase !== "plan" || originMode !== "custom") return;
    const q = originQuery.trim();
    if (
      q.length < 2 ||
      q === customOrigin?.name ||
      extractCoordsFromTextOrUrl(q) ||
      isShortOrExternalMapUrl(q)
    ) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void searchGeoPlaces(q, lang, gpsFix).then((results) => {
        if (!cancelled && mountedRef.current && results.length > 0) {
          setOriginResults(results);
        }
      });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [customOrigin?.name, gpsFix, lang, navPhase, open, originMode, originQuery]);

  // Live debounced autocomplete for destination input (like Google Maps)
  useEffect(() => {
    if (!open || navPhase !== "plan") return;
    const q = destQuery.trim();
    if (
      q.length < 2 ||
      q === destination?.name ||
      extractCoordsFromTextOrUrl(q) ||
      isShortOrExternalMapUrl(q)
    ) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void searchGeoPlaces(q, lang, effectiveOrigin ?? gpsFix).then((results) => {
        if (!cancelled && mountedRef.current && results.length > 0) {
          setDestResults(results);
          setRouteError(null);
        }
      });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [destQuery, destination?.name, effectiveOrigin, gpsFix, lang, navPhase, open]);

  const handleSwapPoints = () => {
    if (!destination || !customOrigin) return;
    const prevDest = destination;
    const prevOrigin = customOrigin;
    setCustomOrigin(prevDest);
    setOriginQuery(prevDest.name);
    setDestination(prevOrigin);
    setDestQuery(prevOrigin.name);
    onDestinationChange?.(prevOrigin);
    setOriginMode("custom");
    lastRoutedRef.current = null;
  };

  const handleModeChange = (nextMode: NavMode) => {
    setNavMode(nextMode);
    lastRoutedRef.current = null;
    if (destination && effectiveOrigin) {
      void calculateRoute(destination, nextMode, effectiveOrigin);
    }
  };

  const handleStartNavigation = () => {
    if (!destination) return;
    lastSpokenStepKeyRef.current = "";
    setNavPhase("active");
    if (voiceEnabled && !nextStep) {
      const startMsg = isFr
        ? `Navigation démarrée vers ${destination.name}`
        : `بدأت الملاحة إلى ${destination.name}`;
      void speakText(startMsg);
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
  };

  if (!open) return null;

  const targetCoords = destination ?? effectiveOrigin;
  const googleMapsUrl = destination
    ? buildGoogleMapsDirectionsUrl(destination, effectiveOrigin, navMode)
    : gpsFix
      ? buildGoogleMapsLocationUrl(gpsFix)
      : "https://www.google.com/maps";
  const wazeUrl = targetCoords
    ? buildWazeNavigateUrl(targetCoords)
    : "https://waze.com/ul";
  const osmUrl = targetCoords
    ? buildOpenStreetMapUrl(
        targetCoords,
        destination ? effectiveOrigin : null,
        navMode
      )
    : "https://www.openstreetmap.org";

  const transportModes: ReadonlyArray<{
    id: NavMode;
    icon: typeof Car;
    labelAr: string;
    labelFr: string;
  }> = [
    { id: "driving", icon: Car, labelAr: "سيارة", labelFr: "Voiture" },
    { id: "walking", icon: Footprints, labelAr: "مشي", labelFr: "À pied" },
    { id: "cycling", icon: Bike, labelAr: "دراجة", labelFr: "Vélo" },
  ];

  const viewModes: ReadonlyArray<{
    id: NavViewMode;
    icon: typeof MapIcon;
    labelAr: string;
    labelFr: string;
    descAr: string;
    descFr: string;
  }> = [
    {
      id: "map",
      icon: MapIcon,
      labelAr: "الخريطة",
      labelFr: "Carte",
      descAr: "مسار فقط",
      descFr: "Carte seule",
    },
    {
      id: "camera",
      icon: Camera,
      labelAr: "الكاميرا",
      labelFr: "Caméra",
      descAr: "توجيه مرئي",
      descFr: "Vue directe",
    },
    {
      id: "both",
      icon: Layers,
      labelAr: "الاثنان معاً",
      labelFr: "Les deux",
      descAr: "خريطة + كاميرا",
      descFr: "Carte + caméra",
    },
  ];

  const renderCameraPane = () => (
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
          <Camera className="w-8 h-8 text-sky-400 mb-2" />
          <p className="text-xs font-semibold text-white mb-1">
            {cameraError
              ? isFr
                ? "Caméra non active"
                : "الكاميرا غير مفعّلة"
              : isFr
                ? "Démarrage de la caméra..."
                : "جارٍ فتح الكاميرا..."}
          </p>
          {cameraError && (
            <p className="text-[11px] text-slate-300 max-w-xs">{cameraError}</p>
          )}
        </div>
      )}

      {/* Flip camera button */}
      <button
        type="button"
        onClick={handleFlipCamera}
        aria-label={isFr ? "Changer de caméra" : "تبديل الكاميرا"}
        className="absolute top-2 end-2 z-10 min-h-[34px] min-w-[34px] rounded-full bg-black/55 hover:bg-black/80 border border-white/25 flex items-center justify-center"
      >
        <SwitchCamera className="w-4 h-4 text-white" />
      </button>

      {/* Compact Zoom Selector pinned at bottom edge of camera frame */}
      {cameraReady && (
        <div className="absolute bottom-2 inset-x-0 z-10 flex justify-center pointer-events-none">
          <div
            dir="ltr"
            className="pointer-events-auto inline-flex items-center gap-0.5 p-0.5 rounded-full bg-black/60 backdrop-blur-md border border-white/20"
          >
            {CAMERA_ZOOM_PRESETS.map((z) => {
              const active = zoomState.requested === z;
              return (
                <button
                  key={z}
                  type="button"
                  onClick={() => void handleSelectZoom(z)}
                  className={`min-w-[36px] h-7 px-2 rounded-full text-[11px] font-mono font-bold transition-colors ${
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
  );

  const renderSyncLinks = () => (
    <div className="grid grid-cols-3 gap-1.5">
      <a
        href={googleMapsUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center justify-center gap-1 px-2 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-[11px] font-semibold text-white min-h-[36px]"
      >
        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">Google Maps</span>
      </a>
      <a
        href={wazeUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center justify-center gap-1 px-2 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-[11px] font-semibold text-white min-h-[36px]"
      >
        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">Waze</span>
      </a>
      <a
        href={osmUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center justify-center gap-1 px-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-[11px] font-semibold text-slate-100 min-h-[36px]"
      >
        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">OSM Map</span>
      </a>
    </div>
  );

  // =========================
  // PHASE 1: ROUTE PLANNER
  // =========================
  if (navPhase === "plan") {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isFr ? "Planifier l'itinéraire" : "تخطيط المسار والملاحة"}
        className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col overflow-hidden"
      >
        {/* Top Header */}
        <div className="shrink-0 px-3 py-2.5 bg-slate-900 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-full bg-sky-600 flex items-center justify-center shrink-0">
              <Navigation className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white truncate">
                {isFr ? "Navigation gratuite AMIGO" : "الملاحة الحية المجانية"}
              </h2>
              <p className="text-[11px] text-slate-300 truncate flex items-center gap-1.5">
                <span
                  className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                    gpsStatus === "active"
                      ? "bg-emerald-400"
                      : gpsStatus === "locating"
                        ? "bg-amber-400 animate-pulse"
                        : "bg-rose-400"
                  }`}
                />
                <span>
                  {gpsStatus === "active"
                    ? gpsAddress ||
                      (isFr ? "Position GPS active" : "تم تحديد موقعك عبر GPS")
                    : gpsStatus === "locating"
                      ? isFr
                        ? "Recherche du signal GPS..."
                        : "جارٍ تحديد موقعك عبر GPS..."
                      : gpsError ||
                        (isFr
                          ? "Saisissez votre départ manuellement"
                          : "يمكنك كتابة موقعك يدوياً")}
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={startGpsWatch}
              aria-label={isFr ? "Actualiser GPS" : "تحديث الموقع"}
              className="min-h-[36px] min-w-[36px] rounded-full bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center justify-center"
            >
              <RefreshCw className="w-4 h-4 text-slate-200" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isFr ? "Fermer" : "إغلاق"}
              className="min-h-[36px] min-w-[36px] rounded-full bg-slate-800 hover:bg-slate-700 border border-white/15 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Interactive Free Map Preview */}
        <div className="relative h-44 sm:h-52 shrink-0 border-b border-white/15">
          <LiveOsmMap
            lang={lang}
            origin={effectiveOrigin}
            destination={destination}
            gpsFix={gpsFix}
            routeCoordinates={route?.coordinates}
            recenterSignal={recenterSignal}
          />
          {route && remainingDistanceMeters !== null && (
            <div className="absolute top-2 start-2 z-[400] px-2.5 py-1 rounded-full bg-slate-950/90 border border-sky-400/50 text-xs font-mono font-bold text-emerald-300 shadow-lg">
              {formatDistance(remainingDistanceMeters, lang)} ·{" "}
              {formatDuration(route.durationSeconds, lang)}
            </div>
          )}
        </div>

        {/* Google-Maps-Style Planning Sheet */}
        <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-3 bg-slate-950 pb-safe">
          {/* 1. Where are you? (Origin) */}
          <div className="rounded-2xl bg-slate-900 border border-white/10 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" />
                <span>{isFr ? "Où êtes-vous ?" : "أين موقعك؟"}</span>
              </label>
              <div className="inline-flex rounded-lg bg-slate-950 border border-white/10 p-0.5 gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setOriginMode("gps");
                    setOriginResults([]);
                    setOriginError(null);
                    lastRoutedRef.current = null;
                    setRecenterSignal((n) => n + 1);
                  }}
                  className={`px-2 py-1 rounded-md text-[10px] font-semibold ${
                    originMode === "gps"
                      ? "bg-emerald-600 text-white"
                      : "text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {isFr ? "Mon GPS" : "موقعي GPS"}
                </button>
                <button
                  type="button"
                  onClick={() => setOriginMode("custom")}
                  className={`px-2 py-1 rounded-md text-[10px] font-semibold ${
                    originMode === "custom"
                      ? "bg-emerald-600 text-white"
                      : "text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {isFr ? "Autre lieu" : "عنوان آخر"}
                </button>
              </div>
            </div>

            {originMode === "gps" ? (
              <div className="px-3 py-2 rounded-xl bg-slate-950 border border-emerald-500/30 text-xs text-slate-100 flex items-center justify-between gap-2">
                <span className="truncate">
                  {gpsAddress ||
                    (gpsFix
                      ? `${gpsFix.lat.toFixed(5)}, ${gpsFix.lng.toFixed(5)}`
                      : isFr
                        ? "En attente du GPS..."
                        : "بانتظار التقاط موقعك عبر GPS...")}
                </span>
                <span className="text-[10px] text-emerald-400 font-semibold shrink-0">
                  GPS
                </span>
              </div>
            ) : (
              <div className="space-y-1.5">
                <form onSubmit={handleOriginSearch} className="flex gap-1.5">
                  <input
                    type="text"
                    value={originQuery}
                    onChange={(e) => setOriginQuery(e.target.value)}
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData("text") || "";
                      if (
                        extractCoordsFromTextOrUrl(pasted) ||
                        isShortOrExternalMapUrl(pasted)
                      ) {
                        e.preventDefault();
                        setOriginQuery(pasted.trim());
                        void resolveOrSearchOrigin(pasted.trim());
                      }
                    }}
                    placeholder={
                      isFr
                        ? "Adresse, 33.5731,-7.5898 ou lien Google Maps"
                        : "عنوان، أو إحداثيات 33.5731,-7.5898 أو رابط Maps"
                    }
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-950 border border-white/20 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 min-h-[38px]"
                  />
                  <button
                    type="button"
                    onClick={() => void handlePasteOrigin()}
                    title={isFr ? "Coller coordonnées" : "لصق الإحداثيات أو الرابط"}
                    aria-label={isFr ? "Coller" : "لصق"}
                    className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/20 flex items-center justify-center shrink-0"
                  >
                    <ClipboardPaste className="w-4 h-4 text-emerald-300" />
                  </button>
                  <button
                    type="submit"
                    disabled={originSearching || originQuery.trim().length < 2}
                    aria-label={isFr ? "Chercher départ" : "بحث نقطة الانطلاق"}
                    className="min-h-[38px] min-w-[38px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 flex items-center justify-center shrink-0"
                  >
                    {originSearching ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Search className="w-4 h-4" />
                    )}
                  </button>
                </form>
                {customOrigin && (
                  <p className="text-[10px] font-mono text-emerald-300/90 px-1" dir="ltr">
                    {customOrigin.lat.toFixed(5)}, {customOrigin.lng.toFixed(5)}
                  </p>
                )}
                {originError && (
                  <p className="text-[11px] text-amber-300">{originError}</p>
                )}
                {originResults.length > 0 && (
                  <div className="rounded-xl bg-slate-950 border border-white/15 divide-y divide-white/10 max-h-32 overflow-y-auto">
                    {originResults.map((place) => (
                      <button
                        key={place.id}
                        type="button"
                        onClick={() => handleSelectOrigin(place)}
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
              </div>
            )}

            {/* 2. Where do you want to go? (Destination) */}
            <div className="pt-1 flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5" />
                <span>
                  {isFr ? "Où voulez-vous aller ?" : "أين تريد الذهاب؟"}
                </span>
              </label>
              {originMode === "custom" && customOrigin && destination && (
                <button
                  type="button"
                  onClick={handleSwapPoints}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-200"
                >
                  <ArrowUpDown className="w-3 h-3" />
                  <span>{isFr ? "Inverser" : "عكس"}</span>
                </button>
              )}
            </div>

            <form onSubmit={handleDestSearch} className="flex gap-1.5">
              <input
                type="text"
                value={destQuery}
                onChange={(e) => setDestQuery(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData?.getData("text") || "";
                  if (
                    extractCoordsFromTextOrUrl(pasted) ||
                    isShortOrExternalMapUrl(pasted)
                  ) {
                    e.preventDefault();
                    setDestQuery(pasted.trim());
                    void resolveOrSearchDest(pasted.trim());
                  }
                }}
                placeholder={
                  isFr
                    ? "Lien Google Maps, 33.5731,-7.5898 ou adresse"
                    : "الصق إحداثيات/رابط Google Maps أو اكتب العنوان"
                }
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-950 border border-white/20 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 min-h-[40px]"
              />
              <button
                type="button"
                onClick={() => void handlePasteDest()}
                title={isFr ? "Coller coordonnées" : "لصق الإحداثيات أو الرابط"}
                aria-label={isFr ? "Coller" : "لصق"}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/20 flex items-center justify-center shrink-0"
              >
                <ClipboardPaste className="w-4 h-4 text-sky-300" />
              </button>
              <button
                type="submit"
                disabled={destSearching || destQuery.trim().length < 2}
                aria-label={isFr ? "Chercher destination" : "بحث الوجهة"}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-45 flex items-center justify-center shrink-0"
              >
                {destSearching ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
              </button>
            </form>

            <div className="flex items-center gap-1.5 flex-wrap">
              <a
                href={buildGoogleMapsSearchUrl(destQuery, effectiveOrigin ?? gpsFix)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-700/90 hover:bg-blue-600 text-[10px] font-bold text-white"
              >
                <ExternalLink className="w-3 h-3 shrink-0" />
                <span>
                  {destQuery.trim().length >= 2
                    ? isFr
                      ? "Chercher sur Google Maps"
                      : "ابحث في Google Maps"
                    : isFr
                      ? "Ouvrir Google Maps"
                      : "افتح Google Maps"}
                </span>
              </a>
              <button
                type="button"
                disabled={gmSearching || destQuery.trim().length < 2}
                onClick={() => void handleGroundedGoogleSearch()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-45 border border-sky-400/35 text-[10px] font-bold text-sky-200"
              >
                {gmSearching ? (
                  <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                ) : (
                  <MapPin className="w-3 h-3 shrink-0" />
                )}
                <span>
                  {isFr ? "Google Maps (IA)" : "جلب من Google Maps"}
                </span>
              </button>
            </div>

            <p className="text-[10px] text-slate-400 leading-snug">
              {isFr
                ? "Astuce : si une rue ou boutique est absente, cherchez-la sur Google Maps, copiez son lien ou ses coordonnées puis cliquez sur Coller."
                : "إذا لم تجد زقاقاً أو محلاً صغيراً: اضغط «ابحث في Google Maps» ثم انسخ رابط المكان أو إحداثياته واضغط زر اللصق."}
            </p>

            {gmNotice && (
              <p className="text-[11px] text-amber-300 leading-snug">{gmNotice}</p>
            )}

            {routeError && !destination && (
              <p className="text-[11px] text-amber-300">{routeError}</p>
            )}

            {destResults.length > 0 && (
              <div className="rounded-xl bg-slate-950 border border-white/15 divide-y divide-white/10 max-h-44 overflow-y-auto">
                {destResults.map((place) => (
                  <button
                    key={place.id}
                    type="button"
                    onClick={() => handleSelectDestination(place)}
                    className="w-full text-start px-3 py-2 hover:bg-slate-800 transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {place.name}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">
                        {place.displayName}
                      </p>
                    </div>
                    {place.source === "google_maps" && (
                      <span className="text-[9px] font-bold text-blue-300 border border-blue-400/40 rounded px-1.5 py-0.5 shrink-0">
                        Maps
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}

            {gmLinks.length > 0 && (
              <div className="rounded-xl bg-blue-950/40 border border-blue-500/30 p-2 space-y-1">
                <p className="text-[10px] font-bold text-blue-200">
                  {isFr ? "Liens Google Maps vérifiés :" : "روابط Google Maps المباشرة:"}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {gmLinks.map((lnk) => (
                    <a
                      key={lnk.url}
                      href={lnk.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-800/70 hover:bg-blue-700 text-[10px] text-white"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate max-w-[180px]">{lnk.name}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}

            {destination && (
              <div className="px-3 py-1.5 rounded-xl bg-sky-950/60 border border-sky-500/35 space-y-0.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-sky-100 font-semibold truncate">
                    {destination.name}
                  </span>
                  {routeLoading ? (
                    <span className="inline-flex items-center gap-1 text-sky-300 shrink-0">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>{isFr ? "Calcul..." : "جارٍ الحساب..."}</span>
                    </span>
                  ) : route && remainingDistanceMeters !== null ? (
                    <span className="font-mono font-bold text-emerald-300 shrink-0">
                      {formatDistance(remainingDistanceMeters, lang)} ·{" "}
                      {formatDuration(route.durationSeconds, lang)}
                    </span>
                  ) : routeError ? (
                    <span className="text-amber-300 shrink-0">{routeError}</span>
                  ) : null}
                </div>
                <p className="text-[10px] font-mono text-sky-300/80" dir="ltr">
                  {destination.lat.toFixed(5)}, {destination.lng.toFixed(5)}
                </p>
              </div>
            )}
          </div>

          {/* 3. Transport Mode */}
          <div className="rounded-2xl bg-slate-900 border border-white/10 p-3 space-y-2">
            <p className="text-xs font-bold text-slate-200">
              {isFr ? "Mode de transport" : "وسيلة النقل"}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {transportModes.map((m) => {
                const Icon = m.icon;
                const active = navMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleModeChange(m.id)}
                    className={`flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl border text-xs font-bold transition-colors ${
                      active
                        ? "bg-sky-600 border-sky-300 text-white"
                        : "bg-slate-950 border-white/10 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span>{isFr ? m.labelFr : m.labelAr}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Display & Guidance Mode + Voice */}
          <div className="rounded-2xl bg-slate-900 border border-white/10 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-200">
                {isFr ? "Mode d'affichage" : "طريقة التوجيه والعرض"}
              </p>
              <button
                type="button"
                onClick={() => setVoiceEnabled((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold transition-colors ${
                  voiceEnabled
                    ? "bg-emerald-600/25 border-emerald-400/60 text-emerald-200"
                    : "bg-slate-950 border-white/15 text-slate-400"
                }`}
              >
                {voiceEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
                <span>
                  {voiceEnabled
                    ? isFr
                      ? "Voix : ON"
                      : "الصوت: مفعّل"
                    : isFr
                      ? "Voix : OFF"
                      : "الصوت: صامت"}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {viewModes.map((vm) => {
                const Icon = vm.icon;
                const active = viewMode === vm.id;
                return (
                  <button
                    key={vm.id}
                    type="button"
                    onClick={() => setViewMode(vm.id)}
                    className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1.5 rounded-xl border text-center transition-colors ${
                      active
                        ? "bg-emerald-600 border-emerald-300 text-white"
                        : "bg-slate-950 border-white/10 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-[11px] font-bold leading-tight">
                      {isFr ? vm.labelFr : vm.labelAr}
                    </span>
                    <span
                      className={`text-[10px] leading-tight ${
                        active ? "text-emerald-100" : "text-slate-400"
                      }`}
                    >
                      {isFr ? vm.descFr : vm.descAr}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. Start Navigation CTA */}
          <button
            type="button"
            disabled={!destination}
            onClick={handleStartNavigation}
            className="w-full py-3 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg transition-colors min-h-[48px]"
          >
            <Navigation className="w-4 h-4" />
            <span>
              {destination
                ? isFr
                  ? "Démarrer la navigation"
                  : "ابدأ الملاحة الآن"
                : isFr
                  ? "Choisissez d'abord une destination"
                  : "اختر وجهتك أولاً لبدء الملاحة"}
            </span>
          </button>

          {/* 6. External Free Sync Links */}
          <div className="space-y-1.5 pb-1">
            <p className="text-[10px] text-slate-400 text-center">
              {isFr
                ? "Ou ouvrir directement dans une application externe (gratuit)"
                : "أو فتح المسار مباشرة في تطبيق ملاحة خارجي (مجاني)"}
            </p>
            {renderSyncLinks()}
          </div>
        </div>
      </div>
    );
  }

  // =========================
  // PHASE 2: ACTIVE GUIDANCE
  // =========================
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isFr ? "Navigation active" : "الملاحة النشطة"}
      className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col overflow-hidden"
    >
      {/* Slim Top Active HUD */}
      <div className="shrink-0 px-2.5 py-2 bg-slate-950 border-b border-white/10 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setNavPhase("plan")}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-[11px] font-bold text-white shrink-0 min-h-[34px]"
        >
          <ArrowLeft className={`w-3.5 h-3.5 ${isFr ? "" : "rotate-180"}`} />
          <span>{isFr ? "Modifier" : "تغيير"}</span>
        </button>

        {/* Live Switch: Map / Camera / Both */}
        <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-900 border border-white/15 gap-0.5">
          {viewModes.map((vm) => {
            const Icon = vm.icon;
            const active = viewMode === vm.id;
            return (
              <button
                key={vm.id}
                type="button"
                onClick={() => setViewMode(vm.id)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold min-h-[30px] ${
                  active
                    ? "bg-sky-600 text-white"
                    : "text-slate-300 hover:bg-white/10"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden xs:inline sm:inline">
                  {isFr ? vm.labelFr : vm.labelAr}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setVoiceEnabled((v) => !v)}
            aria-label={isFr ? "Voix de guidage" : "الصوت"}
            className={`min-h-[34px] min-w-[34px] rounded-full border flex items-center justify-center ${
              voiceEnabled
                ? "bg-emerald-600/80 border-emerald-300 text-white"
                : "bg-slate-800 border-white/20 text-slate-300"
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
            className="min-h-[34px] min-w-[34px] rounded-full bg-slate-800 hover:bg-slate-700 border border-white/20 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Next-Turn Maneuver Banner */}
      <div className="shrink-0 px-3 py-2 bg-sky-900 border-b border-sky-400/35 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Compass className="w-5 h-5 text-sky-300 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-white truncate">
              {nextStep
                ? nextStep.instruction
                : destination
                  ? isFr
                    ? `Vers ${destination.name}`
                    : `باتجاه ${destination.name}`
                  : isFr
                    ? "Navigation en cours"
                    : "الملاحة جارية"}
            </p>
            <p className="text-[10px] text-sky-200 font-mono truncate" dir="ltr">
              {gpsFix
                ? `${gpsFix.speedKmh !== null ? `${Math.round(gpsFix.speedKmh)} km/h` : "0 km/h"}${
                    headingToCardinal(gpsFix.headingDeg, lang)
                      ? ` · ${headingToCardinal(gpsFix.headingDeg, lang)}`
                      : ""
                  }`
                : isFr
                  ? "GPS en attente"
                  : "بانتظار GPS"}
            </p>
          </div>
        </div>
        {nextStep && (
          <span className="text-sm font-mono font-black text-amber-300 shrink-0">
            {formatDistance(nextStep.distanceToStep, lang)}
          </span>
        )}
      </div>

      {/* Main Viewport: Map / Camera / Split 50-50 */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {(viewMode === "camera" || viewMode === "both") && renderCameraPane()}

        {(viewMode === "map" || viewMode === "both") && (
          <div
            className={`relative flex-1 min-h-0 ${
              viewMode === "both" ? "border-t border-white/25" : ""
            }`}
          >
            <LiveOsmMap
              lang={lang}
              origin={effectiveOrigin}
              destination={destination}
              gpsFix={gpsFix}
              routeCoordinates={route?.coordinates}
              recenterSignal={recenterSignal}
            />
          </div>
        )}
      </div>

      {/* Dedicated Bottom Control Dock BELOW Viewport */}
      <div className="shrink-0 bg-slate-950 border-t border-white/15 px-3 pt-2 pb-safe space-y-2 z-20">
        {/* Camera AI Guidance Output (only when camera active) */}
        {viewMode !== "map" && (guidanceText || visualHint) && (
          <div className="rounded-xl bg-emerald-950/70 border border-emerald-500/35 px-2.5 py-1.5 space-y-0.5">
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

        {/* ETA + Remaining Distance Row */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <span className="font-bold text-white truncate block">
              {destination?.name || (isFr ? "En route" : "على الطريق")}
            </span>
          </div>
          {routeLoading ? (
            <span className="text-[11px] text-sky-300 inline-flex items-center gap-1 shrink-0">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>{isFr ? "Recalcul..." : "إعادة حساب..."}</span>
            </span>
          ) : route && remainingDistanceMeters !== null ? (
            <span className="font-mono font-bold text-emerald-300 shrink-0">
              {formatDuration(route.durationSeconds, lang)} ·{" "}
              {formatDistance(remainingDistanceMeters, lang)}
            </span>
          ) : null}
        </div>

        {/* Camera AI Action Row (when Camera or Both) */}
        {viewMode !== "map" && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={guiding}
              onClick={() => void runCameraGuidance()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-bold text-white min-h-[38px]"
            >
              {guiding ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Eye className="w-4 h-4 shrink-0" />
              )}
              <span>
                {isFr ? "Guider par caméra" : "وجّهني الآن بالكاميرا"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setAutoGuide((prev) => !prev)}
              className={`px-3 py-2 rounded-xl border text-[11px] font-bold min-h-[38px] whitespace-nowrap ${
                autoGuide
                  ? "bg-amber-400 text-slate-950 border-amber-300"
                  : "bg-slate-900 text-slate-200 border-white/15 hover:bg-slate-800"
              }`}
            >
              {autoGuide
                ? isFr
                  ? "Auto: ON"
                  : "تلقائي: ON"
                : isFr
                  ? "Auto"
                  : "تلقائي"}
            </button>
          </div>
        )}

        {/* Sync External Navigation Apps */}
        <div className="pb-1">{renderSyncLinks()}</div>
      </div>
    </div>
  );
}
