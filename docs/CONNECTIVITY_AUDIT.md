# Sakhi connectivity audit

## Process and transport

Electron main owns the windows, injects a desktop credential into the first-party renderer's loopback requests, and supervises the Node backend. The backend owns the pairing state, device registry, scope checks, encrypted phone listener, screen streams, and Windows input helper. The web renderers use `/api/connect` for pairing and device operations. Android uses a Capacitor web view plus native services. See `electron/main.cjs`, `server/src/routes/connect.ts`, `server/src/connect/channel`, and `apps/mobile/native`.

The existing QR conveys a LAN address, the desktop's public key and a six-digit invitation. The phone pins the key and accesses the loopback API through the encrypted LAN channel. The camera landing page hands off to the Android app. The Devices page manages pairing and permissions. Settings links to Devices. Mobile code has screen, file, app and command screens backed by real routes. Their presence describes implementation, while the test report records execution evidence.

## Findings

- Pairing status was public given a session ID. Client confirmation and credential collection relied on that same identifier. A claimant's display name also influenced whether another claim could update the same session.
- Cancellation lacked a desktop-only check at the route. Cancellation, confirmation and collection also needed one consistent ordering. The implementation minted a device before its phone collected the credential and wrote the bearer credential temporarily to SQLite.
- Each backend owns a local device registry. There is no shared account service, stable cross-install code directory, host-approved cross-account grant, WebRTC signaling, TURN service, or browser-only iOS controller in the current pairing path.
- Existing live remote control uses the backend screen stream and native helper. WebRTC throughput, scaling, idle memory and physical device input have no measurement from this audit.
