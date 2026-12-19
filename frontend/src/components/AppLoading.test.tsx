import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import AppLoading from "./AppLoading";

test("exposes an accessible loading status with the brand wordmark", () => {
  render(<AppLoading />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading");
  expect(screen.getByText("MinimalPOI")).toBeInTheDocument();
});
