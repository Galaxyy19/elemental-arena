export function healthPercent({ hp, max }) {
  if (hp <= 0) return 0;
  return Math.max(1, Math.floor(Math.min(hp / max, 1) * 100));
}
