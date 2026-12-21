# Voice dictation keeps earlier text and connects faster

## Before
- xAI STT sends each ~3 s chunk of a long utterance as a `transcript-partial` with only that chunk's text. `useGatewayDictation` set `pending = text`, so earlier chunks vanished until the speaker paused. Stopping mid-sentence lost them for good.
- Finals were joined with no space ("back.Then").
- Interim results were off (xAI default), so text arrived in ~3 s steps.
- Start ran mint, mic, worklet and SDK import partly in sequence; the mint ran its ZDR probe before minting.

## After
- `@eva/shared/dictationTranscript` folds parts into text: a partial that does not continue the live text locks it as a chunk; an utterance final replaces the chunks; parts join with one space. Fixture test fails on the old logic (5 of 5).
- `providerOptions.xai.streaming.interimResults = true` (~500 ms partials).
- Mint, mic, worklet and SDK import start together; hover or focus on the mic warms the SDK and a token (used once, within 60 s). The mint runs the probe and `getToken` in parallel and caches a passing probe for 10 min.
- `localStorage["eva:dictation-debug"] = "1"` logs setup timings and raw stream parts.

## Decisions
- Kept `xai/grok-stt`. `mistral/voxtral-small-transcribe-3` has ZDR but is batch only on AI Gateway (no `websocket-transcription` tag, checked 15 Dec 2026).

## Follow-ups
- Capture a live grok-stt fixture with the debug flag; the sandbox has no AI Gateway key.
- A graceful stop (send audio-done, wait for the final) would let the model finish the last words.
