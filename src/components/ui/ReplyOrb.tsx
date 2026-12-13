import { Component, lazy, Suspense, type ReactNode } from 'react';
import { useReducedMotion } from 'motion/react';
import './reply-orb.css';

const LiveOrb = lazy(() => import('./orb').then(({ Orb }) => ({ default: Orb })));
const replyColors: [string, string] = ['#f5f5f5', '#555b67'];

class LiveOrbBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

export function ReplyOrbAnimation() {
  const reduced = useReducedMotion();
  if (reduced) return null;
  return (
    <LiveOrbBoundary>
      <Suspense fallback={null}>
        <LiveOrb className="sakhi-reply-orb__canvas" agentState="talking" colors={replyColors} seed={4} />
      </Suspense>
    </LiveOrbBoundary>
  );
}

export function ReplyOrb({ streaming = false }: { streaming?: boolean }) {
  return <div className="sakhi-reply-orb" aria-hidden="true">{streaming && <ReplyOrbAnimation />}</div>;
}
