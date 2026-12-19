import type { ReactElement, ReactNode } from "react";
import { act, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import { AuthProvider } from "../auth/AuthContext";
import { ToastProvider } from "../components/Toast";

export function makeClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

export function renderWithProviders(ui: ReactElement, opts?: { client?: QueryClient; route?: string }) {
  const client = opts?.client ?? makeClient();
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[opts?.route ?? "/"]}>
          <AuthProvider>
            <ToastProvider>{children}</ToastProvider>
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );
  }
  return { ...render(ui, { wrapper: Wrapper }), client };
}

/** Make `window.matchMedia` answer `matches(query)` for every query (the global
 * stub answers false). Call the returned function to restore it. */
export function stubMediaQueries(matches: (query: string) => boolean): () => void {
  const spy = vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: matches(query),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  );
  return () => spy.mockRestore();
}

/** A #rrggbb token the way jsdom reports it on an element's style. */
export const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;

/** A phone-width `matchMedia` that can be turned into a desktop one, and back,
 * while a component is mounted. */
export function stubPhoneWidth(phone: boolean): { setPhone: (phone: boolean) => void; restore: () => void } {
  let now = phone;
  const listeners = new Set<() => void>();
  const spy = vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        get matches() { return query === "(max-width: 768px)" && now; },
        media: query,
        onchange: null,
        addEventListener: (_: string, fn: () => void) => listeners.add(fn),
        removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  );
  return {
    setPhone: (next) => {
      now = next;
      act(() => { for (const fn of [...listeners]) fn(); });
    },
    restore: () => spy.mockRestore(),
  };
}
