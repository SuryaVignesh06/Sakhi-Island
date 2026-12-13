import { parseExplicitAgentCall } from '../../server/src/intelligence/agentAddress';
import { fixName, matchesWake, stripWake } from '../../server/src/audio/wakeWord';

/** Resolve only the recognizer's final transcript. A wake address can name the
 * speaker, but raw wake fragments and previews cannot supply a command. */
export function finalAssistantUtterance(transcript: string, wakeAddress = ''): string {
  const heard = fixName(transcript).trim();
  if (!/[\p{L}\p{N}]/u.test(heard)) return '';
  if (parseExplicitAgentCall(heard)) return heard;
  const text = matchesWake(heard) ? stripWake(heard) : heard;
  if (!text || /^(?:hey|hi|hello)[\p{P}\s]*$/iu.test(text)) return '';
  const addressed = /^@[a-z]+$/.test(wakeAddress) ? wakeAddress + ' ' : '';
  return addressed + text;
}
