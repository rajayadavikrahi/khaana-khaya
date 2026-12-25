import { describe, expect, test } from "bun:test";
import { docGroups, docs, sectionText } from "../../shared/docs";

describe("docs content", () => {
  test("ids are unique and safe for links", () => {
    const ids = docs.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+$/);
  });
  test("every section belongs to a known group and has content", () => {
    for (const d of docs) {
      expect(docGroups as readonly string[]).toContain(d.group);
      expect(d.blocks.length).toBeGreaterThan(0);
    }
  });
  test("search text includes tables and steps", () => {
    const t = docs.find((d) => d.id === "troubleshooting");
    expect(t && sectionText(t)).toContain("microphone");
  });
});
