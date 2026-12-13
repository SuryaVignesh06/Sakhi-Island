# Recording pause and camera walkthrough

## What works

- **Pause** and **Resume** are available in both the compact desktop Island and the expanded screen recorder. The elapsed clock freezes on pause, and paused time is excluded from the saved recording. The paused indicator is amber.
- Clicking the red Sakhi mascot in the compact recording strip opens Island Home. Closing that view brings the recording controls back into reach.
- The camera and recorder settings both offer **Circle**, **Square**, and **Rectangle**. They show the same selection, and the exported overlay preserves the preview’s proportions and corner shape. Selecting a new shape while the camera is docked keeps the edge arrow usable and restores the resized preview.
- The camera reframe panel remains solid black with white controls. The 340×48 recorder and 340×196 settings match the v5 dimensions.

## Verification and mocks

- The 1920×1080 browser preview used a fake camera and mock recording state. It verified the three shapes, docking, the frozen pause clock, opening Home, and stopping while paused. [Camera and settings](evidence/ui/recording-camera-shapes.png) · [Paused Island](evidence/ui/recording-paused-strip.png)
- An isolated Electron run used a synthetic 4K screen and fake camera and microphone. It verified that the docked arrow stayed at the screen edge after a shape change, that compositing stopped while paused, and that the saved video duration matched active recording time. The web production build and IPC contract passed.

## Assumptions and remaining work

The recording mascot opens Island Home. This phase covers recording and camera behavior. Double Ctrl handling, the collapsed chat tab and chat workflow, WhisperFlow edge snapping, and battery-powered mascot expressions are separate work.
