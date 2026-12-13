import type { AgentDefinition, AgentTask } from '../agents/types.js';
import type { RequestHandle } from '../orchestrator/orchestrator.js';
import type { ChatMessage, Provider, ProviderId } from '../providers/types.js';
import { providers } from '../providers/manager.js';
import { runAgent } from '../agents/specialist.js';
import { quickReply } from '../agents/triage.js';
import {
  getPersona,
  moodToneDirective,
  PERSONAS,
  type PersonaId,
} from './personas.js';
import { classifyRequest, type ClassificationResult } from './classifier.js';
import { selectOptimalModel, runWithModelFallback } from './modelPolicy.js';
import { withSelection } from '../providers/selection.js';
import {
  appendSessionTurn,
  buildSharedContextBrief,
  getSharedState,
  recordAgentRun,
  recordDelegation,
  startTaskMemory,
  updateSessionContext,
  updateTaskStep,
} from './sharedMemory.js';
import { independentReview, needsPeerReview, peerFor, reviewReply } from './peerReview.js';
import type { DevelopmentVoiceMode } from '../agents/voiceMode.js';
import type { completeText } from '../providers/complete.js';
import type { ModelCapabilityProfile } from './capabilityRegistry.js';

export interface SakhiExecutionInput {
  conversationId: string;
  message: string;
  rawMessage: string;
  history: ChatMessage[];
  images?: { mimeType: 'image/jpeg' | 'image/png'; data: string }[];
  provider: Provider;
  model: string;
  surface?: 'text' | 'voice' | 'widget';
  voiceAgent?: PersonaId;
  developmentMode?: DevelopmentVoiceMode;
  systemPromptBase: string;
  toolsAllowed: boolean;
  /** Optional dependency injection hooks for deterministic testing. */
  deps?: {
    catalog?: ModelCapabilityProfile[];
    resolveProvider?: (id: ProviderId) => Provider;
    executeAgent?: typeof runAgent;
    completeReview?: typeof completeText;
  };
}

export interface SakhiExecutionResult {
  classification: ClassificationResult;
  primaryAgent: PersonaId;
  activeAgent: PersonaId;
  usedProvider: ProviderId;
  usedModel: string;
  text: string;
  toolRounds: number;
  stepsExecuted: number;
}

function buildPersonaDefinition(
  personaId: PersonaId,
  conversationId: string,
  classification: ClassificationResult,
  extraContext?: string,
): AgentDefinition {
  const persona = getPersona(personaId);
  const sharedBrief = buildSharedContextBrief(conversationId, personaId);
  const moodCue = moodToneDirective(classification.mood);
  const briefParts = [
    persona.systemInstructions,
    sharedBrief,
    moodCue,
    extraContext ?? '',
  ].filter(Boolean);

  return {
    name: personaId,
    title: `${persona.codename} — ${persona.title}`,
    purpose: persona.role,
    tools: persona.tools,
    connectionTools: persona.connectionTools,
    brief: briefParts.join('\n\n'),
  };
}

/**
 * Coordinates the entire turn under Sakhi ("One Sakhi. Multiple specialized minds.").
 * Ensures permanent personality profiles, independent mood tone shaping, automatic
 * model selection & safe fallback, 4-layer shared memory continuity, and
 * unmodified Security Gateway permission enforcement via `runAsAgent(grantFor(...))`.
 */
