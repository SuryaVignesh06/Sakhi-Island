# Sakhi Desktop 1.0.3 Beta 1

The Sakhi website opens the branded setup guide before requesting the installer. The guide shows the selected package, explains what Sakhi does, and stays open after the browser takes over the transfer.

The release workflow now reports the actual Windows Authenticode signatures and the Mac Developer ID and notarization status. The trusted-installer build option requires valid timestamped signatures for Windows and passes the signed Mac app through Gatekeeper and stapled notarization checks before drafting a release.

For a Windows release, select `windows_only` and `require_trusted_installers` in Desktop release. That run uses Windows publisher credentials and tests the app installed by the guided EXE. An Apple Developer ID is needed for a trusted macOS release.

## Downloads

- Windows x64 offers a guided EXE and an MSI.
- Apple Silicon Mac offers a DMG and ZIP.
- Linux x64 offers an AppImage and DEB. Desktop automation availability varies by platform.

## Installer trust

Windows SmartScreen assesses downloaded files. Direct downloads signed by a trusted publisher can still show a reputation prompt for a new app. macOS uses Developer ID signing and notarization for downloads outside the Mac App Store. The draft's verification results are in the Desktop release workflow summary. [Microsoft SmartScreen reputation](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation) · [Apple notarization](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution/)
