# Recording controls walkthrough

## Camera and Island

- **Reframe** uses a solid black panel, white buttons with black labels, and separate frame-size and zoom sliders with percentage readouts. The edge arrow docks the preview at the right of the active display. Restoring it returns the preview to its previous position, and the recording keeps its original camera placement while the preview is docked.
- During recording, the collapsed Island shows the red recording dot and timer on the left, the red Sakhi button in the center, and Settings on the right. The timer opens the recorder, the mascot opens Sakhi, and Settings opens camera and microphone controls.
- The recorder and its settings animate in from the center using the existing Island motion presets and honor reduced motion. These views skip desktop backdrop refreshes.

## Drawing

Open the recorder’s **Drawing tools** button while recording. Choose a pen, translucent highlighter, or eraser and start drawing on the recorded display. There are five ink colors. **Clear all** erases the canvas. **Stop drawing** or **Escape** closes it. The drawing window only opens during an active recording and closes when recording stops.

## Verification and remaining work

- The 1920×1080 browser preview used synthetic camera video and the recording mock. Verified the v5 340×48 recorder and 340×196 settings sizes, camera edge docking and restore, the compact strip, and rendered pen, highlighter, and eraser pixels.
- The Electron smoke test verified the physical window position at the display edge, restoration to the original position, drawing in the native overlay, and dismissal with Escape. The synthetic 4K recording finalized successfully. Because the screen source was synthetic, this test did not verify how Windows composites the ink into a physical display recording.
- [Camera reframe](evidence/ui/recording-solid-reframe.png) · [Compact recording strip](evidence/ui/recording-compact-strip.png) · [Drawing tools](evidence/ui/recording-pencil-tools.png)
- This pass covers the desktop recording phase. The chat edge arrow and chat theme, the general Island and chat stalls, and website research speed and progress visualization remain separate work.
