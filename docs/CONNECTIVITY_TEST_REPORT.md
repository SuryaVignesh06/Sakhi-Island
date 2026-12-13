# Connectivity test report

The current milestone is the owner-phone LAN pairing flow. `npm run test:conn` ran 25 tests successfully on Windows with Node 24. The pairing integration uses a real encrypted listener, the phone's channel client, an HTTP API, and isolated SQLite tables. It opens fresh client connections to prove reconnect and revocation. The browser checks use fixtures for the backend and camera link. The redacted 1920×1080 capture records the existing desktop pairing layout. The Island spec has no separate reference layout for this dialog. [Automated test output](evidence/connectivity-tests.txt) · [Browser capture](evidence/connectivity-qr-1920x1080.png)

The production build and both TypeScript checks passed. The automated regressions passed for voice wake and cancellation, screen reading, clipboard authorization, mobile chat event routing, and the live music pill. The voice and chat browser checks used recorded or simulated input and backend responses. [Browser and voice check output](evidence/connectivity-browser-checks.txt)

## Required tests

The status applies to the complete criterion in the brief. Evidence for parts of a criterion appears in the notes where relevant.

| Test ID | Status | Evidence or reason |
|---|---|---|
| CONN-AUTH-01 | NOT RUN | WAN registration, code lookup and signaling are pending. LAN tests deny unauthenticated host pairing operations. |
| CONN-AUTH-02 | PASS | `test:conn` rejects invalid, idle-expired and revoked device credentials. |
| CONN-CODE-01 | NOT RUN | Stable cross-install code registry is pending. |
| CONN-CODE-02 | NOT RUN | Stable code regeneration is pending. LAN cancellation was verified. |
| CONN-CODE-03 | NOT RUN | WAN lookup and offline-owner behavior are pending. |
| CONN-CODE-04 | NOT RUN | WAN lookup limits and lockouts are pending. LAN claim throttling was verified across encrypted sessions. |
| CONN-QR-01 | NOT RUN | LAN invitation expiry, claimant proof denial and single-use collection passed. The distinct 128-bit QR token in the brief is pending. |
| CONN-QR-02 | NOT RUN | Independent confirmation numbers are pending. Both-sided consent and claimant binding passed. |
| CONN-QR-03 | PASS | `test:conn` pairs, reconnects from a fresh encrypted channel, revokes, and rejects another reconnect. |
| CONN-APPROVE-01 | NOT RUN | Cross-account approval popup is pending. |
| CONN-APPROVE-02 | NOT RUN | Guest request timeout, deny and block are pending. |
| CONN-APPROVE-03 | NOT RUN | Guest consent durations and revocation are pending. |
| CONN-SCOPE-01 | NOT RUN | Guest grants are pending. |
| CONN-SCOPE-02 | NOT RUN | Guest per-session grants are pending. LAN pairing verified that phone-supplied grants are ignored. |
| CONN-SCOPE-03 | NOT RUN | Guest grant forging tests require the cross-account grant implementation. |
| CONN-PHONE-01 | NOT RUN | Cross-account phone access is pending. |
| CONN-PHONE-02 | NOT RUN | Guest phone permission and its allow list are pending. |
| CONN-PHONE-03 | NOT RUN | Guest phone bypass tests require cross-account grants. |
| CONN-ISO-01 | NOT RUN | Three-account harness and control plane are pending. |
| CONN-ISO-02 | NOT RUN | Three-account harness and control plane are pending. |
| CONN-ISO-03 | NOT RUN | WAN room and session discovery are pending. LAN tests reject unrelated claimant proofs. |
| CONN-RC-01 | NOT RUN | Physical multimonitor and DPI input checks remain. |
| CONN-RC-02 | NOT RUN | Physical keyboard, layout and disconnect checks remain. |
| CONN-RC-03 | NOT RUN | Elevated Windows and secure desktop checks remain. |
| CONN-RC-04 | NOT RUN | The system-wide kill switch is pending. LAN socket teardown passes the revocation regression. |
| CONN-FILE-01 | NOT RUN | Full shared-root remote browsing acceptance remains. |
| CONN-FILE-02 | NOT RUN | Shared-root file path acceptance remains. |
| CONN-FILE-03 | NOT RUN | Resumable 1 GB transfers are pending. |
| CONN-FILE-04 | NOT RUN | Guest file grants and inbox are pending. |
| CONN-APP-01 | NOT RUN | Real phone and guest app control, focus and close remain unverified. |
| CONN-NET-01 | NOT RUN | WAN and forced TURN are pending. Actual encrypted loopback passed. |
| CONN-NET-02 | NOT RUN | The five-second network outage was not injected. A fresh transport reconnect passed. |
| CONN-NET-03 | NOT RUN | Packet-loss and congestion tests require the new data plane. |
| CONN-SEC-01 | NOT RUN | WebRTC fingerprint binding is pending. Existing LAN ciphertext tampering and replay tests passed. |
| CONN-SEC-02 | NOT RUN | The guest popup and remote-input exclusion require the host session implementation. |
| CONN-SEC-03 | NOT RUN | Pairing proofs and credentials stay out of request URLs and device tokens are stored as digests. A full ecosystem logging review remains. |
| CONN-UI-01 | NOT RUN | The Connectivity Settings controls in the brief are pending. Existing QR rendering and phone pairing UI have browser coverage. |
| CONN-AGENT-01 | NOT RUN | Live microphone, model and desktop actions from a physical phone remain unverified. |
| CONN-PERF-01 | NOT RUN | First-frame, input latency, outage recovery and incremental idle CPU/RAM require separate measurements. The test command's runtime is not a performance measurement of those paths. |

## Manual checklist

All eight manual scenarios are NOT RUN in this milestone. They require a physical Android phone, an iPhone with Safari, independent computers and accounts, a relayed network, or an interactive Windows desktop with lock, sleep and DPI changes. The automated clients ran on one machine.

## Working and verified

- The claimed LAN invitation requires both confirmations. A second phone using the same name and record ID cannot replace the original claimant, approve as that phone, cancel as the host, or collect its credential.
- Two-minute invitation expiry, explicit host cancellation, per-source rate limiting and one-time credential collection pass the isolated integration tests.
- An approved phone reconnects through a fresh encrypted channel. The host can revoke it, after which its credential fails authentication.

## Working but with known issues

- The LAN QR flow requires an updated mobile build for new pairings. Previously paired credentials continue through existing device authentication. The mobile binary and physical camera flow still need release testing.
- A restarted backend discards in-progress claim proofs. An interrupted response after SQLite commits a collection requires a fresh invitation.

## Not implemented or platform-limited

- Account login, cross-user unique codes and approved desktop-only guests, scoped phone sharing, PeerJS or raw WebRTC signaling and TURN, comprehensive Connectivity Settings and nearby discovery remain later milestones.
- Android system-wide hosting needs native OS permissions and device testing. The brief limits iOS hosting to a view-only native broadcast. Browser-only phone control and a cross-device input/file performance pass remain pending.
