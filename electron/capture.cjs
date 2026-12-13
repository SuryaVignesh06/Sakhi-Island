const { desktopCapturer } = require('electron');

async function captureScreen(display) {
  // Let Windows apply the capture exclusion before requesting pixels.
  await new Promise(r => setTimeout(r, 250));

  const scale = display.scaleFactor || 1;
  const width = Math.round(display.bounds.width * scale);
  const height = Math.round(display.bounds.height * scale);

  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width, height }
  });

  const source = sources.find(candidate => candidate.display_id === String(display.id));
  if (!source || source.thumbnail.isEmpty()) throw new Error('The requested display could not be captured');

  const pngBuffer = source.thumbnail.toPNG();
  return {
    buffer: pngBuffer,
    base64: `data:image/png;base64,${pngBuffer.toString('base64')}`,
    width,
    height
  };
}

module.exports = { captureScreen };
