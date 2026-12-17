/** Chip (clock, filters) and badge (counts, «БОТ», levels) of the design system (#92 part a). */
import type { ReactNode } from 'react';

export function Chip({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <span className="rl-chip num" aria-label={label}>
      {children}
    </span>
  );
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="rl-badge">{children}</span>;
}
