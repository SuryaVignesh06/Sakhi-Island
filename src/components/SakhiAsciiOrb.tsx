import type { CSSProperties } from 'react';
import PlanetLikeSphere from './originkit/ui/ascii-planet';
import { DEFAULT_AGENTS, SAKHI_LEADER } from '../agentRoster';
import { colorOf, useAgentColors } from '../agentColors';
import type { AgentName, OrbState } from '../events';
import './SakhiAsciiOrb.css';

export type SakhiPersonaKey = (typeof DEFAULT_AGENTS)[number]['name'] | 'sakhi';

export interface AgentOrbPalette {
  codename: string;
  role: string;
  primary: string;
  accent: string;
  glow: string;
}

export const AGENT_ORB_PALETTES = Object.fromEntries([SAKHI_LEADER, ...DEFAULT_AGENTS].map(({ name, title, role, colors }) => [
  name,
  { codename: title, role, primary: colors[0], accent: colors[1], glow: 'color-mix(in oklab, ' + colors[0] + ' 42%, transparent)' },
])) as Record<SakhiPersonaKey, AgentOrbPalette>;

export function resolvePersonaKey(agent?: AgentName | string | null): SakhiPersonaKey {
  switch (agent) {
    case 'ultron':
    case 'coding':
      return 'ultron';
    case 'edith':
    case 'desktop':
    case 'browser':
    case 'research':
    case 'automation':
      return 'edith';
    case 'friday':
    case 'voice':
    case 'memory':
      return 'friday';
    case 'dume':
      return 'dume';
    case 'vision': return 'vision';
    default:
      return 'sakhi';
  }
}

export function getAgentPalette(agent?: AgentName | string | null): AgentOrbPalette {
  return AGENT_ORB_PALETTES[resolvePersonaKey(agent)];
}

export interface SakhiAsciiOrbProps {
  agent?: AgentName | string | null;
  orbState?: OrbState;
  audioLevel?: number;
  size?: number;
  customColors?: [string, string];
  reduceMotion?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
  className?: string;
}

const MOTION: Record<OrbState, { speed: number; shimmer: number }> = {
  idle: { speed: 20, shimmer: 16 },
  listening: { speed: 32, shimmer: 22 },
  processing: { speed: 57, shimmer: 31 },
  thinking: { speed: 40, shimmer: 36 },
  speaking: { speed: 38, shimmer: 22 },
  executing: { speed: 62, shimmer: 33 },
  transition: { speed: 72, shimmer: 34 },
  error: { speed: 12, shimmer: 10 },
};

export default function SakhiAsciiOrb({
  agent = 'sakhi',
  orbState = 'idle',
  audioLevel = 0,
  size = 180,
  customColors,
  reduceMotion = false,
  onClick,
  ariaLabel,
  className = '',
}: SakhiAsciiOrbProps) {
  const persona = resolvePersonaKey(agent);
  const palette = AGENT_ORB_PALETTES[persona];
  const overrides = useAgentColors();
  const [primary, accent] = customColors ?? (agent?.startsWith('custom-')
    ? colorOf(agent, overrides)
    : overrides[persona] ?? [palette.primary, palette.accent]);
  const level = Math.min(1, Math.max(0, audioLevel || 0));
  const speaking = orbState === 'speaking';
  const responsiveLevel = speaking || orbState === 'listening' ? level : 0;
  const motion = MOTION[orbState] ?? MOTION.idle;
  const Tag = onClick ? 'button' : 'div';

  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      aria-label={ariaLabel ?? (onClick ? palette.codename + ' voice orb' : undefined)}
      className={('sakhi-ascii-orb ' + className).trim()}
      data-agent={persona}
      data-orb-state={orbState}
      data-reduce-motion={reduceMotion || undefined}
      style={{
        '--orb-size': size + 'px',
        '--orb-primary': primary,
        '--orb-accent': accent,
        '--orb-scale': 1 + responsiveLevel * 0.1,
        '--orb-mouth': 0.22 + level * 0.78,
      } as CSSProperties}
    >
      <span aria-hidden="true" className="sakhi-ascii-orb__halo" />
      <span aria-hidden="true" className="sakhi-ascii-orb__surface">
        <PlanetLikeSphere
          size={Math.round(size * 0.88)}
          columns={Math.max(14, Math.min(74, Math.round(size * 0.4)))}
          speed={reduceMotion ? 0 : motion.speed + responsiveLevel * 42}
          bands={8}
          primary={primary}
          accent={accent}
          background="transparent"
          advanced={{
            shimmer: reduceMotion ? 0 : motion.shimmer + responsiveLevel * 24,
            contrast: 112,
            rimFade: 22,
            hover: reduceMotion ? 0 : 40,
            pressBoost: 28,
            vignette: 0,
          }}
          style={{ minWidth: 0, minHeight: 0 }}
        />
        <span className="sakhi-ascii-orb__face">
          <span className="sakhi-ascii-orb__mouth" />
        </span>
      </span>
    </Tag>
  );
}
