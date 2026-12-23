/**
 * Compat audit r1 M1: a WebGL context that does not come back leaves only water. `gone(true)` once the canvas has stayed
 * lost for `giveUpMs` without `webglcontextrestored`, `gone(false)` when it comes back. A plain timer, not animation, so
 * it lives outside board/ (whose motion runs on the shared ticker). Returns the cleanup.
 */
export function watchLostContext(
  canvas: HTMLCanvasElement,
  giveUpMs: number,
  gone: (isGone: boolean) => void,
): () => void {
  let timer = 0;
  const onLost = (): void => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => gone(true), giveUpMs);
  };
  const onRestored = (): void => {
    window.clearTimeout(timer);
    gone(false);
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  return () => {
    window.clearTimeout(timer);
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
  };
}
