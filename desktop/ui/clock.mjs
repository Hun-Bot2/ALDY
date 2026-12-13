// Top-bar clock: local time as HH:MM:SS (24-hour), updated on each second boundary.
const pad = n => String(n).padStart(2, '0');
export const formatClock = date => `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
const isoLocal = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${formatClock(date)}`;

export function installClock(el, now = () => new Date()) {
  if (!el) return () => {};
  let timer = null;
  const tick = () => {
    const date = now();
    el.textContent = formatClock(date);
    el.setAttribute('datetime', isoLocal(date));
    timer = setTimeout(tick, 1000 - date.getMilliseconds());
  };
  tick();
  return () => clearTimeout(timer);
}
