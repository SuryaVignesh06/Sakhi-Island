# Desktop controls walkthrough

## Using the controls

Hover the mic and red notes ring to reach Mode. Clicking Mode opens the English and Code choices. Selecting Code reveals the language selector. Drag the chat header to move the open window. Close it, drag the arrow, and click it to reopen. In the island's General settings, focus an action's shortcut field and press the desired chord.

In Models, choose a provider and add each credential with Add key. Expand Model to select the model to use. Local providers use an endpoint field. When a cloud request exhausts its keys before producing a response, Sakhi can continue with an available compatible local model and shows its name.

## Verification

The production build and IPC checks passed. Browser checks at 1920×1080 covered chat, dictation modes, note expansion and widget navigation. An isolated Windows desktop run verified the mic and notes appearance, keyboard language selection, provider-specific fields, shortcut registration, dragging both chat states, and reopening after dragging. Saved screenshots include the native dictation popup and the 1920×1080 chat view in .test-temp.

A simulated provider returned HTTP 429 and 402 for successive keys before accepting the third. This passed for bearer, Google and API-key headers. The packaged Kokoro weights matched the supplied directory by SHA-256. The packaged speech engine generated a non-silent 156,044-byte WAV.

## Assumptions and remaining checks

Shortcut chords use Windows-supported accelerators. Local fallback requires a running local model that supports the request. Provider quota checks used simulated responses. Audio generation was checked independently of physical speaker output. Caching reduces repeated local model discovery, but there is no before-and-after latency measurement on the user's desktop.
