import type { AgentName, InteractionMood } from '../events/protocol.js';
import type { ProviderId } from '../providers/types.js';
import { PERSONAS, type PersonaId } from './personas.js';

/**
 * 4-Layer Shared Memory & Context Manager ("One Sakhi" shared state).
 *
 * Keeps SessionContext, UserPreferences, AgentContext, and TaskMemory synchronized
 * across VISION, F.R.I.D.A.Y., E.D.I.T.H., ULTRON, and DUM-E as well as across
 * model switches — without exposing raw internal reasoning transcripts.
 */

export interface SessionTurnFact {
  at: number;
  speaker: 'user' | 'assistant';
  agent?: AgentName;
  summary: string;
}

export interface SessionContextLayer {
  conversationId: string;
  activeAgent: PersonaId;
  lastSpecialist?: PersonaId;
  mood: InteractionMood;
  surface: 'text' | 'voice' | 'widget';
  topicSummary: string;
  recentTurns: SessionTurnFact[];
  updatedAt: number;
}

export interface AgentModelPreference {
  provider: ProviderId;
  model: string;
}

export interface UserPreferencesLayer {
  autoSwitchModels: boolean;
  preferLocalOnly: boolean;
  allowFallback: boolean;
  preferredCloudProvider?: ProviderId;
  manualOverride?: AgentModelPreference | null;
  perAgentModels: Partial<Record<PersonaId, AgentModelPreference>>;
  voiceResponseStyle: 'concise' | 'balanced' | 'detailed';
}

export interface AgentExecutionRecord {
  at: number;
  agent: PersonaId;
  model: string;
  provider: string;
  summary: string;
  toolsUsed: string[];
  succeeded: boolean;
}

export interface AgentContextLayer {
  activeDelegation?: {
    from: PersonaId;
    to: PersonaId;
    reason: string;
    at: number;
  };
  history: AgentExecutionRecord[];
}

export interface TaskStepMemory {
  step: number;
  owner: PersonaId;
  goal: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  outputSummary?: string;
}

export interface TaskMemoryLayer {
  taskId?: string;
  goal: string;
  status: 'idle' | 'running' | 'completed' | 'failed';
  steps: TaskStepMemory[];
  sharedFacts: Record<string, string>;
  updatedAt: number;
}

export interface ConversationSharedState {
  session: SessionContextLayer;
  agent: AgentContextLayer;
  task: TaskMemoryLayer;
}

const DEFAULT_PREFERENCES: UserPreferencesLayer = {
  autoSwitchModels: true,
  preferLocalOnly: false,
  allowFallback: true,
  preferredCloudProvider: undefined,
  manualOverride: null,
  perAgentModels: {},
  voiceResponseStyle: 'balanced',
};

let userPreferences: UserPreferencesLayer = { ...DEFAULT_PREFERENCES, perAgentModels: {} };
const conversations = new Map<string, ConversationSharedState>();
const MAX_CONVERSATIONS = 40;

function ensureConversation(conversationId: string): ConversationSharedState {
  let entry = conversations.get(conversationId);
  if (entry) return entry;

  if (conversations.size >= MAX_CONVERSATIONS) {
    const oldestKey = conversations.keys().next().value;
    if (oldestKey) conversations.delete(oldestKey);
  }

  entry = {
    session: {
      conversationId,
      activeAgent: 'sakhi',
      mood: 'calm',
      surface: 'text',
      topicSummary: '',
      recentTurns: [],
      updatedAt: Date.now(),
    },
    agent: {
      history: [],
    },
    task: {
      goal: '',
      status: 'idle',
      steps: [],
      sharedFacts: {},
      updatedAt: Date.now(),
    },
  };
  conversations.set(conversationId, entry);
  return entry;
}

export function getUserPreferences(): UserPreferencesLayer {
  return {
    ...userPreferences,
    manualOverride: userPreferences.manualOverride ? { ...userPreferences.manualOverride } : null,
    perAgentModels: { ...userPreferences.perAgentModels },
  };
}

export function setUserPreferences(patch: Partial<UserPreferencesLayer>): UserPreferencesLayer {
  userPreferences = {
    ...userPreferences,
    ...patch,
    perAgentModels: patch.perAgentModels
      ? { ...userPreferences.perAgentModels, ...patch.perAgentModels }
      : userPreferences.perAgentModels,
  };
  return getUserPreferences();
}

export function setAgentPreferredModel(agent: PersonaId, pref: AgentModelPreference | null): UserPreferencesLayer {
  const nextPerAgent = { ...userPreferences.perAgentModels };
  if (pref && pref.provider && pref.model) {
    nextPerAgent[agent] = pref;
  } else {
    delete nextPerAgent[agent];
  }
  userPreferences = { ...userPreferences, perAgentModels: nextPerAgent };
  return getUserPreferences();
}

export function resetSharedMemory(): void {
  conversations.clear();
  userPreferences = { ...DEFAULT_PREFERENCES, perAgentModels: {} };
}

