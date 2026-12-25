/**
 * Splits a streaming LLM reply into speakable sentences, so each one can be
 * sent to the voice as soon as it is complete.
 */
/** A sentence body may contain "." only when it is not followed by a space (decimals, "Dr.X"). */
const body = String.raw`(?:[^।!?.\n]|\.(?!\s|$))*?`;
const boundary = new RegExp(String.raw`(?:${body}[।!?]+|${body}\.(?=\s|$)|[^\n]*\n)`, "uy");

/**
 * Remove things a voice should not read: markdown, emoji, stage directions.
 * A leading mood tag ([calm], [scold], [happy]) is kept for the session, which
 * strips it before anything is shown or spoken.
 */
export function cleanForSpeech(text: string): string {
  const tag = /^\s*\[(calm|scold|happy)\]/i.exec(text)?.[0]?.trim() ?? "";
  const cleaned = (tag ? text.replace(/^\s*\[(calm|scold|happy)\]/i, "") : text)
    .replace(/\*\*?|__?|`|#+\s?/g, "")
    .replace(/\([^)]*\)|\[[^\]]*\]/g, "")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return tag && cleaned ? `${tag} ${cleaned}` : cleaned;
}

/** Letters only, so Devanagari vowel signs and punctuation don't count. */
function letterCount(text: string): number {
  return text.match(/\p{L}/gu)?.length ?? 0;
}

export function createSentenceSplitter(minLetters = 4) {
  let buffer = "";
  let carry = "";
  return {
    /** Add streamed text; returns any sentences now complete. */
    push(delta: string): string[] {
      buffer += delta;
      const out: string[] = [];
      for (;;) {
        boundary.lastIndex = 0;
        const m = boundary.exec(buffer);
        if (!m || m[0].length === 0) break;
        const end = m[0].length;
        // A period directly before the end of the buffer may be "2." of "2.5"; wait for more text.
        if (end === buffer.length && buffer.endsWith(".")) break;
        buffer = buffer.slice(end);
        const sentence = cleanForSpeech(carry + m[0]);
        carry = "";
        if (sentence.length === 0) continue;
        if (letterCount(sentence) < minLetters) {
          carry = `${sentence} `;
          continue;
        }
        out.push(sentence);
      }
      return out;
    },
    /** Call when the stream ends. */
    flush(): string[] {
      const rest = cleanForSpeech(carry + buffer);
      buffer = "";
      carry = "";
      return rest ? [rest] : [];
    },
  };
}
