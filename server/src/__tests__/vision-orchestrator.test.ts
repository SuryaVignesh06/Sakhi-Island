import assert from 'node:assert/strict';
import test from 'node:test';
import { ORB_COLOR_SCHEMES, PERSONAS, getPersona } from '../intelligence/personas.js';
import { agentCheckIn, agentCheckInReply, analyzeMood, classifyRequest, parseExplicitAgentCall, specialistWakeAddress } from '../intelligence/classifier.js';
import { normalizeSpokenEnglish } from '../audio/transcriptNorm.js';
import { transcribe } from '../audio/stt.js';
import {
  inferModelProfile,
  markModelUnavailable,
  resetCapabilityHealth,
} from '../intelligence/capabilityRegistry.js';
import { runWithModelFallback, selectOptimalModel } from '../intelligence/modelPolicy.js';
import {
  getSharedState,
  resetSharedMemory,
  setAgentPreferredModel,
  setUserPreferences,
} from '../intelligence/sharedMemory.js';
import { orchestrateWithSakhi } from '../intelligence/sakhiOrchestrator.js';
import { getAgent, grantFor } from '../agents/registry.js';
import { parseVoiceProfile } from '../agents/voiceProfile.js';
import { assertSelection, withSelection } from '../providers/selection.js';
import type { RequestHandle } from '../orchestrator/orchestrator.js';
import type { Provider, ProviderId } from '../providers/types.js';

function makeHandle(events: { type: string; payload: any }[] = []): RequestHandle {
  return {
    state: 'running',
    startedAt: Date.now(),
    channel: 'main',
    conversationId: 'test-conv',
    signal: new AbortController().signal,
    emit(type: string, payload: unknown) {
      events.push({ type, payload });
    },
  } as unknown as RequestHandle;
}

function makeFakeProvider(id: ProviderId, isLocal = false): Provider {
  return {
    id,
    label: id,
    isLocal,
    supportsTools: true,
    isConfigured: async () => true,
    listModels: async () => [],
    stream: async function* () {
      yield { text: 'ok' };
      return {};
    },
  } as Provider;
}

test('Marvel personas define distinct permanent profiles and exact orb color palettes', () => {
  assert.equal(ORB_COLOR_SCHEMES.vision.primary, '#FF465B');
  assert.equal(ORB_COLOR_SCHEMES.vision.accent, '#61ADFF');
  assert.equal(ORB_COLOR_SCHEMES.ultron.accent, '#1D4ED8');
  assert.equal(ORB_COLOR_SCHEMES.edith.primary, '#3B82F6');
  assert.equal(ORB_COLOR_SCHEMES.edith.accent, '#FF7A18');
  assert.equal(ORB_COLOR_SCHEMES.friday.accent, '#F27122');
  assert.equal(ORB_COLOR_SCHEMES.dume.primary, '#FFFFFF');

  const dumeGrant = grantFor(getAgent('dume')!);
  assert.ok(dumeGrant.tools instanceof Set);
  assert.equal(dumeGrant.tools.has('terminal'), false);
  assert.equal(dumeGrant.tools.has('browser'), false);
  assert.equal(dumeGrant.tools.has('filesystem'), true);

  assert.match(getPersona('ultron').systemInstructions, /engineering|root causes/i);
  assert.match(getPersona('edith').systemInstructions, /tool execution result explicitly confirms/i);
  assert.match(getPersona('friday').systemInstructions, /F\.R\.I\.D\.A\.Y\./);
  assert.match(getPersona('vision').systemInstructions, /Security Gateway/i);
});

test('Automatic request routing picks the right specialist without manual syntax', () => {
  assert.equal(classifyRequest('Hey Sakhi!').primaryAgent, 'sakhi');
  assert.equal(classifyRequest('Hey!').primaryAgent, 'friday');
  assert.equal(classifyRequest('My application is crashing whenever I upload a large file.').primaryAgent, 'ultron');
  assert.equal(classifyRequest('Find all the PDF files in my Downloads folder and organize them.').primaryAgent, 'edith');
  assert.equal(classifyRequest('Help me decide the roadmap and trade-offs for our launch').primaryAgent, 'vision');
  assert.equal(classifyRequest('Create a folder named College Notes').primaryAgent, 'dume');
});

