/** The name of the open section in the settings, for a list that has no add
 * button to give the focus to. On a phone the names are away while a section is
 * open, and it is the way back to them. */
export const sectionTab = () => {
  const tab = document.querySelector('[role="dialog"] nav [aria-current="true"]');
  return tab && !tab.closest("[inert]") ? tab : document.querySelector('[role="dialog"] [data-focus-id="settings-back"]');
};
