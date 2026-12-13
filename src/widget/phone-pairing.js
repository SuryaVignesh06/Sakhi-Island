import { apiBase, connect } from '../connect/api.ts';
import { cameraPairingLink, connectionCode } from '../connect/host.ts';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function formatDeviceSeen(device) {
  if (device.online) return `Online · ${device.platform || device.kind || 'Phone'}`;
  if (!device.lastSeenAt) return `${device.platform || device.kind || 'Phone'} · Waiting`;
  const mins = Math.max(0, Math.round((Date.now() - new Date(device.lastSeenAt).getTime()) / 60000));
  const ago = mins < 1 ? 'just now' : mins < 60 ? `${mins}m ago` : `${Math.round(mins / 60)}h ago`;
  return `${device.platform || device.kind || 'Phone'} · Seen ${ago}`;
}

class PhonePairing extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `
      <div class="settings-group glass-surface phone-pair-card">
        <div class="settings-item phone-pair-hero">
          <div class="settings-item-text">
            <div class="settings-item-label">Pair a phone</div>
            <div class="settings-item-desc">Scan QR, enter code, or open the URL on your phone — opens in Sakhi app or right in the browser.</div>
          </div>
          <button type="button" class="glass-inset settings-pill-btn phone-show-qr-btn" data-start>Show QR and URL</button>
        </div>
        <p class="settings-item-desc phone-pairing-status" role="status"></p>
        <div class="phone-pairing-details" hidden>
          <div class="phone-pairing-invitation">
            <img alt="Sakhi phone pairing QR code" hidden>
            <output aria-label="Connection code"></output>
          </div>
          <div class="phone-pairing-url-row" hidden>
            <input type="text" readonly class="settings-glass-input phone-url-input" data-url-input aria-label="Phone connection URL" />
            <button type="button" class="glass-inset settings-pill-btn phone-copy-url-btn" data-copy-url>Copy URL</button>
          </div>
          <div class="phone-pairing-consent" hidden>
            <button type="button" class="glass-inset settings-pill-btn" data-scope="remote" aria-pressed="false">Allow screen control</button>
            <button type="button" class="glass-inset settings-pill-btn" data-scope="files" aria-pressed="false">Allow file access</button>
            <button type="button" class="glass-inset settings-pill-btn" data-approve>Allow pairing</button>
          </div>
          <button type="button" class="glass-inset settings-pill-btn" data-cancel>Cancel invitation</button>
        </div>
      </div>
      <div class="settings-group glass-surface phone-devices-wrap" data-devices-wrap>
        <div class="phone-devices-head">
          <h3>Connected phones</h3>
        </div>
        <div data-devices-list>
          <p class="phone-devices-empty">Checking connected phones…</p>
        </div>
      </div>`;
    this.api = window.sakhiPairingPreview ?? connect;
    this.startButton = this.querySelector('[data-start]');
    this.approveButton = this.querySelector('[data-approve]');
    this.status = this.querySelector('[role="status"]');
    this.devicesList = this.querySelector('[data-devices-list]');
    this.pendingPinFor = null;
    this.pinError = '';
    this.deviceError = '';
    this.startButton.onclick = () => void this.start();
    this.approveButton.onclick = () => void this.approve();
    this.querySelectorAll('[data-scope]').forEach(button => {
      button.onclick = () => button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') === 'false'));
    });
    this.querySelector('[data-cancel]').onclick = () => void this.cancel();
    this.devicesRefreshTimer = null;
    this._onDevicesChanged = () => { void this.loadDevices(); };
    window.addEventListener('sakhi:devices:change', this._onDevicesChanged);
    void this.loadDevices();
    this.devicesRefreshTimer = setInterval(() => {
      if (this.isConnected && !this.pendingPinFor) void this.loadDevices();
    }, 4500);
  }

  disconnectedCallback() {
    clearTimeout(this.poll);
    clearInterval(this.devicesRefreshTimer);
    window.removeEventListener('sakhi:devices:change', this._onDevicesChanged);
    this.run = null;
    const session = this.session;
    this.session = null;
    if (session && !['completed', 'expired', 'cancelled'].includes(session.state)) {
      void this.api.cancelPairing(session.id).catch(() => {});
    }
  }

  async loadDevices() {
    if (!this.devicesList || typeof this.api?.devices !== 'function') {
      if (this.devicesList) {
        this.devicesList.innerHTML = '<p class="phone-devices-empty">No phone connected yet.</p>';
      }
      return;
    }
    try {
      const data = await this.api.devices();
      if (!this.isConnected) return;
      const devices = Array.isArray(data?.devices) ? data.devices.filter((d) => !d.isHost) : [];
      const scopes = Array.isArray(data?.scopes) ? data.scopes : [];
      this.renderDevices(devices, scopes);
    } catch {
      if (!this.isConnected) return;
      this.devicesList.innerHTML = '<p class="phone-devices-empty">No phone connected yet.</p>';
    }
  }

  renderDevices(devices, scopes) {
    if (!this.devicesList) return;
    if (!devices.length) {
      this.devicesList.innerHTML = '<p class="phone-devices-empty">No phone connected yet. Show QR and URL above to connect one.</p>';
      return;
    }
    this.devicesList.innerHTML = devices.map((d) => {
      const pinAsk = this.pendingPinFor && this.pendingPinFor.deviceId === d.id;
      const permsHtml = scopes.map((s) => {
        const on = d.permissions?.[s.id] === true;
        return `
          <div class="phone-perm-row">
            <span>${esc(s.label)}</span>
            <button
              type="button"
              role="switch"
              aria-checked="${on ? 'true' : 'false'}"
              aria-label="${esc(s.label)} for ${esc(d.name)}"
              class="toggle-switch ${on ? 'active' : ''}"
              data-dev-perm="${esc(d.id)}"
              data-scope-id="${esc(s.id)}"
              data-next="${on ? 'false' : 'true'}"
            ><span class="toggle-thumb"></span></button>
          </div>`;
      }).join('');
      return `
        <div class="phone-device-card" data-device-id="${esc(d.id)}">
          <div class="phone-device-head">
            <div class="phone-device-info">
              <span class="phone-device-name">${esc(d.name)}</span>
              <span class="phone-device-meta">
                <i class="phone-device-dot ${d.online ? 'is-on' : ''}" aria-hidden="true"></i>
                ${esc(formatDeviceSeen(d))}
              </span>
            </div>
            <button type="button" class="phone-disconnect-btn" data-disconnect="${esc(d.id)}" data-dev-name="${esc(d.name)}">Disconnect</button>
          </div>
          ${permsHtml ? `<div class="phone-perms-list">${permsHtml}</div>` : ''}
          ${pinAsk ? `
            <form class="phone-pin-row" data-pin-form="${esc(d.id)}">
              <input type="password" inputmode="numeric" placeholder="Enter Sakhi PIN to allow security" aria-label="Sakhi PIN" data-pin-input autocomplete="off" />
              <button type="submit" class="glass-inset settings-pill-btn">Verify</button>
              <button type="button" class="glass-inset settings-pill-btn" data-pin-cancel>Cancel</button>
            </form>
          ` : ''}
          ${this.deviceError ? `<p class="phone-perm-error" role="alert">${esc(this.deviceError)}</p>` : ''}
          ${pinAsk && this.pinError ? `<p class="phone-perm-error" role="alert">${esc(this.pinError)}</p>` : ''}
        </div>`;
    }).join('');

    this.devicesList.querySelectorAll('[data-disconnect]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-disconnect');
        const name = btn.getAttribute('data-dev-name') || 'Phone';
        if (id) void this.disconnectDevice(id, name, btn);
      });
    });

    this.devicesList.querySelectorAll('[data-dev-perm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-dev-perm');
        const scopeId = btn.getAttribute('data-scope-id');
        const next = btn.getAttribute('data-next') === 'true';
        if (id && scopeId) void this.toggleDevicePermission(id, scopeId, next, btn);
      });
    });

    const pinForm = this.devicesList.querySelector('[data-pin-form]');
    if (pinForm) {
      pinForm.querySelector('[data-pin-cancel]')?.addEventListener('click', () => {
        this.pendingPinFor = null;
        this.pinError = '';
        void this.loadDevices();
      });
      pinForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = pinForm.querySelector('[data-pin-input]');
        const pin = input?.value?.trim() || '';
        if (!pin || !this.pendingPinFor) return;
        void this.submitPinPermission(pin);
      });
    }
  }

  async toggleDevicePermission(deviceId, scopeId, value, btn) {
    if (typeof this.api?.setPermissions !== 'function') return;
    this.deviceError = '';
    btn.disabled = true;
    try {
      await this.api.setPermissions(deviceId, { [scopeId]: value });
      this.pendingPinFor = null;
      this.pinError = '';
      await this.loadDevices();
    } catch (error) {
      if (error?.body?.code === 'OWNER_AUTH_REQUIRED' || error?.status === 401) {
        this.pendingPinFor = { deviceId, scopeId, value };
        this.pinError = '';
        await this.loadDevices();
      } else {
        this.deviceError = error?.message || 'Could not update permission.';
        await this.loadDevices();
      }
    } finally {
      if (btn.isConnected) btn.disabled = false;
    }
  }

  async submitPinPermission(pin) {
    const req = this.pendingPinFor;
    if (!req) return;
    try {
      const base = typeof apiBase === 'function' ? apiBase() : 'http://127.0.0.1:3007';
      const r = await fetch(`${base}/api/trust/auth/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin, purpose: 'settings' }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok || !body?.proof) {
        this.pinError = body?.error || 'Incorrect PIN.';
        await this.loadDevices();
        return;
      }
      await this.api.setPermissions(req.deviceId, { [req.scopeId]: req.value }, body.proof);
      this.pendingPinFor = null;
      this.pinError = '';
      await this.loadDevices();
    } catch (error) {
      this.pinError = error?.message || 'Could not verify PIN.';
      await this.loadDevices();
    }
  }

  async disconnectDevice(deviceId, name, btn) {
    if (typeof this.api?.disconnect !== 'function') return;
    this.deviceError = '';
    btn.disabled = true;
    try {
      await this.api.disconnect(deviceId);
      if (this.session && ['completed', 'expired', 'cancelled'].includes(this.session.state)) {
        this.session = null;
      }
      this.startButton.disabled = false;
      this.status.textContent = `${name} disconnected. Click Show QR and URL to connect again with a new URL.`;
      await this.loadDevices();
    } catch (error) {
      this.deviceError = error?.message || `Could not disconnect ${name}.`;
      btn.disabled = false;
      await this.loadDevices();
    }
  }

  async start() {
    this.startButton.disabled = true;
    this.querySelectorAll('[data-scope]').forEach(button => button.setAttribute('aria-pressed', 'false'));
    const run = {};
    this.run = run;
    this.status.textContent = 'Creating an invitation…';
    try {
      const { session } = await this.api.openPairing();
      if (this.run !== run) {
        await this.api.cancelPairing(session.id);
        return;
      }
      this.session = session;
      await this.update(session, run);
    } catch (error) {
      if (this.run === run) {
        this.status.textContent = error.message || 'Could not create an invitation.';
        this.startButton.disabled = Boolean(this.session);
      }
    }
  }

  async update(session, run) {
    if (this.run !== run) return;
    this.session = session;
    const details = this.querySelector('.phone-pairing-details');
    const terminal = ['completed', 'expired', 'cancelled'].includes(session.state);
    details.hidden = terminal;
    if (terminal) {
      this.startButton.disabled = false;
      this.status.textContent = session.state === 'completed'
        ? `${session.claim?.name || 'Phone'} connected.`
        : session.state === 'expired' ? 'Code expired. Generate a new invitation.' : 'Invitation cancelled.';
      if (session.state === 'completed') void this.loadDevices();
      return;
    }

    const qr = details.querySelector('img');
    details.querySelector('.phone-pairing-invitation').hidden = Boolean(session.claim);
    const code = connectionCode(session.addresses?.[0], session.code) || session.code;
    details.querySelector('output').textContent = code;
    const urlRow = details.querySelector('.phone-pairing-url-row');
    const urlInput = details.querySelector('[data-url-input]');
    const copyUrlBtn = details.querySelector('[data-copy-url]');
    const shareUrl = session.url ? cameraPairingLink(session.url) : '';
    if (urlRow && urlInput) {
      urlRow.hidden = !shareUrl || Boolean(session.claim);
      if (shareUrl && urlInput.value !== shareUrl) urlInput.value = shareUrl;
      if (copyUrlBtn && !copyUrlBtn.dataset.bound) {
        copyUrlBtn.dataset.bound = '1';
        copyUrlBtn.addEventListener('click', async () => {
          const val = urlInput.value;
          if (!val) return;
          try { await navigator.clipboard.writeText(val); } catch {}
          copyUrlBtn.textContent = 'Copied!';
          setTimeout(() => { copyUrlBtn.textContent = 'Copy URL'; }, 1400);
        });
      }
    }
    if (qr.dataset.url !== (session.url || '')) {
      qr.dataset.url = session.url || '';
      qr.hidden = true;
      qr.removeAttribute('src');
      if (session.url) {
        try {
          const { default: QRCode } = await import('qrcode');
          const image = await QRCode.toDataURL(cameraPairingLink(session.url), { errorCorrectionLevel: 'M', margin: 4 });
          if (this.run !== run) return;
          qr.src = image;
          qr.hidden = false;
        } catch {
          // The connection code remains available if the QR cannot render.
        }
      }
    }
    details.querySelector('.phone-pairing-consent').hidden = !session.claim || session.hostConfirmed;
    this.status.textContent = session.hostConfirmed ? 'Waiting for confirmation on the phone…'
      : session.claim ? `${session.claim.name} is requesting access.`
        : session.network?.reach === 'none' ? 'Connect this computer to a network to let your phone reach it.'
          : `Waiting for your phone. Code expires in ${session.secondsRemaining}s.`;
    this.schedulePoll(run);
  }

  schedulePoll(run) {
    clearTimeout(this.poll);
    if (this.run !== run) return;
    this.poll = setTimeout(async () => {
      try {
        const { session } = await this.api.readPairing(this.session.id);
        if (!this.mutating) await this.update(session, run);
      } catch {
        if (this.run !== run) return;
        this.status.textContent = 'Lost contact with the pairing service. Retrying…';
        this.schedulePoll(run);
      }
    }, 1000);
  }

  async approve() {
    if (this.mutating) return;
    this.mutating = true;
    const run = this.run;
    clearTimeout(this.poll);
    this.approveButton.disabled = true;
    try {
      const { session } = await this.api.confirmPairing(this.session.id, {
        remote: this.querySelector('[data-scope="remote"]').getAttribute('aria-pressed') === 'true',
        files: this.querySelector('[data-scope="files"]').getAttribute('aria-pressed') === 'true',
      });
      await this.update(session, run);
    } catch (error) {
      if (this.run !== run) return;
      this.status.textContent = error.message || 'Could not approve this phone.';
      this.schedulePoll(run);
    } finally {
      this.mutating = false;
      if (this.run === run) this.approveButton.disabled = false;
    }
  }

  async cancel() {
    if (this.mutating) return;
    this.mutating = true;
    const run = this.run;
    clearTimeout(this.poll);
    try {
      await this.api.cancelPairing(this.session.id);
      if (this.run !== run) return;
      this.run = null;
      this.session = null;
      this.querySelector('.phone-pairing-details').hidden = true;
      this.startButton.disabled = false;
      this.status.textContent = 'Invitation cancelled.';
    } catch (error) {
      if (this.run !== run) return;
      this.status.textContent = error.message || 'Could not cancel the invitation.';
      this.schedulePoll(run);
    } finally {
      this.mutating = false;
    }
  }
}

customElements.define('sakhi-phone-pairing', PhonePairing);
