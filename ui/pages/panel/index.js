import { on, send, element, id } from '../../shared/bridge/index.js';
import { paint, point, at } from '../../widgets/desktop/index.js';

export function start() {
  const canvas = element('canvas', 'live');
  id('root').append(canvas);
  let theme,
    scene,
    hover = '',
    menu = false,
    shape = '';
  const data = {};
  let lift = 0,
    frame = 0;
  function animate() {
    cancelAnimationFrame(frame);
    lift = 0;
    if (!hover || !theme?.motion || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      render();
      return;
    }
    const start = performance.now();
    function draw(now) {
      const u = Math.max(0, Math.min(1, (now - start) / 155));
      lift = 1 - Math.pow(1 - u, 3);
      render();
      if (u < 1) frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
  }
  function render() {
    if (!theme) return;
    const w = Math.round(innerWidth * devicePixelRatio),
      h = Math.round(innerHeight * devicePixelRatio);
    if (w < 1 || h < 1) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    scene = paint(canvas, theme, null, data, { menu, hover, lift });
    const rects = scene.items.map((r) => [
      Math.floor(r.x),
      Math.floor(r.y),
      Math.ceil(r.w),
      Math.ceil(r.h),
      r.kind === 'clock' ? 0 : Math.round(2 * theme.radius * r.scale),
    ]);
    const key = JSON.stringify(rects);
    if (key !== shape) {
      shape = key;
      send('shape', { rects });
    }
  }
  function hit(e) {
    return scene && at(scene.hits, point(canvas, e))?.action;
  }
  canvas.onpointermove = (e) => {
    const focus = hit(e);
    if (focus === hover) return;
    hover = focus;
    canvas.style.cursor = hover ? 'pointer' : 'default';
    animate();
  };
  canvas.onpointerleave = () => {
    hover = '';
    render();
  };
  canvas.onclick = (e) => {
    const action = hit(e) || '';
    const [kind, key] = action.split('/');
    menu = kind === 'menu' ? !menu : false;
    if (kind === 'editor') send('editor');
    if (kind === 'open') send('launch', { app: key });
    if (kind === 'media') send('player', { action: key });
    hover = '';
    render();
  };
  canvas.ondblclick = (e) => {
    if (!hit(e)) send('editor');
  };
  window.onkeydown = (e) => {
    if (e.key === 'Escape') {
      menu = false;
      render();
    }
  };
  window.onblur = () => {
    menu = false;
    render();
  };
  window.onresize = render;
  on('theme', (t) => {
    theme = t;
    menu = false;
    shape = '';
    render();
  });
  on('hide', () => {
    theme = null;
    scene = null;
    shape = '';
    canvas.width = 1;
  });
  on('labels', (v) => {
    data.labels = v;
    render();
  });
  on('metrics', (v) => {
    Object.assign(data, v);
    render();
  });
  on('media', (v) => {
    data.media = v;
    render();
  });
  on('weather', (v) => {
    data.weather = v;
    render();
  });
  setInterval(() => {
    if (theme?.seconds) render();
  }, 1000);
  send('ready');
}
