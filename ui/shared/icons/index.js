const paths = {
  undo: 'M9 5L4 10L9 15M4 10H14C22 10 22 20 14 20H11',
  redo: 'M15 5L20 10L15 15M20 10H10C2 10 2 20 10 20H13',
  min: 'M5 12H19',
  max: 'M5 5H19V19H5Z',
  close: 'M6 6L18 18M6 18L18 6',
  import: 'M3 17V20H21V17M12 3V15M7 10L12 15L17 10',
  open: 'M3 17V6Q3 4 5 4H10L12 7H19Q21 7 21 9M3 19L6 10H22L19 19Z',
  save: 'M6 21L6 5Q6 3 8 3H16Q18 3 18 5V21L12 17Z',
  export: 'M3 15V18Q3 20 5 20H19Q21 20 21 18V15M12 15V3M7 8L12 3L17 8',
  check: 'M4 12L9 17L20 6',
  screen: 'M5 4H19Q21 4 21 6V15Q21 17 19 17H5Q3 17 3 15V6Q3 4 5 4ZM12 17V21M8 21H16',
  pen: 'M14 6L18 10M4 20L5 15L16 4Q18 2 20 4Q22 6 20 8L9 19Z',
  full: 'M3 9V4H9M15 4H21V9M21 15V20H15M9 20H3V15',
  left: 'M14.5 5L7.5 12L14.5 19',
  right: 'M9.5 5L16.5 12L9.5 19',
  back: 'M11 5L4 12L11 19M4 12H20',
  image:
    'M5 3H19Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19V5Q3 3 5 3ZM4 18L9 13L12 16L16 10L21 16M10 8A1.5 1.5 0 1 1 7 8A1.5 1.5 0 1 1 10 8',
  plus: 'M12 4V20M4 12H20',
  reset: 'M4 5V10H9M4 10A8.4 8.4 0 1 1 4.5 16',
  clock: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M12 6V12L16 14',
  system: 'M4 5H20V19H4ZM9 9H15V15H9ZM9 2V5M15 2V5M9 19V22M15 19V22M1 9H4M1 15H4M20 9H23M20 15H23',
  weather: 'M7 19A5 5 0 0 1 6 9A7 7 0 0 1 19 12A3.55 3.55 0 0 1 18 19Z',
  calendar:
    'M5 5H19Q21 5 21 7V19Q21 21 19 21H5Q3 21 3 19V7Q3 5 5 5ZM8 3V7M16 3V7M3 10H21M7 14H9M12 14H14M7 17H9',
  music:
    'M9 17V5L20 3V15M9 17A3.5 3.5 0 1 1 2 17A3.5 3.5 0 1 1 9 17M20 15A3.5 3.5 0 1 1 13 15A3.5 3.5 0 1 1 20 15',
  dock: 'M5 6H19Q22 6 22 9V15Q22 18 19 18H5Q2 18 2 15V9Q2 6 5 6ZM7 11V13M12 11V13M17 11V13',
  sliders:
    'M3 7H7M11 7H21M3 17H13M17 17H21M11 7A2 2 0 1 1 7 7A2 2 0 1 1 11 7M17 17A2 2 0 1 1 13 17A2 2 0 1 1 17 17',
  delete: 'M3 6H21M9 3H15M6 6L7 21H17L18 6M10 10V17M14 10V17',
  move: 'M12 2V22M9 5L12 2L15 5M9 19L12 22L15 19M2 12H22M5 9L2 12L5 15M19 9L22 12L19 15',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12',
  off: 'M6 6H18V18H6Z',
  info: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M12 11V16M12 8V8.1',
  grid: 'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z',
  motion: 'M2 12H8L11 4L15 20L18 12H22',
  moon: 'M20 14A8.5 8.5 0 0 1 10 4A8.6 8.6 0 1 0 20 14Z',
};
export function icon(name, size = 18) {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg'),
    p = document.createElementNS(ns, 'path');
  for (const [k, v] of Object.entries({
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.75,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  }))
    s.setAttribute(k, v);
  p.setAttribute('d', paths[name]);
  s.append(p);
  return s;
}
export function button(name, title, cls = '', label = '', size = 18) {
  const b = document.createElement('button');
  b.title = title;
  b.setAttribute('aria-label', title);
  b.className = cls;
  if (name) b.append(icon(name, size));
  if (label) {
    const text = document.createElement('span');
    text.textContent = label;
    b.append(text);
  }
  return b;
}
