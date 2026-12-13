# Island live voice walkthrough

## What works

- The voice aurora blends teal, cyan, blue, lilac, and peach along the lower edge. The microphone and Kokoro playback change its movement and intensity within that band. The pill stays 336×48 in the compact voice state, with a black top and a neutral rim. Settings retains its 760×500 shell. Reduced motion holds the aurora still and uses opacity for opening settings sections.
- Say “Hey Sakhi,” then talk normally. Sakhi waits for speech to finish, streams the reply through Kokoro, and listens for the next turn. Speaking during generation or playback cancels the current reply and includes the beginning of the interruption in the next transcription. “Stop talking” ends the session. An ordinary follow-up window closes after 30 seconds of silence.
- The default Kokoro voice ships with five short wake greetings. Sakhi varies the greeting with the time of day and avoids consecutive repeats. Model replies use the conversation and any saved voice instructions to adapt their tone.
- Island Settings → Agents shows circular agent tiles and an **Add agent** button. The popup holds the name, instructions, and optional parallel advisers. Open the Sakhi tile for general voice instructions. Open a saved agent and choose **Save & use**, or say “Switch to Developer mode” to activate an agent named Developer. Say “Switch to default mode” to return to Sakhi. A mode can consult up to three advisers in parallel using the selected model. The lead combines their advice and uses the existing permission flow for actions.
- The dedicated Sakhi Chat side window uses the same dark glass finish as the Island Settings sidebar.

## Verification

- The voice-widget suite passed. Focused browser checks used AudioWorklet PCM with fixture recognition, model replies, and playback. They exercised interruptions during generation and playback, spoken stop, stale-reply rejection, the agent editor, spoken mode selection, the bundled greeting audio, and the aurora at maximum input. The browser uses a local mock roster. Electron uses the backend roster already shared with the app’s Agents page.
- A backend check confirmed that two advisers start concurrently and that the selected lead receives both results and the saved instructions. Nine local speech and wake-word tests passed. Default greeting clips were generated with the installed local Kokoro model at `af_heart`, fp32, and 1.16×.
- Reviewed the 1920×1080 captures in `.test-temp/sakhi-live-aurora-1920x1080.png` and `.test-temp/sakhi-agents-1920x1080.png` against the existing shell dimensions and the black-edge rule in SPEC-v5.
- Browser checks covered the circular roster, add and edit popup, Escape and focus return, saved instructions, and adviser selection. The embedded and dedicated side-chat entry points use the shared dark glass surface. The gallery, popup and side-panel screenshots are `.test-temp/sakhi-agent-gallery-1920x1080.png`, `.test-temp/sakhi-add-agent-popup-1920x1080.png`, and `.test-temp/sakhi-dark-glass-sidebar-1920x1080.png`.

## Assumptions and remaining checks

Live voice uses Sakhi’s existing turn-based local recognition and streaming speech. Tone follows the words and conversation context. Advisers provide analysis, and the lead handles tool execution. Echo cancellation on physical speakers, microphone recognition accuracy, and end-to-end latency with the user's selected model still need a device check.

## Browser and WhatsApp voice follow-ups

“Open the current Chrome page” focuses the frontmost Chrome window. The conversation remembers its Windows handle for ten minutes, so “open a new tab” and “search for train times” reuse that window and profile. Naming Firefox, Edge, Brave, Opera or Vivaldi selects that browser. “Which Chrome tabs are open?” reads tab titles exposed through Windows accessibility. A closed remembered window produces a spoken explanation.

Opening WhatsApp asks what to do next. A messaging request asks for the missing recipient or message, then reads back the draft for confirmation. The side chat has an opaque dark backing. The voice aurora follows the display refresh while active and respects reduced motion.

Verified focus, accessible tab titles and new-tab creation with a disposable Chromium window. The WhatsApp draft and cancellation checks used simulated conversation turns. Physical microphone latency, delivery to a real contact, and individual browser installations remain device checks.

## Dashboard and quick ask

Home uses the existing 740 × 420 grid shell. The left rail opens Sakhi’s pages. CPU, RAM and disk usage come from the system bridge. The month and clock use local time, and task completion is shared with the planner. Profile settings store the greeting name and weather city. Open-Meteo supplies the temperature after a city is saved. A missing forecast displays a dash.

The centered ask bar opens with Ctrl+Shift+Space, configurable in General settings. Typed and dictated questions use the side chat. An explicit screen question from this bar includes screen context for that turn. PDF extraction stays local. Analyze with Sakhi extracts the document and sends up to 64,000 characters to the selected model.

Assumptions: the four screenshots are visual references. The home and settings retain Sakhi controls and local profile data. The video player overlays are excluded. No source URL is visible in the references. Desktop data, file extraction, and model output in the browser preview use the mock bridge.
