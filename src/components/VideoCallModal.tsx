import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Bot,
  Camera,
  CheckCircle2,
  Eye,
  Keyboard,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  ScanFace,
  Send,
  Sparkles,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  fetchAmigoTtsAudio,
  sendVideoCallTurn,
} from "../services/amigoAgent";
import type {
  AgreementRule,
  AppLang,
  BrainPreference,
  VideoCallSummaryPayload,
  VideoFocusMode,
} from "../types";
import { pickSupportedAudioMimeType } from "../utils/chatAttachments";

interface VideoCallModalProps {
  open: boolean;
  lang: AppLang;
  userName?: string;
  contextSummary?: string;
  agreementRules: AgreementRule[];
  brainPreference?: BrainPreference;
  onClose: (summary?: VideoCallSummaryPayload) => void;
}

interface CallDialogueEntry {
  id: string;
  role: "user" | "ai";
  text: string;
}

export type VideoCommChannel = "voice" | "text";

function formatCallTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function float32ToPcm16Base64(input: Float32Array): string {
  const pcm = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(pcm.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm16ToAudioBuffer(
  ctx: AudioContext,
  base64: string
): AudioBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const buffer = ctx.createBuffer(1, sampleCount, 24000);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    channel[i] = view.getInt16(i * 2, true) / 32768;
  }
  return buffer;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("read_error"));
    reader.readAsDataURL(blob);
  });
}

