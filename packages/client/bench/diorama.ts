/**
 * Diorama bench page (#79 decision 5) with the dev skin pack; the sequence is in runDiorama.ts. Prints fps, p95 and
 * max frame time and the number of frames over 50 ms, with draw calls per drawn frame and texture memory (stable on any GPU, unlike the frame
 * times). `?seconds=N` (default 60); `?scene=phone` or `?scene=wide` for the match's own canvas with life on (see
 * SCENES there). Open `/bench/diorama.html` on the device under test
 * (`pnpm --filter @rollisle/client dev`); `pnpm --filter @rollisle/client bench` runs it headless as a guard.
 */
import { DEV_SKIN_URL, loadSkin } from '../src/skin/loadSkin.ts';
import { runDiorama } from './runDiorama.ts';

const params = new URLSearchParams(location.search);
const out = document.getElementById('result') as HTMLPreElement;
const key = __SKIN_DEV_KEY__;
const result = await runDiorama({
  board: document.getElementById('board') ?? document.body,
  seconds: Number(params.get('seconds') ?? '60'),
  longMs: Number(params.get('long') ?? '50'),
  scene: params.get('scene'),
  loadSkin: () =>
    key === null
      ? Promise.resolve(null)
      : loadSkin({ baseUrl: DEV_SKIN_URL, publicKey: key, allowDraft: true }),
});
out.textContent = JSON.stringify(result, null, 2);
out.dataset['done'] = 'true';
