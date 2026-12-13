import { createRoot } from 'react-dom/client';
import { VideoNotesPanel } from '../VideoNotesPanel';

let notes: HTMLElement | undefined;
let listening = false;

function markListening(value: boolean) {
  listening = value;
  document.documentElement.toggleAttribute('data-island-video-notes-listening', value);
  document.querySelectorAll('.wide-action-btn[data-action="video-notes"]')
    .forEach(el => el.classList.toggle('is-active', value));
}

export function mountSettingsVideoNotes(target: HTMLElement) {
  if (!notes) {
    notes = document.createElement('div');
    const root = createRoot(notes);
    root.render(<VideoNotesPanel visible onListening={markListening} showTitle={false} />);
  }
  target.append(notes);
  markListening(listening);
}
