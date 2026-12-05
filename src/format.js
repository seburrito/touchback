// Number formatting shared by the screens and the scripts.

export function fmt(n, decimals = 0) {
  if (n == null || Number.isNaN(n)) return '–';
  return Number(n).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export const fmtPts = (n) => fmt(n, 1);

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

export const fmtRecord = (r) => `${r.wins}–${r.losses}${r.ties ? `–${r.ties}` : ''}`;

export const fmtPct = (share, decimals = 0) => `${fmt(share * 100, decimals)}%`;

export const fmtMoney = (n) => `$${fmt(n)}`;