test('Explicit agent calling supports conversational names and @mentions cleanly', () => {
  assert.equal(parseExplicitAgentCall('Vision, help me plan this')?.agent, 'vision');
  assert.equal(parseExplicitAgentCall("Friday, let's talk")?.agent, 'friday');
  assert.equal(parseExplicitAgentCall('Edith, open my workspace')?.agent, 'edith');
  assert.equal(parseExplicitAgentCall('Ultron, debug this project')?.agent, 'ultron');
  assert.equal(parseExplicitAgentCall('DUM-E, create a folder')?.agent, 'dume');
  assert.equal(parseExplicitAgentCall('@dume open notepad')?.agent, 'dume');
  assert.equal(parseExplicitAgentCall('@F.R.I.D.A.Y. hello')?.strippedMessage, 'hello');
  assert.equal(parseExplicitAgentCall('E.D.I.T.H., open my workspace')?.strippedMessage, 'open my workspace');
  assert.equal(agentCheckIn('Vision?'), 'vision');
  assert.equal(agentCheckIn('Vision, Vision are you there?'), 'vision');
  assert.equal(agentCheckIn('Hey ChatGPT'), 'sakhi');
  assert.equal(specialistWakeAddress('Achat gpt')?.agent, 'sakhi');
  assert.equal(specialistWakeAddress('I use ChatGPT and Vision'), null);
  assert.equal(specialistWakeAddress('Hey Vision, help me plan this')?.agent, 'vision');
  assert.equal(specialistWakeAddress('Hey Edit')?.agent, 'edith');
  assert.equal(specialistWakeAddress('Our vision for the launch'), null);

  const escalated = classifyRequest('DUM-E, refactor our entire database architecture and debug race conditions');
  assert.equal(escalated.escalatedFromDume, true);
  assert.equal(escalated.primaryAgent, 'ultron');
});

test('Island voice profiles accept all five built-ins and explicit addresses override the voice profile', () => {
  for (const id of Object.keys(PERSONAS)) {
    const profile = parseVoiceProfile({ agent: id });
    assert.equal(profile?.agent, id);
  }
  assert.equal(parseVoiceProfile({ agent: 'desktop' })?.agent, undefined);
  assert.equal(parseVoiceProfile({ agent: 'custom-my-agent' })?.agent, 'custom-my-agent');
  assert.equal(classifyRequest('What should we discuss?', { voiceAgent: 'ultron' }).primaryAgent, 'ultron');
  assert.equal(classifyRequest('Friday, hello', { voiceAgent: 'ultron' }).primaryAgent, 'friday');
  assert.equal(classifyRequest('Refactor our entire database', { voiceAgent: 'dume' }).primaryAgent, 'ultron');
});

test('Mood-Aware Interaction Engine adjusts tone cues without overriding task routing', () => {
  const urgentBug = classifyRequest('URGENT!! My TypeScript build pipeline is crashing right now!');
  assert.equal(urgentBug.mood, 'urgent');
  assert.equal(urgentBug.primaryAgent, 'ultron');

  const stressedChat = classifyRequest("I'm so overwhelmed and stuck for hours, can we organize my Downloads folder?");
  assert.equal(stressedChat.mood, 'stressed');
  assert.equal(stressedChat.primaryAgent, 'edith');

  assert.equal(analyzeMood('Yay awesome great news!!'), 'happy');
});

