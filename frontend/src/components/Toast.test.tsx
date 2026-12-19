import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { inputMark } from "../lib/inputMark";
import { ToastProvider, useToast, type ToastOptions } from "./Toast";

let api: ReturnType<typeof useToast>;
function Grab() {
  api = useToast();
  return <button type="button" onClick={() => api.notify("Saved ✓")}>fire</button>;
}
const mount = () => render(<ToastProvider><Grab /></ToastProvider>);
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe("Toast", () => {
  it("shows a toast message when notify is called", async () => {
    mount();
    await userEvent.click(screen.getByRole("button", { name: "fire" }));
    expect(await screen.findByText("Saved ✓")).toBeInTheDocument();
  });

  it("announces from a live region that exists before the first toast", async () => {
    mount();
    const region = document.querySelector('[aria-live="polite"]');
    expect(region).not.toBeNull();
    act(() => { api.notify("Saved"); });
    expect(region).toContainElement(screen.getByText("Saved"));
  });
});

describe("Toast with an action", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  function show(options: Partial<ToastOptions> = {}) {
    const onAction = vi.fn();
    const onExpire = vi.fn();
    mount();
    let id = 0;
    act(() => { id = api.notify("Deleted", "success", { action: { label: "Undo", onAction }, durationMs: 8000, onExpire, ...options }); });
    return { onAction, onExpire, id, undo: () => screen.getByRole("button", { name: "Undo" }) };
  }

  it("runs the action once and never the expiry", () => {
    const { onAction, onExpire, undo } = show();
    const button = undo();
    fireEvent.click(button);
    fireEvent.click(button);
    wait(60000);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onExpire).not.toHaveBeenCalled();
    expect(screen.queryByText("Deleted")).not.toBeInTheDocument();
  });

  it("leaves the focus on the page when it expires while holding it", () => {
    const { undo } = show();
    const list = document.createElement("div");
    list.tabIndex = -1;
    list.dataset.focusId = "list";
    document.body.append(list);
    act(() => undo().focus());
    wait(31000);
    expect(screen.queryByText("Deleted")).not.toBeInTheDocument();
    wait(10);
    expect(list).toHaveFocus();
    list.remove();
  });

  it("expires once after its duration", () => {
    const { onAction, onExpire } = show();
    wait(7900);
    expect(onExpire).not.toHaveBeenCalled();
    wait(200);
    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(onAction).not.toHaveBeenCalled();
    expect(screen.queryByText("Deleted")).not.toBeInTheDocument();
  });

  it("waits while the pointer is on it, and goes on after", () => {
    const { onExpire } = show();
    const toast = screen.getByText("Deleted").closest("[data-toast]")!;
    wait(6000);
    fireEvent.pointerEnter(toast);
    wait(10000);
    expect(onExpire).not.toHaveBeenCalled();
    fireEvent.pointerLeave(toast);
    wait(1900);
    expect(onExpire).not.toHaveBeenCalled();
    wait(200);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it("waits while it has focus, but no longer than 30 seconds in all", () => {
    const { onExpire, undo } = show();
    act(() => undo().focus());
    wait(29900);
    expect(onExpire).not.toHaveBeenCalled();
    wait(200);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it("dismiss takes it away without the expiry", () => {
    const { onExpire, id } = show();
    act(() => api.dismiss(id));
    wait(60000);
    expect(screen.queryByText("Deleted")).not.toBeInTheDocument();
    expect(onExpire).not.toHaveBeenCalled();
  });

  it("takes focus after a keyboard action, not after a click or when someone went on", () => {
    mount();
    const notify = (pressed = inputMark()) => act(() => { api.notify("Deleted", "success", { action: { label: "Undo", onAction: () => {} }, focusAfter: pressed }); });
    fireEvent.pointerDown(document.body);
    notify();
    expect(screen.getByRole("button", { name: "Undo" })).not.toHaveFocus();
    wait(5000);
    fireEvent.keyDown(document.body, { key: "Enter" });
    const pressed = inputMark();
    fireEvent.keyDown(document.body, { key: " " });
    notify(pressed);
    expect(screen.getByRole("button", { name: "Undo" })).not.toHaveFocus();
    wait(9000);
    fireEvent.keyDown(document.body, { key: "Enter" });
    notify();
    expect(screen.getByRole("button", { name: "Undo" })).toHaveFocus();
  });
});
