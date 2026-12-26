export function send(cmd, fields = {}) {
  window.ipc.postMessage(JSON.stringify({ cmd, ...fields }));
}
const listen = new Map();
export function on(event, fn) {
  listen.set(event, fn);
}
window.receive = (event, data) => listen.get(event)?.(data);
export function loadImage(src) {
  const bitmap = new Image();
  bitmap.src = src;
  return bitmap.decode().then(() => bitmap);
}
export const id = (key) => document.getElementById(key);
export function element(tag, cls = '', text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
export function localDate(d) {
  const v = d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  return v.charAt(0).toUpperCase() + v.slice(1);
}
