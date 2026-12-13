# Sakhi connectivity plan

1. Harden existing owner-phone pairing. Bind confirmation and collection to the claimant, keep host approval and cancellation desktop-only, make credential issuance atomic, and verify the LAN channel and device revocation. This is the current Electron integration milestone.
2. Measure and complete the existing LAN phone controller. Validate desktop view and input, files, apps, voice commands, Settings and revocation on real hardware. Add separate coverage for iOS and a browser-only client.
3. Establish an authenticated control plane with per-install signing keys and cross-user isolation. Build the unique-code directory, on-host approvals, time-limited grants and revocation. Validate with three independent accounts.
4. Add authenticated WebRTC with signed fingerprints and self-hosted signaling and TURN. Verify relay-only sessions, reconnect, host controls, shared-root transfers and configurable scopes.
5. Add guest phone access as an explicit allow-list setting. Validate the Android host and iOS view-only path independently. Measure idle and session performance before beginning nearby discovery or AirDrop-style transfers.
