export type DevelopmentVoiceMode = 'developer' | 'deep-development';

export function developmentVoiceCommand(words: string): DevelopmentVoiceMode | 'default' | undefined {
  const command = words.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  if (/^(?:(?:please )?(?:switch to|go to|enter|activate|enable|use)(?: the)? )?(?:developer|development|dev) mode$/.test(command)) return 'developer';
  if (/^(?:(?:please )?(?:switch to|go to|enter|activate|enable|use)(?: the)? )?deep (?:developer|development|dev) mode$/.test(command)) return 'deep-development';
  if (/^(?:(?:please )?(?:switch to|go to|enter|activate|use)(?: the)? )?(?:default|normal|sakhi) mode$/.test(command)) return 'default';
}

export const developmentVoiceReply = {
  developer: 'Ultron here. Developer mode is on.',
  'deep-development': '**ULTRON:** I’ll handle the engineering.\n\n**VISION:** I’ll check the approach and flag better options.',
  default: 'I’m back in Sakhi mode.',
};
