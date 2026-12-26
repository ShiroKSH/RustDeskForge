import { apps, bounds, layout } from '../../entities/theme/index.js';
import { localDate } from '../../shared/bridge/index.js';

const tau = Math.PI * 2;
const pad = (n) => String(n).padStart(2, '0');
const days = ['ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'ВС'];
export const sample = {
  cpu: 24,
  ram: 46,
  time: new Date(2026, 6, 16, 10, 9, 0),
  weather: null,
  media: null,
};

function glyph(c, icon, u, v, size, color) {
  const shapes = {
    play: 'M8 5L19 12L8 19Z',
    pause: 'M8 5V19M16 5V19',
    prev: 'M5 5V19M19 5L8 12L19 19Z',
    next: 'M19 5V19M5 5L16 12L5 19Z',
    note: 'M9 17V5L20 3V15M9 17A3.5 3.5 0 1 1 2 17A3.5 3.5 0 1 1 9 17M20 15A3.5 3.5 0 1 1 13 15A3.5 3.5 0 1 1 20 15',
    cloud: 'M7 18A5 5 0 0 1 6 8A7 7 0 0 1 19 11A3.55 3.55 0 0 1 18 18Z',
    sun: 'M17 12A5 5 0 1 1 7 12A5 5 0 1 1 17 12M12 1V3M12 21V23M1 12H3M21 12H23M4 4L5 5M19 19L20 20M4 20L5 19M19 5L20 4',
    cpu: 'M5 5H19V19H5ZM9 9H15V15H9ZM9 2V5M15 2V5M9 19V22M15 19V22M2 9H5M2 15H5M19 9H22M19 15H22',
    ram: 'M2 6H22V18H2ZM6 10V13M10 10V13M14 10V13M18 10V13M6 18V20M10 18V20M14 18V20M18 18V20',
    terminal: 'M5 6L11 12L5 18M12 18H20',
    tools: 'M4 5H20M4 12H20M4 19H20M8 3V7M16 10V14M11 17V21',
    up: 'M6 14L12 8L18 14',
    close: 'M5 5L19 19M5 19L19 5',
  };
  c.save();
  c.translate(u - size / 2, v - size / 2);
  c.scale(size / 24, size / 24);
  c.lineJoin = c.lineCap = 'round';
  c.lineWidth = icon === 'pause' ? 4 : 1.9;
  c.strokeStyle = color;
  c.stroke(new Path2D(shapes[icon]));
  c.restore();
}

function box(c, x, y, w, h, r, fill, border) {
  c.beginPath();
  c.roundRect(x, y, w, h, Math.max(0, Math.min(w / 2, h / 2, r)));
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (border) {
    c.strokeStyle = border;
    c.lineWidth = 1.6;
    c.stroke();
  }
}
function ball(c, x, y, r, color) {
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fillStyle = color;
  c.fill();
}
function text(c, value, x, y, px, weight, color, align = 'left', max = Infinity) {
  c.font = weight + ' ' + px + 'px "Segoe UI Variable Display", "Segoe UI", sans-serif';
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillStyle = color;
  let s = String(value);
  if (c.measureText(s).width > max) {
    while (s && c.measureText(s + '…').width > max) s = s.slice(0, -1);
    s += '…';
  }
  c.fillText(s, x, y);
}
function line(c, x, y, endX, endY, width, color) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(endX, endY);
  c.stroke();
}
function icon(c, key, x, y, size, accent, locals) {
  c.save();
  c.translate(x - size / 2, y - size / 2);
  c.scale(size / 60, size / 60);
  function blend(a, b) {
    const g = c.createLinearGradient(6, 0, 50, 59);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    return g;
  }
  function shape(d, fill) {
    c.fillStyle = fill;
    c.fill(new Path2D(d));
  }
  function base(a, b) {
    box(c, 3, 3, 54, 54, 14, blend(a, b), '#ffffff2e');
  }
  switch (key) {
    case 'local1':
    case 'local2':
    case 'local3':
    case 'local4': {
      const i = +key.slice(-1) - 1;
      const letters = locals?.[i]?.slice(0, 2).toUpperCase() || String(i + 1);
      const palette = [
        ['#7881ff', '#5b39ab'],
        ['#44c4ec', '#07739d'],
        ['#fb9642', '#ea4858'],
        ['#43cc9a', '#12736b'],
      ];
      base(...palette[i]);
      text(c, letters, 30, 30, 24, 700, '#fff', 'center', 47);
      break;
    }
    case 'menu':
      for (let i = 0; i < 4; i++) box(c, 7 + 25 * (i % 2), 7 + 25 * (i >> 1), 21, 21, 5, accent);
      break;
    case 'files':
      shape('M3 43V13Q3 8 8 8H23L30 15H53Q57 15 57 20V43Z', '#ffac29');
      box(c, 6, 18, 48, 31, 3, '#fff9ce');
      box(c, 2, 22, 56, 31, 5, blend('#ffe777', '#ffac30'));
      box(c, 20, 40, 20, 10, 3, '#278cdc');
      break;
    case 'web':
      ball(c, 30, 30, 28, blend('#66e3ff', '#1a63eb'));
      shape('M2 32C10 22 17 21 24 22C36 22 36 29 44 29C56 29 59 17 48 9Q29 -5 13 8Q1 19 2 32', '#4ce0ba');
      shape(
        'M56 39Q27 48 23 30Q17 16 7 31Q5 43 14 51Q21 59 36 57Q51 54 56 39',
        blend('#2d94fa', '#04429b'),
      );
      shape('M56 38C36 45 19 33 27 23C14 26 17 42 31 45Q45 50 56 38', '#b7f5ff');
      break;
    case 'notes':
      base('#52dffe', '#118dc9');
      box(c, 10, 10, 40, 45, 5, '#eefaff');
      for (let i = 0; i < 4; i++) line(c, 17, 21 + i * 8, i === 3 ? 34 : 43, 21 + i * 8, 2.4, '#64a4bf');
      for (let i = 0; i < 5; i++) box(c, 12 + 8 * i, 4, 4, 10, 2, '#345e76');
      break;
    case 'photos':
      base('#77d7fe', '#3d7bef');
      ball(c, 40, 18, 7, '#fff7cd');
      shape('M4 40L20 20L48 56H15Q3 54 4 40', '#135bbd');
      shape('M12 56L40 29L56 43Q56 56 42 56Z', '#c6f7ff');
      break;
    case 'audio':
      base('#ff788e', '#eb1545');
      glyph(c, 'note', 30, 30, 39, '#fff');
      break;
    case 'settings':
      base('#9eaaba', '#546276');
      c.save();
      c.translate(30, 30);
      for (let i = 0; i < 8; i++) {
        c.rotate(tau / 8);
        box(c, -4, -22, 8, 7, 2, '#ecf2f7');
      }
      c.restore();
      ball(c, 30, 30, 18, '#ecf2f7');
      ball(c, 30, 30, 11, '#3b5568');
      ball(c, 30, 30, 8, '#5bc3ff');
      break;
    case 'paint':
      base('#e4e6f4', '#b9ceee');
      ['#f5675b', '#26bdb4', '#ffb43d', '#8169d4'].forEach((col, i) =>
        ball(c, 18 + (i % 2) * 22, 18 + (i >> 1) * 22, 8, col),
      );
      break;
    case 'calculator':
      base('#9eafbf', '#506277');
      box(c, 11, 10, 38, 12, 2, '#d7f0f7');
      for (let i = 0; i < 8; i++)
        box(c, 11 + (i % 4) * 10.2, 28 + (i >> 2) * 13, 7.6, 9, 2, i === 7 ? '#ffa533' : '#fff');
      break;
    case 'terminal':
      base('#374458', '#0b1425');
      glyph(c, 'terminal', 30, 30, 39, '#fff');
      break;
    case 'taskmgr':
      base('#ebf4ff', '#9dccf4');
      for (let i = 0; i < 4; i++)
        box(c, 12 + i * 10, 44 - [14, 33, 23, 29][i], 7, [14, 33, 23, 29][i], 2, '#186bb4');
      break;
  }
  c.restore();
}

