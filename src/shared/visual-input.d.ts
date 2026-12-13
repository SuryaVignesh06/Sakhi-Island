export function readsScreen(text: string): boolean;
export function readsImage(text: string): boolean;
export function asksAboutScreen(text: string): boolean;
export function asksAboutForeground(text: string): boolean;
export function isSupportedImage(type: string): boolean;
export function imagePayload(source: unknown): { mimeType: string; data: string } | null;
export function prepareImage(file: File): Promise<string>;
