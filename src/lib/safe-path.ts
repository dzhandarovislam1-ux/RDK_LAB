/**
 * Пути приходят от ИИ, поэтому им нельзя доверять. Разрешены только обычные файлы внутри папки проекта.
 * Закрыты: выход наружу, .git (хуки запускают код), .env (ключи), .github (сценарии запускаются сами при отправке ветки).
 */
export class PathError extends Error {}

const WINDOWS_DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

export function safeRel(input: string): string {
  const raw = input.replace(/\\/g, "/").replace(/^\.\//, "");
  if (!raw || raw.length > 240 || raw.startsWith("/") || /[\0-\x1f:*?"<>|]/.test(raw)) throw new PathError(`Недопустимый путь: ${input.slice(0, 80)}`);
  const parts = raw.split("/");
  for (const part of parts) {
    const name = part.toLowerCase();
    if (!part || part === "." || part === ".." || /[. ]$/.test(part) || WINDOWS_DEVICE.test(part))
      throw new PathError(`Недопустимый путь: ${input.slice(0, 80)}`);
    if (name === ".git" || name === ".github" || /^(git|github|env)~\d/.test(name) || (name.startsWith(".env") && name !== ".env.example"))
      throw new PathError(`Доступ к «${part}» закрыт`);
  }
  return parts.join("/");
}
