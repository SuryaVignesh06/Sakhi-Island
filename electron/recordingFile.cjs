const fs = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const path = require('node:path');

async function openRecordingFile(folder) {
  const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ').replace(/:/g, '.');
  const file = path.join(folder, `Recording ${timestamp}-${randomUUID().slice(0, 8)}.webm`);
  const partial = `${file}.partial`;
  const handle = await fs.open(partial, 'wx', 0o600);
  let closed = false;
  let size = 0;

  async function close() {
    if (closed) return;
    closed = true;
    await handle.close();
  }

  return {
    async append(bytes) {
      let offset = 0;
      while (offset < bytes.byteLength) {
        const { bytesWritten } = await handle.write(bytes, offset, bytes.byteLength - offset);
        if (!bytesWritten) throw new Error('The recording file could not be written.');
        offset += bytesWritten;
      }
      size += offset;
    },
    async commit() {
      if (!size) throw new Error('Nothing was recorded.');
      await handle.sync();
      await close();
      await fs.rename(partial, file);
      return file;
    },
    async discard() {
      try { await close(); } finally { await fs.rm(partial, { force: true }); }
    },
  };
}

module.exports = { openRecordingFile };
