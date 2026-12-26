import { send } from '../shared/bridge/index.js';
import { start as panel } from '../pages/panel/index.js';
import { start as editor } from '../pages/studio/index.js';
if (window.verify) {
  const report = (v) => send('probe', { op: 'script ' + v });
  window.addEventListener('error', (e) => report(e.message + ' at ' + e.filename + ' ' + e.lineno));
  window.addEventListener('unhandledrejection', (e) => report(String(e.reason)));
}
if (window.live) panel();
else {
  const studio = editor();
  if (window.verify) import('/verify.js').then((m) => m.check(studio));
}
