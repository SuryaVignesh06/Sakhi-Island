export function plainSpoken(text: string): string;
export function mountTranscriptPlayer(
  host: HTMLElement,
  opts?: { onDismiss?: () => void }
): {
  open: (text: string) => Promise<void>;
  close: () => void;
  destroy: () => void;
};
