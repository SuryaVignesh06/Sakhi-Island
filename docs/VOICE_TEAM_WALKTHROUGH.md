# Sakhi voice team

Say **Developer mode** to have Ultron lead engineering requests. Say **Deep Development mode** to have Vision work through the same question independently while Ultron prepares the answer. Say **Default mode** to return to Sakhi’s usual routing. You can still address a specialist by name.

When the lead accepts a material improvement, the specialist asks to cut in, Sakhi gives them the floor, and the lead closes with the revised recommendation. The exchange plays in speaker order. The user can interrupt playback with the existing voice barge-in control. An unavailable or declined review leaves the lead’s original answer intact.

Sakhi, Vision, Friday, Edith, Ultron, and Dum-E each use a distinct built-in Kokoro voice. The Island can speak a failed turn and then resume listening in an active hands-free conversation. On cold start, Electron holds early native chat and synthesis requests briefly while the local backend begins listening.

## Verification

- The installed Kokoro model produced six distinct non-silent audio streams for the same phrase.
- On a cold Electron launch, the Deep Development greeting reached a running audio context as non-silent PCM after the backend finished starting.
- The native Island sent a final transcript through the real backend to a local Ollama model and began playing the generated answer.
- The browser check used a mock turn and test audio to verify the two mode switches, speaker order, and a spoken service error. [1920 × 1080 Island handoff](evidence/ui/voice-team-handoff-1920x1080.png)
- The server tests verified that Vision starts independently in Deep Development, that Ultron remains the lead, and that declined suggestions stay out of the reply.

## Assumptions

The character voices use stock Kokoro profiles. Each handoff occurs at a sentence boundary so both contributions are intelligible. Vision’s independent review uses the selected model without tools, so it can flag an engineering improvement without duplicating desktop actions.
