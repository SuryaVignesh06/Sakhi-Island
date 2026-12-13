# Desktop input recovery walkthrough

## Cause and changes

Circle Screen uses a full-display window to receive pointer input. A bare Ctrl+Alt hold could open it, and a click without a selection could leave it active. In that state the browser could remain responsive while Sakhi intercepted its clicks.

- Open Circle Screen with its control or the configured shortcut, which defaults to Ctrl+Alt+C. The native helper no longer handles the bare modifier hold.
- Escape is handled in the Electron main process. An empty click, pointer cancellation, focus loss, an unresponsive overlay, or 20 seconds without a completed selection also releases the screen. A valid drag still captures the selected area.
- Circle Screen and the recording drawing window release input before one replaces the other. The recording drawing window also closes if it loses focus to another app or stops responding. Closing the drawing overlay leaves the recording running.
- Circle strokes are redrawn at most once per animation frame.

## Verification

Chrome was responsive in the process sample and Ollama was idle. The original incident was not observed live. The Windows native helper was rebuilt and answered its ping. The production web build and IPC check passed. The 1920×1080 browser preview verified dismissal and selection. [Mock overlay screenshot](evidence/ui/circle-overlay-recovery.png)

In isolated Electron tests, Escape, an empty click, a simulated unresponsive overlay, and the deadline all removed the input overlay. A valid selection still reached chat. A separate synthetic 4K recording verified that drawing can close with Escape and the recording can still finish.