test('Model Capability Registry, automatic selection, overrides, local-only, and fallback work cohesively', async () => {
  resetSharedMemory();
  resetCapabilityHealth();

  const catalog = [
    inferModelProfile('groq', { id: 'llama-3.1-8b-instant', name: 'Llama 8B', supportsTools: true }, false),
    inferModelProfile('anthropic', { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', supportsTools: true, supportsThinking: true, contextWindow: 200000 }, false),
    inferModelProfile('ollama', { id: 'qwen2.5-coder:14b', name: 'Qwen Coder 14B', supportsTools: true }, true),
  ];

  // Auto-switch picks Claude Sonnet 4 for Ultron coding task over fast 8B
  const autoPlan = await selectOptimalModel({
    personaId: 'ultron',
    classification: classifyRequest('Debug memory leak in upload pipeline'),
    requestedProvider: 'groq',
    requestedModel: 'llama-3.1-8b-instant',
    catalog,
  });
  assert.equal(autoPlan.primary.model, 'claude-sonnet-4');
  assert.equal(autoPlan.autoSwitched, true);

  // Manual override is respected
  setUserPreferences({ manualOverride: { provider: 'groq', model: 'llama-3.1-8b-instant' } });
  const manualPlan = await selectOptimalModel({
    personaId: 'ultron',
    classification: classifyRequest('Debug memory leak in upload pipeline'),
    requestedProvider: 'groq',
    requestedModel: 'llama-3.1-8b-instant',
    catalog,
  });
  assert.equal(manualPlan.primary.model, 'llama-3.1-8b-instant');

  // Prefer local-only forces local Ollama even when cloud is stronger
  setUserPreferences({ manualOverride: null, preferLocalOnly: true });
  const localPlan = await selectOptimalModel({
    personaId: 'ultron',
    classification: classifyRequest('Debug memory leak in upload pipeline'),
    requestedProvider: 'anthropic',
    requestedModel: 'claude-sonnet-4',
    catalog,
  });
  assert.equal(localPlan.primary.provider, 'ollama');
  assert.equal(localPlan.primary.model, 'qwen2.5-coder:14b');

  // Per-agent model preference honors explicit agent binding
  setUserPreferences({ preferLocalOnly: false });
  setAgentPreferredModel('friday', { provider: 'groq', model: 'llama-3.1-8b-instant' });
  const fridayPlan = await selectOptimalModel({
    personaId: 'friday',
    classification: classifyRequest("Hey Friday, let's chat"),
    requestedProvider: 'anthropic',
    requestedModel: 'claude-sonnet-4',
    catalog,
  });
  assert.equal(fridayPlan.primary.model, 'llama-3.1-8b-instant');

  // Safe fallback when primary model fails at runtime
  markModelUnavailable('anthropic', 'claude-sonnet-4', 'quota exhausted');
  let attempts = 0;
  const fallbackEvents: string[] = [];
  const res = await runWithModelFallback(
    {
      primary: { provider: 'anthropic', model: 'claude-sonnet-4' },
      fallbacks: [{ provider: 'ollama', model: 'qwen2.5-coder:14b' }],
      reason: 'test',
      autoSwitched: false,
      need: 'reasoning',
    },
    async (target) => {
      attempts++;
      if (target.provider === 'anthropic') throw new Error('429 quota exceeded');
      return `answered by ${target.model}`;
    },
    (from, to) => fallbackEvents.push(`${from.model}->${to.model}`),
  );
  assert.equal(attempts, 2);
  assert.equal(res.used.model, 'qwen2.5-coder:14b');
  assert.deepEqual(fallbackEvents, ['claude-sonnet-4->qwen2.5-coder:14b']);

  // Explicit fast local model choice (e.g. gemma4:e2b) is honored rather than overridden by phi4-mini:latest
  setAgentPreferredModel('friday', null);
  const gemmaCatalog = [
    inferModelProfile('ollama', { id: 'gemma4:e2b', name: 'gemma4:e2b', supportsTools: true, supportsVision: true, supportsThinking: true }, true),
    inferModelProfile('ollama', { id: 'phi4-mini:latest', name: 'phi4-mini:latest', supportsTools: true }, true),
  ];
  const gemmaPlan = await selectOptimalModel({
    personaId: 'friday',
    classification: classifyRequest('what are you'),
    requestedProvider: 'ollama',
    requestedModel: 'gemma4:e2b',
    catalog: gemmaCatalog,
  });
  assert.equal(gemmaPlan.primary.provider, 'ollama');
  assert.equal(gemmaPlan.primary.model, 'gemma4:e2b');
  assert.equal(gemmaPlan.autoSwitched, false);
});

test('Sakhi leads the collaborative pipeline and preserves shared task memory', async () => {
  resetSharedMemory();
  resetCapabilityHealth();

  const events: { type: string; payload: any }[] = [];
  const h = makeHandle(events);
  const visitedAgents: string[] = [];

  const catalog = [
    inferModelProfile('openai', { id: 'gpt-4o', name: 'GPT-4o', supportsTools: true, supportsVision: true }, false),
  ];

  const out = await orchestrateWithSakhi(h, {
    conversationId: 'conv-collab-1',
    message: 'Debug this API crash, capture a screenshot of my workspace, and give me a launch strategy plan.',
    rawMessage: 'Debug this API crash, capture a screenshot of my workspace, and give me a launch strategy plan.',
    history: [],
    provider: makeFakeProvider('openai'),
    model: 'gpt-4o',
    systemPromptBase: 'Base Sakhi rules',
    toolsAllowed: true,
    deps: {
      catalog,
      resolveProvider: (id) => makeFakeProvider(id),
      executeAgent: async (_handle, agent, task) => {
        visitedAgents.push(agent.name);
        return {
          taskId: task.id,
          agent: agent.name,
          status: 'success',
          summary: `${PERSONAS[agent.name as keyof typeof PERSONAS]?.codename ?? agent.name} done`,
          text: `${agent.name} verified result`,
          rounds: agent.name === 'sakhi' ? 0 : 1,
        };
      },
    },
  });

  assert.equal(out.classification.requiresCollaboration, true);
  assert.deepEqual(visitedAgents, ['ultron', 'edith', 'sakhi']);
  assert.equal(out.activeAgent, 'sakhi');
  assert.equal(out.stepsExecuted, 3);
  assert.ok(events.some((e) => e.type === 'agent.handoff' && e.payload.to === 'ultron'));
  assert.ok(events.some((e) => e.type === 'orb.state' && e.payload.state === 'executing' && e.payload.agent === 'edith'));

  const memory = getSharedState('conv-collab-1');
  assert.equal(memory.task.status, 'completed');
  assert.equal(memory.task.steps.length, 3);
  assert.equal(memory.agent.history.length, 3);
});

test('VISION answers a direct call and decides whether to adopt a named peer review before publishing', async () => {
  for (const accepted of [true, false]) {
    const events: { type: string; payload: any }[] = [];
    const draft = 'The plan is to migrate the entire service in one release and monitor error rates.';
    const request = 'Vision, plan our migration and ask Ultron to review the draft.';
    let reviews = 0;
    const out = await orchestrateWithSakhi(makeHandle(events), {
      conversationId: 'review-' + accepted,
      message: request, rawMessage: request, history: [],
      provider: makeFakeProvider('openai'), model: 'gpt-4o', systemPromptBase: '', toolsAllowed: false,
      deps: {
        catalog: [],
        executeAgent: async (_handle, definition, task, opts) => {
          assert.equal(definition.name, 'vision');
          assert.equal(opts.stream, false);
          return { taskId: task.id, agent: 'vision', status: 'success', summary: draft, text: draft, rounds: 0 };
        },
        completeReview: async (_provider, options) => {
          assert.equal(events.some(event => event.type === 'response.chunk'), false);
          assert.equal(options.tools, undefined);
          if (reviews++ === 0) {
            assert.match(options.messages[0].content ?? '', /You are ULTRON/);
            return JSON.stringify({ suggestion: 'Use a canary and keep a rollback path.' });
          }
          assert.match(options.messages[0].content ?? '', /You are VISION/);
          return JSON.stringify({ accepted, answer: 'Migrate a canary first and roll back if errors rise.' });
        },
      },
    });
    assert.equal(reviews, 2);
    assert.equal(out.activeAgent, 'vision');
    assert.equal(events.filter(event => event.type === 'response.chunk').length, 1);
    if (accepted) assert.match(out.text, /\*\*ULTRON:\*\*[\s\S]+\*\*VISION:\*\*[\s\S]+canary first/);
    else assert.equal(out.text, draft);
  }
});

test('Deep Development starts a tool-free Vision review alongside Ultron and speaks only accepted changes', async () => {
  const request = 'Plan a reliable database migration.';
  const draft = 'Start the migration after a backup, then monitor replication and error rates.';
  for (const mode of ['developer', 'deep-development'] as const) {
    for (const accepted of [true, false]) {
      let independentStarted = false;
      const out = await orchestrateWithSakhi(makeHandle(), {
        conversationId: `development-${mode}-${accepted}`,
        message: request, rawMessage: request, history: [], surface: 'voice', developmentMode: mode,
        provider: makeFakeProvider('openai'), model: 'gpt-4o', systemPromptBase: '', toolsAllowed: false,
        deps: {
          catalog: [],
          executeAgent: async (_handle, definition, task, opts) => {
            assert.equal(definition.name, 'ultron');
            assert.equal(independentStarted, mode === 'deep-development');
            assert.equal(opts.stream, mode === 'developer');
            return { taskId: task.id, agent: 'ultron', status: 'success', summary: draft, text: draft, rounds: 0 };
          },
          completeReview: async (_provider, options) => {
            assert.equal(options.tools, undefined);
            if (!independentStarted) {
              assert.match(options.messages[0].content ?? '', /You are VISION/);
              assert.equal(options.messages[1].content, request);
              independentStarted = true;
              return 'Migrate a canary tenant before proceeding.';
            }
            assert.match(options.messages[0].content ?? '', /You are ULTRON/);
            return JSON.stringify({ accepted, answer: 'Migrate a canary tenant, keep a backup, and monitor replication.' });
          },
        },
      });
      if (mode === 'deep-development' && accepted) {
        assert.deepEqual([...out.text.matchAll(/\*\*([^*]+):\*\*/g)].map(match => match[1]),
          ['ULTRON', 'VISION', 'Sakhi', 'VISION', 'ULTRON']);
        assert.match(out.text, /canary tenant/);
      } else assert.equal(out.text, draft);
    }
  }
});

test('Voice address handles Hey ChatGPT, Vision presence checks, punctuation splits, and low-energy noise filtering', async () => {
  assert.equal(normalizeSpokenEnglish('a chat gpt'), 'Hey ChatGPT');
  assert.equal(normalizeSpokenEnglish('Hey chart g p t open YouTube'), 'Hey ChatGPT open YouTube');
  assert.equal(normalizeSpokenEnglish('Hey, mission. Are you there?'), 'Hey, Vision. Are you there?');

  assert.equal(agentCheckIn('Hey ChatGPT'), 'sakhi');
  assert.equal(agentCheckIn('Hey, ChatGPT!'), 'sakhi');
  assert.equal(specialistWakeAddress('Hey ChatGPT')?.agent, 'sakhi');
  assert.match(agentCheckInReply('sakhi'), /Sakhi here/i);

  assert.equal(agentCheckIn('Vision, are you there?'), 'vision');
  assert.equal(agentCheckIn('Hey, Vision. Are you there?'), 'vision');
  assert.equal(agentCheckIn('Vision are you there'), 'vision');
  assert.equal(specialistWakeAddress('Vision, are you there?')?.agent, 'vision');
  assert.match(agentCheckInReply('vision'), /Vision here/i);

  const chatgptCmd = parseExplicitAgentCall('Hey ChatGPT, open YouTube');
  assert.equal(chatgptCmd?.agent, 'sakhi');
  assert.equal(chatgptCmd?.strippedMessage, 'open YouTube');

  // Quiet background fan hum must return empty text cleanly rather than hallucinating random words
  const quietNoise = new Float32Array(16000);
  for (let i = 0; i < quietNoise.length; i++) quietNoise[i] = Math.sin(i * 0.08) * 0.0012;
  const silentOut = await transcribe(quietNoise, 'moonshine');
  assert.equal(silentOut.text, '');
});

test('Audibility checks resolve immediately and orchestrator never finishes with an empty reply on model failure', async () => {
  assert.equal(agentCheckIn('Am I audible?'), 'sakhi');
  assert.equal(agentCheckIn('Can you hear me now?'), 'sakhi');
  assert.equal(agentCheckIn('Vision, am I audible?'), 'vision');
  assert.equal(agentCheckIn('Friday, can you hear me?'), 'friday');
  assert.match(agentCheckInReply('sakhi'), /loud and clear/i);
  assert.match(agentCheckInReply('vision'), /audible/i);

  // 1) Primary model fails with empty text -> falls back to secondary model
  resetSharedMemory();
  resetCapabilityHealth();
  const fallbackEvents: { type: string; payload: any }[] = [];
  const usedModels: string[] = [];
  const catalog = [
    inferModelProfile('openai', { id: 'gpt-4o', name: 'GPT-4o', supportsTools: true }, false),
    inferModelProfile('groq', { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B', supportsTools: true }, false),
  ];

  const recovered = await orchestrateWithSakhi(makeHandle(fallbackEvents), {
    conversationId: 'conv-audibility-fallback',
    message: 'Explain why this voice pipeline timed out.',
    rawMessage: 'Explain why this voice pipeline timed out.',
    history: [],
    provider: makeFakeProvider('openai'),
    model: 'gpt-4o',
    systemPromptBase: 'Base Sakhi rules',
    toolsAllowed: true,
    deps: {
      catalog,
      resolveProvider: (id) => makeFakeProvider(id),
      executeAgent: async (_handle, agent, task, decision) => {
        usedModels.push(decision.model);
        if (decision.model === 'gpt-4o') {
          return {
            taskId: task.id,
            agent: agent.name,
            status: 'failed',
            summary: '',
            text: '',
            error: '429 rate limit',
            rounds: 0,
          };
        }
        return {
          taskId: task.id,
          agent: agent.name,
          status: 'success',
          summary: 'Recovered on fallback',
          text: 'Recovered on Llama 3.3 fallback.',
          rounds: 1,
        };
      },
    },
  });

  assert.equal(usedModels.length, 2);
  assert.notEqual(usedModels[0], usedModels[1]);
  assert.match(recovered.text, /Recovered on Llama 3\.3 fallback/);

  // 2) All models fail with empty text -> emits error orb + non-empty spoken fallback chunk
  resetSharedMemory();
  resetCapabilityHealth();
  const totalFailureEvents: { type: string; payload: any }[] = [];
  const failed = await orchestrateWithSakhi(makeHandle(totalFailureEvents), {
    conversationId: 'conv-total-fail',
    message: 'Summarize my architecture.',
    rawMessage: 'Summarize my architecture.',
    history: [],
    provider: makeFakeProvider('openai'),
    model: 'gpt-4o',
    systemPromptBase: 'Base Sakhi rules',
    toolsAllowed: true,
    deps: {
      catalog: [catalog[0]],
      resolveProvider: (id) => makeFakeProvider(id),
      executeAgent: async (_handle, agent, task) => ({
        taskId: task.id,
        agent: agent.name,
        status: 'failed',
        summary: '',
        text: '',
        error: 'provider offline',
        rounds: 0,
      }),
    },
  });

  assert.ok(failed.text.trim().length > 0);
  assert.ok(totalFailureEvents.some((e) => e.type === 'orb.state' && e.payload.state === 'error'));
  assert.ok(!totalFailureEvents.some((e) => e.type === 'notification' && e.payload.level === 'error'));
  assert.ok(totalFailureEvents.some((e) => e.type === 'response.chunk' && String(e.payload.text || '').trim().length > 0));

  // 3) Check speaker/voice audibility complaints resolve immediately + withSelection allows cross-model routing
  assert.equal(agentCheckIn('Your voice is not audible?'), 'sakhi');
  assert.equal(agentCheckIn('Hey Sakhi, uh k am I audible?'), 'sakhi');
  assert.equal(agentCheckIn('I cannot hear you'), 'sakhi');
  assert.equal(agentCheckIn('Vision, your voice is not audible'), 'vision');

  resetSharedMemory();
  resetCapabilityHealth();
  const routed = await withSelection({ provider: 'openrouter', model: 'openrouter/free' }, async () =>
    orchestrateWithSakhi(makeHandle(), {
      conversationId: 'conv-selection-switch',
      message: 'Debug this API crash in my TypeScript server.',
      rawMessage: 'Debug this API crash in my TypeScript server.',
      history: [],
      provider: makeFakeProvider('openrouter'),
      model: 'openrouter/free',
      systemPromptBase: 'Base Sakhi rules',
      toolsAllowed: true,
      deps: {
        catalog: [
          inferModelProfile('openrouter', { id: 'openrouter/free', name: 'OpenRouter Free', supportsTools: true }, false),
          inferModelProfile('groq', { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B', supportsTools: true }, false),
        ],
        resolveProvider: (id) => makeFakeProvider(id),
        executeAgent: async (_handle, agent, task, decision) => {
          assertSelection(decision.provider.id, decision.model);
          return {
            taskId: task.id,
            agent: agent.name,
            status: 'success',
            summary: 'Checked stack trace.',
            text: `Analyzed with ${decision.model}.`,
            rounds: 0,
          };
        },
      },
    }),
  );
  assert.match(routed.text, /Analyzed with/);
});
