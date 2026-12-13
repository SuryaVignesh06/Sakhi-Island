import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import PlanetLikeSphere from './components/originkit/ui/ascii-planet';

function diameter() {
  return Math.min(560, Math.round(Math.min(innerWidth, innerHeight) * 0.8));
}

function AsciiPlanetPreview() {
  const [size, setSize] = useState(diameter);

  useEffect(() => {
    const resize = () => setSize(diameter());
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  return (
    <main aria-label="ASCII Planet preview" style={{ position: 'fixed', inset: 0, background: '#000' }}>
      <PlanetLikeSphere size={size} style={{ minWidth: 0, minHeight: 0 }} />
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<AsciiPlanetPreview />);
