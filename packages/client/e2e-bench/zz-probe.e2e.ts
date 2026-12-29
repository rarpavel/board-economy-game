/** TEMPORARY (#341): which plain drawing costs as much more on a runner as the board does. Removed before review. */
import { cpus } from 'node:os';
import { test } from '@playwright/test';

test('probe', async ({ browser }) => {
  console.log('ZZ cpu', cpus()[0]?.model, cpus().length);
  for (const dpr of [1, 2]) {
    for (const v of [
      { n: 'small12', side: 512, layers: 12, aa: true, tile: 1, mip: false },
      { n: 'small2', side: 512, layers: 2, aa: true, tile: 1, mip: false },
      { n: 'small2noaa', side: 512, layers: 2, aa: false, tile: 1, mip: false },
      { n: 'small5', side: 512, layers: 5, aa: true, tile: 1, mip: false },
      { n: 'big2', side: 4096, layers: 2, aa: true, tile: 1, mip: false },
      { n: 'big5', side: 4096, layers: 5, aa: true, tile: 1, mip: false },
      { n: 'big5mip', side: 4096, layers: 5, aa: true, tile: 1, mip: true },
      { n: 'sprites', side: 4096, layers: 2, aa: true, tile: 24, mip: false },
      { n: 'sprites12', side: 4096, layers: 2, aa: true, tile: 96, mip: false },
      { n: 'batch5', side: 2048, layers: 5, aa: true, tile: 1, mip: false, batch: true },
      { n: 'batchSprites', side: 2048, layers: 2, aa: true, tile: 24, mip: false, batch: true },
      { n: 'none', side: 512, layers: 0, aa: true, tile: 1, mip: false },
    ]) {
      const context = await browser.newContext({
        viewport: { width: 800, height: 600 },
        deviceScaleFactor: dpr,
      });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const ms = await page.evaluate(
        async ({ scale, v }) => {
          const canvas = document.createElement('canvas');
          canvas.width = 600 * scale;
          canvas.height = 390 * scale;
          canvas.style.cssText = 'width:600px;height:390px';
          document.body.append(canvas);
          const gl = canvas.getContext('webgl2', { antialias: v.aa })!;
          const program = gl.createProgram();
          for (const [type, source] of [
            [
              gl.VERTEX_SHADER,
              'attribute vec4 p; varying vec2 v; void main() { v = p.zw; gl_Position = vec4(p.xy, 0.0, 1.0); }',
            ],
            [
              gl.FRAGMENT_SHADER,
              v.batch
                ? `precision highp float; varying vec2 v; uniform sampler2D t[16]; void main() { float id = floor(mod(v.x * 4.0, 1.0)); vec4 c; ${Array.from({ length: 15 }, (_, i) => `if (id < ${i}.5) c = texture2D(t[${i}], v); else `).join('')} c = texture2D(t[15], v); gl_FragColor = c * 0.5; }`
                : 'precision mediump float; varying vec2 v; uniform sampler2D t; void main() { gl_FragColor = texture2D(t, v) * 0.5; }',
            ],
          ] as const) {
            const shader = gl.createShader(type)!;
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
          }
          gl.linkProgram(program);
          gl.useProgram(program);
          const quads: number[] = [];
          const t = v.tile;
          for (let y = 0; y < t; y += 1)
            for (let x = 0; x < t; x += 1) {
              const [x0, y0, x1, y1] = [
                (x / t) * 2 - 1,
                (y / t) * 2 - 1,
                ((x + 1) / t) * 2 - 1,
                ((y + 1) / t) * 2 - 1,
              ];
              const u = ((x * 7) % t) / t;
              const w = ((y * 5) % t) / t;
              const d = 1 / t;
              quads.push(
                x0,
                y0,
                u,
                w,
                x1,
                y0,
                u + d,
                w,
                x0,
                y1,
                u,
                w + d,
                x1,
                y0,
                u + d,
                w,
                x0,
                y1,
                u,
                w + d,
                x1,
                y1,
                u + d,
                w + d,
              );
            }
          gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(quads), gl.STATIC_DRAW);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
          const texels = new Uint8Array(v.side * v.side * 4);
          for (let i = 0; i < texels.length; i += 1) texels[i] = (i * 31) % 256;
          gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            v.side,
            v.side,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            texels,
          );
          if (v.mip) gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(
            gl.TEXTURE_2D,
            gl.TEXTURE_MIN_FILTER,
            v.mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
          );
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          const frames: number[] = [];
          let last = 0;
          await new Promise<void>((resolve) => {
            const frame = (): void => {
              const now = performance.now();
              if (last !== 0) frames.push(now - last);
              last = now;
              if (frames.length === 40) return resolve();
              gl.clearColor(frames.length / 40, 0, 0, 1);
              gl.clear(gl.COLOR_BUFFER_BIT);
              for (let i = 0; i < v.layers; i += 1) gl.drawArrays(gl.TRIANGLES, 0, 6 * t * t);
              requestAnimationFrame(frame);
            };
            requestAnimationFrame(frame);
          });
          const steady = frames.slice(10);
          return steady.reduce((a, b) => a + b, 0) / steady.length;
        },
        { scale: dpr, v },
      );
      console.log(`ZZ dpr${dpr} ${v.n} ${ms.toFixed(1)}`);
      await context.close();
    }
  }
});
