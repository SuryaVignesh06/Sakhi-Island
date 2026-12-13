# Settings and Agent Space

## Settings

In Island Settings, open **General** or **Appearance** and switch between **Notch** and **Floating**. The rounded selection follows the active option, with regular-weight labels in both states. Corner Radius shows the existing 22 px default. The desktop app’s **Desktop widget** preview uses the 196 × 36 px idle size from [SPEC.md](SPEC.md).

## Agent Space

Open **Agents** in the Island or the desktop app to find VISION, F.R.I.D.A.Y., E.D.I.T.H., ULTRON, and DUM-E. Agent cards show each role and its responsibilities.

- In the Island, **Use for voice** saves a built-in agent as the voice profile. Switch back through **Sakhi** to resume automatic routing. Address a different agent by name to override the saved voice profile for that turn.
- In the desktop app, each built-in agent’s examples open Chat with the corresponding `@agent` address. Custom agents remain available under **Yours**.

## Verification

The 1920 × 1080 browser run checked notch alignment, regular label weight, all five Island voice selections, persistence after reload, and an addressed chat example.

- [Notch placement](evidence/ui/settings-notch-alignment-1920x1080.png)
- [Island Agents](evidence/ui/island-agent-space-1920x1080.png)
- [Desktop Agents](evidence/ui/desktop-agent-space-1920x1080.png)

The browser used the mock desktop bridge and fixture responses for local APIs. Server tests exercised persona routing and model fallback with test providers. Live microphone input and real-provider responses remain unverified for this change.

## Assumptions

Sakhi remains the automatic voice option. The five personalities are available by default without saving any custom agent records.
