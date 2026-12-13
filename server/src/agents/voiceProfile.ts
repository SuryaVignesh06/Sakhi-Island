import { isPersonaId } from '../intelligence/personas.js';
import type { DevelopmentVoiceMode } from './voiceMode.js';

export interface VoiceProfile {
  agent?: string;
  developmentMode?: DevelopmentVoiceMode;
  helpers: string[];
  instructions: string;
  timeOfDay: string;
}
const customHandle = (value: unknown): value is string =>
  typeof value === 'string' && /^custom-[a-z0-9-]{1,40}$/.test(value);

export function parseVoiceProfile(value: unknown): VoiceProfile | undefined {
  if (!value || typeof value !== 'object') return;
  const input = value as Record<string, unknown>;
  return {
    developmentMode: input.developmentMode === 'developer' || input.developmentMode === 'deep-development'
      ? input.developmentMode : undefined,
    agent: customHandle(input.agent) || (typeof input.agent === 'string' && isPersonaId(input.agent))
      ? input.agent : undefined,
    helpers: Array.isArray(input.helpers) ? [...new Set(input.helpers.filter(customHandle))]
      .filter(handle => handle !== input.agent).slice(0, 3) : [],
    instructions: typeof input.instructions === 'string' ? input.instructions.trim().slice(0, 2000) : '',
    timeOfDay: input.timeOfDay === 'morning' || input.timeOfDay === 'afternoon' || input.timeOfDay === 'evening'
      ? input.timeOfDay : ''
  };
}
