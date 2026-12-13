import { normalizeSpokenEnglish } from '../audio/transcriptNorm.js';

export const PERSONA_IDS = ['sakhi', 'vision', 'friday', 'edith', 'ultron', 'dume'] as const;
export type PersonaId = (typeof PERSONA_IDS)[number];

export interface ExplicitAgentCall {
  agent: PersonaId;
  strippedMessage: string;
  nameOnly?: boolean;
  reason: string;
}

const AGENT_ALIASES: [PersonaId, RegExp][] = [
  ['sakhi', /^(?:@sakhi|(?:(?:hey|hi|hello|ok|okay)[,\s.]+)?(?:sakh?i|chatgpt))\b[\s,.:;!?-]*/i],
  ['vision', /^(?:(?:hey|hi|ok|okay|please)[,\s.]+)?(?:@?vision)\b[\s,.:;!?-]*/i],
  ['friday', /^(?:(?:hey|hi|ok|okay|please)[,\s.]+)?@?f\.?r\.?i\.?d\.?a\.?y\b[\s,.:;!?-]*/i],
  ['edith', /^(?:(?:hey|hi|ok|okay|please)[,\s.]+)?@?e\.?d\.?i\.?t\.?h\b[\s,.:;!?-]*/i],
  ['ultron', /^(?:(?:hey|hi|ok|okay|please)[,\s.]+)?(?:@?ultron)\b[\s,.:;!?-]*/i],
  ['dume', /^(?:(?:hey|hi|ok|okay|please)[,\s.]+)?(?:@?(?:dum-?e|dume|dummy))\b[\s,.:;!?-]*/i],
];

const SWITCH_CALL_RE: [PersonaId, RegExp][] = [
  ['sakhi', /\b(?:talk to|switch to|ask|hand(?:\s+this)?\s+to)\s+(?:@?(?:sakh?i|chatgpt))\b/i],
  ['vision', /\b(?:talk to|switch to|ask|let|hand(?:\s+this)?\s+to|use)\s+(?:@?vision)\b/i],
  ['friday', /\b(?:talk to|switch to|ask|let|hand(?:\s+this)?\s+to|use)\s+(?:@?f\.?r\.?i\.?d\.?a\.?y\.?)\b/i],
  ['edith', /\b(?:talk to|switch to|ask|let|hand(?:\s+this)?\s+to|use)\s+(?:@?e\.?d\.?i\.?t\.?h\.?)\b/i],
  ['ultron', /\b(?:talk to|switch to|ask|let|hand(?:\s+this)?\s+to|use)\s+(?:@?ultron)\b/i],
  ['dume', /\b(?:talk to|switch to|ask|let|hand(?:\s+this)?\s+to|use)\s+(?:@?(?:dum-?e|dume|dummy))\b/i],
];

const normalizeAddress = (message: string) => normalizeSpokenEnglish(message).trim();

/**
 * Parses explicit user mentions such as:
 * - "Ultron, debug this project"
 * - "Friday, let's talk"
 * - "Edith, open my workspace"
 * - "Vision, help me plan this"
 * - "DUM-E, create a folder"
 */
export function parseExplicitAgentCall(message: string): ExplicitAgentCall | null {
  const trimmed = normalizeAddress(message);
  if (!trimmed) return null;

  for (const [agent, pattern] of AGENT_ALIASES) {
    const match = trimmed.match(pattern);
    if (match) {
      const rest = trimmed.slice(match[0].length).trim();
      return {
        agent,
        strippedMessage: rest || trimmed,
        nameOnly: !rest || /^[.?!]+$/.test(rest),
        reason: `Explicitly addressed ${agent.toUpperCase()}`,
      };
    }
  }

  for (const [agent, pattern] of SWITCH_CALL_RE) {
    if (pattern.test(trimmed)) {
      const stripped = trimmed.replace(pattern, '').replace(/^[\s,.:;-]+/, '').trim();
      return {
        agent,
        strippedMessage: stripped || trimmed,
        reason: `Explicitly requested ${agent.toUpperCase()}`,
      };
    }
  }

  return null;
}

export const PRESENCE_CHECK = /^(?:(?:am\s+i|are\s+you|is\s+(?:this|my\s+mic|my\s+voice|your\s+voice))\s+audible(?:\s+now|\s+to\s+you)?|(?:your\s+voice|you)\s+(?:is|are)\s+(?:not|still\s+not)\s+audible|(?:your\s+voice\s+isn'?t|you\s+aren'?t)\s+audible|i\s+can(?:'?t|not)\s+hear\s+(?:you|your\s+voice|anything)(?:\s+(?:now|right\s+now))?|no\s+voice(?:\s+(?:is\s+coming|response|reply))?|can\s+you\s+hear\s+me(?:\s+now|\s+properly)?|are\s+you\s+(?:there|listening|online|ready|awake|hearing\s+me)|you\s+(?:there|listening|hear\s+me)|hello(?:\s+there)?)[.!?\s]*$/i;

const SPOKEN_FILLER_RE = /^(?:(?:uh+|um+|er+|ah+|oh+|well|so|k|ok|okay)(?:[\s,.:;-]+|$))+/i;
const stripSpokenFiller = (s: string) => s.replace(SPOKEN_FILLER_RE, '').trim();

export function isAudibilityCheck(message: string): boolean {
  const clean = normalizeAddress(message);
  if (!clean) return false;
  if (PRESENCE_CHECK.test(stripSpokenFiller(clean))) {
    return true;
  }
  const call = parseExplicitAgentCall(clean);
  return Boolean(call && PRESENCE_CHECK.test(stripSpokenFiller(call.strippedMessage)));
}

export function agentCheckIn(message: string) {
  const call = parseExplicitAgentCall(message);
  if (!call) {
    if (isAudibilityCheck(message)) return 'sakhi' as PersonaId;
    return null;
  }
  if (call.nameOnly) return call.agent;
  const repeated = parseExplicitAgentCall(call.strippedMessage);
  const request = stripSpokenFiller(repeated?.agent === call.agent ? repeated.strippedMessage : call.strippedMessage);
  return PRESENCE_CHECK.test(request) ? call.agent : null;
}

const CHECK_IN_REPLIES: Record<PersonaId, string> = {
  sakhi: 'Yes, you’re loud and clear. Sakhi here — how can I help?',
  vision: 'Vision here. Yes, you’re audible and clear — what would you like to think through or plan?',
  friday: 'Loud and clear, boss! Right here — what are we getting into today?',
  edith: 'E.D.I.T.H. online. You’re coming through clearly — what needs to be executed?',
  ultron: 'Ultron online. Your audio is clear — state the problem.',
  dume: 'DUM-E here! I hear you clearly — what simple task can I knock out?',
};

export const agentCheckInReply = (agent: PersonaId) => CHECK_IN_REPLIES[agent];

export function specialistWakeAddress(message: string) {
  const spoken = normalizeAddress(message);
  const greeting = /^(?:hey|hi|hello|ok|okay)\b[\s,.!]*/i.exec(spoken);
  const leader = parseExplicitAgentCall(spoken);
  if (leader?.agent === 'sakhi' && (greeting || /\b(?:chatgpt|sakhi)\b/i.test(spoken))) return leader;
  const addressed = spoken.slice(greeting?.[0].length ?? 0).replace(/^edit\b/i, 'edith');
  const call = parseExplicitAgentCall(addressed);
  if (!call || call.agent === 'sakhi' || !AGENT_ALIASES.some(([id, pattern]) => id === call.agent && pattern.test(addressed))) return null;
  return greeting || (!call.nameOnly && agentCheckIn(addressed) === call.agent) ? call : null;
}