export function getSharedState(conversationId: string): {
  session: SessionContextLayer;
  preferences: UserPreferencesLayer;
  agent: AgentContextLayer;
  task: TaskMemoryLayer;
} {
  const state = ensureConversation(conversationId);
  return {
    session: { ...state.session, recentTurns: [...state.session.recentTurns] },
    preferences: getUserPreferences(),
    agent: {
      activeDelegation: state.agent.activeDelegation ? { ...state.agent.activeDelegation } : undefined,
      history: [...state.agent.history],
    },
    task: {
      ...state.task,
      steps: [...state.task.steps],
      sharedFacts: { ...state.task.sharedFacts },
    },
  };
}

export function updateSessionContext(
  conversationId: string,
  patch: Partial<Omit<SessionContextLayer, 'conversationId' | 'recentTurns'>>,
): SessionContextLayer {
  const state = ensureConversation(conversationId);
  Object.assign(state.session, patch, { updatedAt: Date.now() });
  return state.session;
}

export function appendSessionTurn(
  conversationId: string,
  turn: Omit<SessionTurnFact, 'at'>,
): void {
  const state = ensureConversation(conversationId);
  const compact = turn.summary.replace(/\s+/g, ' ').trim().slice(0, 320);
  if (!compact) return;
  state.session.recentTurns.push({ ...turn, summary: compact, at: Date.now() });
  if (state.session.recentTurns.length > 16) {
    state.session.recentTurns = state.session.recentTurns.slice(-16);
  }
  state.session.updatedAt = Date.now();
}

export function recordDelegation(
  conversationId: string,
  from: PersonaId,
  to: PersonaId,
  reason: string,
): void {
  const state = ensureConversation(conversationId);
  state.session.activeAgent = to;
  if (to !== 'sakhi') state.session.lastSpecialist = to;
  state.agent.activeDelegation = { from, to, reason, at: Date.now() };
}

export function recordAgentRun(
  conversationId: string,
  entry: Omit<AgentExecutionRecord, 'at'>,
): void {
  const state = ensureConversation(conversationId);
  state.agent.history.push({ ...entry, at: Date.now() });
  if (state.agent.history.length > 20) {
    state.agent.history = state.agent.history.slice(-20);
  }
}

export function startTaskMemory(
  conversationId: string,
  goal: string,
  steps: { owner: PersonaId; goal: string }[],
): TaskMemoryLayer {
  const state = ensureConversation(conversationId);
  state.task = {
    taskId: crypto.randomUUID(),
    goal,
    status: 'running',
    steps: steps.map((s, idx) => ({
      step: idx + 1,
      owner: s.owner,
      goal: s.goal,
      status: idx === 0 ? 'running' : 'pending',
    })),
    sharedFacts: { ...state.task.sharedFacts },
    updatedAt: Date.now(),
  };
  return state.task;
}

export function updateTaskStep(
  conversationId: string,
  stepIndex: number,
  status: TaskStepMemory['status'],
  outputSummary?: string,
  factKey?: string,
  factValue?: string,
): void {
  const state = ensureConversation(conversationId);
  const step = state.task.steps.find((s) => s.step === stepIndex);
  if (step) {
    step.status = status;
    if (outputSummary) step.outputSummary = outputSummary.slice(0, 600);
  }
  if (factKey && factValue !== undefined) {
    state.task.sharedFacts[factKey] = factValue.slice(0, 800);
  }
  if (status === 'failed') {
    state.task.status = 'failed';
  } else if (state.task.steps.length > 0 && state.task.steps.every((s) => s.status === 'completed')) {
    state.task.status = 'completed';
  }
  state.task.updatedAt = Date.now();
}

/**
 * Produces a concise context block handed cleanly to whichever agent runs next,
 * keeping cross-agent and cross-model continuity seamless without leaking raw thoughts.
 */
export function buildSharedContextBrief(conversationId: string, forAgent: PersonaId): string {
  const state = ensureConversation(conversationId);
  const lines: string[] = [];

  lines.push(`[Sakhi Unified Memory — Active Coordinator: VISION | Current Voice: ${PERSONAS[forAgent].codename}]`);
  if (state.session.topicSummary) {
    lines.push(`Conversation focus: ${state.session.topicSummary}`);
  }
  if (state.task.goal && state.task.status !== 'idle') {
    lines.push(`Active objective (${state.task.status}): ${state.task.goal}`);
    for (const st of state.task.steps) {
      const note = st.outputSummary ? ` -> ${st.outputSummary.slice(0, 180)}` : '';
      lines.push(`  ${st.step}. [${PERSONAS[st.owner].codename}] (${st.status}) ${st.goal}${note}`);
    }
  }
  const facts = Object.entries(state.task.sharedFacts);
  if (facts.length) {
    lines.push('Verified facts:');
    for (const [k, v] of facts.slice(-6)) {
      lines.push(`  - ${k}: ${v.slice(0, 220)}`);
    }
  }
  if (state.agent.history.length > 0) {
    const last = state.agent.history[state.agent.history.length - 1];
    lines.push(`Previous handoff: ${PERSONAS[last.agent].codename} (${last.succeeded ? 'ok' : 'blocked'}): ${last.summary.slice(0, 180)}`);
  }
  return lines.join('\n');
}
