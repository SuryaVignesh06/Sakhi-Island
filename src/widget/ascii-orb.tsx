import { createRoot } from 'react-dom/client';
import SakhiAsciiOrb, { getAgentPalette, resolvePersonaKey } from '../components/SakhiAsciiOrb';
import type { SakhiAsciiOrbProps } from '../components/SakhiAsciiOrb';

export { resolvePersonaKey as resolveWidgetPersona };

interface OrbOptions extends Omit<SakhiAsciiOrbProps, 'audioLevel'> {
  level?: number;
}

export function mountWidgetAsciiOrb(host: HTMLElement, initial: OrbOptions = {}) {
  const root = createRoot(host);
  let options = { size: 26, ...initial };

  const render = () => {
    const { level, ...props } = options;
    host.dataset.agent = resolvePersonaKey(props.agent);
    root.render(<SakhiAsciiOrb
      reduceMotion={document.documentElement.dataset.reduceMotion === 'true'}
      {...props}
      audioLevel={level}
    />);
  };
  render();

  return {
    update(next: OrbOptions) {
      options = { ...options, ...next };
      const label = getAgentPalette(options.agent).codename;
      if (host.id === 'vb-lead-orb') host.title = label;
      render();
    },
    destroy() { root.unmount(); },
  };
}
