# Production hardening walkthrough

## What works

- The Electron main process uses a shared sender policy for IPC invokes, events, and synchronous requests. The active main frame must be one of Sakhi’s built pages or an approved page on the current Vite port in dev mode. The existing `window.sakhi` methods and channels are preserved.
- Main attaches the desktop session header only for eligible app frames and the configured loopback backend. It removes carried session headers from other requests. The same page policy also supplies the existing permission checks and gates display capture by frame.
- The production build, bundle scan, IPC contract check, four renderer-trust tests, and native window control checks passed. A focused Electron test verified the preload backend URL, authenticated HTTP, a redirect with no session header at its destination, and opening Island Home.

## What was mocked

- The Electron test ran against two temporary loopback servers with an isolated profile and test credential.
- The screenshots use the Vite browser mock at 1920×1080. [Idle](evidence/ui/production-hardening-idle.png) measured 240×36 against the spec’s 196×36. [Home](evidence/ui/production-hardening-home.png) measured 960×180 against v5’s 700×316.

## What remains

- The full server suite passed 740 tests, skipped 7, and failed 3. The phone-permission case passed on a serial rerun. The Ollama context-window and held-request release tests failed again.
- The broader Electron smoke scripts exercised Island reopening and chat playback, then surfaced failures in the Wispr grip drag and compact Chat tab height. The focused Electron smoke passed. Installer signing and installation were outside this pass.

## Assumptions

This pass covers the Electron integration boundary. The current layouts take precedence for this cleanup because preserving the existing UI and features was explicitly requested.
