import { afterEach, describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import AccountMenu from "./components/AccountMenu";
import BottomSheet from "./components/BottomSheet";
import CountrySelect from "./components/CountrySelect";
import MenuButton from "./components/MenuButton";
import NavToggle from "./components/NavToggle";
import RouteAttachments from "./components/routes/RouteAttachments";
import RouteNodeRow from "./components/routes/RouteNodeRow";
import DayHeader from "./components/routes/DayHeader";
import CategoriesSection from "./components/settings/CategoriesSection";
import ApiTokensSection from "./components/settings/ApiTokensSection";
import ImportExportSection from "./components/settings/ImportExportSection";
import FilterControls from "./components/Sidebar/FilterControls";
import SearchBox from "./components/Sidebar/SearchBox";
import SidebarHeader from "./components/Sidebar/SidebarHeader";
import SettingsModal from "./components/SettingsModal";
import TagInput from "./components/TagInput";
import Button from "./components/ui/Button";
import Checkbox from "./components/ui/Checkbox";
import { ChoiceChip, FilterChip } from "./components/ui/Chip";
import CloseButton from "./components/ui/CloseButton";
import { Input, Select } from "./components/ui/Input";
import { server } from "./test/msw";
import { renderWithProviders, stubMediaQueries } from "./test/utils";
import type { RouteNode } from "./types/api";

const noop = () => {};
let restore = noop;
const onPhone = () => { restore = stubMediaQueries((q) => q === "(max-width: 768px)"); };
const onTablet = () => { restore = stubMediaQueries((q) => q === "(pointer: coarse)"); };
afterEach(() => { restore(); restore = noop; });

const px = (value: string) => parseInt(value, 10) || 0;
const tall = (el: HTMLElement) => Math.max(px(el.style.height), px(el.style.minHeight));
const wide = (el: HTMLElement) => Math.max(px(el.style.width), px(el.style.minWidth));
function isTarget(el: HTMLElement) {
  expect(tall(el)).toBeGreaterThanOrEqual(44);
  expect(wide(el)).toBeGreaterThanOrEqual(44);
}

const stay: RouteNode = {
  id: 5, kind: "stay", position: 1, nights: 2, notes: null, poi_id: null, name: "Amsterdam", lat: 52.3, lng: 4.9,
  arrive_date: "2026-07-14", depart_date: "2026-07-16", inbound_distance_m: 0, inbound_duration_s: 0, role: null,
};

describe.each([["a phone", onPhone], ["a tablet", onTablet]])("targets on %s", (_where, start) => {
  it("has finger-sized shared controls", () => {
    start();
    renderWithProviders(
      <>
        <Button size="xs">Small</Button>
        <CloseButton onClick={noop} size={28} />
        <ChoiceChip selected={false}>PNG</ChoiceChip>
        <FilterChip selected={false}>Food</FilterChip>
        <Input aria-label="Name" />
        <Select aria-label="Team" />
        <Checkbox checked={false} onChange={noop}>Round trip</Checkbox>
        <MenuButton label="⋯" ariaLabel="More" menuLabel="More" items={[]} triggerStyle={{ width: 24, height: 24 }} />
        <CountrySelect value="NL" onChange={noop} />
      </>,
    );
    for (const name of ["Small", "Close", "PNG", "Food", "More"]) isTarget(screen.getByRole("button", { name }));
    expect(tall(screen.getByRole("button", { name: /^country/i }))).toBeGreaterThanOrEqual(44);
    expect(tall(screen.getByLabelText("Name"))).toBeGreaterThanOrEqual(44);
    expect(tall(screen.getByLabelText("Team"))).toBeGreaterThanOrEqual(44);
    expect(tall(screen.getByText("Round trip").closest("label")!)).toBeGreaterThanOrEqual(44);
  });

  it("has them around the map and the list", async () => {
    start();
    renderWithProviders(
      <>
        <NavToggle />
        <AccountMenu username="ada" role="admin" onLogout={noop} onOpenSettings={noop} updateAvailable={false} />
        <SearchBox value="x" onChange={noop} />
        <TagInput value={["food"]} onChange={noop} />
        <FilterControls visited="any" onVisitedChange={noop} sortMode="recent" onSortChange={noop} viewMode="fit" onViewModeChange={noop} density="cards" onDensityChange={noop} />
      </>,
    );
    isTarget(screen.getByRole("link", { name: "Map" }));
    isTarget(screen.getByRole("link", { name: "Routes" }));
    isTarget(screen.getByRole("button", { name: /account/i }));
    isTarget(screen.getByRole("button", { name: "Clear search" }));
    isTarget(screen.getByRole("button", { name: "Remove food" }));
    for (const el of [screen.getByLabelText(/search places/i), screen.getByLabelText("Sort places"), screen.getByRole("button", { name: "Fit results" }), screen.getByRole("button", { name: "Cards" })]) {
      expect(tall(el)).toBeGreaterThanOrEqual(44);
    }
    await userEvent.click(screen.getByRole("button", { name: /account/i }));
    expect(tall(screen.getByRole("menuitem", { name: "Settings" }))).toBeGreaterThanOrEqual(44);
  });

  it("has them in a day plan", () => {
    start();
    renderWithProviders(
      <>
        <RouteNodeRow node={stay} routeId={1} canEdit />
        <RouteAttachments routeId={1} nodeId={5} canEdit attachments={[{ id: 9, filename: "ticket.pdf", size: 10 } as never]} />
        <DayHeader label="THU 16 JUL" dayNumber={1} distance_m={0} duration_s={0} collapsed={false} muted={false} stopCount={1} onToggle={noop} onNavigate={noop} />
      </>,
    );
    for (const name of [/reorder/i, /more actions/i, /fewer night/i, /more night/i, /add file/i, /delete ticket/i, /^navigate/i]) isTarget(screen.getByRole("button", { name }));
    expect(tall(screen.getByRole("button", { name: /day 1/i }))).toBeGreaterThanOrEqual(44);
    expect(tall(screen.getByRole("link", { name: /ticket\.pdf/i }))).toBeGreaterThanOrEqual(44);
  });

  it("has them in the settings", async () => {
    start();
    server.use(http.get("/api/categories", () => HttpResponse.json([])));
    renderWithProviders(<><CategoriesSection /><ImportExportSection /></>);
    expect(tall(screen.getByText("Choose file"))).toBeGreaterThanOrEqual(44);
    await userEvent.click(await screen.findByRole("button", { name: "+ Add category" }));
    expect(tall(screen.getByRole("button", { name: "utensils" }))).toBeGreaterThanOrEqual(44);
    expect(tall(screen.getByLabelText("Color"))).toBeGreaterThanOrEqual(44);
  });
});

it("gives the sheet's top row the room for them", () => {
  onPhone();
  renderWithProviders(<BottomSheet label="Places">list</BottomSheet>);
  expect(tall(screen.getByTestId("sheet-handle"))).toBeGreaterThanOrEqual(52);
});

it("stays compact for a mouse", () => {
  renderWithProviders(<><Button size="sm">Small</Button><CloseButton onClick={noop} size={28} /><NavToggle /></>);
  expect(screen.getByRole("button", { name: "Small" }).style.minHeight).toBe("");
  expect(screen.getByRole("button", { name: "Close" }).style.height).toBe("28px");
  expect(screen.getByRole("link", { name: "Map" }).style.height).toBe("30px");
});

describe("a tablet with the desktop layout", () => {
  it("has finger-sized names in the settings and a way to hide the sidebar", async () => {
    onTablet();
    renderWithProviders(<><SidebarHeader onCollapse={noop} /><SettingsModal onClose={noop} /></>);
    isTarget(document.querySelector<HTMLElement>('[data-focus-id="collapse"]')!);
    expect(tall(await screen.findByRole("button", { name: "Teams" }))).toBeGreaterThanOrEqual(44);
  });

  it("has a finger-sized Done under a new token", async () => {
    onTablet();
    server.use(
      http.get("/api/tokens", () => HttpResponse.json([])),
      http.post("/api/tokens", () => HttpResponse.json({ id: 1, name: "x", prefix: "ab", created_at: "2026-07-26T00:00:00Z", last_used_at: null, token: "t" }, { status: 201 })),
    );
    renderWithProviders(<ApiTokensSection />);
    await userEvent.type(await screen.findByLabelText("Token name"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Create token" }));
    isTarget(await screen.findByRole("button", { name: "Done" }));
  });
});
