# Sakhi Island follow-up walkthrough

## Widget and settings

- The Home playback glyph uses the button foreground in both playback states. The Home layout uses the island's own width to arrange its cards, so the date, Sakhi button, controls, and clock fit when the island is docked against the side.
- Dragging keeps the current layout through the drag and updates the edge layout on release. Drops between docking points retain their position. The Open Sakhi action opens the assistant, including after the island collapses on an outside click.
- The calendar uses matte cards. Add task creates a new item and the pencil on each row edits that item. The editor puts date and time labels above their fields and gives Cancel and Save their own space.
- Settings opens Models in a dialog. Pick a provider, save or test its API key, and save the chosen model. OpenRouter offers All, Free and Paid filters. The full app Settings uses the shared model picker. Dropdown chevrons follow the foreground and the native select retains its arrow.

## Offline models and dictation

- The listening capsule shows elapsed time, a live input meter, Done and Cancel. Flow runs local recognition when the recording is submitted. Pro uses local Whisper.
- When the backend detects an offline connection, it looks for an installed Ollama or LM Studio model that fits the task. It prefers lighter models for ordinary chat and a suitable vision or reasoning model when requested. Ollama loads conversation models on demand and unloads them after use by default. A voice turn that waits 10 seconds for an on-device model can play one of several spoken prompts.
- The release staging script prefers the CPU quantized Kokoro weights when present in the build cache. Local model and speech tests used existing weights.

## Checks and assumptions

- The browser build used mock media, provider data and a fake microphone. The 1920×1080 checks exercised the play glyph, collapse and reopening, a left dock drop, calendar add and edit, the model dialog, and microphone capture through a mocked transcription response.
- A separate network-disabled test synthesized speech with local Kokoro q8 and transcribed it with both Moonshine and Whisper. The offline model ranking check used fixture Ollama and LM Studio catalogs.
- I treated the screenshots as references for the compact dictation capsule and matte calendar cards. I kept the checkout's existing wide Home and Settings shell sizes. The wide Home differs from the dashboard shown in SPEC-v5.
- The Windows Electron check confirmed the left work-area anchor, a right-edge drag that settled within the 1.2-second test limit, and reopening Sakhi after a simulated blur. Physical microphone input, global hotkeys, pasting into another app, and live cloud key verification remain unverified.

[Side dock](../.test-temp/sakhi-side-1920x1080.png) · [Calendar editor](../.test-temp/sakhi-calendar-1920x1080.png) · [Models](../.test-temp/sakhi-models-1920x1080.png) · [Listening capsule](../.test-temp/sakhi-dictation-1920x1080.png)

## Slider colors and Wispr recovery

- The filled portion of the brightness and volume capsules is white with dark icons and labels. The unfilled portion uses white content on a dark surface. Both Appearance palettes display the preset colors and keep the selection ring.
- Alt+Space opens the collapsed Island. If another app owns Ctrl+Space, Sakhi tries Ctrl+Alt+Space for the voice bar. Starting Sakhi voice ends any active Wispr capture. Closing or losing the Wispr window clears dictation and restores the Island's input priority.
- The drag handler gives Windows time to restore pointer capture while the stage resizes and releases the stage when capture cannot be recovered.

[Slider contrast](../.test-temp/sakhi-slider-contrast-1920x1080.png) · [Appearance palettes](../.test-temp/sakhi-appearance-colors-1920x1080.png)

The Windows Electron check opened Wispr, started capture using a fake microphone, opened Sakhi voice, and confirmed that Wispr stopped listening. It then checked reopening from idle, destroying and recovering from the Wispr window, and docking on the right. The Windows desktop focus-loss case used a simulated blur. The 1920×1080 screenshots used the production renderer, and the browser check confirmed that picking a visible preset changes the Home gradient.
