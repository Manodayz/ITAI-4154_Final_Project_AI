// Reads the colors straight from src/styles.css and checks WCAG 2.1 contrast ratios.
// Usage: node scripts/contrast-check.mjs   (exit code 1 if any pair fails)
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const v = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1], m[2]]));
v.white = '#ffffff';

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const TEXT = 4.5; // WCAG AA, normal text
const UI = 3; // WCAG AA, UI components and graphical objects
const pairs = [
  ['text on bg', 'text', 'bg', TEXT],
  ['text on surface', 'text', 'surface', TEXT],
  ['muted text on bg', 'muted', 'bg', TEXT],
  ['muted text on surface', 'muted', 'surface', TEXT],
  ['white on focus color', 'white', 'focus', TEXT],
  ['white on short-break color', 'white', 'short', TEXT],
  ['white on long-break color', 'white', 'long', TEXT],
  ['error text on surface', 'error', 'surface', TEXT],
  ['control border on surface', 'border', 'surface', UI],
  ['control border on bg', 'border', 'bg', UI],
  ['focus ring on bg', 'ring', 'bg', UI],
  ['focus ring on surface', 'ring', 'surface', UI],
];

let failed = 0;
for (const [name, fg, bg, min] of pairs) {
  if (!v[fg] || !v[bg]) {
    console.log(`MISSING  ${name}: could not read --${fg} / --${bg} from styles.css`);
    failed++;
    continue;
  }
  const r = ratio(v[fg], v[bg]);
  const ok = r >= min;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${r.toFixed(2)}:1 (min ${min})  ${name}`);
}
console.log(failed === 0 ? `\nAll ${pairs.length} pairs pass.` : `\n${failed} pair(s) failed.`);
process.exit(failed === 0 ? 0 : 1);
