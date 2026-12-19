import { expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useSettingsForm } from "./useSettingsForm";

it("keeps what was typed while the stored values change, until it is saved", () => {
  const { result, rerender } = renderHook(({ stored }) => useSettingsForm(stored), { initialProps: { stored: undefined as { a: string; b: string } | undefined } });
  expect(result.current.form).toBeUndefined();
  rerender({ stored: { a: "1", b: "1" } });
  act(() => result.current.set({ a: "mine" }));
  rerender({ stored: { a: "1", b: "2" } });
  expect(result.current.form).toEqual({ a: "mine", b: "2" });
  act(() => result.current.set({ b: "typed during the save" }));
  act(() => result.current.saved({ a: "mine", b: "2" }));
  expect(result.current.form).toEqual({ a: "1", b: "typed during the save" });
});
