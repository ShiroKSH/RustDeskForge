import { send, on, id } from './shared/bridge/index.js';
import { find, preset, equal } from './entities/theme/index.js';

const wait = (n) => new Promise((r) => setTimeout(r, n));
const probe = (op) => send('probe', { op });
function assert(ok, note) {
  if (!ok) throw new Error(note);
}
async function until(fn, msg) {
  for (let i = 0; i < 80; i++) {
    if (fn()) return;
    await wait(80);
  }
  throw new Error('timeout ' + msg);
}
async function capture(op = 'capture') {
  await wait(350);
  let done = null;
  on('captured', (v) => (done = v));
  probe(op);
  await until(() => done !== null, 'capture');
  assert(done, 'CapturePreview failed');
}
const click = (key) => {
  const el = id(key);
  assert(el, 'missing ' + key);
  el.click();
};
export async function check(app) {
  try {
    await until(() => app.ready, 'editor');
    const { canvas } = app;
    function size() {
      const rect = canvas.getBoundingClientRect();
      const sidebar = document.querySelector('aside');
      probe(
        'screen ' +
          [
            innerWidth,
            innerHeight,
            rect.width,
            rect.height,
            sidebar.scrollHeight,
            sidebar.clientHeight,
            devicePixelRatio,
          ].join(' / '),
      );
      assert(rect.width > 420 && rect.height > 235, 'canvas too small');
    }
    await wait(950);
    size();
    await capture();
    const rect = canvas.getBoundingClientRect();
    const clock = find(app.theme, 'clock');
    const at = (name, x, y) =>
      canvas.dispatchEvent(
        new PointerEvent(name, {
          clientX: rect.left + x * rect.width,
          clientY: rect.top + y * rect.height,
          button: 0,
          bubbles: true,
          pointerId: 1,
        }),
      );
    at('pointerdown', 0.15, 0.17);
    at('pointermove', 0.33, 0.23);
    at('pointerup', 0.33, 0.23);
    assert(clock.x > 0.15 && clock.y > 0.12, 'drag');
    click('undo');
    await until(() => app.ready, 'undo');
    assert(find(app.theme, 'clock').x < 0.1, 'undo');
    click('redo');
    await until(() => app.ready, 'redo');
    assert(find(app.theme, 'clock').x > 0.15, 'redo');
    click('undo');
    await until(() => app.ready, 'undo 2');
    document.querySelector('[data-widget="dock"]').click();
    click('menuPreview');
    await capture();
    click('back');
    click('aspect');
    assert(id('aspect').getAttribute('aria-pressed') === 'true', 'monitor');
    await capture();
    click('aspect');
    assert(canvas.width === 1600 && canvas.height === 900, 'PNG ratio');
    probe('small');
    await wait(450);
    size();
    await capture();
    probe('large');
    await wait(400);
    await app.change(preset(0));
    click('export');
    await until(() => !id('export').disabled, 'exported');
    const old = app.theme;
    await app.change(preset(5));
    probe('read');
    await until(() => app.theme.wallpaper === 0 && app.ready, 'read PNG');
    assert(equal(app.theme, old), 'wrong theme');
    probe('photo');
    await until(() => app.theme.image && app.ready, 'photo');
    click('save');
    await until(() => document.querySelector('[data-key="u0"]'), 'store');
    click('collection');
    await app.change(preset(1));
    document.querySelector('[data-setting="music"]').click();
    await capture();
    let clipped = 0;
    on('clipped', (v) => {
      clipped = v.length;
    });
    click('apply');
    document.querySelector('dialog .outline').click();
    await until(() => clipped > 0, 'shape');
    assert(clipped === 3, 'widget count');
    await capture('panel');
    click('stop');
    await until(() => id('stop').hidden, 'restore');
    clipped = 0;
    await app.change(preset(0));
    click('apply');
    document.querySelector('dialog .outline').click();
    await until(() => clipped === 3, 'second show');
    click('stop');
    await until(() => id('stop').hidden, 'second restore');
    for (let i = 1; i < 10; i++) {
      await app.change(preset(i));
      assert(app.scene.items.length >= 2, 'items');
      click('export');
      await until(() => !id('export').disabled, 'export ' + i);
    }
    await app.change(preset(0));
    document.querySelector('[data-widget="dock"]').click();
    assert(document.querySelector('[data-app="local4"]'), 'personal apps');
    document.querySelector('[data-app="calculator"]').click();
    assert(app.theme.apps.at(-1) === 'calculator', 'pin');
    document.querySelector('[data-app="calculator"]').click();
    assert(app.theme.apps.length === 6, 'unpin');
    click('back');
    const slider = document.querySelector('[data-slider="opacity"]');
    slider.value = 58;
    slider.dispatchEvent(new Event('input'));
    slider.dispatchEvent(new Event('change'));
    assert(app.theme.opacity === 58, 'slider');
    click('undo');
    await until(() => app.ready, 'opacity undo');
    assert(app.theme.opacity === 80, 'opacity revert');
    click('full');
    assert(id('root').classList.contains('fullscreen'), 'full view');
    click('exit');
    click('personal');
    document.querySelector('[data-key="u0"]').click();
    await until(() => app.ready && app.theme.image, 'local theme');
    document.querySelector('.forget').click();
    document.querySelector('dialog .danger').click();
    await until(() => !document.querySelector('[data-key="u0"]'), 'forget');
    await app.change(preset(0));
    click('collection');
    app.flush();
    probe('done');
  } catch (e) {
    probe(String(e) + ' ' + e.stack);
    probe('fail');
  }
}
