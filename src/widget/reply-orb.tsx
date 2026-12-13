import { createRoot, type Root } from 'react-dom/client';
import { ReplyOrbAnimation } from '../components/ui/ReplyOrb';

export function createWidgetReplyOrb() {
  const node = document.createElement('div');
  node.className = 'sakhi-reply-orb__canvas';
  let root: Root | undefined;
  let observer: MutationObserver | undefined;
  const dispose = () => {
    observer?.disconnect();
    observer = undefined;
    root?.unmount();
    root = undefined;
    node.remove();
  };
  return (host?: HTMLElement | null) => {
    if (!host?.isConnected) {
      dispose();
      return;
    }
    if (node.parentElement !== host) host.append(node);
    if (!root) {
      root = createRoot(node);
      root.render(<ReplyOrbAnimation />);
      observer = new MutationObserver(() => { if (!node.isConnected) dispose(); });
      observer.observe(document.body, { childList: true, subtree: true });
    }
  };
}
