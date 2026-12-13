// electron/ocr.cjs — Fast Local Offline Windows WinRT OcrEngine (with optional Tesseract fallback)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

let tesseractWorker = null;

function recognizeViaSystemTesseract(buffer) {
  return new Promise((resolve, reject) => {
    const command = process.platform === 'darwin'
      ? ['/opt/homebrew/bin/tesseract', '/usr/local/bin/tesseract'].find(file => fs.existsSync(file)) || 'tesseract'
      : 'tesseract';
    const child = execFile(command, ['stdin', 'stdout', '-l', 'eng'], { timeout: 8000, maxBuffer: 256 * 1024 }, (error, stdout) => {
      if (error) reject(new Error(error.code === 'ENOENT' ? 'Install Tesseract with English language data to use local OCR.' : 'Local OCR could not read this image.'));
      else resolve(stdout);
    });
    child.stdin.on('error', () => {});
    child.stdin.end(buffer);
  });
}

async function recognizeViaNativeExe(buf) {
  const exePath = path.join(__dirname, '..', 'native', 'sakhi-native.exe');
  if (process.platform !== 'win32' || !fs.existsSync(exePath)) return null;
  const tmpFile = path.join(os.tmpdir(), `sakhi_ocr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.png`);
  try {
    fs.writeFileSync(tmpFile, buf);
    return await new Promise((resolve, reject) => {
      execFile(exePath, ['--ocr', tmpFile], { timeout: 6000, windowsHide: true }, (err, stdout) => {
        if (err) reject(new Error(err.killed ? 'Screen reading timed out.' : 'The Windows OCR helper could not start.'));
        else resolve(String(stdout || '').trim());
      });
    });
  } finally {
    try { fs.unlinkSync(tmpFile); } catch {}
  }
}

function getWorker() {
  if (tesseractWorker) return tesseractWorker;
  const langPath = path.join(__dirname, '..', 'assets', 'tessdata');
  if (!fs.existsSync(path.join(langPath, 'eng.traineddata.gz'))) return null;
  tesseractWorker = Promise.resolve().then(() => {
    const { createWorker } = require('tesseract.js');
    return createWorker('eng', 1, { langPath });
  }).catch(() => {
    tesseractWorker = null;
    return null;
  });
  return tesseractWorker;
}

async function recognizeImage(imageBufferOrBase64, nativeSupervisor) {
  try {
    let buf;
    if (typeof imageBufferOrBase64 === 'string') {
      const base64Data = imageBufferOrBase64.replace(/^data:image\/\w+;base64,/, '');
      buf = Buffer.from(base64Data, 'base64');
    } else {
      buf = imageBufferOrBase64;
    }
    if (!buf || !buf.length) return { text: '', confidence: 0, lines: [] };

    // Prefer the persistent engine, but retry locally if its pipe or OCR job fails.
    let nativeError;
    let text = null;
    try {
      const native = nativeSupervisor?.state?.ready ? await nativeSupervisor.ocrPng(buf) : null;
      if (native && !native.ok) throw new Error(native.error || 'Windows OCR failed.');
      if (native) text = String(native.text || '').trim();
    } catch (err) {
      nativeError = err;
    }
    if (text === null) {
      try { text = await recognizeViaNativeExe(buf); }
      catch (err) { nativeError = err; }
    }
    if (text === null && process.platform !== 'win32') {
      try { text = await recognizeViaSystemTesseract(buf); }
      catch (err) { nativeError = err; }
    }
    if (text !== null) {
      const cleaned = cleanOcrOutput(text);
      return {
        text: cleaned,
        confidence: cleaned ? 92 : 0,
        lines: cleaned.split(/\r?\n/).filter(Boolean).map(t => ({ text: t, box: [0, 0, 0, 0] }))
      };
    }

    // 3. Optional tesseract.js fallback if bundled
    const w = await getWorker();
    if (w) {
      const ret = await w.recognize(buf);
      const cleaned = cleanOcrOutput(ret.data.text || '');
      return {
        text: cleaned,
        confidence: ret.data.confidence || 0,
        lines: (ret.data.lines || []).map(l => ({
          text: l.text,
          box: [l.bbox.x0, l.bbox.y0, l.bbox.x1, l.bbox.y1]
        }))
      };
    }

    return { text: '', confidence: 0, lines: [], error: nativeError?.message || 'No OCR engine available' };
  } catch (err) {
    console.error('[OCR execution error]', err);
    return { text: '', confidence: 0, lines: [], error: err?.message || 'OCR error' };
  }
}

function cleanOcrOutput(raw) {
  if (!raw) return '';
  const lines = String(raw)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(l => l.trimEnd())
    .filter(l => l.trim());
  return lines.join('\n').slice(0, 16_000);
}

module.exports = { recognizeImage, cleanOcrOutput };
