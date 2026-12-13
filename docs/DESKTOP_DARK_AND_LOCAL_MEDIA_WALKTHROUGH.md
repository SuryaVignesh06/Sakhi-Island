# Desktop dark controls and local media

## Island and Settings

Home uses matte black cards and buttons with gray outlines and white controls. Brightness and volume retain their level indicators without the glow. The existing Home aura remains behind those surfaces. A short click on the idle mascot opens Home. A hold or drag on the mascot moves the Island, using a distinct pointer sequence.

The 1920×1080 browser captures use fixtures for system settings and voice. The layout uses the checkout’s existing wide Home and Settings sizes. The timing and visual repair did not replace the wide dashboard with the older SPEC-v5 layout.

## Speech and commands

The old process on port 3007 answered the public health check and rejected the workspace desktop credential. It was an orphaned Sakhi process. The rebuilt app is running with an authenticated replacement. Subsequent startups reuse the local session credential, and the app checks authenticated health before reporting that the backend is ready.

The live backend recognized a recorded wake phrase through local Parakeet. The Moonshine and Whisper routes also produced text, and Kokoro returned non-silent audio at 24 kHz. Opening websites and resolving a YouTube playback request use fixed commands and encoded query values before chat-model selection. Streaming a YouTube video still requires a connection to YouTube.

## Video Notes

Start from Video Notes in the main app sidebar to capture playback audio. The sidebar indicates when listening is active. Stop & save flushes the remaining audio and saves the transcript under Documents/Sakhi Notes. This workflow uses local recognition and does not require a chat model.

## Screen recording

Click **Record screen** on the Island to start immediately. The toolbar shows **×**, elapsed time, **Stop**, and a settings gear. **×** hides the controls while recording continues. Click **REC** on the resting Island to reopen them. **Stop** saves the WebM to **Videos › Sakhi Recordings** and leaves a **Start** button for the next recording.

Open the gear to turn on the front camera or microphone. Choose **Rectangle**, **Square**, or **Circle**, then drag the preview anywhere on the display being recorded. The preview arrow hides or restores the local window without interrupting the camera in the saved video. Switch **Front camera** off to remove it from the recording.

Sakhi applies Windows capture exclusion to its windows at creation and when they become visible. The recorder adds camera pixels directly to the saved WebM. The settings area displays this protection as always on. [Electron capture protection](https://www.electronjs.org/docs/latest/api/browser-window#winsetcontentprotectionenable-macos-windows)

### Verification

- The browser test covered the 340 × 48 toolbar and 340 × 196 settings view, the elapsed timer, camera movement and shape changes, hiding and reopening the controls, and restarting. The browser used mocked recording and a synthetic webcam. [Toolbar](evidence/ui/island-recording-controls-1920x1080.png) · [Recording settings](evidence/ui/island-recording-settings-1920x1080.png)
- On Windows, a separate desktop capture omitted the Sakhi toolbar and the camera preview. A decoded WebM from the same run contained the moved synthetic camera image and the desktop beneath the toolbar.

### Assumptions and limits

Front camera means the default user-facing camera. Recording targets the display containing the Island when the session begins. Physical webcam quality, exclusive-fullscreen games, and specific third-party sharing apps were outside the test.
