# Desktop dictation walkthrough

The collapsed edge tab paints a 6 × 22 pixel handle inside its 34 × 34 target. Hover opens the controls after 80 ms and leaves 320 ms to cross between them. Recording displays the waveform and elapsed time. Stopping starts the final recognition pass. The result panel puts editable text first, with mode selection and actions below.

The idle mascot wrapper and floating orb have transparent backgrounds. The status dot keeps its state colour without a halo.

## Verification

The 1920 × 1080 browser checks exercised hover, mode and language selection, keyboard tab navigation, editing, microphone cancellation, voice phases, reply delivery and profile selection. The browser checks used test audio and mocked services. An isolated Electron session opened the native dictation window, reached the editor through hover, and captured a transparent PNG with sample text.

## Assumptions

The earlier reference image was unavailable. The interaction follows ChatGPT dictation’s editable result, with Sakhi’s existing copy, paste, continue and notes actions. Real microphone quality, display-driver composition and external model credentials require testing on the target desktop.

The packaged Windows executable passed startup and backend health checks. The native idle mascot wrapper, face and SVG all reported transparent backgrounds and no shadow or filter. The backend suite passed 720 tests and skipped five. The Windows installer is unsigned.

## Copy-only dictation and expandable video notes

The English and Code result panels provide Copy as their only action. Code also shows a language selector. Digit sequences preserve leading zeros and expand double or triple digits. The formatter recognises spoken dollar signs and common spoken email addresses.

Hover over the dot below the microphone for the note-taking prompt. Click to begin or stop. The Notes tab can resize or expand to the work area. The packaged-app check injected audio samples and a fixed transcription and verified the saved Markdown contents and restoration of the compact window. Real video playback and transcription quality remain unverified. The Windows build produced an unsigned x64 MSI wrapping the updated desktop installer.

## Desktop speech and chat verification

On startup Sakhi checks whether the existing service on its configured port accepts the current desktop profile. If another service owns that port, Sakhi starts its backend on an available local port. In an isolated Windows test with a competing service present, the packaged widget sent the bundled audio fixture to the real local Moonshine recognizer and received a successful transcription.

The desktop controls check exercised keyboard language selection, the red recording dot, the centered chat mascot, model control, Close, reopening from the left edge, and a second Home Chat click. The browser chat suite exercised streaming, cancellation and rendering with a mock provider. The test did not evaluate an external model's factual accuracy.
