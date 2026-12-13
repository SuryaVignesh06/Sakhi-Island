import { useEffect, useRef, useState } from 'react';
import { hasSpeech, transcribe } from './speech';
import './VideoNotesPanel.css';

type Capture = {
  stream: MediaStream;
  context: AudioContext;
  node: AudioWorkletNode | null;
  pending: Float32Array[];
  samples: number;
  queue: Promise<void>;
  abort: AbortController;
};

export function VideoNotesPanel({ visible, onListening, showTitle = true }: {
  visible: boolean;
  onListening: (value: boolean) => void;
  showTitle?: boolean;
}) {
  const capture = useRef<Capture | null>(null);
  const generation = useRef(0);
  const transcript = useRef('');
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<'idle' | 'starting' | 'listening' | 'finishing'>('idle');
  const [status, setStatus] = useState('');
  const notes = (window as typeof window & { sakhi?: { notes?: { save: (note: { title: string; content: string; copy: boolean }) => Promise<{ ok: boolean; fileName?: string; error?: string }> } } }).sakhi?.notes;

  function flush(session: Capture) {
    if (!session.samples) return;
    const pcm = new Float32Array(session.samples);
    let index = 0;
    for (const packet of session.pending) { pcm.set(packet, index); index += packet.length; }
    session.samples = 0;
    session.pending = [];
    if (!hasSpeech(pcm)) return;
    session.queue = session.queue.then(async () => {
      if (session.abort.signal.aborted) return;
      const result = await transcribe(pcm, 'moonshine', session.abort.signal);
      if (result?.text && !session.abort.signal.aborted) {
        transcript.current = [transcript.current, result.text.trim()].filter(Boolean).join('\n\n');
        setText(transcript.current);
      }
    }).catch(error => {
      if (!session.abort.signal.aborted) setStatus(error?.message || 'A section of audio could not be transcribed.');
    });
  }

  async function stop() {
    const session = capture.current;
    if (!session) return;
    setPhase('finishing');
    onListening(false);
    if (session.node) session.node.port.onmessage = null;
    flush(session);
    session.stream.getTracks().forEach(track => track.stop());
    void session.context.close().catch(() => {});
    await session.queue;
    if (capture.current !== session) return;
    capture.current = null;
    setPhase('idle');
    if (transcript.current.trim()) await save();
    else setStatus(current => current || 'No speech was captured.');
  }

  async function start() {
    const attempt = ++generation.current;
    setPhase('starting');
    setStatus('');
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      if (generation.current !== attempt) { stream.getTracks().forEach(track => track.stop()); return; }
      if (!stream.getAudioTracks().length) throw new Error('Choose a screen or tab with audio sharing enabled.');
      const context = new AudioContext({ sampleRate: 16000 });
      const session: Capture = { context, stream, node: null, pending: [], samples: 0, queue: Promise.resolve(), abort: new AbortController() };
      capture.current = session;
      await context.resume();
      await context.audioWorklet.addModule(new URL('./voice/pcm-worklet.js', import.meta.url).href);
      if (capture.current !== session) return;
      const node = session.node = new AudioWorkletNode(context, 'sakhi-capture');
      const silence = context.createGain();
      silence.gain.value = 0;
      context.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(node);
      node.connect(silence).connect(context.destination);
      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        session.pending.push(data);
        session.samples += data.length;
        if (session.samples >= 16000 * 18 || (session.samples >= 16000 * 8 && !hasSpeech(data))) flush(session);
      };
      stream.getTracks().forEach(track => track.addEventListener('ended', () => {
        if (capture.current === session && context.state !== 'closed') void stop();
      }, { once: true }));
      transcript.current = '';
      setText('');
      setPhase('listening');
      onListening(true);
    } catch (error) {
      stream?.getTracks().forEach(track => track.stop());
      if (generation.current !== attempt) return;
      if (capture.current) void capture.current.context.close().catch(() => {});
      capture.current = null;
      setPhase('idle');
      setStatus((error as Error).message || 'Audio capture could not start.');
    }
  }

  useEffect(() => () => {
    generation.current++;
    const session = capture.current;
    capture.current = null;
    session?.abort.abort();
    session?.stream.getTracks().forEach(track => track.stop());
    void session?.context.close().catch(() => {});
  }, []);

  async function save() {
    if (!transcript.current.trim()) return;
    try {
      if (notes) {
        const result = await notes.save({ title: 'Video transcript', content: transcript.current, copy: false });
        setStatus(result.ok ? `Saved ${result.fileName}.` : result.error || 'Could not save the transcript.');
      } else {
        const url = URL.createObjectURL(new Blob([transcript.current], { type: 'text/plain' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'Sakhi video transcript.txt';
        link.click();
        URL.revokeObjectURL(url);
      }
    } catch { setStatus('Could not save the transcript.'); }
  }

  return (
    <section className="video-notes-workspace" aria-label="Video Notes" hidden={!visible}>
      {showTitle && <h1>Video Notes</h1>}
      <p>Transcribe audio playing on your device and save it locally.</p>
      <div className="video-notes-buttons">
        <button disabled={phase === 'starting' || phase === 'finishing'} onClick={() => void (phase === 'listening' ? stop() : start())}>
          {phase === 'listening' ? 'Stop & save' : phase === 'starting' ? 'Starting…' : phase === 'finishing' ? 'Finishing…' : 'Start listening'}
        </button>
        <button disabled={!text.trim() || phase === 'finishing'} onClick={() => void save()}>Save transcript</button>
      </div>
      <textarea aria-label="Video transcript" readOnly value={text} placeholder="Transcribed speech appears here." />
      <p role="status">{status || (phase === 'listening' ? 'Listening to device audio…' : '')}</p>
    </section>
  );
}
