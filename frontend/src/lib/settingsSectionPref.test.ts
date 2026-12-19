import { afterEach, expect, it, vi } from "vitest";
import { readSettingsSection, writeSettingsSection } from "./settingsSectionPref";

afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

it("remembers the section", () => {
  expect(readSettingsSection()).toBeNull();
  writeSettingsSection("teams");
  expect(readSettingsSection()).toBe("teams");
});

it("does without when storage is off", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("off"); });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("off"); });
  expect(() => writeSettingsSection("teams")).not.toThrow();
  expect(readSettingsSection()).toBeNull();
});
