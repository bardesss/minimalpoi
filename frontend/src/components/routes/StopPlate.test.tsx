import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { PLATE_LOOK, theme } from "../../theme";
import type { StopState } from "../../lib/stopState";
import { rgb } from "../../test/utils";
import StopPlate from "./StopPlate";

describe("StopPlate", () => {
  it.each<[StopState, string]>([
    ["done", "Stop 2, done"],
    ["now", "Stop 2, today"],
    ["ahead", "Stop 2"],
    ["unavailable", "Stop 2, place deleted"],
  ])("shows and names the %s state", (state, name) => {
    render(<StopPlate label="2" state={state} stay={false} />);
    const plate = screen.getByTestId("stop-plate");
    expect(plate).toHaveAttribute("data-state", state);
    expect(plate.style.background).toBe(rgb(theme.color[PLATE_LOOK[state].fill]));
    expect(plate.style.color).toBe(rgb(theme.color[PLATE_LOOK[state].text]));
    expect(plate).toHaveTextContent("2");
    expect(screen.getByText(name)).toBeInTheDocument();
  });

  it("names the start and end points", () => {
    render(<><StopPlate label="▶" state="ahead" stay={false} /><StopPlate label="■" state="done" stay={false} /></>);
    expect(screen.getByText("Start")).toBeInTheDocument();
    expect(screen.getByText("End, done")).toBeInTheDocument();
  });

  it("gives a stay a heavier bottom edge and its own name", () => {
    render(<StopPlate label="3" state="ahead" stay />);
    expect(screen.getByTestId("stop-plate").style.borderBottomWidth).toBe("5px");
    expect(screen.getByText("Stay 3")).toBeInTheDocument();
  });
});
