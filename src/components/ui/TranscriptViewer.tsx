import { useEffect, useRef, useState } from 'react';
import { currentSpeech, onSpeech, type SpeechSnapshot } from '../../speech';
import { mountTranscriptPlayer } from '../../shared/transcript-player.js';
import './TranscriptViewer.css';

/**
 * The answer being read aloud, the way ElevenLabs UI's TranscriptViewer shows
 * it: the words light up as they are spoken, a scrub bar you can drag, and a
 * play / pause button underneath. Skeleton lines while the voice is still
 * being made.
 *
 * Kokoro gives the whole answer as one audio file but no per-word timings,
 * so each word's moment is estimated from its share of the text (longer
 * words take longer, sentence ends pause). Close enough to follow along; the
 * audio itself is never touched except to play, pause and seek it.
 */

export interface TimedWord { text: string; start: number; end: number; space: string }

/** Splits text into words with estimated start/end as fractions of the whole (0..1). */
export function timeWords(text: string): TimedWord[] {
  const parts = text.match(/\S+\s*/g) ?? [];
  const weight = (w: string) => w.trim().length + 1.2 + (/[.!?]["')\]]?\s*$/.test(w) ? 5 : /[,;:]\s*$/.test(w) ? 2.5 : 0);
  const total = parts.reduce((n, w) => n + weight(w), 0) || 1;
  let at = 0;
  return parts.map((w) => {
    const start = at / total;
    at += weight(w);
    return { text: w.trimEnd(), space: w.slice(w.trimEnd().length), start, end: at / total };
  });
}

/** What is heard, without the markdown around it: no #, **, `, | or link targets. */
export function plainSpoken(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, ' ')
    .replace(/\|/g, ' ')
    .replace(/(\*\*|__|\*|_|~~|`)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The current speech, kept in step with speech.ts. */
export function useSpeech(): SpeechSnapshot {
  const [s, setS] = useState(currentSpeech());
  useEffect(() => onSpeech(setS), []);
  return s;
}

const stamp = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/** Words of `text` coloured by progress (0..1). Shared with the island's live caption. */
export function TranscriptWords({ words, progress, className = '' }: { words: TimedWord[]; progress: number; className?: string }) {
  return (
    <p className={`tv-words ${className}`}>
      {words.map((w, i) => {
        const state = progress >= w.end ? 'is-spoken' : progress >= w.start ? 'is-current' : 'is-unspoken';
        return <span key={i} className={`tv-word ${state}`}>{w.text}{w.space}</span>;
      })}
    </p>
  );
}

export function TranscriptViewer({ text, onDismiss }: { text: string; onDismiss?: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  const playerRef = useRef<ReturnType<typeof mountTranscriptPlayer> | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const player = mountTranscriptPlayer(host, {
      onDismiss: () => dismissRef.current?.(),
    });
    playerRef.current = player;
    return () => {
      player.destroy();
      playerRef.current = null;
    };
  }, []);

  useEffect(() => {
    void playerRef.current?.open(text);
  }, [text]);

  return <div ref={hostRef} />;
}
