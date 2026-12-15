import { useEffect, useRef, useState } from "react";
import { useAction } from "convex/react";
import { api } from "@eva/backend";
import {
  type DictationTranscript,
  EMPTY_DICTATION_TRANSCRIPT,
  applyDictationEvent,
  dictationTranscriptText,
} from "@eva/shared/dictationTranscript";
import { toast } from "@vvedantb/ui";

export type GatewayDictationStatus =
  | "idle"
  | "connecting"
  | "listening"
  | "error";

const TARGET_SAMPLE_RATE = 16_000;

/** A token warmed on hover is used once, and only while it is this fresh. */
const WARM_TOKEN_MAX_AGE_MS = 60_000;

/** Set `localStorage["eva:dictation-debug"] = "1"` to log timings and raw stream parts. */
const DEBUG_STORAGE_KEY = "eva:dictation-debug";

const PCM_WORKLET_SOURCE = `
class PcmProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0] && inputs[0][0];
    if (!input || input.length === 0) return true;
    const ratio = sampleRate / ${TARGET_SAMPLE_RATE};
    const outLen = Math.max(1, Math.floor(input.length / ratio));
    const pcm = new Int16Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const srcIndex = i * ratio;
      const i0 = Math.floor(srcIndex);
      const i1 = Math.min(i0 + 1, input.length - 1);
      const frac = srcIndex - i0;
      const sample = input[i0] * (1 - frac) + input[i1] * frac;
      const clipped = Math.max(-1, Math.min(1, sample));
      pcm[i] = clipped < 0 ? clipped * 0x8000 : clipped * 0x7fff;
    }
    this.port.postMessage(pcm.buffer, [pcm.buffer]);
    return true;
  }
}
registerProcessor("eva-pcm-processor", PcmProcessor);
`;

type MintedToken = { token: string; url: string; modelId: string };

type WarmToken = { promise: Promise<MintedToken>; mintedAt: number };

function stopMediaTracks(mediaStream: MediaStream) {
  for (const track of mediaStream.getTracks()) {
    track.stop();
  }
}

let sdkPromise: ReturnType<typeof importGatewayDictationSdk> | null = null;

function importGatewayDictationSdk() {
  return import(
    /* webpackChunkName: "gateway-dictation" */ "./gatewayDictationSdk"
  );
}

/** Loads the STT SDK chunk once; a failed load is retried on the next call. */
function loadGatewayDictationSdk() {
  if (!sdkPromise) {
    sdkPromise = importGatewayDictationSdk();
    sdkPromise.catch(() => {
      sdkPromise = null;
    });
  }
  return sdkPromise;
}

async function addPcmWorklet(audioContext: AudioContext) {
  await audioContext.resume();
  const workletUrl = URL.createObjectURL(
    new Blob([PCM_WORKLET_SOURCE], { type: "application/javascript" }),
  );
  try {
    await audioContext.audioWorklet.addModule(workletUrl);
  } finally {
    URL.revokeObjectURL(workletUrl);
  }
}

function dictationErrorMessage(
  error: object | string | number | boolean | null,
) {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error.length > 0) return error;
  return "Voice dictation stopped unexpectedly";
}

function createDebugLog() {
  let enabled = false;
  try {
    enabled = window.localStorage.getItem(DEBUG_STORAGE_KEY) === "1";
  } catch {}
  if (!enabled) return null;
  const startedAt = performance.now();
  return (label: string, data?: object | string) => {
    const ms = Math.round(performance.now() - startedAt);
    console.debug(`[dictation] +${ms}ms ${label}`, data ?? "");
  };
}

type DebugLog = ReturnType<typeof createDebugLog>;

type TranscriptHandlers = {
  isCurrent: () => boolean;
  shouldIgnoreErrors: () => boolean;
  onTranscript: (
    update: (state: DictationTranscript) => DictationTranscript,
  ) => void;
  onStreamError: (message: string) => void;
  debug: DebugLog;
};

