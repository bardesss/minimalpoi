import { expect, it, vi } from "vitest";
import { moveFocus } from "../lib/moveFocus";

// In this order: the second test sees what the first one left behind.
const candidates = vi.fn(() => [null]);

it("starts a focus move that keeps trying", async () => {
  moveFocus(candidates, { waitMs: 1000 });
  await vi.waitFor(() => expect(candidates).toHaveBeenCalled());
});

it("does not let that move run on after its test", async () => {
  candidates.mockClear();
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(candidates).not.toHaveBeenCalled();
});
