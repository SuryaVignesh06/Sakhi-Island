# Solid desktop chat walkthrough

## What works

- Desktop Side Chat, the Island chat surface, and centered Quick Ask use opaque black. Composer controls, menus, and reply cards use solid dark surfaces. Changing the app’s Liquid theme does not change these chat surfaces.
- Side Chat and Quick Ask no longer capture the desktop to paint their backgrounds. Open, focus, move, and resize operate without that capture path.
- Electron waits for the chat renderer to apply the requested mode before showing the window. Switching to Quick Ask hides the previous view until the centered bar is ready. The stowed chat arrow has a smaller visible pill within its existing 34×34 click target.

## Verification and scope

- The 1920×1080 browser preview checked black surfaces under the Liquid theme, the attachment menu, Quick Ask search results, and Escape. [Side Chat](evidence/ui/solid-side-chat.png) · [Quick Ask](evidence/ui/solid-quick-ask.png)
- This phase covers desktop chat. Recorder entry behavior and camera always-on-top and hidden-preview behavior remain a separate recording phase. The Double Ctrl key sequence itself was outside this check.
