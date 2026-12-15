/** Простое сравнение: общие начало и конец отбрасываются, остаётся изменённая середина с парой строк вокруг. */
export function diffText(before: string, after: string, context = 2) {
  const a = before === "" ? [] : before.split("\n");
  const b = after === "" ? [] : after.split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length, endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const removed = a.slice(start, endA), added = b.slice(start, endB);
  const text = [
    ...a.slice(Math.max(0, start - context), start).map((l) => " " + l),
    ...removed.map((l) => "-" + l),
    ...added.map((l) => "+" + l),
    ...a.slice(endA, endA + context).map((l) => " " + l),
  ].join("\n");
  return { text: text.length > 60_000 ? text.slice(0, 60_000) + "\n…" : text, added: added.length, removed: removed.length };
}
