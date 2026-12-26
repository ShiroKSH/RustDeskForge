import { apps, art, colors, find, names, preset } from '../../entities/theme/index.js';
import { icon, button } from '../../shared/icons/index.js';
import { element } from '../../shared/bridge/index.js';

function head(title) {
  return element('h3', 'group-title', title);
}
function toggle(key, title, value, fn, ico, inspect) {
  const node = element('div', 'row toggle-row');
  const label = inspect
    ? button(ico, 'Настроить ' + title, 'widget-link', title, 19)
    : element('span', 'setting-label', title);
  if (!inspect && ico) label.prepend(icon(ico, 18));
  if (inspect) {
    label.onclick = inspect;
    label.append(icon('right', 14));
    label.dataset.widget = key;
  }
  const sw = button(null, title, 'toggle');
  sw.dataset.setting = key;
  sw.setAttribute('role', 'switch');
  sw.setAttribute('aria-checked', value);
  sw.onclick = () => fn(!value);
  node.append(label, sw);
  return node;
}
function slider(key, title, value, min, max, unit, api, setter) {
  const label = element('label', 'slider');
  const row = element('span', 'row');
  const text = element('span', '', title);
  const output = element('output');
  const input = element('input');
  input.type = 'range';
  input.min = min;
  input.max = max;
  input.dataset.slider = key;
  input.setAttribute('aria-label', title);
  function display(n) {
    input.value = n;
    output.textContent = n + unit;
    input.style.setProperty('--pos', ((n - min) * 100) / (max - min) + '%');
  }
  label.sync = display;
  label.dataset.control = key;
  display(value);
  input.oninput = () => {
    api.start();
    setter(+input.value);
    display(+input.value);
    api.paint();
  };
  input.onchange = () => api.commit(false);
  input.onblur = () => api.commit(false);
  row.append(text, output);
  label.append(row, input);
  return label;
}
function general(parent, t, api) {
  const style = element('section', 'settings');
  const top = element('div', 'row section-title');
  const reset = button('reset', 'Вернуть настройки этой темы', 'square', null, 17);
  reset.id = 'reset';
  reset.onclick = api.reset;
  top.append(element('h2', '', 'Оформление'), reset);
  const wallpaper = button(null, 'Выбрать обои с компьютера', 'wallpaper');
  const thumb = element('img');
  thumb.src = art(t);
  thumb.alt = '';
  wallpaper.id = 'wallpaper';
  const lbl = element('span', '', t.image ? 'Свой фон' : 'Обои');
  wallpaper.append(thumb, lbl, icon('open', 18));
  wallpaper.onclick = api.wall;
  const swatches = element('div', 'swatches');
  for (const color of colors) {
    const sw = button(null, color, 'swatch');
    sw.style.setProperty('--swatch', color);
    sw.dataset.color = color;
    sw.setAttribute('aria-pressed', t.accent === color);
    if (t.accent === color) sw.append(icon('check', 16));
    sw.onclick = () => api.edit(() => (t.accent = color));
    swatches.append(sw);
  }
  const picker = element('label', 'swatch picker');
  const colorInput = element('input');
  colorInput.type = 'color';
  colorInput.value = t.accent;
  colorInput.setAttribute('aria-label', 'Свой цвет');
  picker.title = 'Свой цвет';
  picker.append(icon('plus', 15), colorInput);
  if (!colors.includes(t.accent)) {
    picker.classList.add('picked');
    picker.style.background = t.accent;
  }
  colorInput.oninput = () => {
    api.start();
    t.accent = colorInput.value;
    picker.style.background = t.accent;
    api.paint();
  };
  colorInput.onchange = () => api.commit();
  colorInput.onblur = () => api.commit();
  swatches.append(picker);
  style.append(
    top,
    wallpaper,
    head('Акцент'),
    swatches,
    slider('opacity', 'Плотность фона', t.opacity, 30, 100, '%', api, (v) => (t.opacity = v)),
    slider('radius', 'Скругление', t.radius, 0, 40, ' px', api, (v) => (t.radius = v)),
    toggle('light', 'Светлые панели', t.light, (v) => api.edit(() => (t.light = v))),
    toggle('motion', 'Анимации', t.motion, (v) => api.edit(() => (t.motion = v))),
  );
  const widgets = element('section', 'widgets');
  const title = element('div', 'row section-title');
  title.append(
    element('h2', '', 'Виджеты'),
    element('span', 'counter', t.widgets.filter((w) => w.visible).length + ' / ' + t.widgets.length),
  );
  widgets.append(title);
  for (const key of ['clock', 'system', 'dock', 'music', 'weather', 'calendar']) {
    const w = find(t, key);
    widgets.append(
      toggle(
        key,
        names[key],
        w.visible,
        (v) => api.edit(() => (w.visible = v)),
        key,
        () => api.choose(key),
      ),
    );
  }
  parent.append(style, widgets);
}
function details(parent, t, key, api) {
  const w = find(t, key);
  const section = element('section', 'detail');
  const title = element('div', 'detail-title');
  const back = button('back', 'Все настройки', 'square');
  back.id = 'back';
  back.onclick = () => api.choose(null);
  title.append(back, element('h2', '', names[key]));
  section.append(
    title,
    toggle('visible', 'На рабочем столе', w.visible, (v) => api.edit(() => (w.visible = v))),
  );
  const controls = element('div', 'properties');
  controls.append(
    slider('scale', 'Размер', Math.round(w.scale * 100), 65, 160, '%', api, (v) => (w.scale = v / 100)),
    slider('x', 'По горизонтали', Math.round(w.x * 100), 0, 100, '%', api, (v) => (w.x = v / 100)),
    slider('y', 'По вертикали', Math.round(w.y * 100), 0, 100, '%', api, (v) => (w.y = v / 100)),
  );
  const reset = button('reset', 'Вернуть положение и размер', 'secondary', 'Сбросить положение', 16);
  reset.onclick = () =>
    api.edit(() => {
      const { x, y, scale } = find(preset(t.wallpaper), key);
      Object.assign(w, { x, y, scale });
    });
  section.append(controls, reset);
  if (key === 'clock') {
    section.append(
      head('Циферблат'),
      toggle('dial', 'Стрелочные часы', t.dial, (v) => api.edit(() => (t.dial = v))),
      toggle('seconds', 'Секунды', t.seconds, (v) => api.edit(() => (t.seconds = v))),
    );
  }
  if (key === 'weather') {
    const city = element('select');
    city.id = 'city';
    city.setAttribute('aria-label', 'Город');
    city.append(new Option('Без подключения', ''));
    api.cities.forEach((name, index) => city.append(new Option(name, String(index))));
    city.value = api.city ?? '';
    city.onchange = () => api.setCity(city.value === '' ? null : +city.value);
    section.append(
      head('Город'),
      city,
      element(
        'p',
        'note',
        'После выбора города приложение запрашивает погоду в Open-Meteo каждые 30 минут. Координаты устройства не нужны. Выбор хранится только на этом ПК.',
      ),
      element('p', 'note', 'Данные Open-Meteo, CC BY 4.0'),
    );
  }
  if (key === 'dock') {
    const demo = button(
      'grid',
      'Показать меню приложений',
      'secondary',
      api.menu ? 'Закрыть меню' : 'Посмотреть меню',
      16,
    );
    demo.id = 'menuPreview';
    demo.onclick = api.showMenu;
    demo.disabled = !w.visible;
    section.append(demo, head('Закреплено ' + t.apps.length + ' из 8'));
    const list = element('div', 'pin-list');
    const entries = { ...apps };
    api.labels.forEach((value, i) => (entries['local' + (i + 1)] = value || 'Программа ' + (i + 1)));
    for (const app of [...t.apps, ...Object.keys(entries).filter((a) => !t.apps.includes(a))]) {
      const local = app.startsWith('local') ? Number(app.slice(-1)) - 1 : -1;
      const index = t.apps.indexOf(app);
      const row = element('div', 'pin');
      const mark = button(
        index < 0 ? 'plus' : 'check',
        index < 0 ? 'Закрепить' : 'Открепить',
        'pin-label',
        entries[app],
        16,
      );
      mark.dataset.app = app;
      mark.classList.toggle('pinned', index >= 0);
      mark.disabled = index < 0 ? t.apps.length >= 8 : t.apps.length <= 2;
      mark.onclick = () => {
        if (index < 0 && local >= 0 && !api.labels[local]) {
          api.bind(local, false, true);
          return;
        }
        api.edit(() => {
          if (index < 0) t.apps.push(app);
          else t.apps.splice(index, 1);
        });
      };
      row.append(mark);
      if (local >= 0) {
        const open = button('open', 'Выбрать программу', 'square', null, 15);
        open.onclick = () => api.bind(local, false, false);
        row.append(open);
        if (api.labels[local]) {
          const clear = button('delete', 'Отвязать программу', 'square', null, 15);
          clear.onclick = () => api.bind(local, true, false);
          row.append(clear);
        }
      }
      if (index >= 0) {
        for (const delta of [-1, 1]) {
          const move = button(
            delta < 0 ? 'left' : 'right',
            delta < 0 ? 'Левее' : 'Правее',
            'square',
            null,
            14,
          );
          move.disabled = index + delta < 0 || index + delta >= t.apps.length;
          move.onclick = () =>
            api.edit(() => {
              t.apps.splice(index, 1);
              t.apps.splice(index + delta, 0, app);
            });
          row.append(move);
        }
      }
      list.append(row);
    }
    section.append(
      list,
      element(
        'p',
        'note',
        'Свою программу можно выбрать через значок папки. Привязка действует на этом ПК для всех тем. В PNG попадёт только номер места.',
      ),
    );
  }
  if (key === 'music')
    section.append(
      element(
        'p',
        'note',
        'Показывает текущий трек из медиасеанса Windows. Для управления запустите музыку и примените тему.',
      ),
    );
  if (key === 'system')
    section.append(
      element('p', 'note', 'Загрузка процессора и оперативной памяти обновляется каждые две секунды.'),
    );
  parent.append(section);
}
export function inspector(parent, t, selected, api) {
  const scroll = parent.dataset.active === (selected || '') ? parent.scrollTop : 0;
  const focus = parent.contains(document.activeElement) ? document.activeElement?.dataset.setting : null;
  parent.dataset.active = selected || '';
  parent.replaceChildren();
  if (!selected) general(parent, t, api);
  else details(parent, t, selected, api);
  if (focus) parent.querySelector('[data-setting="' + focus + '"]')?.focus({ preventScroll: true });
  parent.scrollTop = scroll;
}
