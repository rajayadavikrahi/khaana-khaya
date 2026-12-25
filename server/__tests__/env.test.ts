import { describe, expect, test } from "bun:test";
import { MissingEnvError, env, envProblems, optionalEnv } from "../env";

describe("env", () => {
  test("a missing variable throws an error that names it", () => {
    expect(() => env("sarvam", {})).toThrow(MissingEnvError);
    expect(() => env("sarvam", {})).toThrow(/SARVAM_API_KEY is not set/);
  });

  test("blank and whitespace-only values count as missing", () => {
    expect(() => env("sarvam", { SARVAM_API_KEY: "   " })).toThrow(/SARVAM_API_KEY is not set/);
  });

  test("the error never contains the value", () => {
    const secretish = "postgres-is-not-the-prefix-SECRET123";
    try {
      env("database", { DATABASE_URL: secretish });
      throw new Error("expected env() to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(MissingEnvError);
      expect((err as Error).message).toContain("DATABASE_URL");
      expect((err as Error).message).not.toContain("SECRET123");
    }
  });

  test("names every problem in a group", () => {
    expect(() => env("google", {})).toThrow(/GOOGLE_CLIENT_ID is not set.*GOOGLE_CLIENT_SECRET is not set/);
  });

  test("returns typed values when set", () => {
    const v = env("app", { APP_URL: "http://localhost:5173/" });
    expect(v.APP_URL).toBe("http://localhost:5173");
  });

  test("DATA_ENCRYPTION_KEY must be 32 bytes", () => {
    const good = Buffer.alloc(32, 1).toString("base64");
    const bad = Buffer.alloc(16, 1).toString("base64");
    expect(env("encryption", { DATA_ENCRYPTION_KEY: good }).DATA_ENCRYPTION_KEY).toBe(good);
    expect(() => env("encryption", { DATA_ENCRYPTION_KEY: bad })).toThrow(/DATA_ENCRYPTION_KEY must be 32 bytes/);
  });

  test("envProblems lists names, not values", () => {
    const problems = envProblems({ SARVAM_API_KEY: "x" });
    expect(problems.some((p) => p.name === "SARVAM_API_KEY")).toBe(false);
    expect(problems.some((p) => p.name === "DATABASE_URL")).toBe(true);
  });

  test("optional numbers fall back to safe defaults", () => {
    expect(optionalEnv({}).dailyCreditCap).toBe(150);
    expect(optionalEnv({ DAILY_CREDIT_CAP: "" }).dailyCreditCap).toBe(150);
    expect(optionalEnv({ DAILY_CREDIT_CAP: "-5" }).dailyCreditCap).toBe(150);
    expect(optionalEnv({ DAILY_CREDIT_CAP: "80" }).dailyCreditCap).toBe(80);
  });
});