export async function orchestrateWithSakhi(
  h: RequestHandle,
  input: SakhiExecutionInput,
): Promise<SakhiExecutionResult> {
  const surface = input.surface ?? 'text';
  const prevState = getSharedState(input.conversationId);
  const classification = classifyRequest(input.rawMessage, {
    hasImages: Boolean(input.images?.length),
    lastAgent: prevState.session.activeAgent,
    surface,
    voiceAgent: input.voiceAgent,
  });
  if (input.developmentMode && !classification.explicitCall) {
    classification.primaryAgent = 'ultron';
    classification.requiresCollaboration = false;
    classification.collaborationPipeline = null;
    classification.routingReason = input.developmentMode === 'deep-development'
      ? 'Ultron leads engineering while Vision checks the approach'
      : 'Ultron leads in Developer mode';
  }

  updateSessionContext(input.conversationId, {
    mood: classification.mood,
    surface,
    topicSummary: input.rawMessage.replace(/\s+/g, ' ').trim().slice(0, 140),
  });
  appendSessionTurn(input.conversationId, {
    speaker: 'user',
    summary: input.rawMessage,
  });

  const targetAgent = classification.primaryAgent;
  h.emit('orb.state', { state: 'thinking', agent: 'sakhi', mood: classification.mood, detail: classification.routingReason });

  if (classification.escalatedFromDume) {
    h.emit('agent.handoff', {
      from: 'dume',
      to: targetAgent,
      reason: classification.routingReason,
      mood: classification.mood,
    });
    recordDelegation(input.conversationId, 'dume', targetAgent, classification.routingReason);
  } else {
    h.emit('agent.handoff', {
      from: 'sakhi',
      to: targetAgent,
      reason: classification.routingReason,
      mood: classification.mood,
    });
    recordDelegation(input.conversationId, 'sakhi', targetAgent, classification.routingReason);
  }

  h.emit('agent.selected', { agent: targetAgent });
  h.emit('planner.stage', {
    stage: 'Selecting Agent',
    description: `${PERSONAS[targetAgent].codename}: ${classification.routingReason}`,
  });

  // Fast casual greeting / small-talk optimization when F.R.I.D.A.Y. needs no tools
  if (
    targetAgent === 'friday'
    && classification.category === 'greeting_casual'
    && !classification.requiredCapabilities.tools
    && !classification.requiredCapabilities.web
    && !input.images?.length
    && /^(?:hey|hi|hello|good\s+(?:morning|afternoon|evening|night)|how\s+are\s+you|what'?s\s+up|thanks|thank\s+you)\b/i.test(
      classification.explicitCall?.strippedMessage ?? input.rawMessage,
    )
  ) {
    const instantText = quickReply(input.rawMessage);
    if (instantText) {
      h.emit('orb.state', { state: 'speaking', agent: 'friday', mood: classification.mood });
      h.emit('response.chunk', { text: instantText });
      appendSessionTurn(input.conversationId, { speaker: 'assistant', agent: 'friday', summary: instantText });
      recordAgentRun(input.conversationId, {
        agent: 'friday',
        provider: input.provider.id,
        model: input.model,
        summary: instantText,
        toolsUsed: [],
        succeeded: true,
      });
      return {
        classification,
        primaryAgent: 'friday',
        activeAgent: 'friday',
        usedProvider: input.provider.id,
        usedModel: input.model,
        text: instantText,
        toolRounds: 0,
        stepsExecuted: 1,
      };
    }
  }

  const executeAgent = input.deps?.executeAgent ?? runAgent;
  const resolveProvider = input.deps?.resolveProvider ?? ((id: ProviderId) => providers.get(id));
  const localTextOnlyTurn =
    input.provider.isLocal
    && !classification.requiredCapabilities.tools
    && !classification.requiredCapabilities.web
    && !classification.requiresCollaboration
    && !input.images?.length
    && !/\b(?:screen|display|desktop|file|folder|files|app|apps|open|launch|start|play|pause|search|find|list\s+(?:the\s+|my\s+|all\s+)?(?:files?|folders?|directories|apps?|windows?|tasks?)|browse|browser|volume|brightness|battery|window|tab|email|remind|note|click|type|screenshot|create|delete|move|copy|undo|close|minimize|maximize)\b/i.test(input.rawMessage);
  const effectiveToolsAllowed = localTextOnlyTurn ? false : input.toolsAllowed;
  const reviewFirst =
    (!input.provider.isLocal || /\b(?:second opinion|peer review|double-check)\b/i.test(input.rawMessage))
    && needsPeerReview(classification, input.rawMessage, surface, input.developmentMode);
  const reviewAuthor = classification.requiresCollaboration ? 'sakhi' : targetAgent;
  const reviewer = peerFor(reviewAuthor, classification, input.rawMessage, input.developmentMode === 'deep-development');
  const independent = reviewFirst && surface === 'voice' ? independentReview({
    handle: h, reviewer, request: input.rawMessage, provider: input.provider, model: input.model,
    complete: input.deps?.completeReview, history: input.history,
  }).catch(() => '') : undefined;
  const publishReviewedReply = async (
    author: PersonaId,
    result: Awaited<ReturnType<typeof runAgent>>,
    used: { provider: ProviderId; model: string },
  ) => {
    if (result.status === 'success' && !result.asked && (result.rounds === 0 || independent) && result.text) {
      const prov = used.provider === input.provider.id ? input.provider : resolveProvider(used.provider);
      result.text = await withSelection(
        { provider: used.provider, model: used.model },
        () => reviewReply({
          handle: h,
          author,
          classification,
          request: input.rawMessage,
          draft: result.text,
          provider: prov,
          model: used.model,
          complete: input.deps?.completeReview,
          reviewer,
          independent,
          dialogue: surface === 'voice',
        }),
      );
    }
    if (result.text) {
      h.emit('agent.selected', { agent: author });
      h.emit('response.chunk', { text: result.text });
    }
  };

  // Collaborative multi-agent execution coordinated under Sakhi
  if (classification.requiresCollaboration && classification.collaborationPipeline?.length) {
    const pipeline = classification.collaborationPipeline;
    const workerSteps = pipeline.filter((id) => id !== 'sakhi');
    const stepDefs = [
      ...workerSteps.map((owner) => ({
        owner,
        goal: owner === 'ultron'
          ? 'Analyze technical architecture/code constraints cleanly'
          : 'Inspect desktop/files/web information and report verified state',
      })),
      { owner: 'sakhi' as PersonaId, goal: 'Synthesize and validate the final unified response' },
    ];
    startTaskMemory(input.conversationId, input.rawMessage, stepDefs);

    let totalRounds = 0;
    const reports: string[] = [];
    let finalProvider = input.provider.id;
    let finalModel = input.model;

    for (let i = 0; i < workerSteps.length; i++) {
      const specialistId = workerSteps[i];
      h.emit('agent.handoff', {
        from: i === 0 ? 'sakhi' : workerSteps[i - 1],
        to: specialistId,
        reason: `Stage ${i + 1}: ${PERSONAS[specialistId].title}`,
        mood: classification.mood,
      });
      h.emit('orb.state', { state: 'executing', agent: specialistId, mood: classification.mood });

      const modelPlan = await selectOptimalModel({
        personaId: specialistId,
        classification,
        requestedProvider: input.provider.id,
        requestedModel: input.model,
        catalog: input.deps?.catalog,
      });

      if (modelPlan.autoSwitched) {
        h.emit('model.switched', {
          from: { provider: input.provider.id, model: input.model },
          to: modelPlan.primary,
          need: modelPlan.need,
          reason: modelPlan.reason,
        });
      }

      const task: AgentTask = {
        id: crypto.randomUUID(),
        agent: specialistId,
        objective: stepDefs[i].goal,
        context: input.message,
        successCriteria: 'Provide verified findings or confirmed desktop outputs for Sakhi to synthesize.',
      };
      const def = buildPersonaDefinition(
        specialistId,
        input.conversationId,
        classification,
        'Return concise verified findings and exact outputs for Sakhi to synthesize. Do not write a separate farewell.',
      );

      const { result, used } = await runWithModelFallback(
        modelPlan,
        async (target) => {
          const prov = target.provider === input.provider.id ? input.provider : resolveProvider(target.provider);
          const attempt = await withSelection(
            { provider: target.provider, model: target.model },
            () => executeAgent(
              h,
              def,
              task,
              {
                provider: prov,
                model: target.model,
                baseSystem: input.systemPromptBase,
                history: input.history,
                toolsAllowed: input.toolsAllowed,
                stream: false,
              },
            ),
          );
          if (!attempt.text?.trim() && !attempt.asked && attempt.status === 'failed') {
            throw new Error(attempt.error || `${target.model} returned an empty response.`);
          }
          return attempt;
        },
        (failed, next, err) => {
          h.emit('model.switched', {
            from: failed,
            to: next,
            need: 'quota',
            reason: `Fallback after ${failed.model} error: ${err.message.slice(0, 80)}`,
          });
        },
      ).catch((err) => ({
        result: {
          taskId: task.id,
          agent: specialistId,
          status: 'failed' as const,
          summary: `${PERSONAS[specialistId].codename} could not complete this step: ${(err as Error).message}`,
          error: (err as Error).message,
          text: `${PERSONAS[specialistId].codename} could not complete this step: ${(err as Error).message}`,
          rounds: 0,
        },
        used: modelPlan.primary,
      }));

      finalProvider = used.provider;
      finalModel = used.model;
      totalRounds += result.rounds;
      updateTaskStep(input.conversationId, i + 1, 'completed', result.text || result.summary, specialistId, result.text || result.summary);
      recordAgentRun(input.conversationId, {
        agent: specialistId,
        provider: used.provider,
        model: used.model,
        summary: result.text || result.summary,
        toolsUsed: [],
        succeeded: result.status !== 'failed',
      });
      reports.push(`### ${PERSONAS[specialistId].codename} Findings\n${result.text || result.summary}`);
    }

    // Final synthesis step led by Sakhi
    h.emit('agent.handoff', {
      from: workerSteps[workerSteps.length - 1] ?? 'sakhi',
      to: 'sakhi',
      reason: 'Synthesizing and validating unified response',
      mood: classification.mood,
    });
    h.emit('orb.state', { state: 'thinking', agent: 'sakhi', mood: classification.mood });

    const synthesisPlan = await selectOptimalModel({
      personaId: 'sakhi',
      classification,
      requestedProvider: finalProvider,
      requestedModel: finalModel,
      catalog: input.deps?.catalog,
    });
    const synthesisDef = buildPersonaDefinition(
      'sakhi',
      input.conversationId,
      classification,
      `Specialist reports gathered under your coordination:\n\n${reports.join('\n\n')}\n\nSynthesize ONE coherent, verified, non-repetitive response for the user.`,
    );
    const synthesisTask: AgentTask = {
      id: crypto.randomUUID(),
      agent: 'sakhi',
      objective: input.message,
      context: reports.join('\n\n'),
      successCriteria: 'Present one cohesive answer validated against specialist results.',
    };
    let finalRes: Awaited<ReturnType<typeof runAgent>>;
    let finalUsed: { provider: ProviderId; model: string };
    try {
      const synthOut = await runWithModelFallback(
        synthesisPlan,
        async (target) => {
          const prov = target.provider === input.provider.id ? input.provider : resolveProvider(target.provider);
          const attempt = await withSelection(
            { provider: target.provider, model: target.model },
            () => executeAgent(
              h,
              synthesisDef,
              synthesisTask,
              {
                provider: prov,
                model: target.model,
                baseSystem: input.systemPromptBase,
                history: input.history,
                toolsAllowed: false,
                stream: !reviewFirst,
              },
            ),
          );
          if (!attempt.text?.trim() && !attempt.asked) {
            throw new Error(attempt.error || `${target.model} returned an empty response.`);
          }
          return attempt;
        },
      );
      finalRes = synthOut.result;
      finalUsed = synthOut.used;
    } catch (err) {
      const reason = (err as Error)?.message || 'The synthesis model could not respond.';
      const fallbackText =
        reports.map((r) => r.replace(/^###\s+/gm, '')).join('\n\n').trim() ||
        'I ran into a model error while pulling the steps together. Please try again.';
      h.emit('notification', { level: 'warn', message: reason });
      h.emit('response.chunk', { text: fallbackText });
      finalUsed = synthesisPlan.primary;
      finalRes = {
        taskId: synthesisTask.id,
        agent: 'sakhi',
        status: 'partial',
        summary: fallbackText,
        text: fallbackText,
        rounds: 0,
      };
    }

    if (reviewFirst) await publishReviewedReply('sakhi', finalRes, finalUsed);
    updateTaskStep(input.conversationId, stepDefs.length, 'completed', finalRes.text);
    appendSessionTurn(input.conversationId, { speaker: 'assistant', agent: 'sakhi', summary: finalRes.text });
    recordAgentRun(input.conversationId, {
      agent: 'sakhi',
      provider: finalUsed.provider,
      model: finalUsed.model,
      summary: finalRes.text,
      toolsUsed: [],
      succeeded: finalRes.status !== 'failed',
    });
    h.emit('orb.state', { state: 'speaking', agent: 'sakhi', mood: classification.mood });

    return {
      classification,
      primaryAgent: 'sakhi',
      activeAgent: 'sakhi',
      usedProvider: finalUsed.provider,
      usedModel: finalUsed.model,
      text: finalRes.text,
      toolRounds: totalRounds + finalRes.rounds,
      stepsExecuted: stepDefs.length,
    };
  }

  // Buffer eligible single-agent replies before they reach text or speech.
  const modelPlan = await selectOptimalModel({
    personaId: targetAgent,
    classification,
    requestedProvider: input.provider.id,
    requestedModel: input.model,
    catalog: input.deps?.catalog,
  });

  if (modelPlan.autoSwitched) {
    h.emit('model.switched', {
      from: { provider: input.provider.id, model: input.model },
      to: modelPlan.primary,
      need: modelPlan.need,
      reason: modelPlan.reason,
    });
    h.emit('provider.selected', { provider: modelPlan.primary.provider, model: modelPlan.primary.model });
  }

  const def = buildPersonaDefinition(
    targetAgent,
    input.conversationId,
    classification,
    classification.escalatedFromDume
      ? 'Note: This request exceeded DUM-E\'s lightweight scope, so Sakhi delegated it here seamlessly.'
      : undefined,
  );

  h.emit('orb.state', {
    state: input.toolsAllowed ? 'processing' : 'thinking',
    agent: targetAgent,
    mood: classification.mood,
  });

  const cleanObjective =
    classification.explicitCall?.agent === 'sakhi' && !classification.explicitCall.nameOnly && classification.explicitCall.strippedMessage
      ? input.message.replace(input.rawMessage, classification.explicitCall.strippedMessage)
      : input.message;

  const task: AgentTask = {
    id: crypto.randomUUID(),
    agent: targetAgent,
    objective: cleanObjective,
  };

  let res: Awaited<ReturnType<typeof runAgent>>;
  let used: { provider: ProviderId; model: string };
  try {
    const out = await runWithModelFallback(
      modelPlan,
      async (target) => {
        const prov = target.provider === input.provider.id ? input.provider : resolveProvider(target.provider);
        const attempt = await withSelection(
          { provider: target.provider, model: target.model },
          () => executeAgent(
            h,
            def,
            task,
            {
              provider: prov,
              model: target.model,
              baseSystem: localTextOnlyTurn ? '' : input.systemPromptBase,
              history: input.history,
              toolsAllowed: effectiveToolsAllowed,
              stream: !reviewFirst,
            },
          ),
        );
        // Treat empty/failed model runs as retryable so fallback models actually execute instead of returning ""
        if (!attempt.text?.trim() && !attempt.asked) {
          throw new Error(attempt.error || `${target.model} returned an empty response.`);
        }
        return attempt;
      },
      (failed, next, err) => {
        h.emit('model.switched', {
          from: failed,
          to: next,
          need: 'quota',
          reason: `Switched away from ${failed.model}: ${err.message.slice(0, 80)}`,
        });
      },
    );
    res = out.result;
    used = out.used;
  } catch (err) {
    h.emit('orb.state', { state: 'error', agent: targetAgent, mood: classification.mood });
    const reason = (err as Error)?.message || 'The selected model did not return a reply.';
    const fallbackReply =
      /401|403|api key|not configured/i.test(reason)
        ? 'I could not reach the model — please check its API key or pick an available model in Settings.'
        : /429|rate limit|quota/i.test(reason)
          ? 'The selected model hit its rate limit right now. Try another model or ask again in a moment.'
          : 'The model did not give a reply just now. Please try again or switch models.';
    // Emit warning + speakable response.chunk so Electron does not abort before TTS speaks
    h.emit('notification', { level: 'warn', message: reason });
    h.emit('response.chunk', { text: fallbackReply });
    return {
      classification,
      primaryAgent: targetAgent,
      activeAgent: targetAgent,
      usedProvider: modelPlan.primary.provider,
      usedModel: modelPlan.primary.model,
      text: fallbackReply,
      toolRounds: 0,
      stepsExecuted: 1,
    };
  }

  if (reviewFirst) await publishReviewedReply(targetAgent, res, used);

  appendSessionTurn(input.conversationId, {
    speaker: 'assistant',
    agent: targetAgent,
    summary: res.text || res.summary,
  });
  recordAgentRun(input.conversationId, {
    agent: targetAgent,
    provider: used.provider,
    model: used.model,
    summary: res.text || res.summary,
    toolsUsed: [],
    succeeded: res.status !== 'failed',
  });
  h.emit('orb.state', { state: 'speaking', agent: targetAgent, mood: classification.mood });

  return {
    classification,
    primaryAgent: targetAgent,
    activeAgent: targetAgent,
    usedProvider: used.provider,
    usedModel: used.model,
    text: res.text,
    toolRounds: res.rounds,
    stepsExecuted: 1,
  };
}
