import { describe, expect, test } from "bun:test";
import { cleanForSpeech, createSentenceSplitter } from "../sentences";

function run(chunks: string[]): string[] {
  const s = createSentenceSplitter();
  const out = chunks.flatMap((c) => s.push(c));
  return [...out, ...s.flush()];
}

describe("sentence splitter", () => {
  test("splits Hindi on danda and question mark across chunk boundaries", () => {
    expect(run(["अरे Chintu, खाना ", "खाया? सच बताओ", "। पानी भी पियो।"])).toEqual([
      "अरे Chintu, खाना खाया?",
      "सच बताओ।",
      "पानी भी पियो।",
    ]);
  });

  test("does not split decimals", () => {
    expect(run(["Drink 2", ".5 litres of water today. Okay?"])).toEqual(["Drink 2.5 litres of water today.", "Okay?"]);
  });

  test("merges very short sentences into the next one", () => {
    expect(run(["अच्छा। ", "अब सो जाओ।"])).toEqual(["अच्छा। अब सो जाओ।"]);
  });

  test("emits the unfinished tail on flush", () => {
    expect(run(["Eat something warm"])).toEqual(["Eat something warm"]);
  });

  test("strips markdown, emoji and stage directions", () => {
    expect(cleanForSpeech("**Beta** 😄 (laughs) khana khao")).toBe("Beta khana khao");
  });
});
