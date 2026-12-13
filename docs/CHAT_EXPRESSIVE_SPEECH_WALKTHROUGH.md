# Chat, Quick Ask, and expressive speech

## Changes

- Chat's lower-right grip resizes the floating window. With the grip focused, the arrow keys adjust the width or height. The native window clamps to the current display's work area. Quick Ask uses the magnifying-glass area as its drag handle and keeps its new position for the running app session.
- App and file results open through the desktop bridge. Ask Sakhi turns switch to Chat. An indexed settings result opens its Windows Settings page, Control Panel applet, or Sakhi Settings section. The index covers common settings and preserves the ordinary app and file search. Quick Ask dismisses once Windows accepts a launch request.
- The centered bar has an inline close button and regular rounded edges. Results use the native app icons when Windows supplies them and use bundled Lucide glyphs for generic apps, files, folders, and settings. Result text adjusts to the luminance of the captured desktop behind it.
- The shared Kokoro layer handles annotations for Chat Speak and live speech, including the existing WAV API. It combines compatible cues, strips unsupported or malformed stage directions, and maps supported directions to phoneme timing via Kokoro's speed option, PCM gain, timed silence, and fades. Written messages retain their original text.

## Scope and configuration

The initial audit located one warm Kokoro instance behind the WAV and NDJSON APIs and a shared renderer audio queue. Kokoro's installed API accepts a voice and speed. The desktop audit found a shared transparent BrowserWindow, existing move IPC, and a native app icon lookup. Chat resizing adds a sender-checked IPC method. Quick Ask reuses the move, search, and open channels.

The speech adapter lives in `server/src/audio/expressiveSpeech.ts` and feeds `server/src/audio/tts.ts`. Local system-voice fallbacks strip speech annotations in `src/speech.ts` and `src/voice/output.ts`. The range for `KOKORO_EXPRESSION_INTENSITY` is 0 to 1 and defaults to 0.65. `KOKORO_PRONUNCIATIONS` accepts a JSON object of case-sensitive word overrides, such as `{"SQL":"sequel"}`. `KOKORO_SPEECH_LOCALE` defaults to `en-IN` for numeric dates. The normalizer also handles small integers, rupees, percentages, twelve-hour times, and common English acronyms.

Supported PCM or rate cues include `[warm, reassuring]`, `[calm, professional]`, `[suddenly excited]`, `[desperate, shaky breath]` for its delivery cue, `[soft whisper]` for a quieter delivery, `[short pause]`, `[dramatic pause]`, and `[trailing off]`. A soft whisper tag changes rate and gain. It cannot change Kokoro's vocal texture into a true whisper. Laughter, crying, and breathing directions are silent. Telugu script is preserved by normalization. Kokoro's Telugu and code-switch pronunciation remains unverified. Presets use explicit tags and preserve the existing agent voice choices.

The desktop changes are in `electron/main.cjs`, `electron/preload.cjs`, `electron/spotlight-settings.json`, `src/widget/chat-window.js`, `src/widget/chat-window.css`, `src/widget/spotlight-ask.js`, `src/widget/widget.js`, and `src/shared/icons.js`. The edit set leaves the agent personalities, Whisper, PS-54 policy, and desktop helper implementations outside this work.

## Verification

- The focused voice suite passed 11 tests, covering compatible cues, silent tags, PCM pauses, gain, and English pronunciation rules. The browser fixture checks dragging, resizing, direct app and settings dispatch through the mock bridge, early speech, cancellation, and barge-in. The 1920×1080 capture is in `.test-temp/voice-runtime-spotlight-1920x1080.png`.
- An isolated Windows Electron run moved Quick Ask and resized Chat, resolved the real Notepad icon, and verified the exact Notepad and Bluetooth launch arguments by intercepting the final Windows shell calls.
- Real Kokoro produced an ordered two-phrase WAV with 220 ms of inserted silence. The second chunk was withheld after cancellation. The offline harness blocked external JS fetches. The downloadable sample is `.test-temp/sakhi-expressive-sample.wav`.
- With the build and regression checks active, the warm benchmark measured 11.63 s to the neutral chunk and 14.19 s to the first expressive chunk. The two expressive chunks finished at 22.27 s. Expressive generation used 13.09 process CPU-seconds, with 556 MiB RSS at completion. These timings capture synthesis and scheduling load. Physical playback interruption latency and human listening scores were outside this measurement.
- The full server run passed 736 of 745 checks, with seven skips and two failures. The failures repeated the phone-permission and held-request conversation assertions from the previous run. See `.test-temp/chat-expression-regression.log`.
