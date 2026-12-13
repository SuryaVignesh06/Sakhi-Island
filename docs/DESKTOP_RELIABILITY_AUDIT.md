# Desktop reliability to-do and audit

| To-do | Result | Verification |
| --- | --- | --- |
| Respond to “Sakhi” | Wake is enabled for new settings. Short wake samples get a little silence before local decoding, and the desktop uses one wake listener. | The saved wake recording decoded as “Hey Sakhi” in Moonshine. Recognition took 394 ms warm and 4.4 s from a cold start. An Island test used synthetic mic audio and a mocked transcript to verify the bare-name reply. Physical mic and speaker testing is open. |
| Open Explorer directly | “Open Explorer,” “Open File Explorer,” and “Open Finder” go straight to the OS file manager. “Open files” can still ask the user what to open. | Backend tests verified launcher dispatch and the absence of a clarification on a named request. |
| Open the recorder without starting | Record Screen opens the 340 × 48 toolbar. Start begins recording. Settings stays at 340 × 196. | The browser exercised the mock Start/Stop flow. Windows Electron verified the native toolbar opens with the recorder still idle. |
| Align, reframe, and rotate the camera | Reframe keeps size, zoom, and drag controls together. Rotate turns the picture 90° clockwise in the preview and the recording compositor. Reset restores the default framing. Shape and rotation have a short animation with reduced-motion support. | Browser verification used a synthetic two-color feed and checked the actual pixel rotation. A physical camera and saved video with rotation remain open for testing. |
| Integrate SquishSwitch | The supplied React Bits control powers camera mirroring, front camera, microphone, and noise filtering. The control previews drag changes and commits on pointer release so desktop actions run once per gesture. The app uses its existing Motion dependency. | The 1920 × 1080 browser check verified keyboard and drag input, reduced motion, reframe, and rotation. Windows Electron verified the microphone preference changes while recording stays idle. |
| Stream chat replies beside an orb | Both desktop chat views render live Markdown beside a small animated orb. Completed replies use a static orb and keep the existing reply actions. | The browser check verified live and completed replies in both the Island and main chat using test streams, including a numbered Markdown list, the static orb, and Island reply actions. |
| Dock Wispr to the side where it is released | Release on either half to attach to that edge at the drop height. The controls expand inward and clamp within the work area. | The 1920 × 1080 browser check exercised both edges, a low drop, hover expansion, and reload. Native Windows verified successive left and right drags. |
| Turn Wispr dictation into key points and notes by query | The Notes tab takes a focus such as “camera decisions” or “action items” and picks relevant lines from captured, dictated, or pasted text on-device. | The browser verified the topic match and the Notes form. |
| Identify the app in use | Desktop chat and voice ask the OS which app is in front. Sakhi remembers the previous app when opening chat. | The Windows Electron check passed with a foreground ChatGPT fixture and minimized Chrome. It recorded zero screen captures and model requests. |
| Keep Sakhi visible when switching apps and displays | Focus changes keep the Island open. Unpinned placement can follow the active display. The **Hide in fullscreen** preference is off by default and applies only on the Island’s display. | Windows Electron verified focus changes, a simulated second display, pinned placement, and fullscreen opt-in. Capture exclusion has a separate Windows flag check. Screen-share clients and physical multi-monitor testing remain open. |
| Keep other desktop apps responsive | Island resizes limit input interception to the visible widget. Interrupted drags release the larger input region. Clipboard work stays off the Windows input hook’s message thread. | Windows Electron verified resize hit-testing and interrupted-drag recovery. Long-running responsiveness across other apps remains open. |
| Read screen text and explain images | Whole-screen and circled text use local OCR. An explicit request to explain an image uses the selected vision-capable model. | The browser verified both local OCR routes, response streaming, and read timeout handling. The native Windows OCR fixture completed in 262 ms. Vision model and OS permissions affect live explanations. |
| Run routine desktop and file automation without a model | Known apps can open locally. A named window can close gracefully. Literal text-file reads, writes, appends, and replacements use the desktop or filesystem tools through the existing permission checks. Local document OCR reuses Windows OCR for scanned PDF pages. | The targeted suites passed 57 tests with five browser-profile tests skipped. The tests wrote, appended, edited, and read a temporary file. Windows Electron closed a named test window gracefully. |

## Local command examples

- Open File Explorer
- Close Notepad
- Read file Documents/notes.txt
- Write "Ready." to Documents/notes.txt
- Append " Next." to Documents/notes.txt
- Replace "Ready." with "Done." in Documents/notes.txt
- Write the text Ready to Documents slash notes dot txt

## Assumptions

A bare filename in a write, append, or replace command refers to Documents. Camera rotation uses quarter turns. Wispr chooses left or right from the pointer position at release. Saved wake settings and explicit fullscreen choices continue to apply. The fullscreen value inherited from the old default migrates to off. The native Wispr hit-region path on Windows still needs a separate macOS implementation.
