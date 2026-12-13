# ASCII Planet agent orbs

## Preview

Open [ASCII Planet](http://localhost:5173/?ascii-planet) while the Vite browser preview is running. The page centers the installed Originkit component against a black, full-window background. The Originkit source is used as installed. [1920 × 1080 preview](evidence/ui/originkit-ascii-planet-1920x1080.png)

## Agent views

Open **Agents** in the desktop app or **Settings → Agents** in the Island. VISION uses red and blue, F.R.I.D.A.Y. uses orange, E.D.I.T.H. uses blue and orange, ULTRON uses blue, and DUM-E uses white. Each orb has a shimmering ASCII surface and eyes that blink and follow the pointer. Selecting an Island agent opens a larger preview and its existing voice selection control.

The desktop and Island voice interfaces drive the speaking mouth with the existing audio level. Reduced motion gives the face a steady listening or speaking pose.

- [Island Settings](evidence/ui/ascii-planet-island-agents-1920x1080.png)
- [VISION detail](evidence/ui/ascii-planet-vision-1920x1080.png)
- [Desktop Agents](evidence/ui/ascii-planet-desktop-agents-1920x1080.png)

## Verification

The 1920 × 1080 browser run checked the rendered canvas, all five palettes on both surfaces, pointer tracking, mouth response through the Island voice bar’s playback phase, and reduced motion. The browser used mock desktop APIs and supplied audio levels. Live microphone and speaker playback remain unverified.

## Assumptions

The full-screen preview uses a query parameter so the root URL continues to open Sakhi. The request for “ice seeing” is reflected in the icy eye highlights, cursor tracking, and shimmer.
