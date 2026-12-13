import { createCustomAgent, deleteCustomAgent, listCustomAgents, updateCustomAgent } from '../api';
import { DEFAULT_AGENTS } from '../agentRoster';

export const builtInVoiceAgents = DEFAULT_AGENTS.map(agent => ({
  handle: agent.name,
  name: agent.title,
  role: agent.role,
  instructions: agent.description,
  status: 'active',
  builtIn: true,
}));

export const listVoiceAgents = () => window.sakhi?.voiceAgents?.list?.() ?? listCustomAgents();
export const saveVoiceAgent = (id, name, description) => window.sakhi?.voiceAgents?.save?.(id, name, description) ??
  (id ? updateCustomAgent(id, { name, description }) : createCustomAgent(name, description));
export const removeVoiceAgent = (id) => window.sakhi?.voiceAgents?.remove?.(id) ?? deleteCustomAgent(id);

const normalize = (s) => s.normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function findVoiceMode(transcript) {
  const command = normalize(transcript);
  const match = command.match(/^(?:please )?(?:switch to|go to|enter|activate|use) (?:the )?(.+?)(?: mode)?$/u);
  if (!match) return null;
  if (!command.endsWith(' mode') && !/^(?:please )?(?:switch to|enter|activate) /u.test(command)) return null;
  return match[1];
}

export function voiceAgentForMode(agents, mode) {
  return builtInVoiceAgents.find(agent => agent.handle === mode || normalize(agent.name) === mode) ??
    agents.find(agent => agent.status === 'active' && normalize(agent.name) === mode);
}
