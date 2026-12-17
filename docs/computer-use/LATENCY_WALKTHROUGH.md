# Sakhi desktop automation latency

17 December 2026

## Reference architecture

| Reference | What reduces delay |
| --- | --- |
| Freefall screen capture | The capture layer downscales frames and compares them with the previous image. It delivers changed frames plus a heartbeat. The frame ring keeps bounded history and wakes consumers when a frame arrives. [Capture gate](https://github.com/walidboulanouar/freefall/blob/4ddb9ab5ba59b7576f63ae4d8a7423344bd25bee/src/freefall/capture/gate.py) · [Frame ring](https://github.com/walidboulanouar/freefall/blob/4ddb9ab5ba59b7576f63ae4d8a7423344bd25bee/src/freefall/capture/ring.py) |
| Freefall voice and planning | The push-to-talk pipeline uses voice activity detection, checks partial intent, and can begin final decoding during the quiet interval. There is a separate realtime path that forwards audio and the newest eligible frames to the model. Explicit commands have a local parser. The planning path streams commands through its decision and execution layers. [Voice pipeline](https://github.com/walidboulanouar/freefall/blob/4ddb9ab5ba59b7576f63ae4d8a7423344bd25bee/src/freefall/audio/voice.py) · [Local command parser](https://github.com/walidboulanouar/freefall/blob/4ddb9ab5ba59b7576f63ae4d8a7423344bd25bee/src/freefall/instant.py) · [Realtime path](https://github.com/walidboulanouar/freefall/blob/4ddb9ab5ba59b7576f63ae4d8a7423344bd25bee/src/freefall/live/agent.py) |
| OpenAI Skydive | The public description attributes the improvement to live desktop video, streamed audio tokens, and a rebuilt inference and desktop input stack. OpenAI reports about two minutes per OSWorld 2.1 task versus eleven minutes for its previous computer-use path with the same model. [OpenAI technical description and benchmark](https://openai.com/index/meet-skydive/#how-we-built-this) |

Freefall was reviewed from its public source. The Skydive comparison uses OpenAI's public description and reported benchmark.

## Sakhi changes in this phase

- Wake checks run when fresh PCM arrives. The command endpoint measures quiet from the last voiced frame so the voice detector's hangover and the endpoint threshold overlap. A 256 ms pause inside a synthetic command kept listening. Replaying the previous caller behavior on the same 64 ms frames ended the turn after 1,024 ms of quiet. The revised caller ended it after 576 ms, saving 448 ms before transcription.
- “Move the mouse cursor to the Search button” can resolve a named Windows accessibility control and move the pointer without a provider call. Ambiguous targets ask for clarification. The native helper checks the active window, target, and cursor coordinates. A single verified move finishes without a follow-up screenshot.
- Double-click retains the Windows inter-click interval and drops the trailing 70 ms pause. Step-by-step tasks reuse the already captured and verified observation for the next decision. Named clicks and literal typing continue through Sakhi's existing accessibility and approval paths.

## Verification

- Production build and IPC checks passed. The targeted backend suites passed 117 tests. The full backend run hit the previously reported paired-phone route test timeout. [Existing GitHub issue](https://github.com/SuryaVignesh06/Sakhi-Island/issues/7)
- The Windows native form fixture verified that the pointer reached the Music checkbox while its checked state stayed false. The same command through the screen action returned verified completion without a model. Native typing, selection, scrolling, and change verification also passed.
- The browser voice suite passed with synthetic audio and mock transcript responses. It covered command timing, cancellation, fallback speech, and reduced motion. The 1920 × 1080 Island screenshot was checked against the existing black shell and waveform design.

## Assumptions and open work

This phase targets latency in Sakhi's Windows desktop path. Sakhi still uses final transcription to dispatch voice commands. Broader desktop tasks use the existing selected API or local model and verified observations. Continuous audiovisual sessions, native Mac and Linux pointer support, live provider and microphone benchmarks, and a head-to-head comparison with Skydive remain unverified or outside the implemented phase.

## Next phase – voice and live accessibility

The Island and continuous Side Chat can begin local speech recognition after 256 ms of quiet. Resumed speech cancels the outstanding recognition. Sakhi can reuse the result only when the final trimmed PCM is identical. The Island continues to request the backend speaker verdict on that same audio. Input still starts after the turn ends and the usual desktop action checks pass.

On Windows, explicit named clicks and typing look up the current foreground control through accessibility before requesting pixels. The existing OCR or selected-model path can handle missing semantic targets. The Windows accessibility worker stays loaded between calls and runs them in order. A verified operating-system readback can complete a single checkbox click or text entry immediately. A click with no observable effect stops for the user to check the result.

On Apple Silicon, the release preparation script builds a native helper using macOS Accessibility APIs. It resolves controls in the foreground window, rechecks the target before pressing it or writing literal text, and reports missing permission through the existing desktop error path. Enable Sakhi in **System Settings → Privacy & Security → Accessibility** on the target machine. Native Mac compilation, permission attribution and real application behavior require an Apple Silicon test run. [Apple Accessibility API](https://developer.apple.com/documentation/applicationservices/axuielement_h?changes=_5)

### Windows benchmark method

Synthetic spoken commands were fed in real time through the Island voice endpoint, decoded by the local Parakeet model, routed through Sakhi's desktop tool, and verified on a separate Windows test form. Timing ends when the action returns verified completion. This measures a spoken-command pipeline on this computer. It does not measure physical microphone conditions, multi-app planning or Skydive parity.

| Windows fixture | Early decode off | Early decode on |
| --- | ---: | ---: |
| “Click Music” until the checkbox changed | 2.77 s | 2.56 s |
| “Type Hello World in the full name field” until the value matched | 3.24 s | 2.89 s |

Each cell is one warmed trial measured from the last voiced frame. The first click in the same process took 4.76 s and is excluded from the table. With early decode on, the transcript arrived 158 ms after the endpoint for the click and 433 ms for typing. The build and 110 targeted backend tests passed.

The browser voice checks also covered cancellation on resumed speech, whether the final audio matched, chat speech interruption, and reduced motion at 1920 × 1080. This phase uses live on-demand accessibility observations. It does not introduce a continuous screen-video feed.

## Live foreground window frames

When visual planning is active, Sakhi samples the target window every 500 ms and retains only the latest changed frame in memory. If the window changes while the selected model is deciding, Sakhi discards the pending action and replans from the newer view. It stops sampling before input or confirmation. Windows sampling stays passive when another window becomes active. On Mac, the helper captures the uniquely matched foreground window through ScreenCaptureKit when the system grants Screen Recording access.

Named controls still use live accessibility and direct native verification. Both Windows checkbox clicks and literal typing can now return as soon as the application exposes the expected state. The existing fallback wait still covers delayed controls.

The Windows test form verified a changed pixel frame and accessibility state, then stopped the sampler. On the same synthetic speech and local Parakeet benchmark used above, warmed click verification took 2.12 seconds and typing took 2.29 seconds from the last voiced frame. The first click in that run took 6.34 seconds. The build and 111 targeted backend tests passed.

### Pointer feedback and macOS release verification

The existing click-through ScreenGlow window displays a violet target marker for clicks and a slim marker for text entry. It uses the target's display, fades under reduced motion and starts alongside dispatch. Named commands still use the native accessibility result to verify completion. Pointer feedback does not move or replace the user's cursor.

The [Apple Silicon CI run](https://github.com/SuryaVignesh06/Sakhi-Island/actions/runs/50001544764) verified a checkbox click at 2.31 seconds and text entry at 0.82 seconds from the last voiced frame. The hosted runner returned no window pixels. On a signed-in Apple Silicon desktop with Accessibility and Screen Recording granted, run the same fixture with `node --import tsx scripts/test-mac-voice-action.mjs /path/to/VoiceAutomationFixture.app --require-live-screen`. The strict check requires a frame from the exact fixture process and a changed frame after each verified action. The GitHub workflow contains the fixture bundle build and pinned model setup.
