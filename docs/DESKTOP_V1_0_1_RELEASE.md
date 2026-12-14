# Sakhi Desktop v1.0.1

- The Windows Island collapses when you click outside its controls. A pinned Island and active recording controls remain open.
- Dragging the Island keeps the initial grab point as the desktop stage opens.
- Wispr Flow has soft shadows on its edge controls and panels, with separate visible and interactive regions on Windows and macOS.
- The screen recorder opens without recording. Its Pencil button lets you pick a pen, highlighter, eraser, and ink before you start. The pen responds to supported stylus pressure.
- Windows setup introduces Sakhi’s features, shows real installation progress, and can open the Island when installation finishes. The Apple Silicon DMG uses a white Sakhi-branded install window. Linux packages use the desktop’s installation flow.

## Downloads

- **Windows x64.** EXE for the guided setup or MSI for managed installs.
- **macOS Apple Silicon.** DMG with the drag-to-Applications view or ZIP.
- **Linux x64.** AppImage or DEB.

## Signing and runtime status

The build workflow supports Windows Authenticode and Apple Developer ID signing and notarization when the corresponding repository secrets are configured. Builds without these credentials can still trigger operating-system warnings. This patch uses the existing Electron runtime and dependencies. [Electron support policy](https://www.electronjs.org/docs/latest/tutorial/electron-timelines#version-support-policy)
