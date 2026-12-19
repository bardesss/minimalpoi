import { StrictMode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useDialog } from "./useDialog";

function Dialog({ onClose, closeOnBackdrop, trapFocus }: { onClose: () => void; closeOnBackdrop?: boolean; trapFocus?: boolean }) {
  const { dialogRef, onBackdropClick } = useDialog<HTMLDivElement>(onClose, { closeOnBackdrop, trapFocus });
  return (
    <div data-testid="backdrop" onClick={onBackdropClick}>
      <div ref={dialogRef} role="dialog">
        <button>first</button>
        <button>last</button>
      </div>
    </div>
  );
}

afterEach(() => {
  // Here rather than at the end of a test, so a failing test can't leak fake
  // timers into the ones after it.
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useDialog", () => {
  it("closes on Escape", () => {
    const onClose = vi.fn();
    render(<Dialog onClose={onClose} />);
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("ignores Escape pressed inside an open menu within the dialog", () => {
    const onClose = vi.fn();
    render(<Dialog onClose={onClose} />);
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    const item = document.createElement("button");
    menu.appendChild(item);
    screen.getByRole("dialog").appendChild(menu);
    act(() => { item.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("ignores Escape pressed inside an element that handles Escape itself", () => {
    const onClose = vi.fn();
    render(<Dialog onClose={onClose} />);
    const group = document.createElement("div");
    group.setAttribute("data-dialog-escape", "ignore");
    const btn = document.createElement("button");
    group.appendChild(btn);
    screen.getByRole("dialog").appendChild(group);
    act(() => { btn.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("focuses the first focusable element on open", () => {
    render(<Dialog onClose={() => {}} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "first" }));
  });

  it("returns focus to the previously focused element on unmount", () => {
    const trigger = document.createElement("button");
    document.body.appendChild(trigger);
    trigger.focus();
    const { unmount } = render(<Dialog onClose={() => {}} />);
    unmount();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it("closes when the backdrop itself is clicked", () => {
    const onClose = vi.fn();
    render(<Dialog onClose={onClose} />);
    screen.getByTestId("backdrop").click();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("does not close when a child of the backdrop is clicked", () => {
    const onClose = vi.fn();
    render(<Dialog onClose={onClose} />);
    screen.getByRole("button", { name: "first" }).click();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("does not close on backdrop click when closeOnBackdrop is false", () => {
    const onClose = vi.fn();
    render(<Dialog onClose={onClose} closeOnBackdrop={false} />);
    screen.getByTestId("backdrop").click();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("Tab cycles within the trap (default trapFocus)", () => {
    render(<Dialog onClose={() => {}} />);
    const firstButton = screen.getByRole("button", { name: "first" });
    const lastButton = screen.getByRole("button", { name: "last" });

    // Focus last button, then Tab should wrap to first
    lastButton.focus();
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true })); });
    expect(document.activeElement).toBe(firstButton);

    // Focus first button, then Shift+Tab should wrap to last
    firstButton.focus();
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true })); });
    expect(document.activeElement).toBe(lastButton);
  });

  it("Tab is not intercepted when trapFocus is false", () => {
    render(<Dialog onClose={() => {}} trapFocus={false} />);
    const lastButton = screen.getByRole("button", { name: "last" });

    // Focus last button and dispatch Tab
    lastButton.focus();
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true })); });

    // Focus should still be on last (not wrapped to first)
    expect(document.activeElement).toBe(lastButton);
  });

  it("closes on a popstate (hardware back)", () => {
    const onClose = vi.fn();
    render(<Dialog onClose={onClose} />);
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("pushes a history entry on open", () => {
    const push = vi.spyOn(window.history, "pushState");
    const { unmount } = render(<Dialog onClose={() => {}} />);
    expect(push).toHaveBeenCalled();
    unmount();
  });

  it("calls history.back() on unmount", () => {
    vi.useFakeTimers();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const { unmount } = render(<Dialog onClose={() => {}} />);
    unmount();
    act(() => { vi.runAllTimers(); });
    expect(back).toHaveBeenCalled();
  });

  it("leaves history alone once another page took the place of its entry", () => {
    vi.useFakeTimers();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const { unmount } = render(<Dialog onClose={() => {}} />);
    window.history.replaceState({ usr: 1 }, "", "/routes/5");
    unmount();
    act(() => { vi.runAllTimers(); });
    expect(back).not.toHaveBeenCalled();
  });

  it("leaves nothing behind when one dialog takes the place of another", () => {
    vi.useFakeTimers();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const { rerender, unmount } = render(<Dialog key="place" onClose={() => {}} />);
    rerender(<Dialog key="form" onClose={() => {}} />);
    act(() => { vi.runAllTimers(); });
    expect(back).toHaveBeenCalledTimes(1);
    unmount();
    act(() => { vi.runAllTimers(); });
    expect(back).toHaveBeenCalledTimes(2);
  });

  it("goes back once for each of two dialogs that close together", () => {
    vi.useFakeTimers();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const { unmount } = render(<><Dialog onClose={() => {}} /><Dialog onClose={() => {}} /></>);
    unmount();
    act(() => { vi.runAllTimers(); });
    expect(back).toHaveBeenCalledTimes(2);
  });
});

describe("useDialog stacking", () => {
  it("Escape closes only the top-most (last-mounted) stacked dialog", () => {
    const onCloseBottom = vi.fn();
    const onCloseTop = vi.fn();
    render(
      <>
        <Dialog onClose={onCloseBottom} />
        <Dialog onClose={onCloseTop} />
      </>,
    );
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(onCloseTop).toHaveBeenCalledOnce();
    expect(onCloseBottom).not.toHaveBeenCalled();
  });

  it("promotes the new top after the previous top unmounts", () => {
    const onCloseBottom = vi.fn();
    const onCloseTop = vi.fn();
    function Stack({ showTop }: { showTop: boolean }) {
      return (
        <>
          <Dialog onClose={onCloseBottom} />
          {showTop && <Dialog onClose={onCloseTop} />}
        </>
      );
    }
    const { rerender } = render(<Stack showTop />);
    rerender(<Stack showTop={false} />);
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(onCloseBottom).toHaveBeenCalledOnce();
    expect(onCloseTop).not.toHaveBeenCalled();
  });

  it("popstate (hardware back) closes only the top-most stacked dialog", () => {
    const onCloseBottom = vi.fn();
    const onCloseTop = vi.fn();
    render(
      <>
        <Dialog onClose={onCloseBottom} />
        <Dialog onClose={onCloseTop} />
      </>,
    );
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(onCloseTop).toHaveBeenCalledOnce();
    expect(onCloseBottom).not.toHaveBeenCalled();
  });
});

describe("useDialog under StrictMode", () => {
  it("keeps a single history entry and stays open after the double-invoked effect", () => {
    vi.useFakeTimers();
    const push = vi.spyOn(window.history, "pushState");
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const onClose = vi.fn();
    render(<StrictMode><Dialog onClose={onClose} /></StrictMode>);
    act(() => { vi.runAllTimers(); });
    expect(push).toHaveBeenCalledTimes(1);
    expect(back).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("still closes exactly once on a real hardware Back", () => {
    vi.useFakeTimers();
    vi.spyOn(window.history, "back").mockImplementation(() => {});
    const onClose = vi.fn();
    render(<StrictMode><Dialog onClose={onClose} /></StrictMode>);
    act(() => { vi.runAllTimers(); });
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("consumes its entry once on a real unmount", () => {
    vi.useFakeTimers();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const { unmount } = render(<StrictMode><Dialog onClose={() => {}} /></StrictMode>);
    unmount();
    act(() => { vi.runAllTimers(); });
    expect(back).toHaveBeenCalledTimes(1);
  });
});

describe("useDialog when Back does not close the dialog", () => {
  const pop = () => act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
  const flush = () => act(() => { vi.runAllTimers(); });

  function setup(strict = false) {
    vi.useFakeTimers();
    const push = vi.spyOn(window.history, "pushState");
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const onClose = vi.fn();
    const dialog = <Dialog onClose={onClose} />;
    const view = render(strict ? <StrictMode>{dialog}</StrictMode> : dialog);
    flush();
    return { push, back, onClose, ...view };
  }

  it("puts the history entry back, so the next Back asks again", () => {
    const { push, back, onClose } = setup();
    for (let i = 1; i <= 3; i++) {
      pop();
      flush();
      expect(onClose).toHaveBeenCalledTimes(i);
      expect(push).toHaveBeenCalledTimes(i + 1);
    }
    expect(back).not.toHaveBeenCalled();
  });

  it("consumes the restored entry once when the dialog closes later", () => {
    const { back, unmount } = setup();
    pop();
    flush();
    pop();
    flush();
    unmount();
    flush();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("adds and consumes nothing when Back does close the dialog", () => {
    const { push, back, unmount } = setup();
    pop();
    unmount();
    flush();
    expect(push).toHaveBeenCalledTimes(1);
    expect(back).not.toHaveBeenCalled();
  });

  it("restores only the top entry of two stacked dialogs", () => {
    vi.useFakeTimers();
    const push = vi.spyOn(window.history, "pushState");
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const onCloseBottom = vi.fn();
    const onCloseTop = vi.fn();
    const stack = (top: boolean) => (
      <>
        <Dialog onClose={onCloseBottom} />
        {top && <Dialog onClose={onCloseTop} />}
      </>
    );
    const { rerender } = render(stack(true));
    pop();
    flush();
    expect(push).toHaveBeenCalledTimes(3);
    expect(onCloseBottom).not.toHaveBeenCalled();

    // Closing the top consumes its restored entry; the echo leaves the bottom
    // open, and the Back after that reaches it.
    rerender(stack(false));
    flush();
    expect(back).toHaveBeenCalledTimes(1);
    pop();
    expect(onCloseBottom).not.toHaveBeenCalled();
    pop();
    expect(onCloseBottom).toHaveBeenCalledOnce();
  });

  it("restores and consumes one entry under StrictMode", () => {
    const { push, back, onClose, unmount } = setup(true);
    pop();
    flush();
    expect(onClose).toHaveBeenCalledOnce();
    expect(push).toHaveBeenCalledTimes(2);
    unmount();
    flush();
    expect(back).toHaveBeenCalledTimes(1);
  });
});

it("keeps Tab among what can be reached, past a part of the dialog that is put away", async () => {
  function WithHiddenPart() {
    const { dialogRef } = useDialog<HTMLDivElement>(() => {}, {});
    return <div ref={dialogRef}><button>First</button><button>Last</button><div inert style={{ display: "none" }}><button>Away</button></div></div>;
  }
  render(<WithHiddenPart />);
  screen.getByText("Last").focus();
  fireEvent.keyDown(document.activeElement!, { key: "Tab" });
  expect(screen.getByText("First")).toHaveFocus();
});
