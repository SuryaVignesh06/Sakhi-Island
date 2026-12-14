# Sakhi Desktop v1.0

This release brings together Sakhi Island, desktop chat, local text reading, model-based image explanations, Wispr Flow, clipboard history, and recording controls.

## Desktop reliability

- “What am I using right now?” reads the foreground window directly from Windows. Opening Sakhi carries forward the app that was in front. The answer uses neither a screenshot nor a chat-model request.
- Switching focus keeps the Island open. The default Island can follow the foreground display. Dragging it to a display keeps that placement while the display is connected. The **Hide in fullscreen** setting applies to the Island’s display.
- Ordinary resizes use the Island’s bounded input region. Model loading starts with a model request. The Windows keyboard hook’s message thread delegates clipboard reads to a worker.

## Installers and platform support

- **Windows x64.** `.exe` and `.msi` installers. Windows has the native foreground lookup, OCR, and system integrations. The current workflow produces unsigned Windows installers.
- **macOS on Apple Silicon (arm64).** Open `Sakhi-1.0.0-macos-arm64.dmg` to install, or extract `Sakhi-1.0.0-macos-arm64.zip`. Allow Screen Recording, Microphone, and Camera in macOS when needed. Local OCR can use a system installation of Tesseract and English language data. Signed and notarized distribution requires configured Apple developer credentials. Windows-specific hotkeys and native automation have limited parity.
- **Linux x64.** `.AppImage` and `.deb` builds. The package smoke test uses X11. Foreground lookup can use `xdotool` on X11 and local OCR can use `tesseract` with English language data. Wayland foreground access and desktop capture depend on the compositor. Windows-specific hotkeys and native automation have limited parity.

Chat and image explanation require a configured model. The installers include Moonshine Base for offline English wake-word recognition and dictation. Spoken replies use the system voice when optional Kokoro weights are unavailable. The Windows OCR helper and local OCR do not send screen pixels to a model.

## Verification

The Windows development host passed the foreground check with independent ChatGPT and minimized Chrome fixtures. It checked zero model and capture requests, focus changes, fullscreen opt-in, normal window resize hit-testing, a simulated second monitor, and recovery after an interrupted drag. The packaged Windows app opened, started its backend, and rejected an unauthenticated API request. The backend suite passed 746 tests with seven skipped. The 1920 × 1080 browser preview used synthetic foreground data.

The desktop workflow runs packaged launch and backend access checks on Windows x64, macOS arm64, and Linux x64. It assembles a draft only after every build and smoke job passes. Check the run and signing status before public distribution.

## Public release readiness

The current packages use Electron 31.7.7, which is outside Electron’s supported releases. The bundled backend also has open dependency advisories. Keep these installers in draft while the runtime and dependencies are updated and Windows signing and Apple signing and notarization are configured. [Electron support policy](https://www.electronjs.org/docs/latest/tutorial/electron-timelines#version-support-policy)
