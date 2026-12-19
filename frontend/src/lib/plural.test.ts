import { describe, expect, it } from "vitest";
import { listOf, plural } from "./plural";

describe("plural", () => {
  it("uses the singular for exactly one", () => {
    expect(plural(1, "stop")).toBe("1 stop");
    expect(plural(0, "stop")).toBe("0 stops");
    expect(plural(2, "stop")).toBe("2 stops");
  });
  it("takes an irregular plural", () => {
    expect(plural(2, "country", "countries")).toBe("2 countries");
  });
});

describe("listOf", () => {
  it("joins with commas and a last 'and'", () => {
    expect(listOf([])).toBe("");
    expect(listOf(["a"])).toBe("a");
    expect(listOf(["a", "b"])).toBe("a and b");
    expect(listOf(["a", "b", "c"])).toBe("a, b and c");
  });
});
