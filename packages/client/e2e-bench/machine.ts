/**
 * How much slower than the dev container this machine is, so the benches' time limits mean the same on both. The
 * limits were measured in the container; the nightly of 29.12, the first to reach the benches on a GitHub runner, drew
 * the same build about 2.5 times slower and failed six of them (issue 341).
 *
 * The yardstick is a page of its own that loads nothing of the game: WebGL quads over a canvas of the bench's size
 * (`draw`) and an arithmetic loop under the benches' CPU ×4 (`cpu`). The quads use a shader that picks one of 16
 * textures, as any batching renderer does: software GL runs it 1.2 to 3.1 times slower on the runners' processors, and
 * a shader with one texture, equally fast on both, missed that (four runners, 29.12). A slower game therefore does not move it and
 * still fails. A machine as fast as the container or faster keeps the limits as written (never below 1), and past
 * CEILING a machine is not excused any further.
 */
import type { Browser } from '@playwright/test';

/** The slowest of four runs in the dev container (29.12.2026), ms: draw 40–43 at DPR 1 and 77–85 at DPR 2, cpu 21–32. */
const REFERENCE = { draw: { 1: 42.9, 2: 84.9 }, cpu: 31.7 } as const;
const CEILING = 4;

export interface Slowness {
  /** For what the software GL limits: time between frames, frames a second. */
  readonly draw: number;
  /** For what the main thread limits: script time of a frame. */
  readonly cpu: number;
}

/**
 * Seconds of a bench stretched so that a slower machine draws about as many frames: a p95 over a few dozen frames is
 * mostly the first ones, where the script is not compiled yet.
 */
export const benchSeconds = (seconds: number, slow: Slowness): number =>
  Math.ceil(seconds * slow.draw);

/**
 * The diorama's «frame over 50 ms» on this machine. Frames end on display ticks and 50 ms is three of them, so a
 * stretched bound is a whole number of ticks too, the nearest one (plus 1 ms for the clock): 62 ms would count every
 * frame of four ticks as long. Within three ticks the bound stays 50 ms.
 */
export const longFrameMs = (slow: Slowness): number => {
  const ticks = Math.round(3 * slow.draw);
  return ticks <= 3 ? 50 : ticks * (1000 / 60) + 1;
};

const slowness = (ms: number, reference: number): number =>
  Math.min(CEILING, Math.max(1, ms / reference));

export async function machineSlowness(browser: Browser, dpr: 1 | 2): Promise<Slowness> {
  const context = await browser.newContext({
    viewport: { width: 800, height: 600 },
    deviceScaleFactor: dpr,
  });
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const ms = await page.evaluate(async (scale) => {
      const middle = (xs: number[]): number => xs.sort((a, b) => a - b)[xs.length >> 1] ?? 0;

      const loops: number[] = [];
      for (let k = 0; k < 9; k += 1) {
        const from = performance.now();
        let x = k + 1;
        for (let i = 0; i < 5_000_000; i += 1) x = (Math.imul(x, 1_103_515_245) + 12_345) | 0;
        // The result is used, so the loop is not optimised away.
        if (x === 0.5) throw new Error('unreachable');
        loops.push(performance.now() - from);
      }

      const canvas = document.createElement('canvas');
      canvas.width = 600 * scale;
      canvas.height = 390 * scale;
      canvas.style.cssText = 'width:600px;height:390px';
      document.body.append(canvas);
      const gl = canvas.getContext('webgl2');
      if (gl === null) throw new Error('no WebGL');
      const program = gl.createProgram();
      for (const [type, source] of [
        [
          gl.VERTEX_SHADER,
          'attribute vec2 p; varying vec2 v; void main() { v = p; gl_Position = vec4(p, 0.0, 1.0); }',
        ],
        [
          gl.FRAGMENT_SHADER,
          `precision highp float; varying vec2 v; uniform sampler2D t[16];
          void main() {
            vec2 at = v * 0.5 + 0.5;
            float id = floor(at.x * 4.0);
            vec4 c;
            ${Array.from({ length: 15 }, (_, i) => `if (id < ${i}.5) c = texture2D(t[${i}], at); else`).join(' ')}
            c = texture2D(t[15], at);
            gl_FragColor = c * 0.5;
          }`,
        ],
      ] as const) {
        const shader = gl.createShader(type);
        if (shader === null) throw new Error('no shader');
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW,
      );
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const side = 2048;
      const texels = new Uint8Array(side * side * 4);
      for (let i = 0; i < texels.length; i += 1) texels[i] = (i * 31) % 256;
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, side, side, 0, gl.RGBA, gl.UNSIGNED_BYTE, texels);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      // Enough to take longer than a display tick at either size.
      const layers = 12 / scale;
      const frames: number[] = [];
      let last = 0;
      await new Promise<void>((resolve) => {
        const frame = (): void => {
          const now = performance.now();
          if (last !== 0) frames.push(now - last);
          last = now;
          if (frames.length === 40) {
            resolve();
            return;
          }
          for (let i = 0; i < layers; i += 1) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      });
      // The first frames compile the shader and upload the texture. The mean, not the median: frames fall on display
      // ticks, so a median jumps between them.
      const steady = frames.slice(10);
      return { cpu: middle(loops), draw: steady.reduce((a, b) => a + b, 0) / steady.length };
    }, dpr);
    const s = {
      draw: slowness(ms.draw, REFERENCE.draw[dpr]),
      cpu: slowness(ms.cpu, REFERENCE.cpu),
    };
    console.log(`machine at DPR ${dpr}: ${JSON.stringify({ ms, slowness: s })}`);
    return s;
  } finally {
    await context.close();
  }
}
