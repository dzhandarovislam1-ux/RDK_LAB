import assert from "node:assert/strict";
import { test } from "node:test";
import { diffText } from "../src/lib/diff.ts";
import { costOf } from "../src/lib/models.ts";
import { PathError, safeRel } from "../src/lib/safe-path.ts";
import { StreamFields } from "../src/lib/stream-field.ts";

test("обычные пути проходят", () => {
  assert.equal(safeRel("index.html"), "index.html");
  assert.equal(safeRel("./css\\site.css"), "css/site.css");
  assert.equal(safeRel(".env.example"), ".env.example");
  assert.equal(safeRel(".gitignore"), ".gitignore");
});
test("опасные пути закрыты", () => {
  for (const p of ["", "../a", "a/../../b", "/etc/passwd", "C:/x", "a:b", ".git/hooks/post-commit", ".GIT/config", "sub/.git/config", "git~1/hooks/x", ".git./x", ".git /x",
    ".env", ".env.local", "sub/.ENV", "ENV~1", ".github/workflows/x.yml", "nul", "a/con.txt", "a//b", "a/./b", "x\0y"])
    assert.throws(() => safeRel(p), PathError, p);
});
test("код достаётся из JSON при любой нарезке", () => {
  const value = { path: "a.js", skip: [{ contents: "не то" }, 'a"]'], n: 5, contents: 'строка "в" \\ \n\t<b>Привет 🎉</b>\u2028' };
  for (const json of [JSON.stringify(value), JSON.stringify(value, null, 2), JSON.stringify(value).replace(/[^\x00-\x7f]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"))])
    for (const size of [1, 2, 3, 7, 1000]) {
      const f = new StreamFields();
      let got = "";
      for (let i = 0; i < json.length; i += size) got += f.feed(json.slice(i, i + size)).contents ?? "";
      assert.equal(got, value.contents);
      assert.equal(f.values.path, "a.js");
    }
});
test("сравнение считает строки", () => {
  const d = diffText("a\nb\nc", "a\nx\ny\nc");
  assert.deepEqual([d.added, d.removed, d.text], [2, 1, " a\n-b\n+x\n+y\n c"]);
  assert.equal(diffText("", "a\nb").added, 2);
});
test("цены", () => {
  assert.equal(costOf("claude-sonnet-5-5", { input: 1e6, output: 1e6, cacheRead: 1e6, cacheWrite: 1e6 }), 14_600_000);
  assert.equal(costOf("claude-haiku-5-5", { input: 50_000, output: 1000, cacheRead: 0, cacheWrite: 0 }), 5500);
  assert.equal(costOf("claude-haiku-5-5", { input: 200_000, output: 0, cacheRead: 0, cacheWrite: 0 }), 100_000);
  assert.ok(costOf("что-то новое", { input: 1e6, output: 0, cacheRead: 0, cacheWrite: 0 }) >= 4e6);
});