async function consumeTranscriptionStream(
  fullStream: AsyncIterable<{ type: string }>,
  handlers: TranscriptHandlers,
) {
  for await (const part of fullStream) {
    if (!handlers.isCurrent()) break;
    handlers.debug?.(part.type, part);
    if (part.type === "transcript-delta") {
      if ("delta" in part && typeof part.delta === "string") {
        const delta = part.delta;
        handlers.onTranscript((state) =>
          applyDictationEvent(state, { type: "delta", delta }),
        );
      }
    } else if (part.type === "transcript-partial") {
      if ("text" in part && typeof part.text === "string") {
        const text = part.text;
        handlers.onTranscript((state) =>
          applyDictationEvent(state, { type: "partial", text }),
        );
      }
    } else if (part.type === "transcript-final") {
      if ("text" in part && typeof part.text === "string") {
        const text = part.text;
        handlers.onTranscript((state) =>
          applyDictationEvent(state, { type: "final", text }),
        );
      }
    } else if (part.type === "error") {
      if (handlers.shouldIgnoreErrors()) return;
      let message = "Voice dictation stopped unexpectedly";
      if ("error" in part) {
        const err = part.error;
        if (err instanceof Error || typeof err === "string") {
          message = dictationErrorMessage(err);
        }
      }
      handlers.onStreamError(message);
      return;
    }
  }
}

/**
 * Live speech-to-text through AI Gateway streaming STT. Mints a short-lived
 * token from Convex, captures mic PCM, and pushes transcript updates via
 * `onText` (prefix + dictated text). Call `warm` on hover or focus so the
 * token mint and SDK download are done before the click.
 */
