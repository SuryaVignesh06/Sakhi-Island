# Circle selection, Whisper Flow, and File Reader

- Circle selection uses a compact prompt and a white stroke with a faint pastel halo.
- The collapsed Whisper Flow grip reveals the oval mic, notes control, and shortcut bar on hover.
- File Reader keeps the background gradient behind opaque cards. PDF extraction uses the local parser and separates pages in the preview. Scans without a text layer use local OCR.

## Verification

The production build passed. The 1920×1080 browser check confirmed that the File Reader retains the specified 560×264 layout, with opaque cards and a scrollable preview. The browser used mock file data. An isolated Windows Electron test verified the compact circle prompt and cancel action, Whisper Mode selection, and that the real file bridge returned both pages of a generated PDF.

## Assumptions

The existing compact voice dimensions are used for the circle prompt. The attached photos served as design references. OCR on an image-only PDF was not exercised in the desktop check.
