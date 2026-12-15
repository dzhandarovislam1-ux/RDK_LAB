import type { ToolOut } from "./loop.ts";

/**
 * Демо-режим без ключа Claude. Это заготовленный сценарий, а не ИИ: он не читает задачу.
 * Он проходит через те же инструменты, поэтому честно показывает, как выглядит работа в панели.
 */
interface Demo {
  projectId: string; name: string; signal: AbortSignal;
  onText: (d: string, fresh: boolean) => void;
  onToolInput: (tool: string, values: Record<string, string>, added: Record<string, string>, fresh: boolean) => void;
  execute: (name: string, input: Record<string, unknown>) => Promise<ToolOut>;
}

const PALETTES = [
  ["#f3efe6", "#1f2a24", "#d9532c", "#b9cbb0"],
  ["#eef1f6", "#16213a", "#2d5bff", "#f2c14e"],
  ["#f7ecec", "#2b1620", "#c2255c", "#f0b7a0"],
] as const;
const vars = (i: number) => {
  const [paper, ink, accent, soft] = PALETTES[i % PALETTES.length]!;
  return `  --paper: ${paper};\n  --ink: ${ink};\n  --accent: ${accent};\n  --soft: ${soft};`;
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const html = (name: string) => `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(name)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Unbounded:wght@400;700&family=Golos+Text:wght@400;500&display=swap">
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <header class="top">
    <a class="name" href="#start">${esc(name)}</a>
    <nav aria-label="Разделы">
      <a href="#about">О проекте</a>
      <a href="#contact">Связаться</a>
    </nav>
  </header>

  <main>
    <section class="hero" id="start">
      <h1>${esc(name)}</h1>
      <p>[Одно предложение о том, чем занимается компания и кому помогает]</p>
      <a class="button" href="#contact">Оставить заявку</a>
      <svg class="sun" viewBox="0 0 400 400" aria-hidden="true"></svg>
    </section>

    <section class="about" id="about">
      <h2>Это пример, а не готовый сайт</h2>
      <p>Страницу собрал демо-режим панели RDK LAB. Он показывает, как идёт работа: план, файлы, проверка и результат.</p>
      <p>Когда вы подключите ключ Claude, на этом месте появится сайт по вашей задаче, с вашими текстами и стилем.</p>
    </section>

    <section class="contact" id="contact">
      <h2>Расскажите о задаче</h2>
      <form>
        <label>Имя <input name="name" autocomplete="name" required></label>
        <label>Телефон или почта <input name="contact" required></label>
        <button class="button" type="submit">Отправить</button>
        <p role="status"></p>
      </form>
    </section>
  </main>

  <script src="main.js"></script>
</body>
</html>
`;

const css = `:root {
${vars(0)}
}

* { box-sizing: border-box; margin: 0; }
html { scroll-behavior: smooth; }

body {
  background: var(--paper);
  color: var(--ink);
  font: 400 18px/1.6 "Golos Text", sans-serif;
}

a { color: inherit; }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 4px; }

.top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 24px;
  padding: 24px clamp(20px, 5vw, 72px);
}
.top a { text-decoration: none; }
.top nav { display: flex; gap: 24px; }
.name { font: 700 16px/1.2 Unbounded, sans-serif; }

.hero {
  position: relative;
  overflow: hidden;
  display: grid;
  align-content: end;
  justify-items: start;
  gap: 24px;
  min-height: 78vh;
  padding: 72px clamp(20px, 5vw, 72px);
}
h1, h2 { font-family: Unbounded, sans-serif; line-height: 1.08; text-wrap: balance; }
h1 { font-size: clamp(38px, 8vw, 112px); overflow-wrap: anywhere; letter-spacing: -.03em; }
h2 { font-size: clamp(26px, 4vw, 48px); letter-spacing: -.02em; }
.hero p { max-width: 34ch; font-size: 20px; }

.sun {
  position: absolute;
  z-index: -1;
  top: -12%;
  right: -8%;
  width: min(62vw, 720px);
}
.sun circle { fill: none; stroke: var(--accent); stroke-width: 7; }
.sun circle:nth-child(3n) { stroke: var(--soft); stroke-width: 16; }

.button {
  display: inline-block;
  padding: 16px 28px;
  border: 0;
  border-radius: 999px;
  background: var(--ink);
  color: var(--paper);
  font: 500 17px/1 "Golos Text", sans-serif;
  text-decoration: none;
  cursor: pointer;
  transition: background .2s;
}
.button:hover { background: var(--accent); }

.about {
  display: grid;
  grid-template-columns: 1.3fr 1fr 1fr;
  gap: 40px;
  padding: 96px clamp(20px, 5vw, 72px);
  background: var(--ink);
  color: var(--paper);
}

.contact {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 40px;
  padding: 96px clamp(20px, 5vw, 72px);
}
form { display: grid; gap: 20px; justify-items: start; }
label { display: grid; gap: 6px; width: 100%; }
input {
  width: 100%;
  padding: 12px 0;
  border: 0;
  border-bottom: 2px solid var(--ink);
  background: none;
  color: inherit;
  font: inherit;
}

@media (max-width: 760px) {
  .about, .contact { grid-template-columns: 1fr; padding-block: 64px; }
  .sun { width: 120vw; right: -50%; }
}
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
}
`;

const js = `// Рисуем кольца: радиусы растут неравномерно, поэтому узор не выглядит машинным.
const sun = document.querySelector(".sun");
const rings = [];
for (let i = 0; i < 11; i++) {
  const ring = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  ring.setAttribute("cx", 200);
  ring.setAttribute("cy", 200);
  ring.setAttribute("r", 18 + i * 12 + (i * i) / 3);
  sun.append(ring);
  rings.push(ring);
}

// Кольца слегка следуют за курсором.
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  addEventListener("pointermove", (event) => {
    const x = event.clientX / innerWidth - 0.5;
    const y = event.clientY / innerHeight - 0.5;
    rings.forEach((ring, i) => {
      ring.setAttribute("cx", 200 + x * i * 4);
      ring.setAttribute("cy", 200 + y * i * 4);
    });
  });
}

// Форма пока никуда не отправляется: приём заявок нужно подключить отдельно.
document.querySelector("form").addEventListener("submit", (event) => {
  event.preventDefault();
  event.target.querySelector("[role=status]").textContent = "Это пример: форма ещё не подключена.";
});
`;

export async function demoBuild(o: Demo): Promise<string> {
  const wait = (ms: number) => new Promise<void>((ok, no) => {
    const stop = () => { clearTimeout(t); no(o.signal.reason); };
    const t = setTimeout(() => { o.signal.removeEventListener("abort", stop); ok(); }, ms);
    if (o.signal.aborted) stop(); else o.signal.addEventListener("abort", stop, { once: true });
  });
  const say = async (text: string) => {
    let fresh = true;
    for (const part of text.match(/[\s\S]{1,6}/g)!) { o.onText(part, fresh); fresh = false; await wait(24); }
    await wait(350);
  };
  const type = async (tool: "write_file" | "edit_file", path: string, text: string, old?: string) => {
    const key = tool === "write_file" ? "contents" : "new_text";
    const values: Record<string, string> = { path, [key]: "" };
    const size = Math.max(6, Math.ceil(text.length / 170));
    for (let i = 0; i < text.length; i += size) {
      const part = text.slice(i, i + size);
      values[key] += part;
      o.onToolInput(tool, values, { [key]: part }, i === 0);
      await wait(34);
    }
    await o.execute(tool, old === undefined ? { path, contents: text } : { path, old_text: old, new_text: text });
    await wait(500);
  };
  const plan = (titles: string[], at: number) =>
    o.execute("update_plan", { steps: titles.map((title, i) => ({ title, status: i < at ? "done" : i === at ? "doing" : "todo" })) });

  await wait(500);
  const has = (await o.execute("list_files", {})).text.includes("styles.css (");
  const current = has ? await o.execute("read_file", { path: "styles.css" }) : null;
  const index = current && !current.error ? PALETTES.findIndex((_, i) => current.text.includes(vars(i))) : -1;

  if (index >= 0) {
    const steps = ["Посмотреть стили", "Сменить палитру", "Проверить сайт"];
    await plan(steps, 1);
    await say("Пример уже создан, поэтому покажу правку: поменяю палитру, а остальное не трону.");
    await type("edit_file", "styles.css", vars(index + 1), vars(index));
    await plan(steps, 2);
    await o.execute("check_site", {});
    await wait(500);
    return "Демо-режим: поменял палитру примера, одна правка в одном файле. Вашу задачу демо не читает. Чтобы её выполнил настоящий Claude, подключите ключ.";
  }
  const steps = ["Продумать структуру", "Собрать страницу", "Сделать стили", "Оживить узор и форму", "Проверить сайт"];
  await plan(steps, 0);
  await say("Начну со структуры: первый экран с названием, короткий рассказ и форма.");
  await plan(steps, 1);
  await type("write_file", "index.html", html(o.name));
  await plan(steps, 2);
  await say("Теперь внешний вид: тёплая бумага, крупный шрифт и один яркий акцент.");
  await type("write_file", "styles.css", css);
  await plan(steps, 3);
  await type("write_file", "main.js", js);
  await plan(steps, 4);
  await say("Проверю ссылки, скрипты и разметку для телефона.");
  await o.execute("check_site", {});
  await wait(500);
  return "Демо-режим: собрал пример страницы из трёх файлов. Вашу задачу демо не читает, это заготовка. Чтобы сайт сделал настоящий Claude, подключите ключ.";
}
