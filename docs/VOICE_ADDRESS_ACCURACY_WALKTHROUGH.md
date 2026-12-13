# Voice capture and agent addresses

With the wake listener enabled, say **“Hey ChatGPT”** for Sakhi or **“Vision, are you there?”** for VISION. Sakhi acknowledges in the configured Sakhi voice. VISION uses its own Kokoro voice and its strategy persona. The existing agent names and voice presets remain available in **Settings → Agents**.

The assistant submits a request from the completed recording. While the microphone is open, it shows the listening status and level. A missing final transcript triggers a request to repeat. The Island waits for a natural pause and keeps audio from the wake phrase when a request follows in the same breath. The voice recorder uses the configured microphone and falls back to the system default if that device was removed. In the Island, **Accurate** uses local Whisper when no custom Whisper endpoint is configured.

## Verification

- Local recognition of generated speech routed “Hey ChatGPT” to Sakhi and “Vision, are you there?” to VISION.
- Browser tests exercised microphone PCM and wake handoff, correct voice selection, and rejecting an empty final transcript as a command. [1920 × 1080 voice bar](evidence/ui/voice-address-1920x1080.png)

## Assumptions

The microphone checks used controlled audio. Recognition of the user’s live speech, physical microphone placement, and room acoustics remain unverified.
