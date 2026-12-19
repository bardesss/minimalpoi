import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import FilterStatus from "./FilterStatus";

describe("FilterStatus", () => {
  it("shows how many of the places are left, why, and clears", async () => {
    const onClear = vi.fn();
    render(<FilterStatus shown={12} total={47} names={["“coffee”", "Nature"]} onClear={onClear} />);
    expect(screen.getByRole("status")).toHaveTextContent("12 of 47 places");
    expect(screen.getByText("“coffee”, Nature")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("keeps an empty live region while nothing filters", () => {
    render(<FilterStatus shown={47} total={47} names={[]} onClear={() => {}} />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("leaves the names and the button to the empty state when nothing is left", () => {
    render(<FilterStatus shown={0} total={47} names={["Nature"]} onClear={() => {}} />);
    expect(screen.getByRole("status")).toHaveTextContent("0 of 47 places");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
