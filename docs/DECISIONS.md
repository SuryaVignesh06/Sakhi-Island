# Connectivity decisions

| Decision | Alternatives | Reason |
|---|---|---|
| Harden the existing LAN pairing path first. | Replace it with a cloud service and WebRTC immediately. | The existing paired-phone flows depend on this path. The new transport and cross-user authorization can be developed and tested independently after the local trust boundary is sound. |
| Use a 120-second six-digit LAN invitation, followed by a phone-generated 256-bit proof. | Treat the record ID as proof or bind the phone to one encrypted socket. | A private proof survives transient transport reconnects. It is carried inside the encrypted request body, while the server keeps only its digest in memory. The short invitation still supports typing. A restart during pairing requires a fresh invitation. |
| Keep the device identity fixed beginning at claim. | Allow the phone to rename itself while the host is reading the approval. | The approved name remains tied to the original claim. The phone name is editable before manual claim and uses its detected platform name for automatic QR claim. |
| Mint the device token and complete the invitation inside one database transaction at collection. | Pre-create a device and store a plaintext token while the phone polls. | A cancelled, expired or interrupted invitation creates no active device before collection. An interrupted response after database commit requires a fresh invitation. |
| Limit LAN claim attempts by source address. | Introduce a LAN-wide lockout or a per-code lockout. | Limiting each source constrains guessing across encrypted sessions while allowing other devices on the LAN to try. The default is five per minute and can be set with `SAKHI_PAIR_ATTEMPTS_PER_MINUTE`. |
| Require the updated phone client for new pairing. | Keep accepting legacy requests authenticated by the record ID. | The old request shape would defeat claimant binding. Existing paired device tokens continue through the existing authentication path. |
