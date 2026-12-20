/** Issue 103 decision 1: the layout class of the window, updated at most once per animation frame on resize. */
import { useEffect, useState } from 'react';
import { layoutClass, type LayoutClass } from './layoutClass.ts';

function current(): LayoutClass {
  const v = window.visualViewport;
  return layoutClass(
    v === null || v === undefined
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: v.width, height: v.height },
  );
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
    const v = window.visualViewport;
    window.addEventListener('resize', onResize);
    v?.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      v?.removeEventListener('resize', onResize);
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, []);
  return layout;
}
