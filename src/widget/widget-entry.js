// src/widget/widget-entry.js — Entry point for widget.html
// Conditionally loads mock-bridge ONLY when SAKHI_MOCK=1 at build/dev time.
import '@fontsource/geist-pixel/400.css';
import './voice-bar.css';
import './edge-glow.css';
import './wispr-flow.css';
import './cam-pip.css';

async function boot() {
  const isMock = typeof __SAKHI_MOCK__ !== 'undefined' && __SAKHI_MOCK__ === true;
  if (isMock) {
    await import('../mock-bridge.js');
    document.documentElement.setAttribute('data-sakhi-mock', 'true');
  }

  const params = new URLSearchParams(window.location.search);
  if (params.get('recordingInk') === '1') {
    document.documentElement.dataset.recordingInk = '';
    const { mountRecordingInk } = await import('./recording-ink.js');
    const api = window.sakhi?.record?.ink;
    const ink = mountRecordingInk({ onDismiss: () => api?.dismiss() });
    const unsubscribe = api?.onChange(change => {
      if (change === 'clear') ink.clear();
      else ink.setTool(change);
    });
    const tool = await api?.get();
    if (tool) ink.setTool(tool);
    window.addEventListener('pagehide', () => { unsubscribe?.(); ink.close(); }, { once: true });
    return;
  }
  if (params.get('camPip') === '1') {
    const { mountCameraPip } = await import('./cam-pip.js');
    mountCameraPip();
    return;
  }
  if (params.get('edgeGlow') === '1') {
    const { mountGeminiEdgeGlow } = await import('./edge-glow.js');
    mountGeminiEdgeGlow();
    return;
  }

  if (params.get('mode') === 'wispr') {
    const { initWisprFlow, toggleWisprOpen } = await import('./wispr-flow.js');
    initWisprFlow({ dedicatedWindow: true });
    toggleWisprOpen(true);
    window.sakhi?.win?.wisprReady?.();
    return;
  }

  if (params.get('mode') === 'chat') {
    const { initSideChatWindow } = await import('./chat-window.js');
    initSideChatWindow({ standalone: true });
    return;
  }

  if (params.get('mode') === 'models') {
    const { mountModelPopup } = await import('./model-popup.js');
    await mountModelPopup({ standalone: true });
    window.sakhi?.models?.ready?.();
    return;
  }

  const [{ initWidget }, { initFloatWindow }] = await Promise.all([
    import('./widget.js'),
    import('./float-window.js')
  ]);

  const appEl = document.getElementById('app');
  const isFloat = params.get('mode') === 'float';
  if (isFloat) {
    initFloatWindow(appEl);
  } else {
    initWidget(appEl);
    window.sakhi?.win?.ready?.();
  }
}

boot();
