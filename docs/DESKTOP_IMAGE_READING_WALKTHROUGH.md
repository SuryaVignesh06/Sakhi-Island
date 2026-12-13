# Desktop image and screen reading walkthrough

## What works

- Attached photos and circled screen regions have uncropped previews that preserve the source aspect ratio. The follow-up, approval, and error cards span the chat column.
- In desktop chat, attach a photo and send **Read this image**, or use **Read image** below the preview. These paths run local OCR. An explicit question about what is on the desktop screen supplies the screenshot and available OCR to the selected model. Ordinary questions about screens do not trigger capture.
- Short format follow-ups such as **Give code in Java** can keep using the most recent circled selection while it is available.
- The direct Ollama and LM Studio paths allow up to 60 seconds for response headers and 90 seconds for the first token. The previous eight-second header limit could cancel a local cold start. This change adjusts the deadline. Generation speed still depends on model and hardware.

## Verification and mocks

- In the 1920×1080 browser preview, a generated 16:9 sample kept its proportions and fit the available space. The follow-up card filled the chat column. Mock OCR and model replies verified the separate reading and screen-question paths. [Screenshot](evidence/ui/chat-image-reading.png)
- In an isolated Electron profile, Windows OCR recognized visible text in the supplied photo. A synthetic screen then went through capture and local OCR. The loopback mock model received both the image and extracted text and returned successfully after an 8.5-second header delay.

## Assumptions and remaining work

The follow-up card refers to the option, approval, and error cards in desktop chat. This phase covers desktop image and screen reading. Paired-phone screen capture, approval-bound tapping and typing, and Source Mode remain outside this phase. Real-model generation speed was not benchmarked.
