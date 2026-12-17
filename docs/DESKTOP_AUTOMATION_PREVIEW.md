# Sakhi Desktop 1.0.2 Preview

This preview adds a violet cursor pulse for automated clicks, a distinct caret for typing, and earlier local speech recognition. During visual planning, Sakhi samples the active window and rechecks its plan when the screen changes. Named clicks and text entry use native accessibility controls where available.

## Downloads

- Windows x64 has a guided EXE installer and an MSI.
- Apple Silicon Mac has a DMG and ZIP.
- Linux x64 has an AppImage and DEB. Availability of desktop automation varies by platform.

## Verification and permissions

Native voice clicks and typing passed on Windows and on an Apple Silicon runner. The Windows test also verified changes in captured window pixels. The hosted Apple Silicon runner returned no window images, so using live screen capture for these actions still needs verification on a Mac with Screen Recording enabled. The installers do not have provisioned release signing credentials. Your system may surface trust warnings.

[Apple Silicon voice-to-action checks](https://github.com/SuryaVignesh06/Sakhi-Island/actions/runs/50001544764) · [Stable 1.0.1](https://github.com/SuryaVignesh06/Sakhi-Island/releases/tag/v1.0.1)
