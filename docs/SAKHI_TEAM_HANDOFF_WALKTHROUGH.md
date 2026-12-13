# Sakhi team and peer review

Sakhi leads the team in the desktop **Agents** page and in Island **Settings → Agents**. VISION handles strategy, F.R.I.D.A.Y. handles conversation, E.D.I.T.H. handles information and desktop work, ULTRON handles engineering, and DUM-E handles simple tasks. The ASCII orbs keep their individual colors and speaking mouths. The eyes have been removed.

Say **Hey Vision** with the local wake listener running, or start an active voice request with **Vision, …**. A call by name gets an acknowledgment. In the Island, a name-only check-in keeps that specialist for the active voice session. You can also open a specialist in Island Settings and choose **Preview voice**.

For example, try **“Vision, plan our migration and ask Ultron to review the draft.”** Sakhi can also request a review automatically for an eligible complex reply. The reviewer reads a buffered draft with tools disabled. The original author decides whether to adopt the suggestion. When accepted, the reviewer’s recommendation comes first, followed by the author’s acknowledgment and revised answer. Kokoro reads each part with its corresponding voice. If the suggestion is rejected or review is unavailable, Sakhi delivers the original draft.

## Verification

- [Island Settings at 1920 × 1080](evidence/ui/sakhi-agent-hierarchy-island-1920x1080.png)
- [Desktop Agents at 1920 × 1080](evidence/ui/sakhi-agent-hierarchy-desktop-1920x1080.png)

Browser checks used mock desktop APIs and verified the hierarchy, eye removal, a VISION check-in, voice-preview selection, and voice assignment for reviewed replies. Server tests exercised accepted and declined suggestions with a test provider. Live microphone recognition and speaker playback were outside these checks.

## Assumptions

The review runs before the reply is spoken. Agents take turns so the listener can hear each contribution. Separate speaker voices use Kokoro. Windows System Voice mode uses the local system voice.
