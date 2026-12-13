import { Chart, registerables } from 'chart.js';
import './chat-chart.css';

Chart.register(...registerables);
const colors = ['#83b4ff', '#73d2ad', '#ffab85', '#bf9dff', '#eaa3cc', '#e1cd79'];

class ChatChart extends HTMLElement {
  private chart?: Chart;
  static observedAttributes = ['config'];

  connectedCallback() { this.draw(); }
  disconnectedCallback() { this.chart?.destroy(); }
  attributeChangedCallback() { if (this.isConnected) this.draw(); }

  private draw() {
    this.chart?.destroy();
    const source = this.getAttribute('config') || '';
    try {
      if (source.length > 64000) throw new Error();
      const { type, data, title } = JSON.parse(source);
      if (!['line', 'bar', 'pie', 'doughnut'].includes(type)) throw new Error();
      const labels = data.labels;
      if (!Array.isArray(labels) || !labels.length || labels.length > 200 ||
          !labels.every(value => typeof value === 'string' || Number.isFinite(value))) throw new Error();
      if (!Array.isArray(data.datasets) || !data.datasets.length || data.datasets.length > 8) throw new Error();
      const circular = type === 'pie' || type === 'doughnut';
      const datasets = data.datasets.map((series: { label?: string; data: number[] }, i: number) => {
        if (!Array.isArray(series.data) || series.data.length !== labels.length ||
            !series.data.every(Number.isFinite)) throw new Error();
        return { label: String(series.label || 'Series ' + (i + 1)), data: series.data,
          borderColor: colors[i % colors.length], backgroundColor: circular ? colors : colors[i % colors.length] };
      });
      const caption = document.createElement('strong');
      caption.textContent = typeof title === 'string' ? title : datasets.map((s: {label: string}) => s.label).join(', ');
      const frame = document.createElement('div');
      const canvas = document.createElement('canvas');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', caption.textContent || 'Chart');
      frame.append(canvas);
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = 'View data';
      const table = document.createElement('table');
      const header = table.createTHead().insertRow();
      for (const label of ['Category', ...datasets.map((s: {label: string}) => s.label)]) {
        const cell = document.createElement('th');
        cell.textContent = label;
        header.append(cell);
      }
      const body = table.createTBody();
      labels.forEach((label, i) => {
        const row = body.insertRow();
        row.insertCell().textContent = String(label);
        for (const series of datasets) row.insertCell().textContent = String(series.data[i]);
      });
      details.append(summary, table);
      this.replaceChildren(caption, frame, details);
      const axis = { ticks: { color: '#b3b3bb' }, grid: { color: 'rgba(145,145,156,0.18)' } };
      this.chart = new Chart(canvas, { type, data: { labels, datasets }, options: {
        responsive: true, maintainAspectRatio: false, animation: false, color: '#c9c9d0',
        scales: circular ? {} : { x: axis, y: axis },
        plugins: { legend: { display: circular || datasets.length > 1 } }
      } });
    } catch {
      const pre = document.createElement('pre');
      pre.textContent = source;
      this.replaceChildren(pre);
    }
  }
}

if (!customElements.get('sakhi-chat-chart')) customElements.define('sakhi-chat-chart', ChatChart);
