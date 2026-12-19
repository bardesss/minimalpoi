import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AsyncList from "./AsyncList";

const show = (query: { data?: string[]; isError?: boolean }, refetch = vi.fn()) => {
  render(
    <AsyncList query={{ ...query, refetch }} what="the tags" rowHeight={48} empty="No tags yet.">
      {(items) => items.map((t) => <p key={t}>{t}</p>)}
    </AsyncList>,
  );
  return refetch;
};

describe("AsyncList", () => {
  it("shows rows while it waits, and never claims the list is empty", () => {
    show({});
    expect(screen.getByRole("status", { name: "Loading the tags" })).toBeInTheDocument();
    expect(screen.queryByText("No tags yet.")).not.toBeInTheDocument();
  });

  it("says it is empty only after an answer", () => {
    show({ data: [] });
    expect(screen.getByText("No tags yet.")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("says it could not load, with a way to try again", async () => {
    const refetch = show({ isError: true });
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load the tags.");
    expect(screen.queryByText("No tags yet.")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("keeps what it had when only a refresh fails", () => {
    show({ data: ["food"], isError: true });
    expect(screen.getByText("food")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
