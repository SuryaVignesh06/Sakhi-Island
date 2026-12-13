# Hands-free voice and model catalogue

A bare wake starts a built-in greeting. The default Kokoro voice ships with the greeting already synthesized. Other Kokoro voice or speed selections generate their own greeting. The island opens capture after playback, feeds recorded PCM to the local recognizer, and sends the resulting request through its existing command and model handlers. Closing the voice session cancels follow-up capture. Chat Live reuses its capture engine across turns and checks each transcription against the current turn.

The provider picker reserves space for scrollable results below the API key and search controls. Changing providers resets the filter and search. The desktop check counted 477 OpenRouter entries and measured a visible scroll region before taking the 1920×1080 screenshot.

## Verification

The packaged desktop widget received a wake transcript with greeting synthesis requests blocked, produced audible output, reopened capture, and recognized “Thank you” from a recorded microphone input using local STT. A separate Chat Live check completed two consecutive spoken greeting exchanges with controlled STT transcripts and real Kokoro. These checks did not exercise the user's physical audio devices or personal API keys.
