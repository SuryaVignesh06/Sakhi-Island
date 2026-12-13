import { dismissPeek, initDynamics, peek, setHoverState } from '../shared/dynamics.js';
import { icon } from '../shared/icons.js';

const POWER = {
  plugged: ['Charger plugged in', 'battery'],
  unplugged: ['On battery', 'battery'],
  'low-battery': ['Low battery', 'battery'],
};

let active;
let returnPage;
let currentPage;

export function initActivityCards(go, page) {
  currentPage = page;
  initDynamics({
    onRenderPeek({ kind, data }) {
      if (page() !== 'activity') returnPage = page();
      active = { kind, ...data };
      go('activity');
    },
    onRestore() {
      active = null;
      if (page() === 'activity') go(returnPage || 'idle');
    },
  });

  window.sakhi?.activity?.onEvent(event => {
    if (event.kind === 'call-ended') {
      dismissPeek('call', call => call.id === event.id);
      return;
    }
    if (event.kind === 'call') {
      dismissPeek('call');
      dismissPeek('power');
      peek('call', event, { priority: 85, ttl: event.id ? Infinity : 12000 });
      return;
    }
    if (POWER[event.kind] && ['idle', 'now-playing', 'home', 'home-wide', 'home-grid', 'activity'].includes(page()) && active?.kind !== 'call') {
      dismissPeek('power');
      peek('power', { event }, { priority: 60, ttl: 5000 });
    }
  });
}

export function showCopiedColor(value) {
  if (!/^#[a-f\d]{6}$/i.test(value) || !['idle', 'now-playing'].includes(currentPage?.())) return false;
  peek('color', { value: value.toUpperCase() }, { priority: 30, ttl: 4000 });
  return true;
}

export function closeActivityCard() {
  if (!active) return;
  if (active.kind === 'call' && active.id) window.sakhi?.activity?.dismissCall?.(active.id);
  dismissPeek(active.kind);
}

export const isPowerActivity = () => active?.kind === 'power';

export function renderActivityCard(host) {
  const current = active;
  if (!current) return;
  const call = current.kind === 'call';
  const color = current.kind === 'color';
  const event = current.event;
  const [title, symbol] = call ? ['Incoming call', 'phone'] : color ? ['Color copied', 'palette'] : POWER[event.kind];
  host.innerHTML = `<section class="island-activity" aria-label="${title}">
    <span class="island-activity-avatar" aria-hidden="true">${icon(symbol, { size: 19 })}</span>
    <div class="island-activity-copy"><strong></strong><small role="status"></small></div>
    <div class="island-activity-actions"></div>
  </section>`;
  const root = host.firstElementChild;
  if (isPowerActivity()) root.dataset.power = event.kind;
  const actions = root.querySelector('.island-activity-actions');
  const detail = root.querySelector('small');
  root.querySelector('strong').textContent = call ? current.caller || title : title;
  if (call) {
    detail.textContent = current.caller ? `${title} · ${current.label}` : current.label;
    if (current.caller) {
      const avatar = root.querySelector('.island-activity-avatar');
      avatar.textContent = current.caller.trim().split(/\s+/)
        .slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase();
    }
    for (const [action, label] of [['decline', 'Decline'], ['accept', 'Accept']]) {
      if (!current[action]) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `island-activity-${action}`;
      button.textContent = label;
      button.onclick = async () => {
        const controls = actions.querySelectorAll('button');
        controls.forEach(control => { control.disabled = true; });
        const result = await window.sakhi.activity.callAction(current.id, action).catch(() => null);
        if (active !== current) return;
        if (result?.ok) closeActivityCard();
        else {
          detail.textContent = `Use ${current.label} to ${action} the call.`;
          controls.forEach(control => { control.disabled = false; });
        }
      };
      actions.append(button);
    }
  } else if (color) {
    detail.textContent = current.value;
    const swatch = root.querySelector('.island-activity-avatar');
    swatch.textContent = '';
    swatch.style.backgroundColor = current.value;
  } else {
    const level = document.createElement('output');
    level.className = 'island-activity-level';
    level.textContent = `${Math.round(event.percent)}%`;
    actions.append(level);
    const battery = root.querySelector('.island-activity-avatar svg');
    if (battery) {
      const fill = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      for (const [key, value] of Object.entries({ x: 4, y: 9, height: 6, width: 12 * event.percent / 100, rx: 1, fill: 'currentColor', stroke: 'none' })) {
        fill.setAttribute(key, String(value));
      }
      battery.append(fill);
    }
  }
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.setAttribute('aria-label', 'Dismiss');
  dismiss.innerHTML = icon('x', { size: 16 });
  dismiss.onclick = closeActivityCard;
  actions.append(dismiss);
  root.addEventListener('pointerenter', () => setHoverState(true));
  root.addEventListener('pointerleave', () => setHoverState(false));
}
