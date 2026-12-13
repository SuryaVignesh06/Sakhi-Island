# Sakhi Island aurora walkthrough

## What works

- The Island voice bar uses a layered aurora wave in place of the mercury orb. Volume changes its height. Estimated voiced pitch changes the spacing and speed of the wave. The microphone and Kokoro playback provide the audio samples. The transcript appears as it arrives, without a blinking cursor or a separate typing animation.
- Live task events drive Thinking, Searching, Planning and Working labels and their colors. The wave respects reduced motion. Listening becomes still in silence, and the wave stops drawing when hidden or closed. Drawing uses a small 2D canvas at up to 25 frames per second. The microphone meters only while the Island is listening.
- Long responses send a shorter first phrase to Kokoro, even when the model delivers the whole opening sentence at once. The rest of the reply still plays in order. This reduces how much text Kokoro has to synthesize before playback starts. End-to-end latency was not measured on the installed app.

## Verification and assumptions

- The local video guided the horizontal wave and the phase-specific color changes. The widget retains its existing shell sizes, black top edge and reduced-motion behavior. The 1920×1080 screenshot is `.test-temp/sakhi-aurora-1920x1080.png`.
- Browser tests supply audio, model events and profile data as fixtures. They check pitch variation, motion, reduced motion, phase labels, and the first Kokoro segment.
- Three warm local Kokoro runs produced the first PCM samples in 0.91–1.04 seconds for a 30-character opening phrase, versus 1.87–2.03 seconds for an 83-character sentence starting with the same phrase. This measures synthesis from text input to the first audio samples.
- Interpreted “Crocodile” as Kokoro TTS. Whole-app CPU and GPU use was not measured.

## Remaining work

- The existing local screen-reading flow stays in the Island. Drawing over a region with a pencil and opening an “Ask about this” field need the screen-selection phase. Executing on-screen changes also remains open.
