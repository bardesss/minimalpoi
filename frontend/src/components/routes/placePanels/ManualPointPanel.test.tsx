import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ManualPointPanel from "./ManualPointPanel";

describe("ManualPointPanel", () => {
  it("submits a name + numeric coordinates", () => {
    const onPick = vi.fn();
    render(<ManualPointPanel onPick={onPick} />);
    fireEvent.change(screen.getByLabelText("Point name"), { target: { value: "Camp" } });
    fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "52.1" } });
    fireEvent.change(screen.getByLabelText("Longitude"), { target: { value: "5.2" } });
    fireEvent.click(screen.getByRole("button", { name: /add point/i }));
    expect(onPick).toHaveBeenCalledWith({ name: "Camp", lat: 52.1, lng: 5.2 });
  });

  it("says which fields are wrong, all at once", () => {
    const onPick = vi.fn();
    render(<ManualPointPanel onPick={onPick} />);
    fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: /add point/i }));
    expect(screen.getByLabelText("Point name")).toHaveAccessibleDescription("Give the point a name");
    expect(screen.getByLabelText("Point name")).toHaveFocus();
    expect(screen.getByLabelText("Latitude")).toHaveAccessibleDescription("Enter a latitude, e.g. 52.3676");
    expect(screen.getByLabelText("Longitude")).toHaveAccessibleDescription("Enter a longitude, e.g. 4.9041");
    expect(onPick).not.toHaveBeenCalled();
  });

  it("refuses a point outside the world", () => {
    const onPick = vi.fn();
    render(<ManualPointPanel onPick={onPick} />);
    fireEvent.change(screen.getByLabelText("Point name"), { target: { value: "Camp" } });
    fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "95" } });
    fireEvent.change(screen.getByLabelText("Longitude"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: /add point/i }));
    expect(screen.getByRole("alert")).toHaveTextContent("Latitude runs from -90 to 90");
    expect(onPick).not.toHaveBeenCalled();
  });

  it("adds nothing when the name is filled but coordinates are blank", () => {
    const onPick = vi.fn();
    render(<ManualPointPanel onPick={onPick} />);
    fireEvent.change(screen.getByLabelText("Point name"), { target: { value: "Camp" } });
    fireEvent.click(screen.getByRole("button", { name: /add point/i }));
    expect(onPick).not.toHaveBeenCalled();
  });
});