function surface(c, rect, t) {
  const a = t.light ? '249,249,248' : '21,22,29';
  const r = Math.min(rect.kind === 'dock' ? t.radius * 1.1 : t.radius, rect.dh / 2 - 2);
  c.save();
  c.shadowColor = '#080a141c';
  c.shadowBlur = 14;
  c.shadowOffsetY = 6;
  box(
    c,
    1,
    1,
    rect.dw - 2,
    rect.dh - 2,
    r,
    'rgba(' + a + ',' + t.opacity / 100 + ')',
    t.light ? '#ffffffb5' : '#ffffff36',
  );
  c.restore();
}
function clock(c, r, t, d) {
  const color = t.light ? '#182431' : '#ffffff';
  const h = d.getHours(),
    m = d.getMinutes(),
    s = d.getSeconds();
  const date = localDate(d);
  c.save();
  c.shadowColor = t.light ? '#f7f5eb62' : '#28130c50';
  c.shadowBlur = 16;
  c.shadowOffsetY = 3;
  if (t.dial) {
    ball(c, 119, 111, 107, t.light ? '#fbf8efeb' : '#191b24c9');
    c.shadowColor = 'transparent';
    c.save();
    c.translate(119, 111);
    for (let i = 0; i < 60; i++) {
      c.rotate(tau / 60);
      line(c, 0, -94, 0, i % 5 ? -90 : -82, i % 5 ? 1.4 : 3.3, color + (i % 5 ? '55' : 'ee'));
    }
    for (const [a, width, len, col] of [
      [((h % 12) + m / 60) / 12, 10, 55, color],
      [m / 60, 6, 78, color],
      [s / 60, 2.5, 83, t.accent],
    ]) {
      if (!t.seconds && width === 2.5) continue;
      c.save();
      c.rotate(a * tau);
      line(c, 0, 8, 0, -len, width, col);
      c.restore();
    }
    ball(c, 0, 0, 6, t.accent);
    c.restore();
    text(
      c,
      d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }),
      119,
      248,
      27,
      600,
      color,
      'center',
    );
  } else {
    const width = r.dw;
    c.letterSpacing = '-6px';
    text(
      c,
      pad(h) + ':' + pad(m) + (t.seconds ? ':' + pad(s) : ''),
      width / 2,
      80,
      t.seconds ? 136 : 151,
      600,
      color,
      'center',
    );
    c.letterSpacing = '0px';
    text(c, date, width / 2, 177, 30, 500, color, 'center', width - 12);
  }
  c.restore();
}

