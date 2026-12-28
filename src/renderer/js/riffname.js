/** The next riff's name: one past the highest "Riff N", so a delete never gives a name twice. */
export function nextRiffName(names) {
  let top = 0;
  for (const n of names) {
    const m = /^Riff (\d+)$/.exec(String(n || '').trim());
    if (m) top = Math.max(top, Number(m[1]));
  }
  return `Riff ${top + 1}`;
}
