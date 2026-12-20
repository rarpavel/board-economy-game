/** Issue 103 decision 1: the layout class of the window, updated at most once per animation frame on resize. */
import { useEffect, useState } from 'react';
import { layoutClass, type LayoutClass } from './layoutClass.ts';

/**
 * The window size as CSS media queries see it (scrollbar included). Not `visualViewport` as decision 1 says: it
 * leaves out a classic scrollbar (a 1024 px window would read ~1009 and never become desktop) and shrinks on pinch
 * zoom, which must not switch the layout.
 */
function current(): LayoutClass {
  return layoutClass({ width: window.innerWidth, height: window.innerHeight });
}

export function useLayoutClass(): LayoutClass {
  const [layout, setLayout] = useState<LayoutClass>(current);
  useEffect(() => {
    let frame = 0;
    const onResize = (): void => {
      if (frame !== 0) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setLayout(current());
      });
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, []);
  return layout;
}

/** Issue 105 decision 3: whether the window is wider than tall (a tablet takes the desktop grid then). */
export function useLandscape(): boolean {
  const [landscape, setLandscape] = useState(() => window.innerWidth > window.innerHeight);
  useEffect(() => {
    // On the same frame as useLayoutClass, so the two never disagree for a frame.
    let frame = 0;
    const onResize = (): void => {
      if (frame !== 0) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setLandscape(window.innerWidth > window.innerHeight);
      });
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, []);
  return landscape;
}
