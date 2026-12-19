import { expect, it } from "vitest";
import { theme } from "../theme";
import { readableOn } from "./contrast";

it("puts the panel colour on our own inks, and a dark text on a colour it cannot parse", () => {
  expect(readableOn(theme.color.inkMuted)).toBe(theme.color.surface0);
  // The API takes any text as a category colour.
  expect(readableOn("yellow")).toBe("#000000");
});
