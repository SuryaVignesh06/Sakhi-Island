import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Markdown } from '../src/AssistantStream';

export function checkAppCharts() {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    const blocks = ['bar', 'line', 'pie', 'doughnut'].map(type => '```chartjs\n' +
      JSON.stringify({ type, data: { labels: ['A'], datasets: [{ label: 'Count', data: [3] }] } }) + '\n```');
    blocks.push('```chartjs\ninvalid config\n```');
    flushSync(() => root.render(<Markdown text={blocks.join('\n\n')} />));
    return [host.querySelectorAll('canvas').length, host.querySelector('sakhi-chat-chart pre')?.textContent];
  } finally {
    root.unmount();
    host.remove();
  }
}
