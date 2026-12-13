import type { InteractionMood } from '../events/protocol.js';
import { parseExplicitAgentCall, type ExplicitAgentCall, type PersonaId } from './agentAddress.js';
export { agentCheckIn, agentCheckInReply, parseExplicitAgentCall, specialistWakeAddress } from './agentAddress.js';

export type RequestCategory =
  | 'greeting_casual'
  | 'entertainment_daily'
  | 'motivation_thoughtful'
  | 'planning_strategy'
  | 'desktop_operation'
  | 'search_retrieval'
  | 'coding_debugging'
  | 'architecture_engineering'
  | 'research_analysis'
  | 'simple_repetitive'
  | 'mixed_collaborative';

export type ComplexityLevel = 'trivial' | 'low' | 'medium' | 'high';

export interface ClassificationResult {
  explicitCall: ExplicitAgentCall | null;
  category: RequestCategory;
  complexity: ComplexityLevel;
  primaryAgent: PersonaId;
  collaborationPipeline: PersonaId[] | null;
  requiresCollaboration: boolean;
  mood: InteractionMood;
  requiredCapabilities: {
    coding: boolean;
    reasoning: boolean;
    vision: boolean;
    tools: boolean;
    web: boolean;
    lowLatency: boolean;
    longContext: boolean;
  };
  routingReason: string;
  /** True when task appears too complex/risky for DUM-E and should be handled by VISION/specialist. */
  escalatedFromDume?: boolean;
}

/**
 * Independent Mood-Aware Interaction Engine.
 * Detects emotional pacing ONLY to shape delivery style — never overrides task routing.
 */
export function analyzeMood(message: string): InteractionMood {
  const text = message.trim();
  if (!text) return 'calm';

  if (/\b(asap|urgent(?:ly)?|right now|immediately|deadline|critical|production down|emergency|broken right now|hurry)\b/i.test(text)) {
    return 'urgent';
  }
  if (/\b(stressed|overwhelmed|stuck for hours|frustrat(?:ed|ing)|exhausted|panic|anxious|burned out|losing my mind|i hate this)\b/i.test(text)) {
    return 'stressed';
  }
  if (/\b(sad|lonely|down today|unmotivated|discouraged|tired of everything|feeling low|depressed)\b/i.test(text)) {
    return 'sad';
  }
  if (/\b(awesome|amazing|love this|yay|great news|excited|woohoo|haha|lol|feeling great|happy)\b/i.test(text)) {
    return 'happy';
  }
  if (/!{2,}/.test(text)) {
    return 'urgent';
  }
  if (/\b(why does|how does|curious|explain|what is the difference|wonder(?:ing)?|teach me|deep dive)\b/i.test(text)) {
    return 'curious';
  }
  if (/\b(architect|implement|refactor|optimize|benchmark|audit|inspect|compile|stack trace|typescript|python|sql)\b/i.test(text)) {
    return 'focused';
  }
  return 'calm';
}

