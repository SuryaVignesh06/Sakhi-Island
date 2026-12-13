import { createRoot, type Root } from 'react-dom/client';
import SquishSwitch from '../components/ui/SquishSwitch';

const controls = new Map<string, { mount: HTMLSpanElement; root: Root }>();
let observer: MutationObserver | undefined;

export function renderRecordingSwitch(button: HTMLButtonElement, host = button.parentElement) {
  if (!host || !button.id) return;
  let control = controls.get(button.id);
  if (!control) {
    const mount = document.createElement('span');
    mount.className = 'recording-switch-mount';
    control = { mount, root: createRoot(mount) };
    controls.set(button.id, control);
  }
  if (control.mount.parentElement !== host) host.replaceChildren(control.mount);
  control.root.render(
    <SquishSwitch
      id={button.id}
      checked={button.getAttribute('aria-checked') === 'true' || button.getAttribute('aria-pressed') === 'true'}
      onChange={() => button.click()}
      disabled={button.disabled}
      label={host.dataset.switchLabel}
      ariaLabel={button.getAttribute('aria-label') || button.textContent?.trim()}
      width={52}
      height={34}
      radius={17}
    />,
  );
  if (!observer) {
    observer = new MutationObserver(() => {
      for (const [id, entry] of controls) {
        if (entry.mount.isConnected) continue;
        entry.root.unmount();
        controls.delete(id);
      }
      if (!controls.size) {
        observer?.disconnect();
        observer = undefined;
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
}
