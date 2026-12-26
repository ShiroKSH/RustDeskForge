export const names = {
  clock: 'Часы и дата',
  music: 'Плеер',
  system: 'Нагрузка ПК',
  weather: 'Погода',
  calendar: 'Календарь',
  dock: 'Панель запуска',
};
export const apps = {
  files: 'Проводник',
  web: 'Браузер',
  notes: 'Блокнот',
  calculator: 'Калькулятор',
  paint: 'Paint',
  photos: 'Фотографии',
  audio: 'Музыка',
  settings: 'Параметры',
  taskmgr: 'Диспетчер задач',
  terminal: 'Командная строка',
};
export const colors = ['#ff784d', '#ffbf53', '#8fd795', '#41cfcd', '#5ba8ff', '#ad94ff', '#f08fc2'];
export const gallery = [
  ['Закат в горах', '#ff784d', 0, 0.055, 0.1, 1.08, 0],
  ['Полярная ночь', '#69e3cb', 1, 0.5, 0.08, 1.03, 1],
  ['Кобальт', '#6aa6ff', 2, 0.07, 0.12, 1.05, 2],
  ['Зелёный чай', '#a3cc9d', 3, 0.07, 0.08, 1, 3],
  ['Орбита', '#ffa16f', 4, 0.055, 0.19, 1.18, 4],
  ['Баухаус', '#ee5c35', 5, 0.06, 0.12, 1, 5],
  ['Сакура', '#ff92b7', 6, 0.5, 0.07, 1.04, 6],
  ['Лагуна', '#41d8cb', 7, 0.06, 0.14, 1.04, 7],
  ['Графит', '#b9bec5', 8, 0.07, 0.1, 1.06, 8],
  ['Неон', '#eb7bb8', 9, 0.5, 0.085, 1.12, 9],
];
export function preset(i) {
  const [name, accent, wallpaper, x, y, scale] = gallery[i];
  const widget = (kind, x, y, scale = 1, visible = true) => ({ kind, x, y, scale, visible });
  return {
    version: 1,
    name,
    wallpaper,
    image: null,
    accent,
    opacity: [80, 77, 83, 86, 75, 95, 84, 86, 90, 81][i],
    radius: [28, 28, 21, 24, 34, 8, 35, 32, 14, 24][i],
    motion: true,
    light: [3, 5, 6, 7].includes(i),
    seconds: false,
    dial: [2, 5, 8].includes(i),
    apps: ['files', 'web', 'notes', 'photos', 'audio', 'settings'],
    widgets: [
      widget('clock', x, y, scale),
      widget('music', i === 1 ? 0.93 : 0.058, 0.72, 1, [1, 4, 6, 8, 9].includes(i)),
      widget('system', 0.94, [0, 3, 7].includes(i) ? 0.79 : 0.105, 1, [0, 2, 4, 5, 7, 8, 9].includes(i)),
      widget('weather', 0.94, 0.39, 1, false),
      widget('calendar', i === 1 ? 0.056 : 0.934, i === 5 ? 0.63 : 0.085, 1, [1, 3, 6].includes(i)),
      widget('dock', 0.5, 0.95, 1),
    ],
  };
}
export const art = (theme) => theme.image || '/assets/' + theme.wallpaper + '.jpg';
export const find = (theme, key) => theme.widgets.find((w) => w.kind === key);
export const bounds = (value, min, max) => Math.min(max, Math.max(min, value));
export const copy = (t) => ({ ...t, apps: t.apps.slice(), widgets: t.widgets.map((w) => ({ ...w })) });
const sameFields = (a, b) =>
  Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]);
export function equal(a, b) {
  const { widgets: aw, apps: aa, ...first } = a,
    { widgets: bw, apps: ba, ...second } = b;
  return (
    sameFields(first, second) &&
    sameFields(aa, ba) &&
    aw.length === bw.length &&
    aw.every((v, i) => sameFields(v, bw[i]))
  );
}
export const dimensions = (kind, t) =>
  ({
    clock: t.dial ? [238, 276] : [t.seconds ? 528 : 394, 208],
    music: [372, 148],
    system: [313, 122],
    weather: [295, 137],
    calendar: [345, 304],
    dock: [(t.apps.length + 1) * 82 + 49, 100],
    menu: [470, 386],
  })[kind];

export function layout(w, h, t, menu = false) {
  const unit = Math.min(w / 1600, h / 900);
  const items = t.widgets
    .filter((s) => s.visible)
    .map((s) => {
      const [dw, dh] = dimensions(s.kind, t);
      const scale = Math.min(s.scale * unit, w / dw, h / dh);
      const width = dw * scale,
        height = dh * scale;
      return {
        kind: s.kind,
        x: (w - width) * s.x,
        y: (h - height) * s.y,
        w: width,
        h: height,
        scale,
        dw,
        dh,
      };
    });
  const dock = items.find((v) => v.kind === 'dock');
  if (menu && dock) {
    const [dw, dh] = dimensions('menu', t);
    const scale = unit,
      w1 = dw * scale,
      h1 = dh * scale;
    const x = bounds(dock.x, 0, w - w1);
    const y =
      dock.y > h1 + 20 * unit ? dock.y - h1 - 14 * unit : Math.min(h - h1, dock.y + dock.h + 14 * unit);
    items.push({ kind: 'menu', x, y, w: w1, h: h1, scale, dw, dh });
  }
  return items;
}
