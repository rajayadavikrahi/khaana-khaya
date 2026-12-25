import { describe, expect, test } from "bun:test";
import { fillBlanks, parseValue, readValues } from "../lib/dotenv-file";

describe("dotenv-file", () => {
  test("a commented blank line reads as empty", () => {
    expect(parseValue("               # indus.sarvam.ai/key-management")).toBe("");
    expect(parseValue("")).toBe("");
  });

  test("reads values and strips trailing comments", () => {
    const v = readValues("A=one   # note\nB=\"two # not a comment\"\nC=");
    expect(v.get("A")).toBe("one");
    expect(v.get("B")).toBe("two # not a comment");
    expect(v.get("C")).toBe("");
  });

  test("fills blanks, keeps comments, never overwrites", () => {
    const text = "A=   # keep me\nB=existing\nC=\n";
    const r = fillBlanks(text, { A: "new-a", B: "new-b", D: "new-d" });
    expect(r.text).toContain("A=new-a   # keep me");
    expect(r.text).toContain("B=existing");
    expect(r.text).not.toContain("new-b");
    expect(r.text).toContain("D=new-d");
    expect(r.written.sort()).toEqual(["A", "D"]);
    expect(r.kept).toEqual(["B"]);
  });
});
