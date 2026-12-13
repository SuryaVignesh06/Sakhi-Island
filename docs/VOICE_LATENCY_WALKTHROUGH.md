# Voice latency walkthrough

## Island wake, playback and Chrome profiles

- The Island starts local wake detection from the preload reply. Its wake path no longer waits for speech status or for the TTS voice list. A wake-only utterance leaves a 350 ms follow-up window instead of 3.8 seconds. The captured wake phrase alone no longer triggers a second recognition request.
- The Island uses the native audio helper to duck other apps without changing Windows master volume. Final-only replies still reach Kokoro. The reprompt button listens again from the Island.
- A browser profile question stays in the Island. Each numbered circle shows a local profile photo when available, with initials as a fallback. Tap a profile, say its name, or say its number. The existing action chooses one profile at a time. The list scrolls vertically when there are more profiles than fit in the current voice bar.
- The 1920×1080 browser fixtures are `.test-temp/sakhi-voice-1920x1080.png` and `.test-temp/sakhi-island-profiles-1920x1080.png`. The browser inspects the real widget page with simulated replies, PCM and profile photos. The speech and task suite passed 33 checks and skipped three that require two real Chrome profiles.
- A cold Kokoro invocation produced 27,600 PCM samples at 24 kHz after 4.45 seconds, including loading from cached weights. The test checked that the output contained nonzero audio. Timing from the real microphone to speaker playback on the packaged app remains unverified.

The Island corner gradient and return spring, phone and remote connectivity settings, stacked controls, dictation hotkey, and video-derived notes and outputs remain separate widget work. The full-screen voice view in the supplied screenshot is an older surface. This follow-up uses `widget.html`.

## What works

- The main app and Island send the first complete phrase to Kokoro while the local or API chat model is still streaming. The voice stream keeps token-split decimals together. The Island also reads replies delivered in the final event.
- If Kokoro has produced no audio after 3.5 seconds of silence and an installed system voice is available, playback uses that local voice for the rest of the reply. Stopping the call cancels both synthesis requests and queued playback.
- Live synthesis takes priority between background warmup phrases. The backend can reuse a wake reply that is already warming and reports model readiness once the weights actually load.

## Verification

- The production build and 17 speech and provider tests passed. The browser suite verified early playback, decimal handling, local fallback, cancellation, and Island replies delivered only in the final event.
- On this Windows machine, cached Kokoro weights produced the first audio for a 30-character opening clause in 0.93–0.96 seconds across three runs. A full 97-character sentence took 2.04–2.11 seconds. A cold `Yes?` took 5.07 seconds, including weight loading. A cached wake reply returned audio in under 1 millisecond. These timings begin at the synthesis call and exclude microphone capture, recognition, model generation, and buffering on the audio device.
- The 1920×1080 browser capture is saved at `.test-temp/sakhi-voice-1920x1080.png`. The voice bar is centered and uses the existing black Island surface. The spec defines sizes for the Island pages and leaves the active voice bar size to the current implementation.

## Assumptions and mocks

- Interpreted “Korakot ETS” as Kokoro TTS. This pass covers voice reply performance within Electron integration.
- Browser checks use simulated microphone input, replies, PCM, and a fixture for the installed system voice. The timing comparison uses real Kokoro inference and cached weights. Full microphone-to-speaker latency with a live local or API chat model remains unmeasured.

## Remaining work

- Spoken model changes and provider settings, model-independent system actions, Chrome and file workflows, screen OCR questions, and pen-selected screen regions.
- Mobile connectivity in Settings and the Home connection flow. Sakhi already has LAN phone pairing with a QR code. PeerJS, account-scoped desktop access by unique code, revocable remote sessions, and optional mobile sharing require a separate phase and device-to-device testing.
