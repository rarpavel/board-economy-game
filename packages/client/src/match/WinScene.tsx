/**
 * Win scene (UI redesign G5, game-feel H4 step 5): confetti over the podium for the viewer's first place. Eight DOM pieces
 * (the budget of rule 5), transform and opacity only, 1.2 s; positions are fixed, not random. Results leaves it out in
 * «Менше руху», «Без анімацій» and economy mode, and a tap ends it with the rest of the sequence.
 */
import type { CSSProperties } from 'react';

/** Start across the width (%), delay (ms), spin (deg), colour token. */
const PIECES: readonly (readonly [number, number, number, string])[] = [
  [8, 0, 220, '--honey'],
  [21, 140, -160, '--teal'],
  [34, 60, 300, '--clay'],
  [47, 200, -240, '--honey-hi'],
  [58, 30, 180, '--player-3'],
  [70, 170, -300, '--teal-hi'],
  [82, 90, 260, '--clay-hi'],
  [93, 230, -200, '--honey'],
];

export function WinScene() {
  return (
    <div className="results-confetti" data-testid="win-scene">
      {PIECES.map(([x, delay, spin, colour], i) => (
        <i
          key={i}
          style={
            {
              '--x': `${x}%`,
              '--delay': `${delay}ms`,
              '--spin': `${spin}deg`,
              '--piece': `var(${colour})`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
