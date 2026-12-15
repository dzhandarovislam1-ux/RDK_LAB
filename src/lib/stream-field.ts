/**
 * Claude присылает аргументы инструмента кусками JSON. Чтобы код появлялся на экране по мере написания,
 * этот разборщик достаёт строковые поля верхнего уровня, не дожидаясь конца JSON.
 */
export class StreamFields {
  private state: "seek" | "key" | "colon" | "value" | "string" = "seek";
  private key = "";
  private esc = "";
  private depth = 0;
  private skipString = false;
  readonly values: Record<string, string> = {};

  /** Возвращает добавленный текст по каждому полю. */
  feed(chunk: string): Record<string, string> {
    const out: Record<string, string> = {};
    for (const c of chunk) {
      if (this.state === "seek") {
        if (c === '"') { this.state = "key"; this.key = ""; }
      } else if (this.state === "key") {
        if (c === '"') this.state = "colon"; else this.key += c;
      } else if (this.state === "colon") {
        if (c === ":") { this.state = "value"; this.depth = 0; this.skipString = false; }
      } else if (this.state === "value") {
        // Значение либо строка, либо что-то ещё (массив, число): второе пропускаем целиком.
        if (this.skipString) {
          if (this.esc) this.esc = ""; else if (c === "\\") this.esc = c; else if (c === '"') this.skipString = false;
        } else if (c === '"') {
          if (this.depth === 0) { this.state = "string"; this.values[this.key] = ""; } else this.skipString = true;
        } else if (c === "[" || c === "{") this.depth++;
        else if (c === "]" || c === "}") this.depth--;
        else if (c === "," && this.depth === 0) this.state = "seek";
      } else {
        let add = "";
        if (this.esc) {
          this.esc += c;
          if (this.esc[1] === "u") {
            if (this.esc.length < 6) continue;
            add = String.fromCharCode(parseInt(this.esc.slice(2), 16));
          } else add = ({ n: "\n", t: "\t", r: "\r", b: "\b", f: "\f" } as Record<string, string>)[c] ?? c;
          this.esc = "";
        } else if (c === "\\") { this.esc = c; continue; }
        else if (c === '"') { this.state = "seek"; continue; }
        else add = c;
        this.values[this.key] += add;
        out[this.key] = (out[this.key] ?? "") + add;
      }
    }
    return out;
  }
}
