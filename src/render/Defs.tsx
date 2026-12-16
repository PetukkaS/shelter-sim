import { AMBER, INK, TEAL, PAPER } from './palette';

// Seeded dots for the stipple tile.
function dots(n: number, w: number, seed: number) {
  let a = seed;
  const r = () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296);
  return Array.from({ length: n }, (_, i) => <circle key={i} cx={r() * w} cy={r() * w} r={0.35 + r() * 0.55} fill={INK} />);
}

export function Defs() {
  return (
    <defs>
      <pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="4" stroke={INK} strokeWidth="0.7" opacity="0.75" />
      </pattern>
      <pattern id="hatchFine" width="2.6" height="2.6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
        <line x1="0" y1="0" x2="0" y2="2.6" stroke={INK} strokeWidth="0.5" opacity="0.7" />
      </pattern>
      <pattern id="hatchSoft" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
        <line x1="0" y1="0" x2="0" y2="6" stroke={INK} strokeWidth="0.45" opacity="0.28" />
      </pattern>
      <pattern id="cross" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(20)">
        <line x1="0" y1="0" x2="0" y2="7" stroke={INK} strokeWidth="0.7" opacity="0.8" />
        <line x1="0" y1="3.5" x2="7" y2="3.5" stroke={INK} strokeWidth="0.45" opacity="0.5" />
      </pattern>
      <pattern id="stipple" width="26" height="26" patternUnits="userSpaceOnUse">{dots(22, 26, 7)}</pattern>
      <pattern id="stippleDense" width="14" height="14" patternUnits="userSpaceOnUse">{dots(22, 14, 21)}</pattern>
      <pattern id="wood" width="120" height="16" patternUnits="userSpaceOnUse">
        <path d="M0 15.5H120M0 7.5H120" stroke={INK} strokeWidth="0.5" opacity="0.28" />
        <path d="M36 0V7.5M92 8V15.5M14 8V15.5" stroke={INK} strokeWidth="0.45" opacity="0.28" />
        <path d="M10 3.5q14 -1.6 28 0M62 11.5q18 1.4 34 0" stroke={INK} strokeWidth="0.35" opacity="0.3" fill="none" />
      </pattern>
      <pattern id="tile" width="22" height="22" patternUnits="userSpaceOnUse">
        <path d="M0 0H22V22" stroke={TEAL} strokeWidth="0.6" opacity="0.38" fill="none" />
        <path d="M5 5l4 4" stroke={INK} strokeWidth="0.4" opacity="0.15" />
      </pattern>
      <pattern id="tread" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path d="M0 0H6M0 0V6" stroke={INK} strokeWidth="0.6" opacity="0.6" />
      </pattern>
      <radialGradient id="glow">
        <stop offset="0" stopColor={AMBER} stopOpacity="0.72" />
        <stop offset="0.55" stopColor={AMBER} stopOpacity="0.3" />
        <stop offset="1" stopColor={AMBER} stopOpacity="0" />
      </radialGradient>
      <radialGradient id="tealGlow">
        <stop offset="0" stopColor={TEAL} stopOpacity="0.5" />
        <stop offset="1" stopColor={TEAL} stopOpacity="0" />
      </radialGradient>
      <radialGradient id="vignette" cx="0.5" cy="0.5" r="0.75">
        <stop offset="0.6" stopColor={PAPER} stopOpacity="0" />
        <stop offset="1" stopColor="#B99E6A" stopOpacity="0.35" />
      </radialGradient>
      <filter id="wobble" x="-2%" y="-2%" width="104%" height="104%">
        <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="4" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" />
      </filter>
      <filter id="paper" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="2" result="t" />
        <feColorMatrix in="t" type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.27  0 0 0 0 0.12  0 0 0 0.09 0" />
      </filter>
      <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.6" /></filter>
    </defs>
  );
}
