# Sakhi Island reliability walkthrough

## Settings and chat

The Settings and Sakhi buttons open their panels from both Home layouts. Compact Home switches layout based on the Island's available width, so the volume controls stay clear of the navigation buttons when docked. Grid Home also works with no media playing.

## Home volume

The Home volume slider updates in place when Windows reports a change. Drag, scroll, or use the arrow keys over the slider to adjust it. Both Home layouts have a volume control, and the mute button preserves the selected volume.

## Docking and motion

The Windows stage stays fixed during ordinary page transitions. The shell animates inward from its saved edge or corner. The native region follows the settled shell so clicks outside it reach the desktop. Reduced motion uses a crossfade. The voice wave reacts to audio and goes still with reduced motion enabled.

## Screen, files, and desktop actions

Read Screen and “read my screen” use Windows OCR with the Island hidden during capture. The result can be copied or read aloud. “Read this file” uses the most recent file dropped on the Island and extracts text locally using its full path. Selection drags no longer open suggestions. Clipboard suggestions are off by default and can be enabled in Settings.

Chat and voice use the desktop tool backend for named tasks. Each turn receives its own response stream, and the existing approval checks receive the correct request and input source.

## Voice and Kokoro

A wake-only phrase no longer triggers a redundant recognition request. When a command ends, an in-flight preview is cancelled and the command uses the local recognizer with the installed Parakeet model when available. Replies send an opening phrase to Kokoro while the rest of the answer is being generated. If Kokoro stalls before its first audio, an installed Windows voice can finish the reply. Screen and file read-aloud use the local system voice when available.

## Verification and assumptions

- The production build passed. The speech, task-routing, and trust suites passed 60 checks, with three Chrome-profile checks skipped because the test environment lacks the required profiles.
- Browser checks covered Settings and chat in both Home layouts, volume updates without leaving Home, drag to a side, corner navigation, local file extraction, and clipboard suggestions. The browser used mock system events, file contents, and replies.
- An isolated Electron run verified Settings and docked chat, the real desktop app lookup, and Windows desktop OCR against a test window. The standalone Windows OCR fixture took about 270 ms in one run. The isolated Windows session denied access to its process list, so it could report the outcome of app lookup but could not verify the Notepad launch. Kokoro produced its first audio in 1.45 seconds for a warm test phrase, down from 3.85 seconds with the old loader. The first cold phrase with cached weights took 3.82 seconds. Physical microphone-to-speaker latency and every Settings integration were outside these checks.
- The repair keeps the current compact Island design. The wide Home and mini-chat footprints in this checkout differ from the older v4/v5 wireframes. The screenshots were checked for alignment, click targets, and clipped content within the current layouts.

[Home capture](../.test-temp/sakhi-island-home-1920x1080.png) · [Settings capture](../.test-temp/sakhi-island-settings-1920x1080.png) · [Corner chat capture](../.test-temp/sakhi-island-corner-chat-1920x1080.png) · [Voice wave capture](../.test-temp/sakhi-aurora-1920x1080.png) · [OCR capture](../.test-temp/sakhi-screen-read-1920x1080.png)

## Visibility recovery

The Island appears after its controls are ready. A renderer crash recreates the native window and keeps the tray and shortcuts available. Open Sakhi from the tray or press Ctrl+Space to recover the Island after switching it off. A bottom-docked Island keeps its saved edge and sits above the Windows taskbar.

Capture temporarily hides the Island until every active capture finishes. Capture failure and timeout both release the temporary hide. Fullscreen and screen guard settings continue to control visibility.

The isolated Electron regression uses simulated capture failure and timeout and a real renderer crash. The screen-read and voice browser fixtures cover the circled response and audio controls at 1920×1080. The browser fixtures simulate the model reply. Physical speaker output and live multi-monitor capture remain unverified.

## Desktop startup, expansion, and privacy

The Windows desktop shortcut opens the source build through `Open Sakhi.cmd`. Click the idle pill to open Home. Home stays expanded when focus moves to another app, including when you open side chat. The existing outside-click setting now starts off for all profiles and can be enabled in Settings. Fullscreen auto-hide is off by default and retains an explicitly saved setting.

Placement changes refresh the native click region and keep the current Home view. The repair uses the current wide Home design in this checkout. Its 960 × 180 footprint at 1920 × 1080 differs from the older 700 × 316 Home wireframe in SPEC-v5.

Sakhi now loads local chat and Kokoro weights on demand and scans for files and installed apps when requested. Wake and dictation can still prepare their recognizers when enabled. Screen snapshots for glass refresh on interaction instead of polling. The native cursor interval is slower during normal use, runs at drag speed during placement, and stops when the Island is hidden.