export function VideoCallModal({
  open,
  lang,
  userName,
  contextSummary,
  agreementRules,
  brainPreference,
  onClose,
}: VideoCallModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const scheduledSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const nextPlayTimeRef = useRef<number>(0);

  const frameTimerRef = useRef<number | null>(null);
  const callTimerRef = useRef<number | null>(null);
  const handshakeTimerRef = useRef<number | null>(null);
  const wavAudioRef = useRef<HTMLAudioElement | null>(null);
  const turnRecorderRef = useRef<MediaRecorder | null>(null);
  const turnChunksRef = useRef<Blob[]>([]);

  const mountedRef = useRef(false);
  const micMutedRef = useRef(false);
  const speakerMutedRef = useRef(false);
  const cameraOnRef = useRef(true);
  const transportModeRef = useRef<"connecting" | "live" | "turn">("connecting");
  const commChannelRef = useRef<VideoCommChannel>("voice");
  const mobileTextInputRef = useRef<HTMLInputElement | null>(null);

  const [callPhase, setCallPhase] = useState<"choose" | "active">("choose");
  const [commChannel, setCommChannel] = useState<VideoCommChannel>("voice");
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(true);
  const [focusMode, setFocusMode] = useState<VideoFocusMode>("auto");
  const [transportMode, setTransportMode] = useState<"connecting" | "live" | "turn">(
    "connecting"
  );
  const [callSeconds, setCallSeconds] = useState(0);
  const [cameraReady, setCameraReady] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [turnBusy, setTurnBusy] = useState(false);
  const [isHoldingVoiceTurn, setIsHoldingVoiceTurn] = useState(false);

  const [liveUserSubtitle, setLiveUserSubtitle] = useState("");
  const [liveAiSubtitle, setLiveAiSubtitle] = useState("");
  const [visualObservation, setVisualObservation] = useState("");
  const [bestChoiceTitle, setBestChoiceTitle] = useState("");
  const [recommendations, setRecommendations] = useState<string[]>([]);
  const [dialogue, setDialogue] = useState<CallDialogueEntry[]>([]);
  const [textDraft, setTextDraft] = useState("");

  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);

  useEffect(() => {
    speakerMutedRef.current = speakerMuted;
    if (speakerMuted && wavAudioRef.current) {
      wavAudioRef.current.pause();
    }
  }, [speakerMuted]);

  useEffect(() => {
    cameraOnRef.current = cameraOn;
    const stream = streamRef.current;
    if (stream) {
      stream.getVideoTracks().forEach((t) => {
        t.enabled = cameraOn;
      });
    }
  }, [cameraOn]);

  useEffect(() => {
    transportModeRef.current = transportMode;
  }, [transportMode]);

  useEffect(() => {
    commChannelRef.current = commChannel;
  }, [commChannel]);

  const stopAiAudioOutput = useCallback(() => {
    scheduledSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // ignore
      }
    });
    scheduledSourcesRef.current = [];
    nextPlayTimeRef.current = 0;

    if (wavAudioRef.current) {
      try {
        wavAudioRef.current.pause();
        wavAudioRef.current.src = "";
      } catch {
        // ignore
      }
      wavAudioRef.current = null;
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setAiSpeaking(false);
  }, []);

  const captureCurrentFrameBase64 = useCallback((): string | null => {
    const video = videoRef.current;
    if (!video || !cameraOnRef.current || video.readyState < 2) {
      return null;
    }
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 480;
    if (vw === 0 || vh === 0) return null;

    const targetWidth = Math.min(640, vw);
    const targetHeight = Math.round((vh / vw) * targetWidth);

    const canvas = canvasRef.current ?? document.createElement("canvas");
    canvasRef.current = canvas;
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
    const comma = dataUrl.indexOf(",");
    return comma >= 0 ? dataUrl.slice(comma + 1) : null;
  }, []);

  const speakWithTtsFallback = useCallback(
    async (text: string) => {
      const isTextOnly = (): boolean => commChannelRef.current === "text";
      if (
        !text.trim() ||
        speakerMutedRef.current ||
        isTextOnly() ||
        !mountedRef.current
      ) {
        return;
      }
      stopAiAudioOutput();
      setAiSpeaking(true);

      const audioBase64 = await fetchAmigoTtsAudio(text, lang);
      if (!mountedRef.current || speakerMutedRef.current || isTextOnly()) {
        setAiSpeaking(false);
        return;
      }

      if (audioBase64) {
        try {
          const audio = new Audio(`data:audio/wav;base64,${audioBase64}`);
          wavAudioRef.current = audio;
          audio.onended = () => {
            if (mountedRef.current) setAiSpeaking(false);
          };
          audio.onerror = () => {
            if (mountedRef.current) setAiSpeaking(false);
          };
          await audio.play();
          return;
        } catch {
          // Fall back to speechSynthesis
        }
      }

      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          const utter = new SpeechSynthesisUtterance(text);
          utter.lang = lang === "fr" ? "fr-FR" : "ar-SA";
          utter.rate = 1.02;
          utter.onend = () => {
            if (mountedRef.current) setAiSpeaking(false);
          };
          utter.onerror = () => {
            if (mountedRef.current) setAiSpeaking(false);
          };
          window.speechSynthesis.speak(utter);
          return;
        } catch {
          // ignore
        }
      }
      setAiSpeaking(false);
    },
    [lang, stopAiAudioOutput]
  );

  const runHttpVideoTurn = useCallback(
    async (opts: {
      transcript?: string;
      audioBase64?: string;
      audioMimeType?: string;
      overrideFocus?: VideoFocusMode;
      speakReply?: boolean;
    }) => {
      if (!mountedRef.current) return;
      setTurnBusy(true);
      const frameBase64 = captureCurrentFrameBase64() ?? undefined;
      const effectiveFocus = opts.overrideFocus ?? focusMode;

      const result = await sendVideoCallTurn({
        lang,
        focusMode: effectiveFocus,
        frameBase64,
        frameMimeType: "image/jpeg",
        transcript: opts.transcript,
        audioBase64: opts.audioBase64,
        audioMimeType: opts.audioMimeType,
        userName,
        contextSummary,
        agreementRules,
        brainPreference,
        history: dialogue.slice(-6).map((d) => ({ role: d.role, text: d.text })),
      });

      if (!mountedRef.current) return;
      setTurnBusy(false);

      const userSpoken = (opts.transcript || result.userTranscript || "").trim();
      if (userSpoken) {
        setLiveUserSubtitle(userSpoken);
      }
      if (result.visualObservation) {
        setVisualObservation(result.visualObservation);
      }
      if (result.bestChoiceTitle) {
        setBestChoiceTitle(result.bestChoiceTitle);
      }
      if (result.recommendations.length > 0) {
        setRecommendations(result.recommendations);
      }
      if (result.reply) {
        setLiveAiSubtitle(result.reply);
        setDialogue((prev) => [
          ...prev.slice(-14),
          ...(userSpoken
            ? [{ id: `u-${Date.now()}`, role: "user" as const, text: userSpoken }]
            : []),
          { id: `a-${Date.now() + 1}`, role: "ai" as const, text: result.reply },
        ]);
        if (opts.speakReply !== false && commChannelRef.current === "voice") {
          void speakWithTtsFallback(result.reply);
        }
      }
    },
    [
      agreementRules,
      brainPreference,
      captureCurrentFrameBase64,
      contextSummary,
      dialogue,
      focusMode,
      lang,
      speakWithTtsFallback,
      userName,
    ]
  );

  const scheduleLivePcmPlayback = useCallback((base64Audio: string) => {
    if (speakerMutedRef.current || commChannelRef.current === "text") return;
    let ctx = outputAudioCtxRef.current;
    if (!ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      ctx = new AudioCtx({ sampleRate: 24000 });
      outputAudioCtxRef.current = ctx;
    }
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    try {
      const buffer = base64Pcm16ToAudioBuffer(ctx, base64Audio);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);

      const now = ctx.currentTime;
      const startAt = Math.max(now + 0.02, nextPlayTimeRef.current);
      nextPlayTimeRef.current = startAt + buffer.duration;
      scheduledSourcesRef.current.push(source);
      setAiSpeaking(true);

      source.onended = () => {
        scheduledSourcesRef.current = scheduledSourcesRef.current.filter(
          (s) => s !== source
        );
        if (scheduledSourcesRef.current.length === 0 && mountedRef.current) {
          setAiSpeaking(false);
        }
      };

      source.start(startAt);
    } catch {
      // ignore malformed chunk
    }
  }, []);

  const teardownVoiceConnectionOnly = useCallback(() => {
    if (handshakeTimerRef.current !== null) {
      window.clearTimeout(handshakeTimerRef.current);
      handshakeTimerRef.current = null;
    }
    if (frameTimerRef.current !== null) {
      window.clearInterval(frameTimerRef.current);
      frameTimerRef.current = null;
    }
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "stop" }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceNodeRef.current = null;
    }
    if (inputAudioCtxRef.current) {
      void inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }
    stopAiAudioOutput();
  }, [stopAiAudioOutput]);

  const teardownAllResources = useCallback(() => {
    if (callTimerRef.current !== null) {
      window.clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }
    if (
      turnRecorderRef.current &&
      turnRecorderRef.current.state !== "inactive"
    ) {
      try {
        turnRecorderRef.current.stop();
      } catch {
        // ignore
      }
      turnRecorderRef.current = null;
    }

    teardownVoiceConnectionOnly();

    if (outputAudioCtxRef.current) {
      void outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, [teardownVoiceConnectionOnly]);

  const attachAudioProcessorForLive = useCallback((stream: MediaStream) => {
    if (processorRef.current || inputAudioCtxRef.current) return;
    if (stream.getAudioTracks().length === 0) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const inputCtx = new AudioCtx({ sampleRate: 16000 });
      inputAudioCtxRef.current = inputCtx;
      if (inputCtx.state === "suspended") {
        void inputCtx.resume().catch(() => {});
      }
      const src = inputCtx.createMediaStreamSource(stream);
      sourceNodeRef.current = src;
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      const silentGain = inputCtx.createGain();
      silentGain.gain.value = 0;

      src.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(inputCtx.destination);

      processor.onaudioprocess = (ev) => {
        if (micMutedRef.current || commChannelRef.current === "text") return;
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        if (transportModeRef.current !== "live") return;
        const channelData = ev.inputBuffer.getChannelData(0);
        const base64 = float32ToPcm16Base64(channelData);
        ws.send(JSON.stringify({ type: "audio", data: base64 }));
      };
    } catch {
      // ignore
    }
  }, []);

  const acquireCameraStream = useCallback(
    async (
      targetFacing: "user" | "environment",
      withAudio: boolean
    ): Promise<MediaStream | null> => {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setMediaError(
          lang === "fr"
            ? "La caméra n'est pas prise en charge par ce navigateur."
            : "الكاميرا غير مدعومة في هذا المتصفح."
        );
        return null;
      }

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 720 },
            height: { ideal: 1280 },
          },
          audio: withAudio
            ? {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              }
            : false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraReady(true);
        setMediaError(null);
        return stream;
      } catch {
        if (withAudio) {
          // Retry video-only if mic denied
          try {
            const videoOnly = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: { ideal: targetFacing } },
              audio: false,
            });
            streamRef.current = videoOnly;
            if (videoRef.current) {
              videoRef.current.srcObject = videoOnly;
              await videoRef.current.play().catch(() => {});
            }
            setCameraReady(true);
            setMicMuted(true);
            setMediaError(null);
            return videoOnly;
          } catch {
            // fall through to error
          }
        }
        setCameraReady(false);
        setMediaError(
          lang === "fr"
            ? "Impossible d'accéder à la caméra. Autorisez l'accès dans les paramètres du navigateur."
            : "تعذّر فتح الكاميرا. يرجى السماح بصلاحية الكاميرا من إعدادات المتصفح."
        );
        return null;
      }
    },
    [lang]
  );

  const connectVoiceSession = useCallback(
    (stream: MediaStream) => {
      teardownVoiceConnectionOnly();
      setTransportMode("connecting");
      transportModeRef.current = "connecting";

      let outTurnBuffer = "";
      let inTurnBuffer = "";

      const switchToTurnMode = () => {
        if (!mountedRef.current || transportModeRef.current === "turn") return;
        setTransportMode("turn");
        transportModeRef.current = "turn";
        if (wsRef.current) {
          try {
            wsRef.current.close();
          } catch {
            // ignore
          }
          wsRef.current = null;
        }
        window.setTimeout(() => {
          if (mountedRef.current) {
            void runHttpVideoTurn({
              transcript:
                lang === "fr"
                  ? "L'appel vidéo vocal vient de démarrer. Accueille le client, dis-lui ce que tu vois à la caméra et comment tu peux l'aider."
                  : "بدأ الاتصال المرئي بالصوت الآن. رحّب بالزبون وأخبره بما تراه في الكاميرا وكيف ستساعده.",
              speakReply: commChannelRef.current === "voice",
            });
          }
        }, 650);
      };

      frameTimerRef.current = window.setInterval(() => {
        if (
          transportModeRef.current !== "live" ||
          commChannelRef.current === "text"
        ) {
          return;
        }
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        const b64 = captureCurrentFrameBase64();
        if (b64) {
          ws.send(JSON.stringify({ type: "video", data: b64 }));
        }
      }, 1000);

      const proto = window.location.protocol === "https:" ? "wss" : "ws";
      const wsUrl = `${proto}://${window.location.host}/api/amigo/live-video`;

      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        handshakeTimerRef.current = window.setTimeout(() => {
          if (mountedRef.current && transportModeRef.current === "connecting") {
            switchToTurnMode();
          }
        }, 5000);

        ws.onopen = () => {
          if (!mountedRef.current) return;
          ws.send(
            JSON.stringify({
              type: "start",
              lang,
              focusMode,
              userName,
              contextSummary,
              agreementRules: agreementRules
                .filter((r) => r.enabled)
                .map((r) => ({ title: r.title, rule: r.rule, enabled: r.enabled })),
            })
          );
        };

        ws.onmessage = (event) => {
          if (!mountedRef.current) return;
          let msg: {
            type?: string;
            data?: string;
            text?: string;
          };
          try {
            msg = JSON.parse(event.data as string) as typeof msg;
          } catch {
            return;
          }

          if (msg.type === "ready") {
            if (handshakeTimerRef.current !== null) {
              window.clearTimeout(handshakeTimerRef.current);
              handshakeTimerRef.current = null;
            }
            setTransportMode("live");
            transportModeRef.current = "live";
            attachAudioProcessorForLive(stream);
            const initialFrame = captureCurrentFrameBase64();
            if (initialFrame) {
              ws.send(JSON.stringify({ type: "video", data: initialFrame }));
            }
            return;
          }

          if (msg.type === "audio" && msg.data) {
            scheduleLivePcmPlayback(msg.data);
            return;
          }

          if (msg.type === "interrupted") {
            stopAiAudioOutput();
            outTurnBuffer = "";
            return;
          }

          if (msg.type === "inputTranscript" && msg.text) {
            inTurnBuffer = `${inTurnBuffer} ${msg.text}`.trim();
            setLiveUserSubtitle(inTurnBuffer);
            return;
          }

          if (msg.type === "outputTranscript" && msg.text) {
            outTurnBuffer = `${outTurnBuffer}${msg.text}`;
            setLiveAiSubtitle(outTurnBuffer.trim());
            return;
          }

          if (msg.type === "turnComplete") {
            const finalUser = inTurnBuffer.trim();
            const finalAi = outTurnBuffer.trim();
            inTurnBuffer = "";
            outTurnBuffer = "";
            if (finalUser || finalAi) {
              setDialogue((prev) => [
                ...prev.slice(-14),
                ...(finalUser
                  ? [{ id: `lu-${Date.now()}`, role: "user" as const, text: finalUser }]
                  : []),
                ...(finalAi
                  ? [{ id: `la-${Date.now() + 1}`, role: "ai" as const, text: finalAi }]
                  : []),
              ]);
            }
            return;
          }

          if (msg.type === "error" || msg.type === "session_closed") {
            if (transportModeRef.current === "connecting") {
              switchToTurnMode();
            }
          }
        };

        ws.onerror = () => {
          if (mountedRef.current && transportModeRef.current === "connecting") {
            switchToTurnMode();
          }
        };

        ws.onclose = () => {
          if (mountedRef.current && transportModeRef.current === "connecting") {
            switchToTurnMode();
          }
        };
      } catch {
        switchToTurnMode();
      }
    },
    [
      agreementRules,
      attachAudioProcessorForLive,
      captureCurrentFrameBase64,
      contextSummary,
      focusMode,
      lang,
      runHttpVideoTurn,
      scheduleLivePcmPlayback,
      stopAiAudioOutput,
      teardownVoiceConnectionOnly,
      userName,
    ]
  );

  // Reset state cleanly whenever modal opens/closes
  useEffect(() => {
    if (!open) return;

    mountedRef.current = true;
    setCallPhase("choose");
    setCommChannel("voice");
    commChannelRef.current = "voice";
    setCallSeconds(0);
    setDialogue([]);
    setLiveAiSubtitle("");
    setLiveUserSubtitle("");
    setVisualObservation("");
    setBestChoiceTitle("");
    setRecommendations([]);
    setMediaError(null);
    setCameraReady(false);
    setCameraOn(true);
    setMicMuted(false);
    setSpeakerMuted(false);
    setTransportMode("connecting");
    setTextDraft("");

    return () => {
      mountedRef.current = false;
      teardownAllResources();
    };
  }, [open, teardownAllResources]);

  const startCallWithChannel = async (chosenChannel: VideoCommChannel) => {
    setCommChannel(chosenChannel);
    commChannelRef.current = chosenChannel;
    setCallPhase("active");
    setCallSeconds(0);

    if (callTimerRef.current !== null) {
      window.clearInterval(callTimerRef.current);
    }
    callTimerRef.current = window.setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);

    const isVoice = chosenChannel === "voice";
    setMicMuted(!isVoice);
    setSpeakerMuted(!isVoice);

    const stream = await acquireCameraStream(facingMode, isVoice);
    if (!mountedRef.current || !stream) return;

    if (isVoice) {
      connectVoiceSession(stream);
    } else {
      setTransportMode("turn");
      transportModeRef.current = "turn";
      window.setTimeout(() => {
        if (!mountedRef.current) return;
        mobileTextInputRef.current?.focus();
        void runHttpVideoTurn({
          transcript:
            lang === "fr"
              ? "La session vidéo écrite vient de commencer. Décris brièvement ce que tu vois à la caméra et invite le client à écrire sa question ou ce qu'il veut comparer."
              : "بدأ التواصل المرئي بالكتابة الآن. رحّب بالزبون كتابياً وصِف باختصار ما تراه في الكاميرا واطلب منه كتابة سؤاله أو ما يريد مقارنته لتختار له أحسن حل.",
          speakReply: false,
        });
      }, 650);
    }
  };

  const switchChannelMidCall = async (nextChannel: VideoCommChannel) => {
    if (nextChannel === commChannelRef.current) return;
    setCommChannel(nextChannel);
    commChannelRef.current = nextChannel;

    if (nextChannel === "text") {
      setMicMuted(true);
      setSpeakerMuted(true);
      teardownVoiceConnectionOnly();
      setTransportMode("turn");
      transportModeRef.current = "turn";
      window.setTimeout(() => mobileTextInputRef.current?.focus(), 60);
    } else {
      setMicMuted(false);
      setSpeakerMuted(false);
      const hasAudioTrack =
        streamRef.current && streamRef.current.getAudioTracks().length > 0;
      const stream = hasAudioTrack
        ? streamRef.current!
        : await acquireCameraStream(facingMode, true);
      if (stream && mountedRef.current) {
        connectVoiceSession(stream);
      }
    }
  };

  const handleFlipCamera = async () => {
    const nextFacing = facingMode === "user" ? "environment" : "user";
    setFacingMode(nextFacing);

    const isVoice = commChannelRef.current === "voice";
    if (isVoice) {
      if (processorRef.current) {
        try {
          processorRef.current.disconnect();
        } catch {
          // ignore
        }
        processorRef.current = null;
      }
      if (sourceNodeRef.current) {
        try {
          sourceNodeRef.current.disconnect();
        } catch {
          // ignore
        }
        sourceNodeRef.current = null;
      }
      if (inputAudioCtxRef.current) {
        void inputAudioCtxRef.current.close().catch(() => {});
        inputAudioCtxRef.current = null;
      }
    }

    const nextStream = await acquireCameraStream(nextFacing, isVoice);
    if (
      nextStream &&
      isVoice &&
      transportModeRef.current === "live"
    ) {
      attachAudioProcessorForLive(nextStream);
    }
  };

  const sendLivePromptOrTurn = (
    promptText: string,
    overrideFocus?: VideoFocusMode
  ) => {
    const clean = promptText.trim();
    if (!clean) return;
    setLiveUserSubtitle(clean);

    if (commChannelRef.current === "text") {
      void runHttpVideoTurn({
        transcript: clean,
        overrideFocus,
        speakReply: false,
      });
      return;
    }

    if (
      transportModeRef.current === "live" &&
      wsRef.current &&
      wsRef.current.readyState === WebSocket.OPEN
    ) {
      const frame = captureCurrentFrameBase64();
      if (frame) {
        wsRef.current.send(JSON.stringify({ type: "video", data: frame }));
      }
      wsRef.current.send(JSON.stringify({ type: "text", text: clean }));
      setDialogue((prev) => [
        ...prev.slice(-14),
        { id: `u-${Date.now()}`, role: "user", text: clean },
      ]);
    } else {
      void runHttpVideoTurn({
        transcript: clean,
        overrideFocus,
        speakReply: true,
      });
    }
  };

  const handleFocusModeChange = (nextFocus: VideoFocusMode) => {
    setFocusMode(nextFocus);
    const prompt =
      nextFocus === "face"
        ? lang === "fr"
          ? "Regarde mon visage et mes expressions à la caméra maintenant et dis-moi ce que tu observes."
          : "انظر الآن إلى وجهي وتعابيري في الكاميرا وتعرّف عليّ وأخبرني بما تلاحظه."
        : nextFocus === "decision"
          ? lang === "fr"
            ? "Observe ce que je te montre à la caméra et aide-moi à choisir la meilleure solution."
            : "افحص ما أعرضه لك أمام الكاميرا الآن وساعدني في اختيار أحسن حل."
          : lang === "fr"
            ? "Continue en mode appel vidéo complet : observe la caméra et conseille-moi."
            : "تابع في الوضع الشامل: راقب الكاميرا وساعدني مباشرة.";
    sendLivePromptOrTurn(prompt, nextFocus);
  };

  const handleInspectNow = () => {
    const prompt =
      focusMode === "face"
        ? lang === "fr"
          ? "Analyse ce que tu vois sur mon visage et réagis naturellement."
          : "تعرّف على وجهي وتفاعلي أمام الكاميرا الآن وأخبرني بملاحظتك."
        : lang === "fr"
          ? "Regarde attentivement ce qui est devant la caméra et recommande la meilleure solution."
          : "انظر بدقة لما تراه الكاميرا الآن واقترح لي أحسن حل عملي.";
    sendLivePromptOrTurn(prompt);
  };

  const startVoiceTurnRecording = () => {
    if (turnBusy || isHoldingVoiceTurn || !streamRef.current) return;
    const audioTracks = streamRef.current.getAudioTracks();
    if (audioTracks.length === 0 || typeof MediaRecorder === "undefined") {
      handleInspectNow();
      return;
    }
    try {
      stopAiAudioOutput();
      const audioStream = new MediaStream(audioTracks);
      const mimeType = pickSupportedAudioMimeType();
      const rec = mimeType
        ? new MediaRecorder(audioStream, { mimeType })
        : new MediaRecorder(audioStream);
      turnChunksRef.current = [];
      turnRecorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) turnChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        const chunks = turnChunksRef.current;
        turnChunksRef.current = [];
        setIsHoldingVoiceTurn(false);
        if (chunks.length === 0) return;
        const blob = new Blob(chunks, {
          type: rec.mimeType || mimeType || "audio/webm",
        });
        if (blob.size < 250) return;
        try {
          const audioBase64 = await blobToBase64(blob);
          await runHttpVideoTurn({
            audioBase64,
            audioMimeType: blob.type || "audio/webm",
            speakReply: commChannelRef.current === "voice",
          });
        } catch {
          // ignore
        }
      };
      rec.start(200);
      setIsHoldingVoiceTurn(true);
    } catch {
      handleInspectNow();
    }
  };

  const stopVoiceTurnRecording = () => {
    if (
      turnRecorderRef.current &&
      turnRecorderRef.current.state !== "inactive"
    ) {
      try {
        turnRecorderRef.current.stop();
      } catch {
        setIsHoldingVoiceTurn(false);
      }
    } else {
      setIsHoldingVoiceTurn(false);
    }
  };

  const handleSubmitText = (e: FormEvent) => {
    e.preventDefault();
    const txt = textDraft.trim();
    if (!txt) return;
    setTextDraft("");
    sendLivePromptOrTurn(txt);
  };

  const handleEndCall = () => {
    const summary: VideoCallSummaryPayload | undefined =
      dialogue.length > 0 || visualObservation || bestChoiceTitle
        ? {
            durationSeconds: callSeconds,
            modeUsed:
              commChannelRef.current === "voice" && transportMode === "live"
                ? "live"
                : "turn",
            lastObservation: visualObservation,
            bestChoiceTitle,
            recommendations,
            highlights: dialogue.slice(-6).map((d) => ({
              role: d.role,
              text: d.text,
            })),
          }
        : undefined;

    teardownAllResources();
    onClose(summary);
  };

  if (!open) return null;

  // Step 1: Let the customer explicitly choose Voice or Text before starting the camera call
  if (callPhase === "choose") {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          lang === "fr"
            ? "Choisir le mode de communication vidéo"
            : "اختيار طريقة التواصل المرئي"
        }
        className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md text-white flex items-center justify-center p-4"
      >
        <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-white/15 p-5 sm:p-6 shadow-2xl space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-600/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
                <Video className="w-6 h-6 text-emerald-400" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-white">
                  {lang === "fr"
                    ? "Communication vidéo avec AMIGO1"
                    : "التواصل المرئي مع AMIGO1"}
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  {lang === "fr"
                    ? "Choisissez comment vous souhaitez échanger :"
                    : "اختر طريقة التواصل التي تفضلها أثناء فتح الكاميرا:"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onClose()}
              aria-label={lang === "fr" ? "Fermer" : "إغلاق"}
              className="min-h-[44px] min-w-[44px] rounded-xl text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => void startCallWithChannel("voice")}
              className="w-full p-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/40 text-start flex items-center gap-3.5 transition-colors min-h-[76px]"
            >
              <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <Mic className="w-6 h-6 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm sm:text-base font-bold text-white">
                  {lang === "fr" ? "Par la voix (Appel vidéo)" : "التواصل بالصوت"}
                </div>
                <p className="text-xs text-emerald-50/90 mt-0.5 leading-relaxed">
                  {lang === "fr"
                    ? "Caméra + microphone : parlez directement et AMIGO1 vous répond à voix haute."
                    : "كاميرا + ميكروفون: تتحدث مع AMIGO1 مباشرة ويرد عليك بالصوت فوراً."}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => void startCallWithChannel("text")}
              className="w-full p-4 rounded-2xl bg-blue-700 hover:bg-blue-600 border border-blue-400/40 text-start flex items-center gap-3.5 transition-colors min-h-[76px]"
            >
              <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <Keyboard className="w-6 h-6 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm sm:text-base font-bold text-white">
                  {lang === "fr" ? "Par écrit (Caméra silencieuse)" : "التواصل بالكتابة"}
                </div>
                <p className="text-xs text-blue-50/90 mt-0.5 leading-relaxed">
                  {lang === "fr"
                    ? "Caméra + messages écrits : AMIGO1 voit votre caméra et vous répond par écrit sans audio."
                    : "كاميرا + كتابة صامتة: يرى AMIGO1 كاميرتك وتكتب له ليرد عليك كتابةً دون صوت."}
                </p>
              </div>
            </button>
          </div>

          <p className="text-[11px] text-center text-slate-400">
            {lang === "fr"
              ? "Vous pouvez basculer entre Voix et Écrit à tout moment pendant l'appel."
              : "يمكنك التبديل بين الصوت والكتابة في أي لحظة أثناء الاتصال المرئي."}
          </p>
        </div>
      </div>
    );
  }

  const statusText = mediaError
    ? lang === "fr"
      ? "Caméra bloquée"
      : "تعذّر الوصول للكاميرا"
    : commChannel === "text"
      ? turnBusy
        ? lang === "fr"
          ? "Analyse caméra en cours..."
          : "يفحص الكاميرا الآن..."
        : lang === "fr"
          ? "Vidéo + Écrit silencieux"
          : "تواصل مرئي بالكتابة"
      : transportMode === "connecting"
        ? lang === "fr"
          ? "Connexion audio & vidéo..."
          : "جارٍ بدء الاتصال الصوتي والمرئي..."
        : aiSpeaking
          ? lang === "fr"
            ? "AMIGO1 vous parle..."
            : "AMIGO1 يتحدث إليك الآن..."
          : turnBusy
            ? lang === "fr"
              ? "Analyse caméra en cours..."
              : "يفحص الكاميرا الآن..."
            : transportMode === "live"
              ? lang === "fr"
                ? "En direct · Voix & Caméra"
                : "بث مباشر · صوت وكاميرا"
              : lang === "fr"
                ? "Appel vidéo vocal actif"
                : "اتصال مرئي بالصوت";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === "fr" ? "Appel vidéo AMIGO1" : "اتصال مرئي مع AMIGO1"}
      className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col lg:grid lg:grid-cols-[1fr_360px] overflow-hidden"
    >
      {/* Left / Primary Live Video Viewport */}
      <div className="relative flex-1 min-h-0 bg-slate-950 overflow-hidden flex items-center justify-center">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover transition-opacity duration-200 ${
            facingMode === "user" ? "-scale-x-100" : ""
          } ${cameraOn && cameraReady ? "opacity-100" : "opacity-0"}`}
        />

        {/* Camera off / Permission fallback view */}
        {(!cameraOn || !cameraReady || mediaError) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center bg-slate-900">
            <div className="w-24 h-24 rounded-full bg-emerald-600/20 border border-emerald-400/30 flex items-center justify-center mb-4">
              {mediaError ? (
                <VideoOff className="w-10 h-10 text-rose-400" />
              ) : cameraOn ? (
                <Camera className="w-10 h-10 text-emerald-300" />
              ) : (
                <VideoOff className="w-10 h-10 text-slate-300" />
              )}
            </div>
            <p className="text-base font-semibold text-white mb-2">
              {mediaError
                ? lang === "fr"
                  ? "Autorisation caméra requise"
                  : "يلزم السماح بالكاميرا"
                : !cameraOn
                  ? lang === "fr"
                    ? "Caméra mise en pause"
                    : "الكاميرا متوقفة مؤقتاً"
                  : lang === "fr"
                    ? "Démarrage de la caméra..."
                    : "جارٍ تشغيل الكاميرا..."}
            </p>
            {mediaError && (
              <p className="text-xs text-slate-300 max-w-sm leading-relaxed mb-4">
                {mediaError}
              </p>
            )}
            {mediaError && (
              <button
                type="button"
                onClick={() =>
                  void acquireCameraStream(facingMode, commChannel === "voice")
                }
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold min-h-[44px]"
              >
                {lang === "fr"
                  ? "Réessayer l'accès caméra"
                  : "إعادة محاولة فتح الكاميرا"}
              </button>
            )}
          </div>
        )}

        {/* Top WhatsApp-style Caller Header Scrim */}
        <div className="absolute top-0 inset-x-0 z-20 p-3 sm:p-5 bg-gradient-to-b from-black/85 via-black/45 to-transparent">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                  aiSpeaking
                    ? "bg-emerald-600 border-emerald-300 shadow-lg shadow-emerald-600/40"
                    : commChannel === "text"
                      ? "bg-blue-700 border-blue-400/50"
                      : "bg-slate-800/90 border-white/20"
                }`}
              >
                <Bot className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm sm:text-base font-bold text-white truncate">
                    AMIGO1
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-emerald-300 shrink-0">
                    {formatCallTimer(callSeconds)}
                  </span>
                </div>
                <p className="text-xs text-slate-200 truncate">{statusText}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {commChannel === "voice" && (
                <button
                  type="button"
                  onClick={() => setSpeakerMuted((prev) => !prev)}
                  aria-label={
                    speakerMuted
                      ? lang === "fr"
                        ? "Activer le son"
                        : "تشغيل الصوت"
                      : lang === "fr"
                        ? "Couper le haut-parleur"
                        : "كتم صوت AMIGO1"
                  }
                  className="min-h-[44px] min-w-[44px] rounded-full bg-black/45 hover:bg-black/70 border border-white/20 flex items-center justify-center backdrop-blur-sm"
                >
                  {speakerMuted ? (
                    <VolumeX className="w-5 h-5 text-rose-300" />
                  ) : (
                    <Volume2 className="w-5 h-5 text-white" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={handleEndCall}
                aria-label={lang === "fr" ? "Fermer" : "إغلاق"}
                className="min-h-[44px] min-w-[44px] rounded-full bg-black/45 hover:bg-black/70 border border-white/20 flex items-center justify-center backdrop-blur-sm"
              >
                <X className="w-5 h-5 text-white" />
              </button>
            </div>
          </div>

          {/* Customer Channel Switcher (Voice vs Text) + Visual Focus Mode */}
          <div className="mt-3 space-y-2">
            <div className="inline-flex items-center p-1 rounded-2xl bg-black/55 backdrop-blur-md border border-white/20 gap-1">
              <button
                type="button"
                onClick={() => void switchChannelMidCall("voice")}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap min-h-[38px] transition-colors ${
                  commChannel === "voice"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-200 hover:bg-white/10"
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
                <span>{lang === "fr" ? "Par la voix" : "بالصوت"}</span>
              </button>
              <button
                type="button"
                onClick={() => void switchChannelMidCall("text")}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap min-h-[38px] transition-colors ${
                  commChannel === "text"
                    ? "bg-blue-600 text-white shadow-sm"
                    : "text-slate-200 hover:bg-white/10"
                }`}
              >
                <Keyboard className="w-3.5 h-3.5" />
                <span>{lang === "fr" ? "Par écrit" : "بالكتابة"}</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              <button
                type="button"
                onClick={() => handleFocusModeChange("auto")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap min-h-[36px] border transition-colors shrink-0 ${
                  focusMode === "auto"
                    ? "bg-emerald-600 border-emerald-400 text-white"
                    : "bg-black/45 border-white/20 text-slate-100 hover:bg-black/65"
                }`}
              >
                <Video className="w-3.5 h-3.5" />
                <span>{lang === "fr" ? "Appel complet" : "اتصال شامل"}</span>
              </button>
              <button
                type="button"
                onClick={() => handleFocusModeChange("face")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap min-h-[36px] border transition-colors shrink-0 ${
                  focusMode === "face"
                    ? "bg-emerald-600 border-emerald-400 text-white"
                    : "bg-black/45 border-white/20 text-slate-100 hover:bg-black/65"
                }`}
              >
                <ScanFace className="w-3.5 h-3.5" />
                <span>
                  {lang === "fr" ? "Reconnaître mon visage" : "التعرّف على الوجه"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleFocusModeChange("decision")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap min-h-[36px] border transition-colors shrink-0 ${
                  focusMode === "decision"
                    ? "bg-emerald-600 border-emerald-400 text-white"
                    : "bg-black/45 border-white/20 text-slate-100 hover:bg-black/65"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {lang === "fr" ? "Meilleure solution" : "اختيار أحسن حل"}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Floating AMIGO1 Visual Picture-in-Picture Responder Card */}
        <div className="hidden sm:flex absolute top-40 end-4 z-10 w-36 rounded-2xl bg-slate-900/80 backdrop-blur-md border border-white/15 p-3 flex-col items-center text-center gap-1.5 shadow-xl">
          <div
            className={`w-12 h-12 rounded-full flex items-center justify-center transition-transform ${
              aiSpeaking
                ? "bg-emerald-600 scale-105"
                : turnBusy
                  ? "bg-blue-600"
                  : "bg-slate-800"
            }`}
          >
            {turnBusy ? (
              <Loader2 className="w-5 h-5 animate-spin text-white" />
            ) : (
              <Bot className="w-6 h-6 text-white" />
            )}
          </div>
          <span className="text-[11px] font-semibold text-white">AMIGO1</span>
          <span className="text-[10px] text-emerald-300 leading-tight">
            {commChannel === "text"
              ? lang === "fr"
                ? "Caméra + Écrit"
                : "كاميرا + كتابة"
              : transportMode === "live"
                ? lang === "fr"
                  ? "Voix & vidéo live"
                  : "صوت وفيديو مباشر"
                : lang === "fr"
                  ? "Voix & caméra"
                  : "صوت وكاميرا"}
          </span>
        </div>

        {/* Bottom Scrim: Live Subtitles / Written Reply + Mobile Typing Box + Call Controls */}
        <div className="absolute bottom-0 inset-x-0 z-20 p-3 sm:p-5 bg-gradient-to-t from-black/95 via-black/75 to-transparent space-y-2.5">
          {(liveAiSubtitle ||
            liveUserSubtitle ||
            visualObservation ||
            bestChoiceTitle ||
            recommendations.length > 0) && (
            <div className="max-w-xl mx-auto rounded-2xl bg-slate-900/85 backdrop-blur-md border border-white/15 px-3.5 py-2.5 space-y-1.5">
              {visualObservation && (
                <p className="text-[11px] text-emerald-300 flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 shrink-0" />
                  <span className="line-clamp-2">{visualObservation}</span>
                </p>
              )}
              {liveUserSubtitle && (
                <p className="text-xs text-slate-300 line-clamp-1">
                  {lang === "fr" ? "Vous : " : "أنت: "}
                  {liveUserSubtitle}
                </p>
              )}
              {liveAiSubtitle && (
                <p className="text-xs sm:text-sm text-white leading-relaxed line-clamp-4">
                  {liveAiSubtitle}
                </p>
              )}
              {bestChoiceTitle && (
                <div className="lg:hidden pt-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{bestChoiceTitle}</span>
                </div>
              )}
              {recommendations.length > 0 && (
                <div className="lg:hidden pt-1 flex flex-wrap gap-1.5">
                  {recommendations.slice(0, 2).map((rec, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        sendLivePromptOrTurn(
                          lang === "fr"
                            ? `Explique cette option : ${rec}`
                            : `اشرح لي هذا الخيار وهل هو الأفضل: ${rec}`
                        )
                      }
                      className="text-start px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] text-slate-100 line-clamp-1"
                    >
                      {rec}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Mobile Typing Box when Customer Chose Text Communication */}
          {commChannel === "text" && (
            <form
              onSubmit={handleSubmitText}
              className="lg:hidden max-w-xl mx-auto flex items-center gap-2"
            >
              <input
                ref={mobileTextInputRef}
                type="text"
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                placeholder={
                  lang === "fr"
                    ? "Écrivez à AMIGO1 en montrant la caméra..."
                    : "اكتب طلبك لـ AMIGO1 أثناء عرض الكاميرا..."
                }
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-900/95 backdrop-blur-md border border-blue-400/40 text-xs sm:text-sm text-white placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px]"
              />
              <button
                type="submit"
                disabled={!textDraft.trim() || turnBusy}
                aria-label={lang === "fr" ? "Envoyer" : "إرسال"}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 flex items-center justify-center text-white shrink-0"
              >
                {turnBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </button>
            </form>
          )}

          {/* Quick action bar: Voice turn (in HTTP Voice fallback) + Inspect Camera Now */}
          <div className="max-w-xl mx-auto flex flex-wrap items-center justify-center gap-2">
            {commChannel === "voice" && transportMode === "turn" && (
              <button
                type="button"
                disabled={turnBusy}
                onClick={
                  isHoldingVoiceTurn
                    ? stopVoiceTurnRecording
                    : startVoiceTurnRecording
                }
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold min-h-[44px] transition-colors ${
                  isHoldingVoiceTurn
                    ? "bg-rose-600 hover:bg-rose-500 text-white"
                    : "bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white"
                }`}
              >
                <Mic className="w-4 h-4 shrink-0" />
                <span>
                  {isHoldingVoiceTurn
                    ? lang === "fr"
                      ? "Arrêter & envoyer"
                      : "إيقاف وإرسال لأميغو"
                    : lang === "fr"
                      ? "Parler à AMIGO1"
                      : "تحدث الآن بالصوت"}
                </span>
              </button>
            )}

            <button
              type="button"
              disabled={turnBusy || !cameraReady}
              onClick={handleInspectNow}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-50 border border-white/20 text-xs font-medium text-white min-h-[44px]"
            >
              {turnBusy ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Eye className="w-4 h-4 shrink-0" />
              )}
              <span>
                {lang === "fr"
                  ? "Analyser ce que je montre"
                  : "انظر وحلّل ما أريك الآن"}
              </span>
            </button>
          </div>

          {/* WhatsApp-Style Main Bottom Control Buttons */}
          <div className="flex items-center justify-center gap-3 sm:gap-5 pt-1 pb-safe">
            <button
              type="button"
              onClick={() => void handleFlipCamera()}
              aria-label={lang === "fr" ? "Changer de caméra" : "تبديل الكاميرا"}
              title={
                lang === "fr"
                  ? "Changer de caméra"
                  : "تبديل الكاميرا (أمامية/خلفية)"
              }
              className="w-12 h-12 sm:w-13 sm:h-13 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center transition-colors backdrop-blur-sm"
            >
              <SwitchCamera className="w-5 h-5 text-white" />
            </button>

            <button
              type="button"
              onClick={() => setCameraOn((prev) => !prev)}
              aria-label={
                cameraOn
                  ? lang === "fr"
                    ? "Couper la caméra"
                    : "إيقاف الكاميرا"
                  : lang === "fr"
                    ? "Allumer la caméra"
                    : "تشغيل الكاميرا"
              }
              className={`w-12 h-12 sm:w-13 sm:h-13 rounded-full border flex items-center justify-center transition-colors backdrop-blur-sm ${
                cameraOn
                  ? "bg-white/15 hover:bg-white/25 border-white/20 text-white"
                  : "bg-white text-slate-900 border-white"
              }`}
            >
              {cameraOn ? (
                <Video className="w-5 h-5" />
              ) : (
                <VideoOff className="w-5 h-5" />
              )}
            </button>

            {commChannel === "voice" && (
              <button
                type="button"
                onClick={() => setMicMuted((prev) => !prev)}
                aria-label={
                  micMuted
                    ? lang === "fr"
                      ? "Activer le micro"
                      : "فتح الميكروفون"
                    : lang === "fr"
                      ? "Couper le micro"
                      : "كتم الميكروفون"
                }
                className={`w-12 h-12 sm:w-13 sm:h-13 rounded-full border flex items-center justify-center transition-colors backdrop-blur-sm ${
                  !micMuted
                    ? "bg-white/15 hover:bg-white/25 border-white/20 text-white"
                    : "bg-white text-slate-900 border-white"
                }`}
              >
                {micMuted ? (
                  <MicOff className="w-5 h-5" />
                ) : (
                  <Mic className="w-5 h-5" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                void switchChannelMidCall(
                  commChannel === "voice" ? "text" : "voice"
                )
              }
              aria-label={
                commChannel === "voice"
                  ? lang === "fr"
                    ? "Passer à l'écrit"
                    : "التحويل إلى الكتابة"
                  : lang === "fr"
                    ? "Passer à la voix"
                    : "التحويل إلى الصوت"
              }
              title={
                commChannel === "voice"
                  ? lang === "fr"
                    ? "Passer à l'écrit"
                    : "التبديل إلى التواصل بالكتابة"
                  : lang === "fr"
                    ? "Passer à la voix"
                    : "التبديل إلى التواصل بالصوت"
              }
              className={`w-12 h-12 sm:w-13 sm:h-13 rounded-full border flex items-center justify-center transition-colors backdrop-blur-sm ${
                commChannel === "text"
                  ? "bg-blue-600 border-blue-400 text-white"
                  : "bg-white/15 hover:bg-white/25 border-white/20 text-white"
              }`}
            >
              {commChannel === "voice" ? (
                <Keyboard className="w-5 h-5" />
              ) : (
                <Mic className="w-5 h-5" />
              )}
            </button>

            <button
              type="button"
              onClick={handleEndCall}
              aria-label={lang === "fr" ? "Raccrocher" : "إنهاء الاتصال"}
              title={lang === "fr" ? "Raccrocher" : "إنهاء الاتصال"}
              className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg shadow-rose-900/50 transition-colors"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
          </div>
        </div>
      </div>

      {/* Desktop Right Consultation Cockpit / Insights & Quick Question Bar */}
      <aside className="hidden lg:flex lg:flex-col bg-slate-900 border-s border-slate-800 h-full overflow-hidden">
        <div className="px-4 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">
              {lang === "fr" ? "Analyse & Choix en direct" : "الملاحظات واختيار الحل"}
            </h3>
            <p className="text-xs text-slate-400">
              {commChannel === "text"
                ? lang === "fr"
                  ? "Mode Vidéo + Écrit silencieux"
                  : "تواصل مرئي بالكتابة بدون صوت"
                : transportMode === "live"
                  ? lang === "fr"
                    ? "Mode Voix & Vidéo Live"
                    : "اتصال مرئي مباشر بالصوت"
                  : lang === "fr"
                    ? "Mode Voix & Caméra"
                    : "رؤية بالكاميرا ورد صوتي"}
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {visualObservation && (
            <div className="rounded-xl bg-emerald-950/50 border border-emerald-700/40 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <Eye className="w-4 h-4 shrink-0" />
                <span>
                  {lang === "fr" ? "Ce que voit AMIGO1" : "ما يراه AMIGO1 الآن"}
                </span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">
                {visualObservation}
              </p>
            </div>
          )}

          {(bestChoiceTitle || recommendations.length > 0) && (
            <div className="rounded-xl bg-slate-800/80 border border-slate-700 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {bestChoiceTitle ||
                    (lang === "fr" ? "Meilleures options" : "أحسن الحلول المقترحة")}
                </span>
              </div>
              {recommendations.length > 0 && (
                <div className="space-y-1.5">
                  {recommendations.map((rec, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        sendLivePromptOrTurn(
                          lang === "fr"
                            ? `Explique davantage cette option : ${rec}`
                            : `اشرح لي أكثر هذا الخيار وهل هو الأنسب لي: ${rec}`
                        )
                      }
                      className="w-full text-start px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-950 border border-slate-700 text-xs text-slate-100 leading-relaxed transition-colors min-h-[40px]"
                    >
                      {rec}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-2">
            <p className="text-[11px] font-medium text-slate-400">
              {lang === "fr" ? "Échange pendant l'appel" : "حوار المكالمة"}
            </p>
            {dialogue.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">
                {commChannel === "text"
                  ? lang === "fr"
                    ? "Écrivez votre message ci-dessous pendant que la caméra est ouverte."
                    : "اكتب رسالتك بالأسفل أثناء فتح الكاميرا وسيرد عليك AMIGO1 كتابياً."
                  : lang === "fr"
                    ? "Parlez à voix haute ou montrez un produit à la caméra. AMIGO1 observe et vous répond directement."
                    : "تحدث مع AMIGO1 أو وجّه الكاميرا نحو وجهك أو نحو ما تريد شراءه أو حله وسيرد عليك مباشرة."}
              </p>
            ) : (
              dialogue.map((entry) => (
                <div
                  key={entry.id}
                  className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                    entry.role === "user"
                      ? "bg-blue-900/50 text-blue-100 border border-blue-700/40"
                      : "bg-slate-800 text-slate-100 border border-slate-700"
                  }`}
                >
                  <span className="font-semibold block mb-0.5 text-[10px] opacity-75">
                    {entry.role === "user"
                      ? lang === "fr"
                        ? "Vous"
                        : "أنت"
                      : "AMIGO1"}
                  </span>
                  {entry.text}
                </div>
              ))
            )}
          </div>
        </div>

        <form
          onSubmit={handleSubmitText}
          className="p-3 border-t border-slate-800 flex items-center gap-2"
        >
          <input
            type="text"
            value={textDraft}
            onChange={(e) => setTextDraft(e.target.value)}
            placeholder={
              lang === "fr"
                ? "Écrire pendant l'appel..."
                : "اكتب سؤالاً أثناء المكالمة..."
            }
            className="flex-1 px-3 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 min-h-[44px]"
          />
          <button
            type="submit"
            disabled={!textDraft.trim() || turnBusy}
            aria-label={lang === "fr" ? "Envoyer" : "إرسال"}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 flex items-center justify-center text-white shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </aside>
    </div>
  );
}
