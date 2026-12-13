# Island layout and placement walkthrough

Home now uses a 960 × 180 panel, capped to the available display width. The clock sits beside the calendar, with a 360 × 78 frosted glass feature bar directly below them. Four features are visible at once. Trackpad scrolling, mouse-wheel scrolling, and left/right arrow keys reveal the remaining features. Media sits to the left and the level and assistant controls sit to the right. Below 960 pixels, the panel reflows to 296 pixels tall. System charts remain removed.

Top attachment includes 24-pixel concave joins that connect the notch to the display edge. The floating and side placements retain their existing shapes.

Appearance Settings provides Ocean, Violet, Amber, and Graphite gradient presets, a custom color picker, and a 0–100 percent intensity control. The glow is confined to expanded Home. The resting notch remains solid black. Color and intensity persist in Island settings.

The glass finish uses a lighter neutral veil, a thin illuminated rim, and quiet inner highlights based on the second reference. Shared tokens also apply to Settings groups. The resting notch remains black.

Drag the notch to reposition it, or hold it for 440 milliseconds to open the placement guide. Release near one of the eight highlighted edge and corner targets to snap into place, or release elsewhere to float. The Island uses the pointer's release position even when the last movement has yet to render. Escape and pointer cancellation restore the previous location. A normal click opens Home. The keyboard move control supports the arrow keys.

Placement is saved relative to the display and restored after reload. Left and right attachment use rounded inward edges with concave joins. Bottom, corner, and floating placements have their own corner treatment. The activity panel follows the measured wrapper size.

On Windows, the guide uses the display's work area and the compact click-through window is restored when the gesture ends. A file drag expands the Island to the 300 × 64 drop zone specified in the widget spec. The target stays active as its contents change. The file card opens immediately, and a multi-file drop adds all accepted files to the tray. The browser preview supplies mock files and extraction results through the bridge.

When a placement drag crosses onto another display, the guide follows the pointer into that display's work area. Releasing saves the destination display and the Island's position within it. Escape restores the previous placement.

The Windows helper emits foreground process names. ChatGPT and Claude desktop focus time accumulates locally for the current day while system idle time is below one minute. Totals are saved every 30 seconds. The panel fades as either tracked app gains or loses focus.

## Verification

- The production web build and IPC checks passed. The 1920 × 1080 browser check covered fast release, corner snap, saved placement after reload, Escape, normal click, and the specified 300 × 64 drop zone. It also covered brief drag exits, mocked text extraction, and multi-file tray placement. [Placement guide](evidence/ui/island-placement-drag-1920x1080.png) · [File drop zone](evidence/ui/island-file-drop-1920x1080.png)
- An isolated Windows Electron run verified the work-area guide, mouse dragging to a floating location, corner snapping, restoration of the native hit area, Escape, and local extraction from a real text file.
- A two-work-area Windows fixture verified that releasing during display handoff saves the destination display and restores the compact window there.

- Production web build and IPC validation passed.
- Native helper compiled and emitted real foreground events.
- Browser screenshots at 1920 × 1080 were reviewed for Home, right attachment, and Settings.
- Browser checks passed for Home dimensions, right-edge placement, persistence after reload, and neutral Settings groups.
- Long-press checks passed for eight drop targets, bottom-right snapping, click suppression, reload persistence, Escape cancellation, and normal click behavior. The placement overlay was reviewed at 1920 × 1080.
- Reference layout checks passed for media and calendar alignment, the lower action dock, unclipped buttons, and Settings navigation. Updated Home and Settings screenshots were captured at 1920 × 1080.
- Broad layout checks passed at display widths of 1920, 1366, and 960 pixels. All visible buttons fit inside the shell. The 1920 × 1080 screenshot was reviewed.
- Current layout checks passed for the 1120-pixel width, calendar beside the clock, the glass bar below, gradient preset changes, custom intensity, and persistence after reload. The updated screenshot was reviewed at 1920 × 1080.
- Compact bar checks passed for the 960-pixel Home width, horizontal overflow within the feature capsule, arrow-key scrolling, top-join geometry, Settings navigation, and gradient persistence. The updated 1920 × 1080 screenshot was reviewed.

## Assumptions and limits

App usage means foreground time since tracking began, excluding extended system idle time. Browser tabs are attributed to the browser and do not count as desktop ChatGPT or Claude. The panel uses app names and elapsed time.

Live transitions between the installed ChatGPT and Claude applications and placement on every physical monitor have not been exercised in this pass. Existing model and hardware functionality was outside the layout checks.

The Windows placement run used one physical display and a simulated second work area. Physical monitor handoff and Explorer-to-Island dragging across different DPI settings remain unverified.
