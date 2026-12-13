# Spoken reply recovery

Sakhi uses Kokoro for each agent’s voice. If Kokoro fails or stalls before producing audio, the affected sentence can use a local Windows voice. The next sentence tries Kokoro again. The Island displays a playback error if speech still fails and keeps the answer on screen.

The shared answer instructions ask agents to lead with the result, use headings or steps where they help, state uncertainty, and report a desktop action as completed only when a tool confirms it. Spoken answers omit the bracketed research source IDs that remain in the transcript.

## Verification

- All six Kokoro voices produced non-silent audio using the installed local model.
- Electron received non-silent audio in a running audio context for a VISION acknowledgment and both voices in a reviewed reply. The reviewed reply used a fixture response with real synthesis.
- The normal desktop profile had **Speak replies** enabled and sent the VISION acknowledgment to playback.
- The desktop widget was reopened and the idle, stale backend was restarted from the compiled build.
- The browser suite exercised a stalled Kokoro request, Windows voice fallback, recovery on the next sentence, and final-only replies. [1920 × 1080 voice bar](evidence/ui/spoken-reply-1920x1080.png)
- The production build and 17 targeted server tests passed.

## Assumptions

The checks verify audio generation and application playback. Physical speaker output and live microphone input were outside the test.
