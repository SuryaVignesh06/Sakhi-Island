# Island desktop walkthrough

## Desktop

The desktop entry opens the Sakhi Island. Settings opens from Island Home with a pure black shell, the same configurable gradient as Home, a frosted sidebar and cards, and white action buttons. The shared gradient fades to black at the top and corners. Home Grid reads CPU, RAM, and laptop battery from the local desktop bridge. It links to the existing Calendar and Focus timer. Utilities in the Settings sidebar adds live CPU, RAM, and disk meters and a local JSON formatter.

## Voice and mascot

Wispr and the Island voice bar use white sound-level bars while listening and a short repeating bar animation while processing. Wispr suppresses known non-speech labels such as `(Drum roll)` and displays **No speech** when no words remain. Its Windows hit region follows the visible controls and transcript area, so the transparent parts of the overlay leave the Island clickable.

The mascot keeps its body anchored and eases each pair of eyes toward the cursor. On Windows the gaze can follow the cursor just outside the Island. Reduced-motion mode keeps the eyes centered.

## Returning to the Island

The resting mascot opens Home. The Sakhi button in Home opens the assistant within the Island. Minimize brings back the resting view. Foreground-app updates refresh only the usage badge, so they cannot replace the mascot during a click.

The center title in Now Playing opens Home, and the artwork opens the music player. Clicking the sleeping mascot wakes Sakhi and opens Home. An explicit Open Sakhi request can also restore the Island while a fullscreen app is in front. Fullscreen hiding resumes after leaving fullscreen.

## System activity

On a device with a known battery level, plugging in, unplugging, or crossing 20% on battery opens a brief Island card. Enable the clipboard assistance option to see a swatch when copying a six-digit hex color. These cards use the existing Island morph and yield to incoming calls.

A visible Windows call window can provide the app name and caller name. Accept and Decline appear when that window exposes the corresponding Windows accessibility controls. To associate a photo, open **Settings → Phone → Caller photos**, enter the caller name used by the app, choose an image, and save it. Sakhi stores a small cropped copy on the device. It displays initials for a known caller without a saved photo.

## Video Notes

Open **Settings → Video Notes** to capture playback audio and save a local transcript. The sidebar marks an active capture, which continues across Settings sections until Stop & save.

## Verification and assumptions

- Compared 1920×1080 browser screenshots of charging, call, Settings, and Video Notes against the existing Island dimensions and the requested matte palette.
- An isolated Windows Electron run accepted and declined two calls through a real native test window. Browser fixtures exercised charging, photo storage and rendering, the JSON formatter, and playback transcription and saving.
- An isolated Windows Electron run reopened Home after dragging, repeatedly opened and closed Settings, expanded the Wispr bar on hover, and verified the round camera preview could be hidden and restored while the camera stream stayed live.
- The running local backend authenticated and processed the recorded wake phrase with Parakeet, Moonshine, and Whisper. Kokoro produced non-silent audio at 24 kHz.
- Browser checks exercised the shared gradient, sidebar blur, white buttons, left and right mascot gaze, and both Wispr speech modes. A sound-only transcription fixture displayed **No speech** without presenting a transcript.
- The Windows test used the native Wispr window region to check that the microphone remained clickable and the transparent area over the Island was excluded. After starting and stopping dictation, the Island opened while Wispr stayed visible.
- At 1920×1080, a browser fixture delivered foreground-app updates between mouse-down and mouse-up four times and still opened both mascot controls. The assistant opened at the expected Island dimensions.
- Caller matching uses the name surfaced by the calling app. Contact imports, apps without detectable call windows, and physical charger transitions were outside the verified setup.
