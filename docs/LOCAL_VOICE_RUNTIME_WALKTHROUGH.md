# Local voice runtime walkthrough

## Architecture

The Electron renderers capture 16 kHz mono PCM with the existing AudioWorklet. A short, energy-gated wake probe uses local Parakeet when installed and otherwise Moonshine. Once awake, the call and Island use their existing adaptive microphone VAD, retained lead-in audio, configurable endpoints, and bounded command capture. A separate rolling Whisper preview keeps at most one decode outstanding. Only a final transcript enters the voice turn, with the existing speaker-verification check where enabled. The STT reply includes the original recognizer output as `rawText` alongside the legacy normalized `text`.

The backend warms a persistent CPU Whisper.cpp child with the multilingual GGML model. A disconnected request cancels its decode, the next request can restart a failed child, and the child exits with the backend. When local Silero weights are available, the worker uses them to filter Whisper input windows. Speech onset and barge-in still use the renderer's adaptive VAD.

Spoken desktop commands reach the existing backend authorization path. Recognized volume, brightness, media, and exact app commands can use its on-device route. Complex turns continue through Sakhi's existing orchestration and provider selection. The chat and Island stop speech immediately on barge-in, suppress remaining audio from that reply, and can hold one new utterance while the active turn finishes. Explicit cancellation still uses the existing controls. The current screen recorder has no gateway-backed voice operation, so an exact spoken recording request directs the user to the Island's Record Screen control.

Kokoro retains its existing warm model, serialized generation, voice and rate settings, and phrase cache. Chat Speak consumes the PCM stream incrementally, uses the selected output device through the shared audio sink, and keeps the existing pause, seek, and transcript controls. Closing the player aborts synthesis and clears scheduled audio.

The existing integration points are `/api/stt`, `/api/tts`, `/api/tts/stream`, and `/api/speech/preload`; Electron's `sakhi:wake:*`, `sakhi:ai:*`, and `sakhi:tts:*` contracts; and the existing widget state payload. Mobile and dictation retain their existing audio APIs. Voice identity remains in `server/src/trust/voice.ts` and authorization remains in `server/src/gateway/`.

## Files

| Area | Files changed |
| --- | --- |
| Backend voice | `server/src/audio/stt.ts`, `server/src/audio/tts.ts`, `server/src/index.ts`, `server/src/routes/index.ts` |
| Renderer voice | `src/speech.ts`, `src/useWakeWord.ts`, `src/useVoiceCall.ts`, `src/App.tsx`, `src/shared/transcript-player.js` |
| Voice and chat integration | `electron/main.cjs`, `src/widget/wake-word.js`, `src/widget/widget.js`, `src/widget/chat-page.js`, `src/widget/chat-window.js` |
| Centered Ask bar | `src/widget/spotlight-ask.js`, `src/widget/chat-window.css` |
| Added | `server/src/audio/whisperWorker.ts`, `src/voice/transcriptPreview.ts`, `scripts/test-chat-voice-playback.mjs`, this walkthrough |

The edit set excludes PS-54 policy and catalog, Vision and specialist implementations, memory and storage, window management, desktop helper implementations, settings, and package configuration. The existing IPC channels, event names, response fields, and model selection settings remain compatible.

## Local settings

- Whisper resolves `WHISPER_GGML_MODEL` or the existing `ggml-small-q5_1.bin` locations. `WHISPER_THREADS` caps the child's CPU threads.
- Optional `SAKHI_SILERO_MODEL` points to local Silero weights. `SAKHI_SILERO_THRESHOLD` controls the worker's window filter.
- Renderer build overrides are `VITE_VOICE_SPEECH_START_MS`, `VITE_VOICE_SILENCE_MS`, `VITE_VOICE_MAX_UTTERANCE_MS`, `VITE_VOICE_PREVIEW_WINDOW_MS`, `VITE_VOICE_PREVIEW_OVERLAP_MS`, and `VITE_VOICE_PREVIEW_INTERVAL_MS`. The default maximum capture is 25 seconds and the preview interval is 2.4 seconds.
- `SAKHI_VOICE_DIAGNOSTICS=1` emits monotonic Whisper inference and Kokoro first-chunk durations plus process CPU and memory counters. The records omit audio and transcript contents.

## Measured results

| Check | Before | After |
| --- | --- | --- |
| English wake recording, three Whisper final decodes | 3.54–5.80 s with English forced | 6.36–7.77 s with automatic language detection and the CPU worker |
| Warm Kokoro, same full two-sentence WAV, three runs | 3.53–4.74 s | 4.82–5.56 s |
| Chat Speak delivery point for the two-sentence stream | Player waited for the entire response | First PCM at 2.74 s, final PCM at 6.30 s in the same run |

The post-change model benchmark ran while the build was active. The timings show the observed costs and the earlier delivery point in the same stream. They do not establish faster decoding or synthesis. Timing from a physical microphone to an audible speaker response remains unmeasured.

## Verification and assumptions

- The production build, IPC check, and production bundle check passed. The targeted backend run passed 113 tests and skipped six environment-dependent checks. It covered Vision and specialist routing, existing deterministic local tasks, wake matching, voice identity, and PS-54 enforcement.
- The full server run passed 724, failed eight, cancelled two, and skipped seven. The failures involved Windows DPAPI or protected storage, phone power and permission fixtures, and the held-request conversation assertion. Two desktop laptop-diagnostic checks timed out. See `.test-temp/voice-runtime-regression.log`.
- The focused browser checks exercised app and file results, keyboard selection, early Kokoro playback, cancellation, and a barge-in that let the active turn finish. The broader voice fixture passed its capture, wake, late-result rejection, and streaming checks before stopping at the Orb aurora assertion. The existing chat fixture timed out waiting for the Island's Sakhi AI button.
- Real local tests exercised the bundled English wake recording, cancellation and forced child exit recovery, and cached Kokoro output. Whisper rejected quiet noise alone and transcribed synthetic English with quiet interference and a 400 ms pause. Gemma 2B replied correctly through Sakhi's Ollama provider on isolated loopback, with a first token at 10.99 s on the cold test. Model tests blocked external JS fetches. The browser uses mock devices and results.
- Continuous Silero, Telugu and code-switched samples, the physical mic-to-speaker loop, screen recording by voice, and the mixed desktop-action-plus-project-analysis example remain open.
- “Centered chat bar” refers to the Island's centered Ask surface. The 1920×1080 browser capture uses mock Chrome and document results to show the transparent results layout and file icons against a light background. See `.test-temp/voice-runtime-spotlight-1920x1080.png`.
