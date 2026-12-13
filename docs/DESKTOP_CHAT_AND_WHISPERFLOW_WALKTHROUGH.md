# Desktop chat and WhisperFlow

## Chat

- The Copy and pencil icons sit below each sent message. Save and resend replaces the edited prompt and generates a fresh reply from that point. A revision starts a new conversation branch using the preceding chat context.
- Replies have icon-only Speak, Copy, Share, and Retry controls. Speak streams local Kokoro audio over Electron IPC and uses the configured output device. Share uses the system share picker where available and copies the reply to the clipboard otherwise.

## Island

- The minimized chat arrow stays in a small window as it crosses the display and docks when released. The Island preserves the grab point during the Windows drag handoff. Opening uses the spring preset, with a crossfade for reduced motion.
- A charger event on the idle or Home Island shows a green battery icon and the measured percentage in the 340 × 48 compact activity size from SPEC v5. Brightness updates preserve zero and reconcile the slider with the latest system reading. The brightness commands use the active display's readback.

## WhisperFlow

- The supplied image sets the layout. The Dictate shortcut lines up with the vertical oval mic pill. The round Notes switch sits below the mic. Mode has its own compact pill beside Notes and opens English and Code choices. Code also offers a programming language.
- The Mode panel is pure black in Dark theme. In Glass theme its blurred desktop edges fade into an opaque black center. The desktop backdrop stays local and is requested when the Dictation panel opens.
- Drag the mic pill to reposition the controls around the active display. WhisperFlow remembers the position. The shortcut display reflects the configured key binding.
- The floating controls use an 89 px stack at 1920 × 1080 and shrink on smaller displays. Notes and the mic retain at least 34 px click targets. The Mode and Notes panel uses a tighter shadow.

## Local commands

- “Give all the names of the files with resume on my desktop” searches the Windows Desktop and lists matching paths without a model call.
- “Open that file in Chrome tab named Design” uses the latest search and asks which file when several match. The permission prompt shows the exact path and tab. A new tab works with “Open file report.pdf in a new Chrome tab.”
- “Search for this file report.pdf and add it to Maya in WhatsApp” searches locally and asks permission before preparing an attachment draft in the verified recipient's chat. Send stays in WhatsApp for the final review.
- “Open YouTube,” “Open Calculator,” and “Show Desktop” use predefined commands.

## Verification

- The production build, IPC validation, and targeted file and command suites passed. The file tests used a temporary Desktop and exercised ambiguity and permission denial.
- The 1920 × 1080 browser checks covered message revision, reply controls, the speech bridge, the compact charging geometry, WhisperFlow drag, and Mode. The browser used mock turns, PCM, and charger data. The local Kokoro engine separately generated 49,200 samples at 24 kHz for an edited reply.
- A 768 × 432 viewport check covers the smaller dock, click target size, screen fit after resizing, and Mode selection.
- An isolated Electron run passed the chat PCM bridge, edge arrow transit and reopening, and WhisperFlow drag and Mode after the native hit-region fix.
- The desktop appearance check verified the oval mic, Mode pill, black Dark panel, and Glass panel with a test desktop backdrop. Both drags and both format selections passed.
- The broader suites still stopped at a second screen-capture fixture, a missing Home button selector, and a Spotlight blur assertion.
- The physical charger, display brightness, microphone, speakers, signed-in WhatsApp, and live Chrome tab remain hardware or live-app checks.

## Screenshots

- [Chat and message actions](evidence/ui/chat-message-controls-1920x1080.png)
- [Compact charging activity](evidence/ui/charger-peek-1920x1080.png)
- [WhisperFlow controls](evidence/ui/whisperflow-controls-1920x1080.png)
- [WhisperFlow Mode in Dark theme](evidence/ui/whisperflow-mode-dark-1920x1080.png)
- [WhisperFlow Mode in Glass theme](evidence/ui/whisperflow-mode-glass-1920x1080.png)

## Assumptions

- The reference supplies the geometry and colors. The key binding comes from Sakhi settings, and Mode remains available beside Notes.
- Reopening an edited conversation continues from the revised prompt. Its earlier branch remains in stored chat history.
