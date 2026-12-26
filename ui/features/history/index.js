import { copy, equal } from '../../entities/theme/index.js';

export function history() {
  const back = [],
    forward = [];
  function push(list, theme) {
    list.push(copy(theme));
    if (list.length > 60) list.shift();
    const images = new Set();
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].image) images.add(list[i].image);
      if (images.size > 4) {
        list.splice(0, i + 1);
        break;
      }
    }
  }
  return {
    add(old, theme) {
      if (equal(old, theme)) return false;
      push(back, old);
      forward.length = 0;
      return true;
    },
    step(current, redo) {
      const [from, to] = redo ? [forward, back] : [back, forward];
      if (!from.length) return;
      push(to, current);
      return from.pop();
    },
    get undoable() {
      return back.length > 0;
    },
    get redoable() {
      return forward.length > 0;
    },
  };
}
