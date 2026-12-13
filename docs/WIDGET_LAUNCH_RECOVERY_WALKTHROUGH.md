# Sakhi Island launch recovery

Open **Open Sakhi.cmd** or run `npm start` from the project folder. The launcher requests the Island Home page. It uses the compiled app and widget when both are present and starts the development renderer when either page is missing. Use `npm run electron:dev` for the explicit development workflow.

The voice bar’s close button now uses the same cancellation path as the rest of the widget. That path stops the active capture and clears the voice timers before returning to idle.

## Verified

- Launched the compiled widget with the normal desktop profile and confirmed the local backend was ready.
- Ran the isolated Electron regression for launch, hiding and reopening, voice bar close, Settings, fullscreen recovery, and renderer crash recovery. The test uses fixture backend replies and screen frames.
- At 1920 × 1080, opened Home and Settings → Agents and closed the voice bar three times without a renderer error. [Browser screenshot](evidence/ui/widget-launch-recovery-1920x1080.png)

## Assumptions

The launch check uses the current Windows desktop and saved Island placement. The development fallback was reviewed in code. Live microphone recognition was outside these launch checks.
