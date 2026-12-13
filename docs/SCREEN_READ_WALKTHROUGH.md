# Sakhi Island screen reading walkthrough

## What works

- The Home button and spoken “read my screen” use the same Electron action. Sakhi excludes the Island from the capture and reads the display under the mouse pointer using the existing Windows OCR helper. This path makes no chat-model request and starts no full-screen glow.
- The Island keeps the full recognized text available to scroll, copy and speak. Spoken requests read the result aloud when spoken replies are enabled. An installed local system voice can start reading without waiting for Kokoro to load.
- The `ChatGPT 5s` card was an app usage timer. The Island no longer subscribes to that timer, redraws its card, or writes its tracking file.
- Repeated requests share a capture and OCR operation. Capture and native recognition failures return an error instead of leaving the Island in its reading state.

## Verification

- The widget test covers simulated capture, copying, audio, and a read that never answers. The real persistent Windows helper returned text from test images in 183–295 ms, measured from recognition dispatch to recognized text. The widget voice regression and production build passed.
- The 1920×1080 browser fixture is `.test-temp/sakhi-screen-read-1920x1080.png`. It uses the existing Island voice bar and includes the full scrollable result. The screenshot uses fixture text and does not capture the user's desktop.

## Assumptions and remaining work

- “Read my screen” reads visible text on the active display. After using Circle, the same command reads the selected area locally. Submitting an explicit question about the area uses the configured assistant.

## Screen reply and playback update

- The finished result uses the Island’s black surface with left-aligned, scrollable text and persistent Circle, Copy and Speak controls. The capture overlay keeps the freehand stroke and records which display owns the selection.
- A circled question reads the final answer aloud using the configured voice when Speak replies is enabled. Speak can replay the result. Plain OCR readback continues to prefer an installed system voice.
- A 1920×1080 browser run verified the Island dimensions, local OCR routing, the exact region passed to the bridge, final-answer playback, and replay. The question and API audio were simulated for this browser check. The authenticated local speech endpoint generated a non-silent 24 kHz reply from the cached Kokoro fp32 model while offline, and the Windows OCR helper read the test image.
- Learning rules and desktop automation passed 112 focused tests. A controlled automation fixture exercised screenshot OCR, a text-only test planner, scaled pointer input, typing, and verification with a fresh screen read.
- Browser captures are `.test-temp/sakhi-screen-read-1920x1080.png` and `.test-temp/sakhi-circled-response-1920x1080.png`. Physical speaker output, live provider latency, and cross-monitor selection in a live desktop session remain unverified.

## Continuous screen reading

“Read my screen,” “watch my screen,” and “monitor the screen” open the same local screen session. The Island reads the initial frame and updates the result when the visible text changes. It samples a small frame about once per second and requests full-size capture and OCR only when the sampled image changes. The session stays on the original display or selected region. Stop or Close ends it. Close also cancels capture and releases the Island as soon as it can be shown.

Circle selects a region for local reading or an explicit question. The initial spoken request reads aloud when spoken replies are enabled. Later changes update the text quietly, and Speak reads the latest result on demand. Screen watching does not dispatch desktop actions. An explicit automation task uses the existing action and fresh-screen verification loop.

The 1920×1080 watch capture is `.test-temp/sakhi-screen-watch-1920x1080.png`. Browser tests simulate screen changes and speech. The isolated Electron fixture uses controlled screen images with the real Windows OCR helper.

## Fullscreen and calls

The Island hides while a fullscreen app is active when the fullscreen preference is enabled. Ordinary maximized windows remain visible to Sakhi as normal desktop apps. Sakhi can display a brief alert without taking focus, and the Windows helper detects visible windows with an explicit incoming-call title. The fullscreen alert test supplies a fullscreen event and a call event to the isolated app. A separate check used a visible window titled “Incoming video call.” Real WhatsApp and Zoom calls were outside these checks.

Apps that present the call only as an internal widget or a Windows notification may expose no matching window. A complete third-party Windows notification feed requires the Windows Notification Listener capability and user consent. [Microsoft Notification Listener documentation](https://learn.microsoft.com/en-us/windows/apps/develop/notifications/app-notifications/notification-listener)