const GREETING_OR_CASUAL = /^(?:hey(?:\s+sakhi|\s+there|\s+boss)?|hi(?:\s+sakhi|\s+there)?|hello(?:\s+sakhi)?|good\s+(?:morning|afternoon|evening|night)|how\s+are\s+you|how's\s+it\s+going|what'?s\s+up|sup|yo|thank(?:s|\s+you)|good\s+job|nice|just\s+relaxing|let'?s\s+talk|chat\s+with\s+me)[!.?\s]*$/i;
const ENTERTAINMENT_DAILY = /\b(play\s+(?:some\s+)?music|recommend\s+(?:a\s+)?(?:movie|song|book|podcast)|tell\s+(?:me\s+)?a\s+joke|bored|chat\s+about|what\s+should\s+i\s+(?:eat|watch|listen)|casual\s+reminder|good\s+morning|daily\s+check-?in)\b/i;

const ENGINEERING_STRONG = /\b(debug|stack\s*trace|exception|segfault|crash(?:ing)?|refactor|architecture|system\s+design|optimi[sz]e|benchmark|unit\s+test|typescript|javascript|python|rust|golang|react|sql|database\s+schema|api\s+endpoint|memory\s+leak|race\s+condition|compiler|webpack|vite|docker|kubernetes|git\s+(?:rebase|merge|bisect)|pull\s+request|code\s+review|algorithm|complexity|fix\s+(?:this|the)\s+(?:bug|error|code|build|pipeline))\b/i;

const DESKTOP_OPS = /\b(screenshot|capture\s+screen|what(?:'s| is)\s+on\s+(?:my\s+)?screen|organi[sz]e\s+(?:my\s+|the\s+)?(?:files?|downloads?|documents?|desktop|folders?)|find\s+(?:all\s+)?(?:the\s+)?(?:pdf|files?|documents?|images?)|close\s+(?:window|app)|minimize|volume|brightness|battery|wifi|bluetooth|open\s+workspace|browser|website|search\s+(?:the\s+web|online|google|for)|look\s+up|latest\s+news|fetch\s+(?:url|page)|downloads\s+folder|desktop\s+automation|workspace)\b/i;

const SIMPLE_DUME_ACTION = /^(?:please\s+)?(?:create\s+(?:a\s+)?(?:new\s+)?folder(?:\s+named)?|make\s+(?:a\s+)?(?:new\s+)?folder|open\s+(?:notepad|calculator|paint|spotify|chrome|edge|explorer|terminal|vscode|settings|calendar|clock)|copy\s+(?:the\s+)?file|move\s+(?:the\s+)?file|rename\s+(?:the\s+)?file|remind\s+me\s+(?:in|at|to)\s+\S+)\b/i;
const COMPLEXITY_ESCALATORS = /\b(architecture|refactor|analyze\s+all|debug|multiple|every|across\s+the|entire|system|pipeline|script|automate\s+workflow|delete\s+all|wipe|format|registry)\b/i;

const VISION_STRATEGIC = /\b(plan\s+(?:my|this|our|a)|strategy|decision|pros\s+and\s+cons|trade-?offs|motivat(?:e|ion)|career|life\s+advice|should\s+i|help\s+me\s+decide|thoughtful|meaning|perspective|roadmap|coordinate|prioriti[sz]e|compare\s+options|big\s+picture)\b/i;

/**
 * Classifies an incoming user message into Sakhi's Multi-Agent Intelligence taxonomy.
 */
export function classifyRequest(
  rawMessage: string,
  options: { hasImages?: boolean; lastAgent?: PersonaId; surface?: 'text' | 'voice' | 'widget'; voiceAgent?: PersonaId } = {},
): ClassificationResult {
  const mood = analyzeMood(rawMessage);
  const explicitCall = parseExplicitAgentCall(rawMessage) ?? (options.voiceAgent ? {
    agent: options.voiceAgent,
    strippedMessage: rawMessage,
    reason: 'Selected voice agent',
  } : null);
  const message = (explicitCall?.strippedMessage ?? rawMessage).trim();

  const hasEngineering = ENGINEERING_STRONG.test(message);
  const hasDesktop = DESKTOP_OPS.test(message) || Boolean(options.hasImages);
  const hasVisionPlan = VISION_STRATEGIC.test(message);
  const hasCasual = GREETING_OR_CASUAL.test(message) || ENTERTAINMENT_DAILY.test(message);
  const hasSimpleDume = SIMPLE_DUME_ACTION.test(message) && !COMPLEXITY_ESCALATORS.test(message) && !hasEngineering;

  // Mixed collaborative tasks require coordinated specialist + Vision synthesis
  const signals = [hasEngineering, hasDesktop, hasVisionPlan].filter(Boolean).length;
  const requiresCollaboration = !explicitCall && signals >= 2;

  const requiredCapabilities = {
    coding: hasEngineering,
    reasoning: hasEngineering || hasVisionPlan || signals >= 2 || message.length > 220,
    vision: Boolean(options.hasImages) || /\b(screenshot|screen|on\s+my\s+screen|see\s+this|image|photo)\b/i.test(message),
    tools: hasDesktop || hasSimpleDume || hasEngineering,
    web: /\b(search\s+(?:web|online|google|for)|latest|current|news|look\s+up|http|docs|pricing)\b/i.test(message),
    lowLatency: (hasCasual || hasSimpleDume) && !hasEngineering && !hasVisionPlan,
    longContext: message.length > 500 || /\b(entire|codebase|repository|multiple\s+files|full\s+report)\b/i.test(message),
  };

  if (explicitCall) {
    const category: RequestCategory =
      explicitCall.agent === 'friday' ? 'greeting_casual'
      : explicitCall.agent === 'ultron' ? 'coding_debugging'
      : explicitCall.agent === 'edith' ? 'desktop_operation'
      : explicitCall.agent === 'dume' ? 'simple_repetitive'
      : 'planning_strategy';

    // Safety/complexity check if user asks DUM-E to do a heavy engineering/destructive job:
    if (explicitCall.agent === 'dume' && (hasEngineering || COMPLEXITY_ESCALATORS.test(message))) {
      return {
        explicitCall,
        category: hasEngineering ? 'coding_debugging' : 'planning_strategy',
        complexity: 'high',
        primaryAgent: hasEngineering ? 'ultron' : 'sakhi',
        collaborationPipeline: hasEngineering ? ['ultron', 'sakhi'] : ['sakhi'],
        requiresCollaboration: true,
        mood,
        requiredCapabilities,
        routingReason: 'DUM-E handed the request back to Sakhi',
        escalatedFromDume: true,
      };
    }

    return {
      explicitCall,
      category,
      complexity: explicitCall.agent === 'ultron' || explicitCall.agent === 'vision' ? 'high' : explicitCall.agent === 'dume' ? 'low' : 'medium',
      primaryAgent: explicitCall.agent,
      collaborationPipeline: null,
      requiresCollaboration: false,
      mood,
      requiredCapabilities,
      routingReason: explicitCall.reason,
    };
  }

  if (requiresCollaboration) {
    const pipeline: PersonaId[] = [];
    if (hasEngineering) pipeline.push('ultron');
    if (hasDesktop) pipeline.push('edith');
    pipeline.push('sakhi');
    return {
      explicitCall: null,
      category: 'mixed_collaborative',
      complexity: 'high',
      primaryAgent: 'sakhi',
      collaborationPipeline: pipeline,
      requiresCollaboration: true,
      mood,
      requiredCapabilities,
      routingReason: 'Sakhi is coordinating the specialists',
    };
  }

  if (hasEngineering) {
    const arch = /\b(architect|system\s+design|refactor|benchmark|data\s+analysis)\b/i.test(message);
    return {
      explicitCall: null,
      category: arch ? 'architecture_engineering' : 'coding_debugging',
      complexity: 'high',
      primaryAgent: 'ultron',
      collaborationPipeline: null,
      requiresCollaboration: false,
      mood,
      requiredCapabilities,
      routingReason: 'Engineering / debugging / technical depth -> ULTRON',
    };
  }

  if (hasSimpleDume && !hasDesktop) {
    return {
      explicitCall: null,
      category: 'simple_repetitive',
      complexity: 'low',
      primaryAgent: 'dume',
      collaborationPipeline: null,
      requiresCollaboration: false,
      mood,
      requiredCapabilities,
      routingReason: 'Simple lightweight desktop action -> DUM-E',
    };
  }

  if (hasDesktop) {
    return {
      explicitCall: null,
      category: /\b(search|look\s+up|find|research|info|latest)\b/i.test(message) ? 'search_retrieval' : 'desktop_operation',
      complexity: 'medium',
      primaryAgent: 'edith',
      collaborationPipeline: null,
      requiresCollaboration: false,
      mood,
      requiredCapabilities,
      routingReason: 'Desktop operations / retrieval / file management -> E.D.I.T.H.',
    };
  }

  if (hasVisionPlan) {
    return {
      explicitCall: null,
      category: /\b(motivat|meaning|advice|perspective)\b/i.test(message) ? 'motivation_thoughtful' : 'planning_strategy',
      complexity: 'high',
      primaryAgent: 'vision',
      collaborationPipeline: null,
      requiresCollaboration: false,
      mood,
      requiredCapabilities,
      routingReason: 'Strategic planning / deep reasoning / thoughtful discussion -> VISION',
    };
  }

  if (hasCasual || (message.split(/\s+/).length <= 5 && !/\?/.test(message))) {
    return {
      explicitCall: null,
      category: ENTERTAINMENT_DAILY.test(message) ? 'entertainment_daily' : 'greeting_casual',
      complexity: 'trivial',
      primaryAgent: 'friday',
      collaborationPipeline: null,
      requiresCollaboration: false,
      mood,
      requiredCapabilities,
      routingReason: 'Conversational greeting / daily companion -> F.R.I.D.A.Y.',
    };
  }

  // Deep general questions vs casual quick questions:
  const isDeepQuestion = message.length > 140 || /\b(explain|analyze|compare|strategy|plan|design|implications|tradeoff)\b/i.test(message);
  return {
    explicitCall: null,
    category: isDeepQuestion ? 'research_analysis' : 'entertainment_daily',
    complexity: isDeepQuestion ? 'medium' : 'low',
    primaryAgent: isDeepQuestion ? 'vision' : 'friday',
    collaborationPipeline: null,
    requiresCollaboration: false,
    mood,
    requiredCapabilities,
    routingReason: isDeepQuestion
      ? 'Analytical reasoning / nuanced explanation -> VISION'
      : 'Conversational assistance -> F.R.I.D.A.Y.',
  };
}
