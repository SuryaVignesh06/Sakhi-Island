# Desktop interaction walkthrough

- **Wispr Flow** can be moved from the collapsed grip or expanded mic. The grab point follows the pointer, the bar snaps near an edge, and the position restores when reopened. The drag change is confined to `src/widget/wispr-flow.js`.
- **Chat and voice** offer File Explorer and “A file” when the request leaves a choice. Click an option or say “go for the first one.” The file option asks for a name and shows selectable results when several files match. An explicit request to open the app launches it directly.
- **Speech** defaults to the built-in system voice for new settings. Kokoro remains selectable and has a system voice fallback. Existing Kokoro preferences continue to apply.
- **Recording** uses white layered controls. The compact toolbar measures 340 × 48 and expands to 340 × 196 for settings, matching the v5 size table. Start, pause, resume, stop, and settings were exercised in the browser preview.
- **Circle Screen** uses a white stroke, a rainbow halo, and a centered plus cursor. Sakhi hides the selection overlay before capture. Local OCR updates the preview in place, and Ask sends the crop to the selected model. If the model rejects images and OCR found text, Sakhi retries with that text.
- **Models** opens on an opaque black surface in the Island and main app. The Island picker no longer captures the wallpaper for its background.

## Verification

The 1920 × 1080 browser preview covered drag and persistence, the recorder surfaces, the local-model tab, the circle overlay, and clickable chat choices. Browser checks used mock recording and chat data. An isolated Windows Electron run verified native drag, selection capture with a test image, and delivery of the cropped image to a simulated Ollama endpoint. The screen-reading regression passed, including a question typed while OCR was running and a real Windows OCR check. Local Kokoro q8 generated 94,800 non-silent samples at 24 kHz. The targeted backend suite passed 48 tests with five browser-profile tests skipped.

The wider voice suite passed its wake, microphone lifecycle, and speech fallback checks before stopping at an aurora layout assertion. Physical microphone and speaker playback, a live vision model, and native recording output remain hardware or runtime checks.

## Assumptions

“Open File Explorer” offers a choice. “Open the File Explorer app” opens it directly. The equivalent app on macOS is Finder, which opens to the home folder. macOS was unavailable for testing. The existing Wispr window hit region uses Electron’s Windows and Linux window-shaping API, so native Wispr dragging on macOS requires separate window integration.
