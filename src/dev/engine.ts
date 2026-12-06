/**
 * Dev-only page (dev/engine.html, never built or deployed): runs the engine tests that need a real GPU.
 * Open http://localhost:5173/dev/engine.html while `npm run dev` is running.
 */
import '../ui/base.css';
import { checkWebGL2 } from '../core/render/gl.ts';
import { measure, runSelfTests } from '../core/testing/selftest.ts';

const root = document.getElementById('root')!;
root.style.cssText = 'max-width: 760px; margin: 0 auto; padding: 32px 16px; font-size: 14px; line-height: 1.5';

function line(text: string, color = '') {
  const p = document.createElement('p');
  p.textContent = text;
  p.style.cssText = `margin: 6px 0; color: ${color}`;
  root.append(p);
  return p;
}

const title = document.createElement('h1');
title.textContent = 'Engine self-test';
title.style.cssText = 'font-size: 22px; margin: 0 0 16px';
root.append(title);

const support = checkWebGL2();
if (!support.ok) {
  line(support.message, '#d33');
} else {
  const status = line('Running…');
  const results = await runSelfTests((r) => line(`${r.passed ? 'PASS' : 'FAIL'}  ${r.name}: ${r.detail}`, r.passed ? '' : '#d33'));
  const failed = results.filter((r) => !r.passed).length;
  status.textContent = failed ? `${failed} of ${results.length} failed` : `All ${results.length} passed`;
  status.dataset.result = failed ? 'fail' : 'pass';
  line('Measuring…');
  await measure((text) => line(text));
  line('Done.').dataset.done = 'true';
}
