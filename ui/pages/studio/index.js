import { preset, art, find, bounds, copy } from '../../entities/theme/index.js';
import { send, on, loadImage, id, element } from '../../shared/bridge/index.js';
import { button, icon } from '../../shared/icons/index.js';
import { paint, point, at, screenshot } from '../../widgets/desktop/index.js';
import { inspector } from '../../widgets/inspector/index.js';
import { shelf } from '../../widgets/shelf/index.js';
import { history } from '../../features/history/index.js';

function control(parent, key, ico, title, action, cls = 'square', label = '', size = 18) {
  const b = button(ico, title, cls, label, size);
  b.id = key;
  b.onclick = action;
  parent.append(b);
  return b;
}
function buttons(parent) {
  const brand = element('div', 'brand');
  const logo = element('img');
  logo.src = '/assets/mark.png';
  logo.alt = '';
  brand.append(logo, element('strong', '', 'RustDeskForge'));
  parent.append(brand, element('span', 'separator'));
}
function chrome(root) {
  const header = element('header');
  const main = element('div', 'workspace'),
    left = element('div', 'editor');
  const panel = element('aside'),
    toolbar = element('div', 'toolrow');
  const frame = element('div', 'frame'),
    fit = element('div', 'fit');
  const canvas = element('canvas');
  canvas.width = 1600;
  canvas.height = 900;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Перетащите виджеты на макете. Стрелки сдвигают выбранный виджет.');
  const shelfNode = element('section', 'shelf');
  const toast = element('div', 'toast');
  toast.setAttribute('role', 'status');
  const drop = element('div', 'drop');
  drop.append(
    icon('import', 34),
    element('strong', '', 'Открыть тему или обои'),
    element('span', '', 'PNG, JPG, WebP'),
  );
  const dialog = element('dialog');
  dialog.id = 'modal';
  buttons(header);
  fit.append(canvas);
  frame.append(fit);
  left.append(toolbar, frame, shelfNode);
  main.append(left, panel);
  root.append(header, main, toast, drop, dialog);
  return { header, panel, toolbar, frame, canvas, fit, shelfNode, toast, drop, dialog };
}
export function start() {
  const root = id('root');
  const { header, panel, toolbar, frame, canvas, fit, shelfNode, toast, drop, dialog } = chrome(root);
  const hist = history();
  let t = preset(0),
    wall = null,
    scene = null,
    selected = null,
    over = null,
    menu = false,
    hover = '',
    guides = null;
  let dragging,
    previous,
    ready = false,
    loading = false,
    notifier,
    saveTimer,
    loadId = 0,
    pending = null;
  let active = null,
    city = null,
    cities = [],
    personal = null,
    opening = null,
    full = false;
  const data = { labels: [null, null, null, null] };
  let pin = null;
  const animated = () => t.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const undo = control(header, 'undo', 'undo', 'Отменить (Ctrl+Z)', () => step(false));
  const redo = control(header, 'redo', 'redo', 'Повторить (Ctrl+Y)', () => step(true));
  const dragZone = element('div', 'spacer');
  header.append(dragZone);
  header.onmousedown = (e) => {
    if (e.button === 0 && !e.target.closest('button') && e.detail === 1) send('drag');
  };
  header.ondblclick = (e) => {
    if (!e.target.closest('button')) send('maximize');
  };
  control(
    header,
    'open',
    'open',
    'Открыть тему или обои (Ctrl+O)',
    () => send('open', { wall: false }),
    'flat',
    'Открыть',
  );
  control(header, 'save', 'save', 'В мои темы (Ctrl+S)', store, 'flat save', 'Сохранить');
  const exportBtn = control(
    header,
    'export',
    'export',
    'Экспортировать тему (Ctrl+E)',
    exportFile,
    'outline',
    'Экспорт PNG',
  );
  const apply = control(header, 'apply', 'check', 'Включить тему', applyDialog, 'primary', 'Применить');
  const controls = element('div', 'win-controls');
  control(controls, 'min', 'min', 'Свернуть', () => send('minimize'), 'win', null, 16);
  control(controls, 'max', 'max', 'Развернуть', () => send('maximize'), 'win', null, 15);
  control(
    controls,
    'quit',
    'close',
    'Закрыть и вернуть оформление',
    () => {
      flush();
      send('quit');
    },
    'win close',
    null,
    17,
  );
  header.append(controls);
  const title = element('input', 'name');
  title.id = 'name';
  title.maxLength = 40;
  title.spellcheck = false;
  title.setAttribute('aria-label', 'Название темы');
  toolbar.append(icon('screen', 20), title);
  control(
    toolbar,
    'rename',
    'pen',
    'Переименовать',
    () => {
      title.focus();
      title.select();
    },
    'square',
    null,
    15,
  );
  toolbar.append(element('div', 'spacer'));
  const tip = element('span', 'drag-tip', 'Перетаскивайте виджеты');
  tip.prepend(icon('move', 15));
  toolbar.append(tip);
  const stop = control(
    toolbar,
    'stop',
    'off',
    'Вернуть оформление Windows',
    () => send('stop'),
    'stop',
    'Выключить',
    17,
  );
  stop.hidden = true;
  let monitor = [1600, 900],
    actual = false;
  const aspect = control(
    toolbar,
    'aspect',
    'screen',
    'Посмотреть в пропорциях основного экрана',
    () => {
      actual = !actual;
      matchScreen();
    },
    'aspect',
    'Мой экран',
    16,
  );
  function matchScreen() {
    const [w, h] = actual ? monitor : [1600, 900];
    const k = Math.min(2400 / w, 1400 / h, 1);
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(h * k);
    aspect.setAttribute('aria-pressed', actual);
    aspect.title = actual
      ? 'Вернуться к формату PNG 16:9'
      : 'Рабочая область ' + monitor[0] + ' × ' + monitor[1];
    resize();
    redraw();
  }
  control(toolbar, 'full', 'full', 'Крупный просмотр (F11)', () => expand(), 'square');
  const exit = control(frame, 'exit', 'close', 'Выйти из просмотра (Esc)', () => expand(false), 'exit');
  exit.hidden = true;
  const library = shelf(shelfNode, {
    select(key) {
      if (key.startsWith('u')) {
        opening = key;
        send('load', { slot: +key.slice(1) });
      } else change(preset(+key));
    },
    forget(entry) {
      modal('Удалить тему?', entry.name, [
        ['Удалить', () => send('forget', { slot: entry.slot }), 'danger'],
      ]);
    },
    animated,
    store,
  });

  function status(message, error = false) {
    clearTimeout(notifier);
    toast.textContent = message;
    toast.classList.toggle('error', error);
    toast.classList.add('show');
    notifier = setTimeout(() => toast.classList.remove('show'), error ? 6200 : 2700);
  }
  function modal(label, body, options) {
    const row = element('div', 'actions');
    const cancel = button(null, 'Отмена', 'secondary', 'Отмена');
    cancel.onclick = () => dialog.close();
    row.append(cancel);
    for (const [text, fn, cls = 'primary'] of options) {
      const b = button(null, text, cls, text);
      b.onclick = () => {
        dialog.close();
        fn();
      };
      row.append(b);
    }
    dialog.replaceChildren(element('h2', '', label), element('p', '', body), row);
    dialog.showModal();
  }
  dialog.onclick = (e) => {
    if (e.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.x || e.clientX > r.right || e.clientY < r.y || e.clientY > r.bottom) dialog.close();
    }
  };
  function applyDialog() {
    if (!ready || loading) return;
    const run = (wall) => {
      pending = t.name;
      send('apply', { theme: t, wall });
    };
    modal(
      'Применить тему «' + t.name + '»?',
      'Виджеты появятся на основном экране. Можно оставить текущие обои Windows. Сверните редактор для работы. При выходе прежний фон вернётся.',
      [
        ...(t.widgets.some((w) => w.visible) ? [['Только виджеты', () => run(false), 'outline']] : []),
        ['С обоями', () => run(true)],
      ],
    );
  }
  function store() {
    if (!ready || loading) return;
    send('store', { theme: t });
  }
  function exportFile() {
    if (!ready || loading || !wall || exportBtn.disabled) return;
    exportBtn.disabled = true;
    try {
      send('export', { theme: t, preview: screenshot(t, wall) });
    } catch (e) {
      exportBtn.disabled = false;
      status('Не удалось создать PNG', true);
    }
  }
  function flush() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
      send('draft', { theme: t });
    }
  }
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 450);
  }
  function updateTitle() {
    const test = element('span', 'name measure', title.value);
    root.append(test);
    title.style.width = Math.round(test.getBoundingClientRect().width + 6) + 'px';
    test.remove();
  }
  title.oninput = updateTitle;
  title.onfocus = () => title.select();
  title.onblur = () => {
    const value = title.value.replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g, '').trim();
    if (value && value !== t.name) edit(() => (t.name = value));
    title.value = t.name;
    updateTitle();
  };
  title.onkeydown = (e) => {
    if (e.key === 'Escape') {
      title.value = t.name;
      title.blur();
    }
    if (e.key === 'Enter') title.blur();
  };
  function resize() {
    if (!frame.clientWidth) return;
    const ratio = canvas.width / canvas.height;
    const w = Math.min(frame.clientWidth, frame.clientHeight * ratio);
    fit.style.width = w + 'px';
    fit.style.height = w / ratio + 'px';
  }
  new ResizeObserver(resize).observe(frame);
  function expand(value = !full) {
    full = value;
    root.classList.toggle('fullscreen', value);
    exit.hidden = !value;
    over = null;
    choose(null);
    resize();
  }
  function redraw() {
    if (!wall) return;
    scene = paint(canvas, t, wall, data, {
      selected: full ? null : selected,
      menu,
      hover,
      guides,
      over: full ? null : over,
    });
  }
  function setProps() {
    inspector(panel, t, selected, {
      paint: redraw,
      choose,
      edit,
      start: begin,
      commit,
      menu,
      showMenu: () => {
        menu = !menu;
        setProps();
        redraw();
      },
      reset() {
        change(preset(t.wallpaper));
      },
      wall() {
        send('open', { wall: true });
      },
      labels: data.labels,
      bind(index, clear, attach) {
        pin = attach ? index : null;
        const run = () => send('bind', { index, clear });
        if (clear)
          modal(
            'Отвязать программу?',
            'Привязка исчезнет из всех тем на этом ПК. Сама программа останется на диске.',
            [['Отвязать', run, 'danger']],
          );
        else run();
      },
      cities,
      city,
      setCity(index) {
        city = index;
        send('city', { index });
        if (city !== null && !find(t, 'weather').visible) edit(() => (find(t, 'weather').visible = true));
      },
    });
  }
  function choose(key) {
    selected = key;
    menu = false;
    hover = '';
    over = null;
    setProps();
    redraw();
  }
  function refresh(rebuild = true) {
    title.value = t.name;
    updateTitle();
    root.classList.toggle('no-motion', !animated());
    undo.disabled = !hist.undoable;
    redo.disabled = !hist.redoable;
    if (!find(t, 'dock').visible) menu = false;
    library.highlight(personal ?? (t.image ? '' : String(t.wallpaper)));
    send('listen', { music: find(t, 'music').visible });
    if (rebuild) setProps();
    redraw();
  }
  function begin() {
    previous ??= copy(t);
  }
  function commit(rebuild = true) {
    if (!previous) return;
    const old = previous;
    previous = null;
    if (hist.add(old, t)) {
      personal = null;
      refresh(rebuild);
      save();
    }
  }
  function edit(fn) {
    begin();
    fn();
    commit();
  }
  function step(forward) {
    if (loading || dragging) return;
    const next = hist.step(t, forward);
    if (next) change(next, false);
  }
  async function change(next, add = true, slot = null) {
    const key = ++loadId;
    const src = art(next);
    loading = true;
    try {
      const fresh = wall && src === art(t) ? wall : await loadImage(src);
      if (key !== loadId) return;
      if (add) hist.add(t, next);
      const appears = wall !== fresh && ready;
      previous = null;
      dragging = null;
      guides = null;
      personal = slot;
      t = next;
      wall = fresh;
      selected = null;
      over = null;
      menu = false;
      hover = '';
      ready = true;
      refresh();
      if (appears && animated())
        fit.animate(
          [
            { opacity: 0.78, transform: 'scale(.997)' },
            { opacity: 1, transform: 'scale(1)' },
          ],
          { duration: 210, easing: 'ease-out' },
        );
      save();
    } catch (e) {
      status('Не удалось загрузить обои', true);
      if (window.verify) send('probe', { op: String(e) });
    } finally {
      if (key === loadId) loading = false;
    }
  }
  function syncPos(w) {
    for (const k of ['x', 'y'])
      panel.querySelector('[data-control="' + k + '"]')?.sync(Math.round(w[k] * 100));
  }
  canvas.onpointerdown = (e) => {
    if (!scene || e.button !== 0 || loading) return;
    const p = point(canvas, e);
    const rect = at(scene.items, p),
      hit = at(scene.hits, p);
    if (full) {
      if (hit?.action === 'menu') {
        menu = !menu;
        redraw();
      } else if (hit) status('Ярлыки и плеер работают после применения');
      else {
        menu = false;
        redraw();
      }
      return;
    }
    if (!rect) {
      choose(null);
      return;
    }
    if (rect.kind === 'menu') {
      if (hit?.action === 'menu') {
        menu = false;
        redraw();
        setProps();
      } else status('Запуск приложений доступен на рабочем столе');
      return;
    }
    const before = menu;
    choose(rect.kind);
    const item = find(t, rect.kind);
    dragging = {
      start: p,
      rect,
      dx: p.x - rect.x,
      dy: p.y - rect.y,
      item,
      hit: hit?.action,
      before,
      moved: false,
    };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!scene) return;
    const p = point(canvas, e);
    if (!dragging) {
      const what = at(scene.items, p)?.kind,
        action = at(scene.hits, p)?.action;
      canvas.style.cursor =
        full || what === 'menu' ? (action ? 'pointer' : 'default') : what ? 'grab' : 'default';
      if (what !== over || action !== hover) {
        over = what;
        hover = action;
        redraw();
      }
      return;
    }
    const d = dragging;
    if (!d.moved && Math.hypot(p.x - d.start.x, p.y - d.start.y) < 4) return;
    canvas.style.cursor = 'grabbing';
    d.moved = true;
    begin();
    const x = (p.x - d.dx) / (canvas.width - d.rect.w),
      y = (p.y - d.dy) / (canvas.height - d.rect.h);
    guides = { x: Math.abs(x - 0.5) < 0.013 && !e.altKey, y: Math.abs(y - 0.5) < 0.02 && !e.altKey };
    d.item.x = guides.x ? 0.5 : bounds(x, 0, 1);
    d.item.y = guides.y ? 0.5 : bounds(y, 0, 1);
    syncPos(d.item);
    redraw();
  };
  function finish() {
    if (!dragging) return;
    const d = dragging;
    dragging = null;
    guides = null;
    canvas.style.cursor = 'grab';
    if (!d.moved && d.hit === 'menu') {
      menu = !d.before;
      setProps();
    }
    commit(false);
    redraw();
  }
  canvas.onpointerup = finish;
  canvas.onlostpointercapture = finish;
  canvas.onpointercancel = finish;
  canvas.onpointerleave = () => {
    if (!dragging) {
      hover = '';
      over = null;
      redraw();
    }
  };
  window.addEventListener('keydown', (e) => {
    if (dialog.open || e.target === title || e.target.tagName === 'SELECT') return;
    if (e.key === 'Escape') {
      full ? expand(false) : choose(null);
      return;
    }
    if (e.key === 'F11') {
      e.preventDefault();
      expand();
      return;
    }
    if (e.ctrlKey) {
      const commands = {
        KeyZ: () => step(e.shiftKey),
        KeyY: () => step(true),
        KeyS: store,
        KeyO: () => send('open', { wall: false }),
        KeyE: exportFile,
        Enter: applyDialog,
      };
      if (commands[e.code]) {
        e.preventDefault();
        commands[e.code]();
      }
    } else if (selected && e.target.tagName !== 'INPUT') {
      const w = find(t, selected);
      if (e.key === 'Delete') {
        e.preventDefault();
        edit(() => (w.visible = false));
      }
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (delta) {
        e.preventDefault();
        const k = e.shiftKey ? 0.05 : 0.005;
        begin();
        w.x = bounds(w.x + delta[0] * k, 0, 1);
        w.y = bounds(w.y + delta[1] * k, 0, 1);
        syncPos(w);
        commit(false);
      }
    }
  });
  on('screen', (v) => {
    monitor = v;
    matchScreen();
  });
  on('init', (v) => {
    city = v.city;
    cities = v.cities;
    library.set(v.list);
    change(v.theme || preset(0), false);
  });
  on('configure', (v) => {
    choose(v);
    status('Выберите программу через значок папки');
  });
  on('labels', (v) => {
    data.labels = v;
    if (pin !== null && v[pin] && t.apps.length < 8 && !t.apps.includes('local' + (pin + 1))) {
      edit(() => t.apps.push('local' + (pin + 1)));
    }
    pin = null;
    if (selected === 'dock') setProps();
    redraw();
  });
  on('metrics', (v) => {
    Object.assign(data, v);
    if (!document.hidden) redraw();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) redraw();
  });
  on('media', (v) => {
    data.media = v;
    redraw();
  });
  on('weather', (v) => {
    data.weather = v;
    redraw();
    if (v?.error) status('Погода пока недоступна', true);
  });
  on('notice', (v) => status(v));
  on('active', (v) => {
    active = v.name;
    apply.lastElementChild.textContent = active ? 'Обновить' : 'Применить';
    stop.hidden = !(active || v.wall);
    tip.hidden = !stop.hidden;
    stop.lastElementChild.textContent = active ? 'Выключить' : 'Вернуть обои';
    stop.title = active ? 'Выключить тему «' + active + '»' : 'Вернуть фон после предыдущего запуска';
    if (pending && active) status('Тема включена. Сверните редактор, чтобы увидеть рабочий стол');
    if (!active && v.wall) status('Можно вернуть обои предыдущего сеанса', true);
    pending = null;
  });
  on('library', (v) => {
    library.set(v.list, v.saved);
    if (v.saved) status('Тема сохранена в «Мои темы»');
  });
  on('drag', (v) => drop.classList.toggle('show', v));
  on('import', (v) => {
    const slot = opening;
    opening = null;
    if (dialog.open) dialog.close();
    if (v.theme) change(v.theme, true, slot);
    else change({ ...copy(t), image: v.image, accent: v.accent });
    status(v.theme ? 'Тема загружена в редактор' : 'Обои загружены, цвет подобран');
  });
  on('exported', (v) => {
    exportBtn.disabled = false;
    status('Сохранено в ' + v);
  });
  on('cancel', () => (exportBtn.disabled = false));
  on('error', (v) => {
    exportBtn.disabled = false;
    opening = null;
    pending = null;
    status(v, true);
  });
  setInterval(() => {
    if (t.seconds && !document.hidden) redraw();
  }, 1000);
  send('ready');
  if (window.verify)
    return {
      get theme() {
        return t;
      },
      get scene() {
        return scene;
      },
      get ready() {
        return ready && !loading;
      },
      change,
      edit,
      choose,
      canvas,
      flush,
    };
}