export function useGatewayDictation(onText: (fullText: string) => void) {
  const mintToken = useAction(api.transcription.mintTranscriptionToken);
  const [status, setStatus] = useState<GatewayDictationStatus>("idle");
  const onTextRef = useRef(onText);
  useEffect(() => {
    onTextRef.current = onText;
  });
  const closeSessionRef = useRef<(() => void) | null>(null);
  const generationRef = useRef(0);
  const warmTokenRef = useRef<WarmToken | null>(null);

  const cleanup = () => {
    const close = closeSessionRef.current;
    closeSessionRef.current = null;
    close?.();
  };

  useEffect(() => {
    return () => {
      generationRef.current += 1;
      const close = closeSessionRef.current;
      closeSessionRef.current = null;
      close?.();
    };
  }, []);

  const warm = () => {
    if (closeSessionRef.current) return;
    void loadGatewayDictationSdk().catch(() => {});
    const current = warmTokenRef.current;
    if (current && Date.now() - current.mintedAt < WARM_TOKEN_MAX_AGE_MS) {
      return;
    }
    const warmToken: WarmToken = {
      promise: mintToken({}),
      mintedAt: Date.now(),
    };
    warmToken.promise.catch(() => {
      if (warmTokenRef.current === warmToken) warmTokenRef.current = null;
    });
    warmTokenRef.current = warmToken;
  };

  const takeToken = () => {
    const warmToken = warmTokenRef.current;
    warmTokenRef.current = null;
    if (warmToken && Date.now() - warmToken.mintedAt < WARM_TOKEN_MAX_AGE_MS) {
      return warmToken.promise;
    }
    return mintToken({});
  };

  const stop = () => {
    generationRef.current += 1;
    cleanup();
    setStatus("idle");
  };

  const start = async (prefix: string) => {
    if (closeSessionRef.current) return;

    const generation = generationRef.current + 1;
    generationRef.current = generation;
    setStatus("connecting");
    const debug = createDebugLog();

    const separator = prefix && !prefix.endsWith(" ") ? " " : "";
    const textPrefix = prefix + separator;
    let transcript = EMPTY_DICTATION_TRANSCRIPT;

    // Created before any await so the click still counts as the user gesture.
    const audioContext = new AudioContext();
    const abortController = new AbortController();

    // Every setup step runs at once; the slowest one sets the connect time.
    const micPromise = navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      },
    });
    const timed = <T>(label: string, promise: Promise<T>) => {
      if (!debug) return promise;
      return promise.then((value) => {
        debug(label);
        return value;
      });
    };

    try {
      const [{ token, modelId }, mediaStream, sdk] = await Promise.all([
        timed("token ready", takeToken()),
        timed("mic ready", micPromise),
        timed("sdk ready", loadGatewayDictationSdk()),
        timed("worklet ready", addPcmWorklet(audioContext)),
      ]).catch((error: Error) => {
        void micPromise.then(stopMediaTracks, () => {});
        throw error;
      });
      if (generationRef.current !== generation) {
        stopMediaTracks(mediaStream);
        void audioContext.close();
        return;
      }

      const sourceNode = audioContext.createMediaStreamSource(mediaStream);
      const workletNode = new AudioWorkletNode(
        audioContext,
        "eva-pcm-processor",
      );
      sourceNode.connect(workletNode);
      const mute = audioContext.createGain();
      mute.gain.value = 0;
      workletNode.connect(mute);
      mute.connect(audioContext.destination);

      let streamController: ReadableStreamDefaultController<Uint8Array> | null =
        null;

      const onPcmMessage = (event: MessageEvent<ArrayBuffer>) => {
        if (event.data.byteLength === 0) return;
        if (streamController === null) return;
        streamController.enqueue(new Uint8Array(event.data));
      };

      const audio = new ReadableStream<Uint8Array>({
        start(controller) {
          streamController = controller;
          workletNode.port.addEventListener("message", onPcmMessage);
          workletNode.port.start();
        },
        cancel() {
          workletNode.port.removeEventListener("message", onPcmMessage);
        },
      });

      closeSessionRef.current = () => {
        abortController.abort();
        workletNode.port.removeEventListener("message", onPcmMessage);
        try {
          workletNode.disconnect();
        } catch {}
        try {
          sourceNode.disconnect();
        } catch {}
        stopMediaTracks(mediaStream);
        void audioContext.close();
        if (streamController) {
          try {
            streamController.close();
          } catch {}
          streamController = null;
        }
      };

      const clientGateway = sdk.createGateway({ apiKey: token });
      const result = sdk.experimental_streamTranscribe({
        model: clientGateway.transcription(modelId),
        audio,
        inputAudioFormat: { type: "audio/pcm", rate: TARGET_SAMPLE_RATE },
        // xAI only sends ~3 s chunk finals unless interim results are on.
        providerOptions: { xai: { streaming: { interimResults: true } } },
        includeRawChunks: debug !== null,
        abortSignal: abortController.signal,
      });

      setStatus("listening");
      debug?.("listening");

      void (async () => {
        try {
          await consumeTranscriptionStream(result.fullStream, {
            isCurrent: () => generationRef.current === generation,
            shouldIgnoreErrors: () =>
              abortController.signal.aborted ||
              generationRef.current !== generation,
            onTranscript: (update) => {
              transcript = update(transcript);
              onTextRef.current(
                textPrefix + dictationTranscriptText(transcript),
              );
            },
            onStreamError: (message) => {
              console.error("[useGatewayDictation] stream error:", message);
              toast.error(message);
              cleanup();
              setStatus("error");
            },
            debug,
          });
        } catch (error) {
          if (generationRef.current !== generation) return;
          if (abortController.signal.aborted) {
            cleanup();
            setStatus("idle");
            return;
          }
          console.error("[useGatewayDictation]", error);
          toast.error(
            error instanceof Error
              ? dictationErrorMessage(error)
              : "Voice dictation stopped unexpectedly",
          );
          cleanup();
          setStatus("error");
          return;
        }
        if (generationRef.current === generation) {
          cleanup();
          setStatus("idle");
        }
      })();
    } catch (error) {
      void audioContext.close();
      if (generationRef.current !== generation) return;
      cleanup();
      console.error("[useGatewayDictation]", error);
      toast.error(
        error instanceof Error
          ? dictationErrorMessage(error)
          : "Could not start dictation",
      );
      setStatus("error");
    }
  };

  const toggle = (prefix: string) => {
    if (status === "listening" || status === "connecting") {
      stop();
      return;
    }
    void start(prefix);
  };

  return {
    status,
    isListening: status === "listening" || status === "connecting",
    isConnecting: status === "connecting",
    start,
    stop,
    toggle,
    warm,
  };
}
