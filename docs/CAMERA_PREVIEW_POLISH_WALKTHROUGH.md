# Camera preview and recorder polish

## What works

- The recorder toolbar, close control, and settings buttons use round or pill shapes. The v5 recorder and settings sizes remain 340×48 and 340×196.
- The live camera preview renders into an alpha canvas. Each frame has transparent pixels outside the selected shape, with a shadow around the outline. The hidden camera source has no visible video layer.
- **Flip horizontally** is an icon button with a pressed state. **Reset** restores the default circle, size, zoom, pan, and mirror. The dock button moves the preview to the **left edge** of the active display. The left reveal arrow restores the preview at its previous position.
- A docked preview draws zero preview frames. Camera encoding runs during active recording at up to the recorder’s frame rate. Slider preferences write on change completion.

## Security and scope

Only the Island can open or close the camera through IPC. The sandboxed camera window blocks navigation and popups. The main process validates camera frame size, location, shape, sender, and submission rate. Camera media stays in the local recording pipeline.

This phase covers the recorder and camera. The pure-black chat background and Double Ctrl sequence remain separate work. The tests cover camera workload behavior. App-wide GPU and disk consumption were outside the measurement.

## Verification

The 1920×1080 browser preview used a synthetic camera and checked transparent corners, rounded controls, Flip, Reset, and zero preview draws while docked. [Rounded recorder and camera preview](evidence/ui/camera-rounded-preview.png) · [Left reveal arrow](evidence/ui/camera-left-dock.png)

An isolated Electron run verified transparent canvas corners at the actual display scale, left-edge docking, shape changes while docked, and a saved synthetic 3840×2160 recording with a circular camera inset and audio. The production web build and IPC contract check passed.
