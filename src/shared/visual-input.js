const IMAGE_TYPE = /^image\/(?:jpeg|png|webp|gif)$/i;
const IMAGE_URL = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/i;
const MAX_IMAGE_DATA = 4_000_000;

const READ_TEXT = '(?:read(?: aloud)?|scan|extract(?: the)? text from|transcribe)';
const SCREEN = '(?:(?:my|the|this) )?(?:screen|display|desktop)';
const IMAGE = '(?:(?:the|this|these|my|attached|selected|circled) )*(?:images?|photos?|screenshots?|(?:screen )?(?:area|region|selection))';
const requestPattern = target => new RegExp(`^(?:(?:please|can you|could you)\\s+)*${READ_TEXT}\\s+(?:(?:the )?(?:visible )?text (?:on|in|from) )?${target}(?: aloud)?[.!?]*$`, 'i');
const READ_SCREEN = requestPattern(SCREEN);
const READ_IMAGE = requestPattern(IMAGE);

export const readsScreen = text => READ_SCREEN.test(text.trim());
export const readsImage = text => READ_IMAGE.test(text.trim());
export const isSupportedImage = type => IMAGE_TYPE.test(type);

export function asksAboutForeground(text) {
  const question = text.toLowerCase().replace(/[’‘]/g, "'").replace(/[,.!?]+/g, ' ').replace(/\s+/g, ' ').trim();
  const scope = '(?: (?:right now|currently|at the moment|(?:on|in) (?:my |the |this )?(?:desktop|screen|display)(?: itself)?))*';
  const preface = '(?:(?:please|(?:can|could) you|tell me) )*';
  const subject = "(?:am i|i am|i'm)(?: currently| right now)?";
  const app = '(?:app(?:lication)?|window|program)';
  return new RegExp(`^${preface}(?:what ${subject} (?:using|working in)${scope}|(?:what|which) ${app} ${subject} (?:using|in|working in)${scope}|(?:what|which)(?: is| is the|'s the)? (?:(?:my|the) )?(?:(?:current|active|foreground) ${app}|${app} is (?:open|active|in front|in focus))${scope})$`).test(question);
}

export function imagePayload(source) {
  if (typeof source !== 'string' || source.length > MAX_IMAGE_DATA + 64) return null;
  const match = IMAGE_URL.exec(source);
  return match && match[2].length <= MAX_IMAGE_DATA ? { mimeType: match[1].toLowerCase(), data: match[2] } : null;
}

export function asksAboutScreen(text) {
  return !/\b(?:on|from) (?:(?:my|the|this) )?(?:phone|mobile|tablet)(?: screen)?\b/i.test(text) &&
    /\b(?:answer|question|solve|code|explain|describe|look|interpret|analy[sz]e|shows?|summari[sz]e|what)\b/i.test(text) &&
    /\b(?:(?:on|from|at) (?:(?:my|the|this) )?(?:screen|display|desktop)|(?:explain|describe|analy[sz]e|summari[sz]e|interpret) (?:(?:my|the|this|current) )?(?:screen|display|desktop)|(?:my|the|this) (?:screen|display) (?:shows?|says?)|what i(?:’|')?m looking at)\b/i.test(text);
}

export async function prepareImage(file) {
  if (!file || !isSupportedImage(file.type) || file.size > 30_000_000) {
    throw new Error('Choose a JPEG, PNG, WebP or GIF under 30 MB.');
  }
  if (/^image\/(?:jpeg|png)$/.test(file.type) && file.size <= 3_000_000) {
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('The image could not be read.'));
      reader.readAsDataURL(file);
    });
  }
  const picture = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 2560 / Math.max(picture.width, picture.height));
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('The image could not be opened.');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const source = canvas.toDataURL('image/jpeg', 0.9);
    if (imagePayload(source)) return source;
    return canvas.toDataURL('image/jpeg', 0.72);
  } finally {
    picture.close();
  }
}
