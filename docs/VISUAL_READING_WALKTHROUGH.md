# Screen and image reading walkthrough

## What works

- **Chat.** Read Screen runs local OCR and displays the extracted text with its line breaks. Explain Screen asks the selected model about the captured image. Circle remains available for a smaller region. Image cards have separate read and explain actions, and the chat keeps its messages, images, and composer in one reading column.
- **Screen and image recognition.** The Windows OCR helper returns the recognized lines in order. The capture keeps up to 3,840 pixels across before OCR, and short images are scaled up for recognition. The explanation includes the image and any readable text. A text-only model can explain the extracted text, and Sakhi labels that fallback. Ordinary chat questions stay independent of screen capture.
- **Wispr Flow.** Dictation and Notes have their own panels. Notes keeps the editable transcript available while displaying the focused key points separately. Copy and Save use the current view. The panel opens inward with room for the edge controls on either side.
- **Clipboard.** The 560 × 300 shell has a fixed header, search and type filter, a scrollable history with pins first, and a fixed composer with an explicit item scope. Image-only copies appear with previews and have separate Read Text and Explain Image actions.

## Verification

- The production build passed, including IPC contract and production bundle checks.
- The 1920 × 1080 browser preview exercised the chat screen and image actions, exact OCR text rendering, image copy, scoped Clipboard prompts, image filtering, pause, and switching between Wispr transcript and key points. Browser capture, OCR, and model replies used fixtures.
- Windows Electron read a synthetic screen with the real persistent OCR helper in 259–263 ms from warm capture to recognized text. An isolated desktop test checked both chat views, verified image and OCR payloads with a loopback provider, exercised the text-only fallback, and passed an image-only event through Clipboard history and image copy. The existing widget screen-reading suite passed whole-screen and circled reading, watching, playback, and timeout checks.
- A real local Gemma E2B run identified the red circle and blue square in a text-free fixture and displayed the reply in Side Chat. Earlier runs showed incorrect descriptions, so visual accuracy varies with the model and the run.
- The targeted backend suite passed 28 of 29 checks. The existing Ollama context-window test expects a 12,288-token minimum while the current workspace configuration starts at 8,192.

## Assumptions and remaining checks

Local reading means extracting visible text from the active display, circled area, or supplied image. Describing the layout and objects in a picture uses the selected model. Clipboard stores larger images as compressed snapshots. The Windows checks used controlled screen and clipboard images. Physical multi-monitor capture and macOS OCR remain unverified.
