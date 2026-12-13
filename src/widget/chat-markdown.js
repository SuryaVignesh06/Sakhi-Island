import '../shared/chat-chart.ts';
import katex from 'katex';

const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const fence = /^\s*\x60{3}/;
const tableRule = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;
const cells = line => line.trim().replace(/^\||\|$/g, '').split('|');
const math = (tex, displayMode) => katex.renderToString(tex, {
  displayMode, output: 'mathml', throwOnError: false, trust: false, maxSize: 10
});

const sanitizeSvg = (raw) => {
  const match = String(raw || '').match(/<svg[\s\S]*<\/svg>/i);
  if (!match) return '';
  let svg = match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(?:iframe|object|embed|link|meta|base)[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:href|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '');
  if (!/\bviewBox\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg viewBox="0 0 420 220"');
  }
  return svg;
};
const safeUrl = (raw) => {
  const s = String(raw || '').trim();
  if (/^(?:https?:\/\/|file:\/\/\/|data:image\/(?:png|jpe?g|webp|gif|svg\+xml);|\/(?!\/))/i.test(s)) {
    return escape(s).replaceAll('"', '&quot;');
  }
  return '';
};
const isChartJson = (raw) => {
  try {
    const parsed = JSON.parse(raw);
    return Boolean(parsed && ['line', 'bar', 'pie', 'doughnut'].includes(parsed.type)
      && Array.isArray(parsed.data?.labels) && Array.isArray(parsed.data?.datasets));
  } catch { return false; }
};

function inline(text) {
  return text.split(/(\x60[^\x60]+\x60|\*\*[^*]+\*\*|\*[^*]+\*|\$[^$\n]+\$|\[[^\]\n]+\]\([^)\n]+\))/g).map((part, index) => {
    if (index % 2 === 0) return escape(part);
    if (part.startsWith('[')) {
      const m = part.match(/^\[([^\]\n]+)\]\(([^)\n]+)\)$/);
      const href = m ? safeUrl(m[2]) : '';
      return href
        ? '<a class="chat-md-link" href="' + href + '" target="_blank" rel="noopener noreferrer">' + escape(m[1]) + '</a>'
        : escape(part);
    }
    if (part.startsWith('$')) return math(part.slice(1, -1), false);
    if (part.startsWith('**')) return '<strong>' + escape(part.slice(2, -2)) + '</strong>';
    const tag = part.startsWith('*') ? 'em' : 'code';
    return '<' + tag + (tag === 'code' ? ' class="inline-code"' : '') + '>' + escape(part.slice(1, -1)) + '</' + tag + '>';
  }).join('');
}

export function formatMarkdown(text = '') {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  for (let i = 0; i < lines.length;) {
    const line = lines[i++];
    if (!line.trim()) continue;
    if (fence.test(line)) {
      const code = [];
      while (i < lines.length && !fence.test(lines[i])) code.push(lines[i++]);
      const complete = i < lines.length;
      i++;
      const lang = line.trim().slice(3).trim().toLowerCase();
      const rawCode = code.join('\n');
      if (complete && (lang === 'chartjs' || (lang === 'json' && isChartJson(rawCode)))) {
        blocks.push('<sakhi-chat-chart config="' + escape(rawCode).replaceAll('"', '&quot;') + '"></sakhi-chat-chart>');
        continue;
      }
      if (complete && (lang === 'svg' || lang === 'diagram' || lang === 'illustration')) {
        const cleanSvg = sanitizeSvg(rawCode);
        if (cleanSvg) {
          blocks.push('<figure class="chat-illustration-card">' + cleanSvg + '</figure>');
          continue;
        }
      }
      blocks.push('<div class="code-block-wrap"><button class="glass-btn code-copy-btn">Copy</button><pre><code>' + escape(rawCode) + '</code></pre></div>');
    } else if (/^\s*!\[([^\]\n]*)\]\(([^)\n]+)\)\s*$/.test(line)) {
      const m = line.match(/^\s*!\[([^\]\n]*)\]\(([^)\n]+)\)\s*$/);
      const src = m ? safeUrl(m[2]) : '';
      if (src) {
        const alt = escape((m[1] || 'Illustration').trim());
        blocks.push('<figure class="chat-image-card"><img src="' + src + '" alt="' + alt + '" loading="lazy" />' + (m[1]?.trim() ? '<figcaption>' + alt + '</figcaption>' : '') + '</figure>');
      }
    } else if (line.trimStart().startsWith('$$')) {
      let tex = line.trim().slice(2);
      while (!tex.trimEnd().endsWith('$$') && i < lines.length) tex += '\n' + lines[i++];
      blocks.push(math(tex.trim().replace(/\$\$$/, ''), true));
    } else if (line.includes('|') && tableRule.test(lines[i] || '')) {
      i++;
      const row = (value, tag) => '<tr>' + cells(value).map(cell => '<' + tag + '>' + inline(cell.trim()) + '</' + tag + '>').join('') + '</tr>';
      const rows = [];
      while (i < lines.length && lines[i].includes('|')) rows.push(row(lines[i++], 'td'));
      blocks.push('<div class="chat-table-wrap"><table><thead>' + row(line, 'th') + '</thead><tbody>' + rows.join('') + '</tbody></table></div>');
    } else if (/^#{1,6}\s/.test(line)) {
      const level = line.match(/^#+/)[0].length;
      blocks.push('<h' + level + '>' + inline(line.slice(level).trim()) + '</h' + level + '>');
    } else if (/^\s*---+\s*$/.test(line)) {
      blocks.push('<hr>');
    } else if (/^>\s?/.test(line)) {
      const quote = [line.slice(1).trim()];
      while (i < lines.length && lines[i].startsWith('>')) quote.push(lines[i++].slice(1).trim());
      blocks.push('<blockquote>' + quote.map(inline).join('<br>') + '</blockquote>');
    } else if (/^\s*[-*•]\s+/.test(line)) {
      const items = [line.replace(/^\s*[-*•]\s+/, '').trim()];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i++].replace(/^\s*[-*•]\s+/, '').trim());
      }
      blocks.push('<ul>' + items.map(item => '<li>' + inline(item) + '</li>').join('') + '</ul>');
    } else if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [line.replace(/^\s*\d+[.)]\s+/, '').trim()];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, '').trim());
      }
      blocks.push('<ol>' + items.map(item => '<li>' + inline(item) + '</li>').join('') + '</ol>');
    } else {
      blocks.push('<p>' + inline(line) + '</p>');
    }
  }
  return blocks.join('');
}
