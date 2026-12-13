import { DEFAULT_AGENTS, SAKHI_LEADER } from '../agentRoster';

const voices: Record<string, string> = {
  sakhi: 'af_heart',
  vision: 'bm_george',
  friday: 'af_nova',
  edith: 'bf_emma',
  ultron: 'am_onyx',
  dume: 'am_echo',
};

export function agentVoice(agent?: string, fallback?: string) {
  return (agent && voices[agent]) || fallback;
}

const speakers = [SAKHI_LEADER, ...DEFAULT_AGENTS];
const speakerLabels = speakers.map(speaker => `**${speaker.title}:** `);

export function reviewedSpeech(text: string) {
  const parts: string[] = [];
  for (const paragraph of text.trim().split('\n\n')) {
    if (!parts.length || speakerLabels.some(label => paragraph.startsWith(label))) parts.push(paragraph);
    else parts[parts.length - 1] += '\n\n' + paragraph;
  }
  if (parts.length < 2) return null;
  const segments = parts.map(part => {
    const speaker = speakers.find(persona => part.startsWith(`**${persona.title}:** `));
    if (!speaker) return null;
    const content = part.slice(speaker.title.length + 6).trim();
    return { agent: speaker.name, text: content };
  });
  return segments.every(part => part !== null) ? segments : null;
}
