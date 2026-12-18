/** List row of the design system (#92 part a): property lists, players, journal. At least 48 pt high. */
import type { ReactNode } from 'react';

export function ListRow({
  start,
  children,
  end,
}: {
  start?: ReactNode;
  children: ReactNode;
  end?: ReactNode;
}) {
  return (
    <div className="rl-row" role="listitem">
      {start}
      <span className="grow">{children}</span>
      {end}
    </div>
  );
}