The production build and IPC checks passed. The Chromium preview used mock media and system data. The Windows regression used the production renderer with a stub backend and verified a pill click, simulated focus loss and display resize, repeat launch, and the visible Island's native capture affinity. The real desktop launch was also visible with an expanded window region and `WDA_EXCLUDEFROMCAPTURE`. Physical monitor changes, individual conferencing apps, and before-and-after RAM and disk totals remain unmeasured.

[Home at 1920 × 1080](../.test-temp/desktop-repair-home-1920x1080.png) · [Privacy settings at 1920 × 1080](../.test-temp/desktop-repair-privacy-1920x1080.png)

## Reopening after close

Esc and the Windows close action return Home to the clickable pill. The system tray Quit command exits Sakhi. The Windows regression verified five Esc-and-click cycles, a native close-and-click cycle, and reopening from a second launch. The rebuilt app also started from the desktop launcher.

Hands-free wake now defaults to off when the profile has no saved choice. The isolated default profile sent no speech preload requests. If hands-free wake is enabled, startup asks the recognizer to warm only once. Physical low-RAM hardware and the reported Codex stall were outside these checks. The 1920 × 1080 browser preview uses the existing wide Home layout and mock media and system data. [Home after reopening](../.test-temp/reopened-home-1920x1080.png)

## Window transitions and code dictation

The Windows Island keeps a hit region covering both the starting and ending rectangles through a size animation. The animation no longer overshoots those bounds. The side Chat panel minimizes to a 34 × 34 edge tab. Wispr Flow stays draggable from its sidebar, active tray, and preview header within its display.

In Wispr Flow, choose Code and then Java or Python. Say “new line”, “indent”, or “dedent” when the structure is ambiguous. The bundled parsers run locally before insertion. Code with detected syntax errors stays in the editable preview. Java snippet checks cover syntax and leave type checking to the editor or compiler.

The 1920 × 1080 mock preview reopened Home after an interrupted transition. Its layout follows the current checkout. The code fixtures use transcripts and cover literals, nested Python indentation, and Java statements. Live microphone recognition and insertion into external editors were outside those fixtures.

## Outside clicks, Circle Screen, and file actions

Clicking away from Home collapses the Island to its pill. The outside-dismiss and clipboard offer settings now default to on for the requested desktop behavior. Copying text can show **Ask Sakhi** in the top bar. The banner hides the contents of the clipboard and submits a question only when clicked.

The Chat plus menu opens an interactive Circle Screen overlay above Chat. The resulting selection returns to the window that started it. The Windows regression used a fixture image for screen capture and a stub backend. It verified dismissal on focus loss, the clipboard IPC banner, and the circle attachment. The 1920 × 1080 preview used mock data. [Clipboard banner capture](../.test-temp/clipboard-ask-1920x1080.png)

File-name requests such as “search for the file names with hero” take the local file path, and “read that file” can reuse a matching file from the current conversation. Searches respect the existing folder scope. Overwrites and edits publish complete files, and edit replacements preserve literal dollar signs. The desktop typing path starts after foreground verification without an extra fixed delay. Live external-app latency and actual model replies to the circle attachment were outside these checks.

## Compact Chat and Downloads approval

The side Chat opens at 340 × 380 with resizing still available. Windows drag updates are coalesced to one per display frame, and wallpaper captures are skipped in Dark mode. Chat no longer polls for wallpaper snapshots. In Glass mode, it refreshes at the end of a drag or when reopened.

“Structure Downloads” first runs a read-only scan. The report lists the file count and categories and offers Yes or Not now. Yes triggers the action approval card in the same Chat. Allow Once moves loose files into category folders. Deny leaves the files in place. The existing Undo command can restore moved files.

The production build passed. A Windows run verified the compact dimensions, a header drag, and the preview-to-approval sequence with a stub backend. Separate backend tests verified denial and approval against temporary files. The 1920 × 1080 browser preview used mock data. GPU, RAM, and installer size were outside the measurements. [Compact Chat preview](../.test-temp/compact-chat-1920x1080.png)

## Frosted Chat, file receipts, and the Circle outline

Chat uses a stronger tint over its blurred desktop backdrop. The tint holds while the initial backdrop loads, and the on-demand capture behavior keeps the prior drag improvements.

Organization requests bypass the tool-less model fallback when the desktop service is unavailable. Successful moves alone contribute to the result. The receipt includes the folder path, actual category counts, and the number of skipped or failed files.

Circle Screen uses the measured shell rectangle for the Island outline. It attaches the crop as soon as the image is available and shares one OCR job between preview and the question. Text-only models that explicitly reject images can answer from the extracted text.

The production build passed. Windows checks verified the frosted backdrop, the approval flow, the outline width against the visible shell, and the Chat attachment using a capture fixture. File tests moved approved temporary files, confirmed that denial leaves them in place, and verified that a blocked destination reports zero moves. The real Downloads folder was outside the move tests. [Frosted Chat at 1920 × 1080](../.test-temp/compact-chat-1920x1080.png)
