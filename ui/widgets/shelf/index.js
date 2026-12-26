import { gallery } from '../../entities/theme/index.js';
import { element } from '../../shared/bridge/index.js';
import { button, icon } from '../../shared/icons/index.js';

export function shelf(root, api) {
  const bar = element('div', 'shelf-bar');
  const home = button(null, 'Встроенные темы', 'tab', 'Коллекция');
  home.id = 'collection';
  const mine = button(null, 'Сохранённые темы', 'tab', 'Мои темы');
  mine.id = 'personal';
  const prev = button('left', 'Назад', 'square', null, 16),
    next = button('right', 'Дальше', 'square', null, 16);
  const track = element('div', 'track');
  const sides = element('div', 'sides');
  sides.append(prev, next);
  bar.append(home, mine, sides);
  root.append(bar, track);
  function arrows() {
    prev.disabled = track.scrollLeft < 2;
    next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
  }
  const scroll = (delta) =>
    track.scrollBy({
      left: delta * track.clientWidth * 0.68,
      behavior: api.animated() ? 'smooth' : 'instant',
    });
  track.onscroll = arrows;
  track.onwheel = (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      track.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  };
  new ResizeObserver(arrows).observe(track);
  prev.onclick = () => scroll(-1);
  next.onclick = () => scroll(1);
  let personal = false,
    items = [],
    selected = '0',
    current = null;
  function choose(value) {
    personal = value;
    track.scrollLeft = 0;
    draw();
  }
  home.onclick = () => choose(false);
  mine.onclick = () => choose(true);
  function draw() {
    const scroll = track.scrollLeft;
    home.setAttribute('aria-pressed', !personal);
    mine.setAttribute('aria-pressed', personal);
    const models = personal
      ? items
      : gallery.map(([name, accent, wallpaper]) => ({ name, accent, wallpaper }));
    track.replaceChildren();
    for (const entry of models) {
      const key = personal ? 'u' + entry.slot : String(entry.wallpaper);
      const cell = element('div', 'cell');
      const opt = button(null, entry.name, 'card');
      opt.dataset.key = key;
      const cover = element('div', 'cover');
      const img = element('img');
      img.src = entry.thumb || '/assets/' + entry.wallpaper + '.jpg';
      img.alt = '';
      const check = element('span', 'check');
      check.append(icon('check', 14));
      cover.append(img, check);
      opt.append(cover, element('span', 'caption', entry.name));
      opt.onclick = () => {
        api.select(key);
        opt.scrollIntoView({
          block: 'nearest',
          inline: 'nearest',
          behavior: api.animated() ? 'smooth' : 'instant',
        });
      };
      cell.append(opt);
      if (personal) {
        const forget = button('delete', 'Удалить тему', 'forget', null, 15);
        forget.onclick = () => api.forget(entry);
        cell.append(forget);
      }
      track.append(cell);
    }
    if (personal && items.length < 12) {
      const add = button('plus', 'Сохранить текущую тему', 'add-card', 'Сохранить тему');
      add.onclick = api.store;
      track.append(add);
    }
    track.scrollLeft = scroll;
    highlight(selected);
    arrows();
  }
  function highlight(key) {
    selected = key;
    current?.setAttribute('aria-pressed', 'false');
    current = [...track.querySelectorAll('.card')].find((card) => card.dataset.key === key);
    current?.setAttribute('aria-pressed', 'true');
  }
  return {
    set(list, saved = false) {
      items = list;
      if (saved) {
        personal = true;
      }
      draw();
    },
    highlight,
  };
}
