# Sakhi Island click and voice walkthrough

## Island and Settings

Click the Sakhi icon to open Home. The Windows stage stays in place and the shell expands from its current bounds. Home controls fade in near the end of the motion, after the shell has room for them. Settings uses the gear as the origin for the panel reveal. Reduced motion uses a crossfade. Clicking again during a transition starts from the visible shell size.

The 1920×1080 browser captures show the top-center anchor and the existing Home and Settings layouts. This repair uses the checkout’s 960×180 wide Home and 760×500 Settings. The wide Home dimensions differ from the 700×316 dashboard in SPEC-v5. No new Home layout was introduced.

[Home](../.test-temp/sakhi-motion-home-1920x1080.png) · [Settings](../.test-temp/sakhi-motion-settings-1920x1080.png)

## Wispr Flow

The idle control is a slim draggable tab at the screen edge. Hover reveals the microphone and the configured shortcut. The same capsule shows the waveform and stays open while listening. The result opens beside it. Tap the hotkey to start hands-free dictation, or hold it and release to submit. Dictation uses Sakhi’s local recognizer and the existing clipboard and paste bridge. Disabling dictation stops capture and clears the active session.

[Idle tab](../.test-temp/sakhi-wispr-compact-1920x1080.png) · [Hover](../.test-temp/sakhi-wispr-hover-1920x1080.png) · [Listening](../.test-temp/sakhi-wispr-listening-1920x1080.png) · [Dictation result](../.test-temp/sakhi-wispr-result-1920x1080.png)

## Kokoro and wake

The running backend answered its health check and rejected the workspace desktop credential on speech requests. Electron-started backends now use the token assigned at launch, and standalone backends publish a separate session file for each port. The isolated speech route rejected a stale token and returned real 24 kHz Kokoro audio with its own token.

Kokoro loads weights locally. The release staging script includes the default weights when they exist in the local build cache. If Kokoro fails or stalls before playback, an available Windows voice finishes the reply. Wake-only requests rotate short spoken responses such as “Yeah, boss?” and “Yes, sir?” and then listen for a command.

## Local commands

Sakhi can open a named site, substitute a URL-encoded search term into a website template, and send pause or resume to the active media player without selecting a chat model. Explicit browser profiles use the existing profile flow. Code generation still uses the selected model.

## Verification

The isolated Windows run checked three successive mascot and Settings clicks with identical native window bounds, plus opening, hiding and reopening the dictation capsule. The browser recorded intermediate shell widths and checked that the dashboard stayed hidden while the shell was narrow. It also checked the slim idle tab, the hover shortcut, the waveform responding to fixture audio, and microphone release after submitting. Browser transcripts and voice replies used fixtures. The targeted backend suite passed 82 checks and skipped three that require multiple Chrome profiles.

The broader Windows visibility test reached its incoming-call alert check and failed there. Live microphone-to-speaker playback, pasting into another running app, and multiple monitors remain unverified. The running desktop instance and backend need a restart to load the source changes and establish a fresh session.

## Dictation and Settings follow-up

The idle tab is 10×54 px within a 38×54 px pointer target. On hover, a single outlined microphone capsule opens beside a shortcut label. A small round meter sits below it and moves into the mic capsule when recording begins. Voice Settings in the Island and main app use dark surfaces and light-gray outlines and accept custom dictation shortcuts, including the Ctrl + Win and Win + R presets.

Flow uses local live previews. Pro uses local English Whisper on the full recording. The Windows Electron fixture recognized a recording of “Hey Sakhi” and opened the voice bar through the authenticated local backend. Both local transcription routes returned speech text from recorded PCM. A browser fixture exercised transcript delivery and the live waveform for each mode. The shortcut presets were saved through the Windows bridge. Physical key presses, microphone input, speaker output, and paste into another Windows app remain unverified.

An unspecified file-analysis request now asks for a file or folder. Attached and explicitly named files skip the folder-audit shortcut. The targeted backend tests passed 38 checks and skipped three that require multiple Chrome profiles.

[Voice Settings](../.test-temp/sakhi-dark-voice-settings-1920x1080.png) · [Idle tab](../.test-temp/sakhi-wispr-compact-1920x1080.png) · [Hover](../.test-temp/sakhi-wispr-hover-1920x1080.png) · [Listening](../.test-temp/sakhi-wispr-listening-1920x1080.png)
