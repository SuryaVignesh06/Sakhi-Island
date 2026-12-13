# Sakhi desktop widget review

Double-click **Open Sakhi.cmd** in the project folder to launch the compiled Windows app. This launcher uses the Electron runtime in the checkout. The existing Windows installer is a separate build.

| Area | Result |
| --- | --- |
| Chat | The composer stays visible. Attachments, voice, send and stop share one row. The header opens the model selector and closes the panel. Chromium checks passed for partial replies, cancellation, ignoring late tokens, provider errors, retry and explicit screen attachment. An isolated Electron test opened the side window, streamed a fixture response, closed it, and reopened the same conversation. |
| Charts | The main app and widget use locally bundled Chart.js. Line, bar, pie and doughnut charts support pointer inspection and an expandable data table. The renderer accepts numeric series and labels. An invalid configuration displays its source text. Both renderers passed browser checks. |
| Music | Home and the Music destination open the previous 460 × 296 cover-flow panel, with album art, lyrics, volume, transport controls and the slim time strip. The compact now-playing pill remains available. Keyboard seeking and returning home passed with a simulated media session. |
| Calling Sakhi | The local speech recognizer identified the recorded “Hey Sakhi” phrase. The trimmed 0.92-second clip took 702 ms to recognize on this machine. Separate voice tests checked microphone cleanup, interruption, follow-up listening, partial speech playback and reduced motion. |
| Wispr Flow | The Dictation and Notes tabs support keyboard navigation. Tests exercised code formatting mode, language selection, editing, closing, and cancelling a pending system-audio request. A late permission grant released its tracks. Interim recognition now allows a pending preview to finish. The dedicated Windows dictation panel also recorded fixture audio through Electron, transcribed it through the authenticated local service and displayed the resulting text. |
| Screen reading | Windows OCR recognized a local image using the persistent helper. Browser checks verified that ordinary reading and extraction stay local, selected-area questions open in chat, and on-demand speech uses the completed reply. Capture errors and timeouts recover. |
| Home and tools | Browser checks covered navigation, settings, clipboard search and pin, focus, calendar, file drop, extraction, tray removal, and capture error feedback. The Windows integration checks covered Island visibility recovery and phone pairing invitation creation, QR display and cancellation. |

## Verification

The production build, IPC binding check and production bundle check passed. The full backend suite passed 722 tests, with zero failures. Three tests require two or more local Chrome profiles and were skipped. The screen-reader, chat, voice and native Electron checks used isolated profiles or controlled fixtures.

## Assumptions and remaining limits

The requested previous music panel takes precedence over the mini-player drawing in the v5 spec. The chat update follows the documented interaction for viewing a chart and its values. [OpenAI chart reference](https://help.openai.com/en/articles/8437071-data-analysis-with-chatgpt)

Recorded speech verifies the local recognition path. Accuracy with the user's microphone, background noise and accent needs a live session. Actual streaming from each user's configured chat provider, third-party app paste, meeting audio capture, playback on a physical media device and completed pairing with a physical phone remain unverified. Browser tests use simulated files, media, assistant responses and system events.

## Screenshots at 1920 × 1080

[Chat and chart](../.test-temp/stabilization-chat-1920x1080.png) · [Restored music](../.test-temp/stabilization-music-1920x1080.png) · [Wispr Flow](../.test-temp/stabilization-wispr-1920x1080.png) · [Voice](../.test-temp/sakhi-voice-1920x1080.png) · [Home](../.test-temp/stabilization-home-1920x1080.png) · [Settings](../.test-temp/stabilization-settings-1920x1080.png)

## December 4 UI refinement

In **Settings → Sakhi AI**, choose a provider from the aligned menu, then choose a model card and use **Save model**. The menu includes every supported provider and fits the visible settings area. OpenRouter retains its All, Free and Paid filters. The model cards and controls use the neutral light and dark treatments from the supplied screenshots.

Wispr Flow uses a compact Cancel, waveform and Stop strip during capture. The center bars respond to recorded audio and hold still when reduced motion is enabled. Once processing finishes, the transcript appears in an editable card with Copy, Listen, Paste and Hide. The format and language menus expand inside the shaped window. The shortcut hint inherits the action button font.

Back from Settings returns to Home. Close returns to the idle Island or now-playing pill. Outside clicks dismiss the unpinned Island while preserving the Settings model picker and existing capture workflows.

### Assumptions and checks

The listening and result references apply to Wispr Flow. The supplied result image guided colors and hierarchy. The card retains Sakhi's transcript actions. The browser preview uses the mock provider catalog. The production build and browser regression suite passed, including provider alignment, model cards, navigation, and outside-click dismissal. An isolated Electron run verified the side-chat-to-Island handoff, Settings Back, and Close. The live microphone and external paste target still depend on the user's Windows session.

[Provider menu](../.test-temp/review-provider-menu-1920x1080.png) · [OpenRouter cards](../.test-temp/review-openrouter-cards-1920x1080.png) · [Wispr result](../.test-temp/stabilization-wispr-1920x1080.png)

The dedicated Electron dictation test replayed a recording, detected movement in the center bars, clicked Stop, and displayed the transcript. [Native listening strip](../.test-temp/review-wispr-listening-native.png)

## Windows launcher

Double-click **Open Sakhi.cmd** in the project folder to open the Island at Home. An explicit launch restores the running Island if it was hidden. If a second launch arrives during startup, Sakhi opens Home when startup finishes. The launcher reports missing build files. The Electron regression check verified both a fresh launch and a second launch after hiding the Island.

## Detached placement repair

Detached mode now applies at every edge and corner. The existing 10px top inset is used on all detached edges. Dragging uses the shell's screen position when the native stage expands. A 1920 × 1080 browser test and an isolated Electron test verified all four corner insets against the Windows work area. The production build passed.

Mascot containers and SVGs explicitly use transparent backgrounds with no shadow or filter. The user's reported square colored glow still needs confirmation in their live session because the exact artifact was not reproduced in the test screenshot.

Assumption: “replace” means repositioning the widget by dragging.
