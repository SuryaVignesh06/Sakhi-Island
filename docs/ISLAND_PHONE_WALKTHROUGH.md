# Sakhi Island phone pairing

## Where to find it

Open Sakhi from this workspace with `npm start`. In the top-center Island, expand Home and choose the phone icon. You can also open **Settings → Phone**. Select **Show QR and code** to create a temporary invitation.

Scan the QR with the phone camera to open Sakhi's pairing page, or type the connection code into the Sakhi phone app. When the named phone requests access, select the permissions you want to grant and choose **Allow pairing**. Confirm on the phone to complete the connection. **Cancel invitation** invalidates the code. Closing the section also cancels an unfinished invitation.

## Verification and assumptions

- The 1920×1080 browser screenshot was checked against the existing 760×500 Settings shell. The QR, connection code, countdown, and cancel action fit within it. The preview tests use a fixture phone and verify explicit permission selection.
- The Windows Electron test opened the same `widget.html` used by `npm start`, created an invitation against a live backend with a test database, drew the QR, and cancelled it. The connectivity suite also passed all 25 tests. A physical phone was unavailable for testing.
- The phone uses Sakhi's existing encrypted pairing service. Both devices need a network path to the desktop, and the browser landing page hands off to the Sakhi phone app.
- Both screen control and file access default to off for each invitation. The temporary phone code is separate from the proposed desktop-to-desktop invitation flow.
- The launch script now prints Electron's failure code if startup exits before normal shutdown.
