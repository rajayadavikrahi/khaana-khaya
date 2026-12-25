/**
 * Minimal .env line editor. It never logs values.
 * Handles lines like `KEY=value   # comment` and `KEY=   # comment` (blank).
 */

const linePattern = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/;

export function parseValue(rest: string): string {
  const trimmed = rest.trim();
  const quote = trimmed[0];
  if (quote === '"' || quote === "'") {
    const end = trimmed.indexOf(quote, 1);
    return end > 0 ? trimmed.slice(1, end) : trimmed.slice(1);
  }
  // An unquoted value ends at the first " #" (or a leading "#").
  if (trimmed.startsWith("#")) return "";
  const hash = trimmed.search(/\s#/);
  return (hash >= 0 ? trimmed.slice(0, hash) : trimmed).trim();
}

export function readValues(text: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const line of text.split("\n")) {
    const m = linePattern.exec(line);
    if (m?.[1] !== undefined) values.set(m[1], parseValue(m[2] ?? ""));
  }
  return values;
}

/**
 * Sets KEY to value only where KEY is blank or missing. Existing values are never overwritten.
 * Returns the new text and which keys were written.
 */
export function fillBlanks(text: string, updates: Record<string, string>): { text: string; written: string[]; kept: string[] } {
  const written: string[] = [];
  const kept: string[] = [];
  const pending = new Map(Object.entries(updates));
  const lines = text.split("\n").map((line) => {
    const m = linePattern.exec(line);
    const key = m?.[1];
    if (key === undefined || !pending.has(key)) return line;
    const value = pending.get(key) ?? "";
    pending.delete(key);
    if (parseValue(m?.[2] ?? "") !== "") {
      kept.push(key);
      return line;
    }
    written.push(key);
    const comment = /(?:^|\s)(#.*)$/.exec(m?.[2] ?? "")?.[1];
    return comment ? `${key}=${value}   ${comment}` : `${key}=${value}`;
  });
  for (const [key, value] of pending) {
    if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
    lines.push(`${key}=${value}`, "");
    written.push(key);
  }
  return { text: lines.join("\n"), written, kept };
}
