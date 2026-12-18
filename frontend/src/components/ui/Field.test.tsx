import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import css from "../../index.css?raw";
import { contrastRatio } from "../../lib/contrast";
import { theme } from "../../theme";
import { rgb } from "../../test/utils";
import { Field, FieldLabel } from "./Field";
import { Input, Select, Textarea } from "./Input";
import { controlStyle } from "./styles";

const c = theme.color;

describe("Field", () => {
  it("focuses the control when its label is clicked", async () => {
    render(<Field id="name" label="Name">{(control) => <Input {...control} />}</Field>);
    await userEvent.click(screen.getByText("Name"));
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveFocus();
  });

  it("ties an error to its own control and leaves the neighbour alone", () => {
    render(
      <>
        <Field id="from" label="From" error="Pick a date">{(control) => <Input {...control} />}</Field>
        <Field id="to" label="To">{(control) => <Input {...control} />}</Field>
      </>,
    );
    const from = screen.getByRole("textbox", { name: "From" });
    const to = screen.getByRole("textbox", { name: "To" });
    expect(from).toBeInvalid();
    expect(from).toHaveAccessibleDescription("Pick a date");
    expect(screen.getByRole("alert")).toHaveTextContent("Pick a date");
    expect(to).not.toHaveAttribute("aria-invalid");
    expect(to).not.toHaveAttribute("aria-describedby");
  });

  it("captions a group with plain text, not a label for nothing", () => {
    render(<FieldLabel>Members</FieldLabel>);
    expect(screen.getByText("Members").tagName).toBe("SPAN");
  });
});

describe("Input, Select and Textarea", () => {
  it("have an edge of at least 3:1, and a red one when invalid", () => {
    render(<><Input aria-label="a" /><Select aria-label="b" /><Textarea aria-label="c" /><Input aria-label="d" invalid /></>);
    for (const name of ["a", "b", "c"]) expect(screen.getByLabelText(name).style.border).toBe(`1px solid ${rgb(c.edge)}`);
    expect(screen.getByLabelText("d").style.border).toBe(`1px solid ${rgb(c.delay)}`);
    for (const bg of [c.surface0, c.page, c.rail]) expect(contrastRatio(c.edge, bg)).toBeGreaterThanOrEqual(3);
  });

  it("set codes and coordinates in the mono face", () => {
    render(<Input aria-label="lat" mono />);
    expect(screen.getByLabelText("lat").style.fontFamily).toContain("JetBrains Mono");
  });

  it("leave the focus ring to the stylesheet", () => {
    expect(controlStyle()).not.toHaveProperty("outline");
    for (const el of ["input", "select", "textarea"]) expect(css).toMatch(new RegExp(`${el}:focus-visible[^{]*\\{\\s*outline: 2px solid`));
  });
});