function calendar(c, r, t, d, fg, secondary) {
  const now = d.getDate();
  const month = d.toLocaleDateString('ru-RU', { month: 'long' });
  const offset = (new Date(d.getFullYear(), d.getMonth(), 1).getDay() + 6) % 7;
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  text(c, month[0].toUpperCase() + month.slice(1), 26, 35, 26, 650, fg);
  text(c, d.getFullYear(), r.dw - 26, 36, 22, 500, secondary, 'right');
  for (let i = 0; i < 7; i++) text(c, days[i], 43 + i * 43, 77, 16, 650, secondary, 'center');
  for (let day = 1; day <= last; day++) {
    const j = day + offset - 1;
    const x = 43 + (j % 7) * 43,
      y = 113 + Math.floor(j / 7) * 32;
    if (day === now) ball(c, x, y, 16, t.accent);
    text(c, day, x, y, 19, day === now ? 700 : 500, day === now ? ink(t.accent) : fg, 'center');
  }
}
function ink(col) {
  return 0.299 * parseInt(col.slice(1, 3), 16) +
    0.587 * parseInt(col.slice(3, 5), 16) +
    0.114 * parseInt(col.slice(5, 7), 16) >
    140
    ? '#12131a'
    : '#ffffff';
}
function weather(c, t, data, fg, secondary) {
  const v = data.weather;
  const show = v && !v.error;
  glyph(c, show && v.code <= 1 ? 'sun' : 'cloud', 46, 46, 46, t.accent);
  text(c, show ? (v.temp > 0 ? '+' : '') + v.temp + '°' : '--°', 81, 45, 46, 600, fg);
  text(c, show ? v.name : v ? 'Нет связи' : 'Выберите город', 24, 96, 21, 600, fg, 'left', 240);
  text(c, 'Open-Meteo', 272, 121, 13, 500, secondary, 'right');
}
function system(c, t, data, fg, secondary) {
  for (const [key, y, label] of [
    ['cpu', 37, 'CPU'],
    ['ram', 85, 'RAM'],
  ]) {
    const value = data[key];
    glyph(c, key, 38, y, 26, fg);
    text(c, label, 62, y, 20, 600, secondary);
    box(c, 123, y - 4, 96, 8, 4, fg + '32');
    if (value > 0) box(c, 123, y - 4, 0.96 * value, 8, 4, t.accent);
    text(c, value == null ? '...' : value + '%', 284, y, 21, 620, fg, 'right');
  }
}
function music(c, t, data, fg, secondary, hits) {
  const media = data.media;
  box(c, 18, 17, 69, 69, 17, t.accent + '2e');
  glyph(c, 'note', 51, 50, 37, t.accent);
  text(c, media?.title || 'Нет воспроизведения', 105, 36, 22, 630, fg, 'left', 245);
  text(c, media?.artist || 'Медиаплеер Windows', 105, 66, 18, 450, secondary, 'left', 245);
  for (const [icon, x, action] of [
    ['prev', 118, 'prev'],
    [media?.playing ? 'pause' : 'play', 186, 'toggle'],
    ['next', 254, 'next'],
  ]) {
    if (action === 'toggle') ball(c, x, 113, 23, t.accent);
    glyph(c, icon, x, 113, 24, action === 'toggle' ? ink(t.accent) : fg);
    hits.push({ x: x - 29, y: 85, w: 58, h: 55, action: 'media/' + action });
  }
}
function dock(c, t, hits, hover, locals, progress) {
  const keys = ['menu', ...t.apps];
  keys.forEach((key, i) => {
    const x = 52 + i * 82 + (i ? 24 : 0);
    const action = i ? 'open/' + key : 'menu';
    const over = action === hover;
    if (over) box(c, x - 37, 13, 74, 74, 19, t.light ? '#10131c10' : '#ffffff21');
    const lift = over ? progress : 0;
    icon(c, key, x, 50 - 5 * lift, 60 + 6 * lift, t.accent, locals);
    hits.push({ x: x - 39, y: 5, w: 78, h: 90, action });
  });
  line(c, 105, 24, 105, 76, 1.8, t.light ? '#19202e38' : '#ffffff4d');
}
function menu(c, t, hits, hover, fg, secondary) {
  text(c, 'Приложения', 27, 39, 26, 650, fg);
  glyph(c, 'close', 435, 37, 24, secondary);
  hits.push({ x: 401, y: 10, w: 60, h: 54, action: 'menu' });
  Object.entries(apps).forEach(([key, name], i) => {
    const x = 17 + (i % 2) * 222,
      y = 71 + Math.floor(i / 2) * 50,
      action = 'open/' + key;
    if (hover === action) box(c, x, y, 216, 49, 10, t.accent + '44');
    icon(c, key, x + 27, y + 24, 33, t.accent);
    text(c, name, x + 52, y + 24, 18, 500, fg, 'left', 160);
    hits.push({ x, y, w: 216, h: 49, action });
  });
  line(c, 28, 330, 442, 330, 1.5, secondary + '55');
  glyph(c, 'tools', 43, 356, 23, fg);
  text(c, 'Открыть RustDeskForge', 67, 357, 18, 580, fg);
  hits.push({ x: 10, y: 334, w: 450, h: 50, action: 'editor' });
}

