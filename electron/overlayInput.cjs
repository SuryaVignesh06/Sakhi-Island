function addOverlayRecovery(win, cancel, { shouldCancelOnBlur } = {}) {
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape' && cancel()) event.preventDefault();
  });
  win.webContents.on('render-process-gone', cancel);
  win.on('unresponsive', cancel);
  if (shouldCancelOnBlur) {
    win.on('blur', () => {
      setImmediate(() => {
        if (!win.isDestroyed() && !win.isFocused() && shouldCancelOnBlur()) cancel();
      });
    });
  }
}

module.exports = { addOverlayRecovery };
