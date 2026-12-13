# Connectivity threat model

| Threat | LAN pairing milestone | Cross-account requirements |
|---|---|---|
| Code guessing and enumeration | Short-lived invitation, per-source rate limit, encrypted transport, and desktop consent. Successful claims still reveal that the short invitation was valid. | Uniform lookup responses and account, address and source-based rate limits. |
| Social engineering through approval | Only the authenticated desktop can approve and cancel. The visible name is fixed after claim and is self-reported. | Verified account identity, clear scopes, trusted host approval UI and remote input exclusion. |
| Claim theft and session hijacking | Knowing the record ID or matching the phone name cannot authorize confirmation or collection. The phone holds the proof and SQLite receives only the eventual device token digest. The phone's paired credential is still a bearer token. | Device signing keys, signed short-lived grants and session IDs, scope checks and immediate revocation. |
| Replay | The encrypted LAN channel has existing replay tests. An invitation can complete and create a device once. | Nonces, expiry and revocation checks for grants and signaling. |
| Malicious file paths | This milestone leaves existing file authorization in place. | Canonical roots and explicit traversal, symlink, UNC and oversized-transfer tests. |
| Compromised signaling provider | The LAN transport pins the desktop key. | Bind DTLS fingerprints to signed signaling and reject mismatches. TURN relays should see encrypted data. |
| Abuse of input helper | Pairing credentials require desktop approval; existing remote-control scopes are checked independently. | Validate helper requests, block control of approval surfaces, keep a host kill switch and release input on disconnect. |
| Guest bypass to the owner's phone | The WAN guest-grant system is pending. | Default-deny phone access in both host and control plane. Apply allow lists and live revocation, then test forged scopes, replay and direct device IDs. |
