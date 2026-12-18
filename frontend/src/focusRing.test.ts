// A parent that clips its content cuts off the 2px ring around a control that
// fills it. Those parents opt into the inside ring from index.css.
const sources = import.meta.glob(["./**/*.tsx", "!./**/*.test.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

it.each([
  ["./components/Sidebar/FilterControls.tsx", 2],
  ["./components/NavToggle.tsx", 1],
  ["./components/detail/DetailParts.tsx", 1],
  ["./components/detail/PlaceActionRow.tsx", 1],
  ["./components/poiForm/PlaceSearchSection.tsx", 1],
  ["./components/routes/placePanels/SavedPlacePanel.tsx", 1],
  ["./components/routes/placePanels/SearchPlacePanel.tsx", 1],
])("%s keeps its focus rings inside", (file, count) => {
  expect(sources[file].match(/className="[^"]*\bring-inside\b/g) ?? []).toHaveLength(count);
});
