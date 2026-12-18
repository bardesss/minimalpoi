import { render, screen } from "@testing-library/react";
import Wordmark from "./Wordmark";
import { AuthCard } from "./AuthCard";
import SidebarHeader from "./Sidebar/SidebarHeader";
import { theme } from "../theme";

const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;

describe("Wordmark", () => {
  it("reads as the product name, with the capitals left to CSS", () => {
    render(<Wordmark />);
    expect(screen.getByText("MinimalPOI")).toHaveStyle({ textTransform: "uppercase" });
  });

  it("marks it with a plain platform-yellow square that screen readers skip", () => {
    const { container } = render(<Wordmark />);
    const square = container.querySelector<HTMLElement>("[aria-hidden]")!;
    expect(square.style.background).toBe(rgb(theme.color.platform));
    expect(container.querySelector("svg")).toBeNull();
  });
});

describe("ink bands", () => {
  it("the login card carries the wordmark and keeps its own h1", () => {
    render(<AuthCard ariaLabel="Log in" heading="Log in" onSubmit={() => {}} submitLabel="Log in">x</AuthCard>);
    expect(screen.getByText("MinimalPOI")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Log in" })).toBeInTheDocument();
  });

  it("the sidebar header is marked on-ink, so its buttons get the light focus ring", () => {
    render(<SidebarHeader onCollapse={() => {}} />);
    expect(screen.getByRole("button", { name: "Collapse panel" }).closest(".on-ink")).not.toBeNull();
  });
});