export function paint(canvas, t, wall, data = {}, opt = {}) {
  const c = canvas.getContext('2d');
  const w = canvas.width,
    h = canvas.height;
  c.clearRect(0, 0, w, h);
  if (wall) {
    const f = Math.max(w / wall.naturalWidth, h / wall.naturalHeight);
    const iw = wall.naturalWidth * f,
      ih = wall.naturalHeight * f;
    c.drawImage(wall, (w - iw) / 2, (h - ih) / 2, iw, ih);
  }
  const items = layout(w, h, t, opt.menu);
  const date = data.time || new Date();
  const fg = t.light ? '#18212c' : '#ffffff',
    secondary = t.light ? '#39404d' : '#e0e0e5';
  const hits = [];
  for (const rect of items) {
    const child = [];
    c.save();
    c.translate(rect.x, rect.y);
    c.scale(rect.scale, rect.scale);
    c.lineCap = c.lineJoin = 'round';
    if (rect.kind !== 'clock') surface(c, rect, t);
    switch (rect.kind) {
      case 'clock':
        clock(c, rect, t, date);
        break;
      case 'music':
        music(c, t, data, fg, secondary, child);
        break;
      case 'weather':
        weather(c, t, data, fg, secondary);
        break;
      case 'system':
        system(c, t, data, fg, secondary);
        break;
      case 'calendar':
        calendar(c, rect, t, date, fg, secondary);
        break;
      case 'dock':
        dock(c, t, child, opt.hover, data.labels, opt.lift ?? 0);
        break;
      case 'menu':
        menu(c, t, child, opt.hover, fg, secondary);
        break;
    }
    for (const hit of child) {
      hits.push({
        action: hit.action,
        x: rect.x + hit.x * rect.scale,
        y: rect.y + hit.y * rect.scale,
        w: hit.w * rect.scale,
        h: hit.h * rect.scale,
      });
    }
    if (rect.kind === opt.selected || rect.kind === opt.over) {
      c.lineWidth = 2 / rect.scale;
      c.strokeStyle = '#fffffff2';
      c.beginPath();
      c.roundRect(-5, -5, rect.dw + 10, rect.dh + 10, rect.kind === 'clock' ? 20 : t.radius + 4);
      c.stroke();
      if (rect.kind === opt.selected) {
        for (const x of [0, rect.dw]) for (const y of [0, rect.dh]) ball(c, x, y, 5 / rect.scale, 'white');
      }
    }
    c.restore();
  }
  if (opt.guides) {
    c.lineWidth = 1.6;
    c.strokeStyle = '#ffffffc0';
    c.setLineDash([9, 7]);
    if (opt.guides.x) line(c, w / 2, 0, w / 2, h, 1.6, '#ffffffcd');
    if (opt.guides.y) line(c, 0, h / 2, w, h / 2, 1.6, '#ffffffcd');
    c.setLineDash([]);
  }
  return { items, hits };
}

export function point(canvas, e) {
  const b = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - b.left) * canvas.width) / b.width,
    y: ((e.clientY - b.top) * canvas.height) / b.height,
  };
}
export const at = (rects, p) =>
  rects.findLast((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
export function screenshot(t, wall) {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 900;
  paint(canvas, t, wall, sample);
  return canvas.toDataURL('image/png');
}
