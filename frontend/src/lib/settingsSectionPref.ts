// The settings section that was open last. Anything can be in storage, so the
// caller checks that the section exists and that this user may see it.
const KEY = "minimalpoi.settingsSection";

export function readSettingsSection(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function writeSettingsSection(section: string): void {
  try {
    localStorage.setItem(KEY, section);
  } catch {
    /* private mode or storage disabled: it just isn't remembered */
  }
}
