# Desktop recording walkthrough

## What works

- Open **Recording settings** on the desktop Island. Turn on **Front camera** for the circular preview with a full perimeter shadow. In **Reframe**, adjust **Frame size** and **Zoom**, then drag the picture inside the crop. **Reset** restores the default size and framing. **Flip** toggles horizontal mirroring in the preview and the recording.
- Enable **Microphone** to include voice. **Noise filter** is on by default and applies the microphone’s noise suppression to the next recording. The microphone can still be turned on or off during a recording.
- Screen capture preserves the available source resolution within the recorder limits and shows the resolution it received. The camera requests 3840×2160 when the device offers it. Its reframed picture is composited into the screen video. The recorder caps output at 8 fps for 4K, 15 fps above 1080p, and 30 fps at 1080p. Files are saved locally in Videos/Sakhi Recordings.
- The Electron main process accepts video chunks only from the window that owns the current recording. It writes to a temporary file and publishes the WebM after the final write completes.

## Verification and mocks

- The 1920×1080 browser preview used a fake camera and the widget’s mock bridge. The recorder settings shell matched the 340×196 v5 size. The [reframe screenshot](evidence/ui/recording-camera-reframe.png) shows the largest circular preview and its dark controls.
- The Electron smoke test used a synthetic 3840×2160 screen source, a fake camera and microphone, and an isolated output folder. FFmpeg verified the WebM’s resolution, the round camera overlay, and non-silent Opus audio. The final video and audio packets ended about 100 ms apart in the seven-second sample. The build and IPC contract check passed.

## Assumptions and remaining work

This phase covers the desktop screen recorder and its camera overlay. The output is one screen recording with the camera inset. Actual resolution, frame rate, and noise reduction depend on the display, camera, microphone, and computer. Physical 4K devices and acoustic noise reduction were outside the automated verification. Chat backdrop performance, wake-word reliability, adaptive Island replies, and action confirmations remain for separate phases.
