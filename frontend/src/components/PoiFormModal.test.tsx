// frontend/src/components/PoiFormModal.test.tsx
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Category, PoiDraft } from "../types/api";
import { ApiError } from "../api/client";
import PoiFormModal from "./PoiFormModal";
import { coordError, parseCoord, parseCoordPair } from "../lib/geo";
import { splitTags } from "../lib/tags";
import { theme } from "../theme";
import { stubPhoneWidth } from "../test/utils";
import { MapInsetsProvider, useMapInsetsReader } from "../map/useMapInsets";
import type { Insets } from "../map/mapInsets";

describe("parseCoord", () => {
  it("parses a plain number", () => {
    expect(parseCoord("52.3676")).toBe(52.3676);
    expect(parseCoord(" -4.5 ")).toBe(-4.5);
  });
  it("accepts a lone decimal comma", () => {
    expect(parseCoord("52,3676")).toBe(52.3676);
  });
  it("rejects junk and empties", () => {
    expect(parseCoord("")).toBeNull();
    expect(parseCoord("abc")).toBeNull();
    expect(parseCoord("52.3, 4.9")).toBeNull();
  });
});

describe("coordError", () => {
  it("takes the whole range, and says what is expected outside it", () => {
    for (const ok of ["-90", "90", "52,3676"]) expect(coordError(ok, "lat")).toBeNull();
    for (const ok of ["-180", "180", "0"]) expect(coordError(ok, "lng")).toBeNull();
    expect(coordError("90.1", "lat")).toBe("Latitude runs from -90 to 90");
    expect(coordError("-181", "lng")).toBe("Longitude runs from -180 to 180");
    expect(coordError("x", "lng")).toBe("Enter a longitude, e.g. 4.9041");
  });
});

describe("parseCoordPair", () => {
  it("splits a pasted dot-decimal pair", () => {
    expect(parseCoordPair("52.3676, 4.9041")).toEqual({ lat: 52.3676, lng: 4.9041 });
  });
  it("splits a whitespace-separated pair", () => {
    expect(parseCoordPair("52.3676 4.9041")).toEqual({ lat: 52.3676, lng: 4.9041 });
  });
  it("does not treat a lone decimal comma as a pair", () => {
    expect(parseCoordPair("52,3676")).toBeNull();
  });
  it("returns null for a single value", () => {
    expect(parseCoordPair("52.3676")).toBeNull();
  });
});

const cats: Category[] = [{ id: 1, name: "Restaurants", color: "#E1574C", icon: null, created_by: 1 }];

// Overrides matchMedia -> mobile so mobile-only affordances (the ≥44px close
// button, the "Pick on map" button) render. Returns a restore function.
function mockMobileMatchMedia() {
  const original = window.matchMedia;
  window.matchMedia = ((q: string) => ({
    matches: true,
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
  };
}

describe("splitTags", () => {
  it("splits on , ; | and trims, dropping empties", () => {
    expect(splitTags("a, b ;c|| d,")).toEqual(["a", "b", "c", "d"]);
  });
});

describe("PoiFormModal", () => {
  it("prefills coords and submits a typed payload", async () => {
    const onSubmit = vi.fn();
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={{ lng: 4.9, lat: 52.37 }} onSubmit={onSubmit} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
    expect(screen.getByLabelText(/latitude/i)).toHaveValue("52.37");
    await userEvent.type(screen.getByLabelText(/^name$/i), "New Spot");
    await userEvent.type(screen.getByLabelText(/^tags$/i), "a, b");
    await userEvent.click(screen.getByRole("button", { name: /add place/i }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "New Spot", lat: 52.37, lng: 4.9, tags: ["a", "b"] }));
  });

  it("splits a pasted 'lat, lng' pair across both coordinate fields", () => {
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
    fireEvent.change(screen.getByLabelText(/latitude/i), { target: { value: "52.3676, 4.9041" } });
    expect(screen.getByLabelText(/latitude/i)).toHaveValue("52.3676");
    expect(screen.getByLabelText(/longitude/i)).toHaveValue("4.9041");
  });

  it("blocks save and warns when coordinates are invalid", async () => {
    const onSubmit = vi.fn();
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={onSubmit} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
    await userEvent.type(screen.getByLabelText(/^name$/i), "No Coords");
    await userEvent.click(screen.getByRole("button", { name: /add place/i }));
    expect(screen.getByLabelText(/latitude/i)).toHaveAccessibleDescription("Enter a latitude, e.g. 52.3676");
    expect(screen.getByLabelText(/longitude/i)).toHaveAccessibleDescription("Enter a longitude, e.g. 4.9041");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows every wrong field at once, starts at the first, and lets go of one when it is right", async () => {
    const onSubmit = vi.fn();
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={onSubmit} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
    const name = screen.getByLabelText(/^name$/i);
    fireEvent.change(screen.getByLabelText(/latitude/i), { target: { value: "91" } });
    await userEvent.click(screen.getByRole("button", { name: /add place/i }));
    expect(name).toHaveAccessibleDescription("Give the place a name");
    expect(name).toHaveFocus();
    expect(screen.getByLabelText(/latitude/i)).toHaveAccessibleDescription("Latitude runs from -90 to 90");
    expect(screen.getByLabelText(/longitude/i)).toBeInvalid();
    await userEvent.type(name, "X");
    expect(name).not.toBeInvalid();
    expect(screen.getByLabelText(/latitude/i)).toBeInvalid();
    // Still out of range, so the message stays.
    fireEvent.change(screen.getByLabelText(/latitude/i), { target: { value: "92" } });
    expect(screen.getByLabelText(/latitude/i)).toBeInvalid();
    fireEvent.change(screen.getByLabelText(/latitude/i), { target: { value: "52.3676, 4.9041" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("opens the coordinates on a phone when they are wrong, and goes there", async () => {
    const restore = mockMobileMatchMedia();
    try {
      render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
      await userEvent.type(screen.getByLabelText(/^name$/i), "No Coords");
      await userEvent.click(screen.getByRole("button", { name: /add place/i }));
      expect(screen.getByText("Edit coordinates").closest("details")).toHaveAttribute("open");
      expect(screen.getByLabelText(/latitude/i)).toHaveFocus();
    } finally {
      restore();
    }
  });

  it("puts the server's answer at its field when there is one", async () => {
    const onSubmit = vi.fn()
      .mockRejectedValueOnce(new ApiError(422, "website: bad", { website: "Only http and https links" }))
      .mockRejectedValueOnce(new ApiError(422, "image_url: bad", { image_url: "bad" }));
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={{ lng: 4.9, lat: 52.37 }} onSubmit={onSubmit} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
    await userEvent.type(screen.getByLabelText(/^name$/i), "Boom");
    await userEvent.click(screen.getByRole("button", { name: /add place/i }));
    await waitFor(() => expect(screen.getByLabelText(/^website$/i)).toHaveAccessibleDescription("Only http and https links"));
    expect(screen.getByLabelText(/^website$/i)).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: /add place/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("image_url: bad");
    expect(screen.getByLabelText(/^website$/i)).not.toBeInvalid();
  });

  it("surfaces a backend error instead of failing silently", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new ApiError(422, "Coordinates required"));
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={{ lng: 4.9, lat: 52.37 }} onSubmit={onSubmit} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
    await userEvent.type(screen.getByLabelText(/^name$/i), "Boom");
    await userEvent.click(screen.getByRole("button", { name: /add place/i }));
    expect(await screen.findByText(/coordinates required/i)).toBeInTheDocument();
  });

  it("checks for duplicates on name blur and warns", async () => {
    const onCheckDuplicate = vi.fn();
    const { rerender } = render(<PoiFormModal mode="add" initial={null} categories={cats} coords={{ lng: 4.9, lat: 52.37 }} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={onCheckDuplicate} duplicateId={null} />);
    await userEvent.type(screen.getByLabelText(/^name$/i), "Dup");
    await userEvent.tab();
    expect(onCheckDuplicate).toHaveBeenCalledWith(expect.objectContaining({ name: "Dup", lat: 52.37, lng: 4.9 }));
    rerender(<PoiFormModal mode="add" initial={null} categories={cats} coords={{ lng: 4.9, lat: 52.37 }} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={onCheckDuplicate} duplicateId={42} />);
    expect(screen.getByText(/looks like a possible duplicate/i)).toBeInTheDocument();
  });

  it("shows edit-mode title and save label", () => {
    render(<PoiFormModal mode="edit" initial={{ name: "X", lat: 1, lng: 2, address: null, city: null, country_code: null, category_id: 1, tags: [], notes: null, phone: null, email: null, website: null, image_url: null }} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
    expect(screen.getByRole("heading", { name: /edit place/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save changes/i })).toBeInTheDocument();
  });

  // Escape closes the edit-mode modal (add mode is click-through; edit mode is a true modal).
  it("closes the edit modal on Escape", async () => {
    const onClose = vi.fn();
    render(<PoiFormModal mode="edit" initial={{ name: "X", lat: 1, lng: 2, address: null, city: null, country_code: null, category_id: 1, tags: [], notes: null, phone: null, email: null, website: null, image_url: null }} categories={cats} coords={null} onSubmit={() => {}} onClose={onClose} onCheckDuplicate={() => {}} duplicateId={null} />);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });

  it("names the dialog for assistive tech", () => {
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
    expect(screen.getByRole("dialog", { name: /add a new place/i })).toBeInTheDocument();
  });

  it("gives the close button a ≥44px touch target on mobile", () => {
    const restore = mockMobileMatchMedia();
    try {
      render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
      const close = screen.getByRole("button", { name: /close/i });
      expect(parseInt(close.style.width, 10)).toBeGreaterThanOrEqual(44);
      expect(parseInt(close.style.height, 10)).toBeGreaterThanOrEqual(44);
    } finally {
      restore();
    }
  });
});

describe("PoiFormModal pick on map (mobile)", () => {
  it("enters pick mode and writes the map center into the coordinate fields", async () => {
    const restore = mockMobileMatchMedia();
    try {
      const getMapCenter = vi.fn(() => ({ lng: 4.9, lat: 52.37 }));
      render(
        <PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} getMapCenter={getMapCenter} />,
      );
      await userEvent.click(screen.getByRole("button", { name: /pick on map/i }));
      // The dialog keeps an accessible name while picking (its <h2> is hidden,
      // so it must fall back to aria-label rather than a dangling aria-labelledby).
      expect(screen.getByRole("dialog", { name: /pick a location/i })).toBeInTheDocument();
      const use = screen.getByRole("button", { name: /use this location/i });
      await userEvent.click(use);
      expect(getMapCenter).toHaveBeenCalled();
      expect(screen.getByLabelText(/latitude/i)).toHaveValue("52.37");
      expect(screen.getByLabelText(/longitude/i)).toHaveValue("4.9");
    } finally {
      restore();
    }
  });

  it("moves focus to Use this location on entering pick mode, and back to Pick on map on cancel", async () => {
    const restore = mockMobileMatchMedia();
    try {
      render(
        <PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} getMapCenter={() => ({ lng: 4.9, lat: 52.37 })} />,
      );
      const pickOnMap = screen.getByRole("button", { name: /pick on map/i });
      await userEvent.click(pickOnMap);
      const use = screen.getByRole("button", { name: /use this location/i });
      expect(use).toHaveFocus();
      await userEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
      expect(screen.getByRole("button", { name: /pick on map/i })).toHaveFocus();
    } finally {
      restore();
    }
  });

  it("offers no Pick on map without a map to read the centre from", () => {
    const restore = mockMobileMatchMedia();
    try {
      render(<PoiFormModal mode="add" initial={null} categories={cats} coords={{ lng: 1, lat: 2 }} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
      expect(screen.queryByRole("button", { name: /pick on map/i })).not.toBeInTheDocument();
      expect(screen.getByText(/edit coordinates/i)).toBeInTheDocument();
    } finally {
      restore();
    }
  });

  it("cancel leaves pick mode without changing the coordinates", async () => {
    const restore = mockMobileMatchMedia();
    try {
      const getMapCenter = vi.fn(() => ({ lng: 4.9, lat: 52.37 }));
      render(
        <PoiFormModal mode="add" initial={null} categories={cats} coords={{ lng: 1, lat: 2 }} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} getMapCenter={getMapCenter} />,
      );
      await userEvent.click(screen.getByRole("button", { name: /pick on map/i }));
      await userEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
      expect(getMapCenter).not.toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: /use this location/i })).not.toBeInTheDocument();
      expect(screen.getByLabelText(/latitude/i)).toHaveValue("2");
      expect(screen.getByLabelText(/longitude/i)).toHaveValue("1");
    } finally {
      restore();
    }
  });
});

const draft: PoiDraft = {
  name: "Enriched Spot", address: "1 Main St", city: null, country_code: null, lat: 52.1, lng: 4.2,
  image_url: "https://img.example/p.jpg", description: "Lovely.",
  phone: "+31 1", website: "https://e.example", source_url: "https://e.example",
  field_sources: { name: "jsonld", lat: "og" },
};

describe("PoiFormModal enrich", () => {
  it("enriches, prefills fields, shows provenance + image, and submits image_url", async () => {
    const onEnrich = vi.fn().mockResolvedValue(draft);
    const onSubmit = vi.fn();
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={onSubmit} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} onEnrich={onEnrich} />);
    await userEvent.type(screen.getByLabelText(/enrich from url/i), "https://e.example");
    await userEvent.click(screen.getByRole("button", { name: /^enrich$/i }));
    await screen.findByDisplayValue("Enriched Spot");
    expect(screen.getByLabelText(/^website$/i)).toHaveValue("https://e.example");
    expect(screen.getByText(/filled .* fields from/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /add place/i }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "Enriched Spot", image_url: "https://img.example/p.jpg" }));
  });

  // Regression: the enrich input sits inside the <form> added for Enter-to-submit.
  // Pressing Enter there must run enrichment, not submit the whole form.
  it("pressing Enter in the enrich field runs enrich, not form submit", async () => {
    const onEnrich = vi.fn().mockResolvedValue(draft);
    const onSubmit = vi.fn();
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={onSubmit} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} onEnrich={onEnrich} />);
    await userEvent.type(screen.getByLabelText(/enrich from url/i), "https://e.example{Enter}");
    await screen.findByDisplayValue("Enriched Spot");
    expect(onEnrich).toHaveBeenCalledWith("https://e.example");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows an inline message when enrich fails and keeps the form usable", async () => {
    const onEnrich = vi.fn().mockRejectedValue(new Error("boom"));
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} onEnrich={onEnrich} />);
    await userEvent.type(screen.getByLabelText(/enrich from url/i), "https://bad.example");
    await userEvent.click(screen.getByRole("button", { name: /^enrich$/i }));
    await screen.findByText(/couldn't read that link/i);
    expect(screen.getByLabelText(/^name$/i)).toBeEnabled();
  });

  it("searches places, picks one, fills the form, and submits city/country", async () => {
    const onSearchPlaces = vi.fn().mockResolvedValue([
      { place_id: "PID1", name: "Taco Lindo West", address: "B St 2, Haarlem, Netherlands", lat: null, lng: null },
    ]);
    const onPickPlace = vi.fn().mockResolvedValue({
      name: "Taco Lindo West", address: "B St 2, Haarlem, Netherlands", city: "Haarlem", country_code: "NL",
      lat: 52.38, lng: 4.85, image_url: null, description: null, phone: null, website: "https://taco.example",
      source_url: null, field_sources: { name: "places", country_code: "places" },
    });
    const onSubmit = vi.fn();
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={onSubmit} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} onSearchPlaces={onSearchPlaces} onPickPlace={onPickPlace} />);
    await userEvent.type(screen.getByLabelText(/search places/i), "taco lindo");
    await userEvent.click(screen.getByRole("button", { name: /^search$/i }));
    const result = await screen.findByText("Taco Lindo West");
    await userEvent.click(result);
    await screen.findByDisplayValue("Taco Lindo West");
    expect(screen.getByLabelText(/^website$/i)).toHaveValue("https://taco.example");
    await userEvent.click(screen.getByRole("button", { name: /add place/i }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "Taco Lindo West", city: "Haarlem", country_code: "NL" }));
  });

  it("shows a hint when search fails", async () => {
    const onSearchPlaces = vi.fn().mockRejectedValue(new Error("400"));
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} onSearchPlaces={onSearchPlaces} onPickPlace={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/search places/i), "taco");
    await userEvent.click(screen.getByRole("button", { name: /^search$/i }));
    await screen.findByText(/search failed. try again, or fill the form manually/i);
  });

  it("edit mode pre-fills the existing image and preserves it on save", async () => {
    const onSubmit = vi.fn();
    render(
      <PoiFormModal
        mode="edit"
        initial={{ name: "X", lat: 1, lng: 2, address: null, city: null, country_code: null, category_id: 1, tags: [], notes: null, phone: null, email: null, website: null, image_url: "/images/keep.webp" }}
        categories={cats}
        coords={null}
        onSubmit={onSubmit}
        onClose={() => {}}
        onCheckDuplicate={() => {}}
        duplicateId={null}
      />,
    );
    expect(screen.getByLabelText(/image preview/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /save changes/i }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ image_url: "/images/keep.webp" }));
  });

  it("uploads a chosen file, previews it, and submits its url", async () => {
    const onUploadImage = vi.fn().mockResolvedValue({ url: "/images/up.webp" });
    const onSubmit = vi.fn();
    render(
      <PoiFormModal mode="add" initial={null} categories={cats} coords={{ lng: 4.9, lat: 52.37 }} onSubmit={onSubmit} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} onUploadImage={onUploadImage} />,
    );
    await userEvent.type(screen.getByLabelText(/^name$/i), "Pic Spot");
    await userEvent.upload(screen.getByLabelText(/add photo/i), new File(["x"], "p.png", { type: "image/png" }));
    expect(onUploadImage).toHaveBeenCalled();
    await screen.findByLabelText(/image preview/i);
    await userEvent.click(screen.getByRole("button", { name: /add place/i }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ image_url: "/images/up.webp" }));
  });

  it("removes the image so save sends null", async () => {
    const onSubmit = vi.fn();
    render(
      <PoiFormModal
        mode="edit"
        initial={{ name: "X", lat: 1, lng: 2, address: null, city: null, country_code: null, category_id: 1, tags: [], notes: null, phone: null, email: null, website: null, image_url: "/images/keep.webp" }}
        categories={cats}
        coords={null}
        onSubmit={onSubmit}
        onClose={() => {}}
        onCheckDuplicate={() => {}}
        duplicateId={null}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /remove image/i }));
    expect(screen.queryByLabelText(/image preview/i)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /save changes/i }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ image_url: null }));
  });

  it("shows an inline message when the upload is rejected (e.g. 413)", async () => {
    const onUploadImage = vi.fn().mockRejectedValue(new ApiError(413, "Image too large (max 10 MB)"));
    render(
      <PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} onUploadImage={onUploadImage} />,
    );
    await userEvent.upload(screen.getByLabelText(/add photo/i), new File(["x"], "big.png", { type: "image/png" }));
    await screen.findByText(/image too large/i);
  });

  it("does not render the enrich row in edit mode", () => {
    render(<PoiFormModal mode="edit" initial={{ name: "X", lat: 1, lng: 2, address: null, city: null, country_code: null, category_id: 1, tags: [], notes: null, phone: null, email: null, website: null, image_url: null }} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
    expect(screen.queryByLabelText(/enrich from url/i)).not.toBeInTheDocument();
  });
});

describe("PoiFormModal inputs (Task 4)", () => {
  it("gives the website field a url keyboard", () => {
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
    expect(screen.getByLabelText(/^website$/i)).toHaveAttribute("type", "url");
    expect(screen.getByLabelText(/^website$/i)).toHaveAttribute("inputmode", "url");
  });

  it("stacks the Category/Tags row on mobile", () => {
    const restore = mockMobileMatchMedia();
    try {
      render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
      const categoryLabel = screen.getByText("Category");
      const wrapper = categoryLabel.closest("div")?.parentElement;
      expect(wrapper).toHaveStyle({ flexDirection: "column" });
    } finally {
      restore();
    }
  });

  it("does not stack the Category/Tags row on desktop", () => {
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
    const categoryLabel = screen.getByText("Category");
    const wrapper = categoryLabel.closest("div")?.parentElement;
    expect(wrapper).toHaveStyle({ flexDirection: "row" });
  });
});

// Stubs navigator.geolocation for the "Use my location" tests below. Returns
// a restore function; jsdom has no real geolocation implementation.
function mockGeolocation(impl: {
  getCurrentPosition: (
    ok: (pos: { coords: { latitude: number; longitude: number } }) => void,
    err?: (e: { code: number }) => void,
  ) => void;
}) {
  const original = Object.getOwnPropertyDescriptor(navigator, "geolocation");
  Object.defineProperty(navigator, "geolocation", { value: impl, configurable: true });
  return () => {
    if (original) Object.defineProperty(navigator, "geolocation", original);
    else delete (navigator as unknown as { geolocation?: unknown }).geolocation;
  };
}

describe("PoiFormModal coordinate rounding", () => {
  it("rounds coords seeded from the map to 6 decimal places", () => {
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={{ lng: 4.868600001, lat: 52.357999999 }} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
    expect(screen.getByLabelText(/latitude/i)).toHaveValue("52.358");
    expect(screen.getByLabelText(/longitude/i)).toHaveValue("4.8686");
  });
});

describe("PoiFormModal use my location", () => {
  it("sets rounded coordinates and calls onLocated on success", async () => {
    const onLocated = vi.fn();
    const restore = mockGeolocation({
      getCurrentPosition: (ok) => ok({ coords: { latitude: 52.1234567, longitude: 4.7654321 } }),
    });
    try {
      render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} onLocated={onLocated} />);
      await userEvent.click(screen.getByRole("button", { name: /use my location/i }));
      expect(screen.getByLabelText(/latitude/i)).toHaveValue("52.123457");
      expect(screen.getByLabelText(/longitude/i)).toHaveValue("4.765432");
      expect(onLocated).toHaveBeenCalledWith({ lat: 52.123457, lng: 4.765432 });
    } finally {
      restore();
    }
  });

  it("shows a permission-denied message on error code 1", async () => {
    const restore = mockGeolocation({
      getCurrentPosition: (_ok, err) => err?.({ code: 1 }),
    });
    try {
      render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
      await userEvent.click(screen.getByRole("button", { name: /use my location/i }));
      expect(await screen.findByText(/location permission was denied/i)).toBeInTheDocument();
    } finally {
      restore();
    }
  });
});

describe("PoiFormModal use my location is add-only", () => {
  it("shows Use my location in add mode", () => {
    const restoreGeo = mockGeolocation({ getCurrentPosition: () => {} });
    try {
      render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
      expect(screen.getByRole("button", { name: /use my location/i })).toBeInTheDocument();
    } finally {
      restoreGeo();
    }
  });

  it("hides Use my location in edit mode on desktop", () => {
    const restoreGeo = mockGeolocation({ getCurrentPosition: () => {} });
    try {
      render(<PoiFormModal mode="edit" initial={{ name: "X", lat: 1, lng: 2, address: null, city: null, country_code: null, category_id: 1, tags: [], notes: null, phone: null, email: null, website: null, image_url: null }} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
      expect(screen.queryByRole("button", { name: /use my location/i })).not.toBeInTheDocument();
    } finally {
      restoreGeo();
    }
  });

  it("hides Use my location in edit mode on mobile, but keeps the summary and Edit coordinates disclosure", () => {
    const restore = mockMobileMatchMedia();
    const restoreGeo = mockGeolocation({ getCurrentPosition: () => {} });
    try {
      render(<PoiFormModal mode="edit" initial={{ name: "X", lat: 1, lng: 2, address: null, city: null, country_code: null, category_id: 1, tags: [], notes: null, phone: null, email: null, website: null, image_url: null }} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
      expect(screen.queryByRole("button", { name: /use my location/i })).not.toBeInTheDocument();
      expect(screen.getByText("1.00000, 2.00000")).toBeInTheDocument();
      expect(screen.getByText(/edit coordinates/i)).toBeInTheDocument();
    } finally {
      restore();
      restoreGeo();
    }
  });
});

type GeoSuccessCb = (pos: { coords: { latitude: number; longitude: number } }) => void;

describe("PoiFormModal unmount guard", () => {
  it("does not call onLocated after the form unmounts", async () => {
    const onLocated = vi.fn();
    const captured: { ok: GeoSuccessCb | null } = { ok: null };
    const restore = mockGeolocation({
      getCurrentPosition: (ok) => {
        captured.ok = ok;
      },
    });
    try {
      const { unmount } = render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} onLocated={onLocated} />);
      await userEvent.click(screen.getByRole("button", { name: /use my location/i }));
      unmount();
      captured.ok?.({ coords: { latitude: 52.1, longitude: 4.7 } });
      expect(onLocated).not.toHaveBeenCalled();
    } finally {
      restore();
    }
  });
});

describe("PoiFormModal coordinate errors and duplicate checks", () => {
  it("runs the duplicate check with the located coordinates after Use my location", async () => {
    const onCheckDuplicate = vi.fn();
    const restore = mockGeolocation({
      getCurrentPosition: (ok) => ok({ coords: { latitude: 52.1234567, longitude: 4.7654321 } }),
    });
    try {
      render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={onCheckDuplicate} duplicateId={null} />);
      await userEvent.type(screen.getByLabelText(/^name$/i), "Located Spot");
      await userEvent.click(screen.getByRole("button", { name: /use my location/i }));
      expect(onCheckDuplicate).toHaveBeenCalledWith({ name: "Located Spot", lat: 52.123457, lng: 4.765432 });
    } finally {
      restore();
    }
  });
});

describe("PoiFormModal mobile location section", () => {
  it("shows a summary, orders Use my location before Pick on map, and hides coords behind a details toggle", () => {
    const restore = mockMobileMatchMedia();
    const restoreGeo = mockGeolocation({ getCurrentPosition: () => {} });
    try {
      render(<PoiFormModal mode="add" initial={null} categories={cats} coords={{ lng: 4.9041, lat: 52.3676 }} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} getMapCenter={() => null} />);
      expect(screen.getByText("52.36760, 4.90410")).toBeInTheDocument();
      const useLocation = screen.getByRole("button", { name: /use my location/i });
      const pickOnMap = screen.getByRole("button", { name: /pick on map/i });
      const positionOf = (el: Element) => Array.from(document.querySelectorAll("button")).indexOf(el as HTMLButtonElement);
      expect(positionOf(useLocation)).toBeLessThan(positionOf(pickOnMap));
      const latInput = screen.getByLabelText(/latitude/i);
      expect(latInput.closest("details")).not.toBeNull();
    } finally {
      restore();
      restoreGeo();
    }
  });

  it("shows 'No location yet' when coordinates are unset", () => {
    const restore = mockMobileMatchMedia();
    try {
      render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
      expect(screen.getByText(/no location yet/i)).toBeInTheDocument();
    } finally {
      restore();
    }
  });
});

const editInitial = { name: "X", lat: 1, lng: 2, address: null, city: null, country_code: null, category_id: 1, tags: [], notes: null, phone: null, email: null, website: null, image_url: null };

describe("PoiFormModal docked desktop form (Task 2)", () => {
  it("renders the desktop add form docked to the sidebar column with no backdrop", () => {
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
    const dialog = screen.getByRole("dialog");
    const ancestor = dialog.parentElement as HTMLElement;
    expect(ancestor.style.left).toBe("0px");
    expect(ancestor.style.width).toBe("480px");
    expect(ancestor.style.background).toBe("");
    expect(ancestor.style.backdropFilter).toBe("");
  });

  it("keeps the desktop edit form non-modal and outside-click does not close it", async () => {
    const onClose = vi.fn();
    render(<PoiFormModal mode="edit" initial={editInitial} categories={cats} coords={null} onSubmit={() => {}} onClose={onClose} onCheckDuplicate={() => {}} duplicateId={null} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).not.toHaveAttribute("aria-modal", "true");
    // Click the fixed positioning wrapper outside the dialog panel itself.
    await userEvent.click(dialog.parentElement as HTMLElement);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("is still a true modal on mobile edit", () => {
    const restore = mockMobileMatchMedia();
    try {
      render(<PoiFormModal mode="edit" initial={editInitial} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
      expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");
    } finally {
      restore();
    }
  });

  it("clicking the backdrop closes the mobile edit modal", async () => {
    const restore = mockMobileMatchMedia();
    const onClose = vi.fn();
    try {
      render(<PoiFormModal mode="edit" initial={editInitial} categories={cats} coords={null} onSubmit={() => {}} onClose={onClose} onCheckDuplicate={() => {}} duplicateId={null} />);
      const dialog = screen.getByRole("dialog");
      await userEvent.click(dialog.parentElement as HTMLElement);
      expect(onClose).toHaveBeenCalled();
    } finally {
      restore();
    }
  });

  it("calls onCoordsChange with the initial valid coords, then null after an invalid latitude", async () => {
    const onCoordsChange = vi.fn();
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={{ lng: 4.9, lat: 52.37 }} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} onCoordsChange={onCoordsChange} />);
    expect(onCoordsChange).toHaveBeenCalledWith({ lat: 52.37, lng: 4.9 });
    onCoordsChange.mockClear();
    fireEvent.change(screen.getByLabelText(/latitude/i), { target: { value: "abc" } });
    expect(onCoordsChange).toHaveBeenCalledWith(null);
  });

  // Regression: AppShell (Task 3) passes an inline `onCoordsChange` arrow
  // that calls setState with a brand-new object every time. If the effect
  // that calls onCoordsChange depended on the callback's identity (instead
  // of only [lat, lng]), that state update would trigger a parent re-render
  // that hands the form a new callback identity, re-firing the effect, and
  // so on forever ("Maximum update depth exceeded"). This wrapper mimics
  // that shape and asserts the loop doesn't happen.
  it("does not loop when onCoordsChange is a fresh function identity that triggers a parent re-render", () => {
    const received: Array<{ lat: number; lng: number } | null> = [];
    function Wrapper() {
      const [, setPin] = useState<{ lat: number; lng: number } | null>(null);
      return (
        <PoiFormModal
          mode="add"
          initial={null}
          categories={cats}
          coords={{ lng: 4.9, lat: 52.37 }}
          onSubmit={() => {}}
          onClose={() => {}}
          onCheckDuplicate={() => {}}
          duplicateId={null}
          onCoordsChange={(c) => {
            received.push(c);
            setPin(c ? { ...c } : null);
          }}
        />
      );
    }
    expect(() => render(<Wrapper />)).not.toThrow();
    // One call from the initial mount; no runaway re-render loop behind it.
    expect(received.length).toBe(1);
    expect(received[0]).toEqual({ lat: 52.37, lng: 4.9 });
  });

  it("updates the latitude field (rounded) when a new coords prop arrives in desktop edit mode", () => {
    const { rerender } = render(<PoiFormModal mode="edit" initial={editInitial} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
    expect(screen.getByLabelText(/latitude/i)).toHaveValue("1");
    rerender(<PoiFormModal mode="edit" initial={editInitial} categories={cats} coords={{ lng: 4.9041234, lat: 52.3676543 }} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
    expect(screen.getByLabelText(/latitude/i)).toHaveValue("52.367654");
  });

  it("registers a left map inset equal to the sidebar width when coversMap is set", () => {
    const out: { get?: () => Insets } = {};
    function Probe() { out.get = useMapInsetsReader(); return null; }
    render(
      <MapInsetsProvider>
        <Probe />
        <PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} coversMap />
      </MapInsetsProvider>,
    );
    expect(out.get!().left).toBe(480);
  });

  it("registers no map inset when coversMap is not set", () => {
    const out: { get?: () => Insets } = {};
    function Probe() { out.get = useMapInsetsReader(); return null; }
    render(
      <MapInsetsProvider>
        <Probe />
        <PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />
      </MapInsetsProvider>,
    );
    expect(out.get!().left).toBe(0);
  });

  it("leaves the map hint out on desktop without a map to pick on", () => {
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} />);
    expect(screen.queryByText(/click the map or drag the pin/i)).not.toBeInTheDocument();
  });

  it("shows the drag-the-pin hint on desktop instead of the old click-anywhere hint", () => {
    render(<PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} getMapCenter={() => null} />);
    expect(screen.getByText(/click the map or drag the pin to set the location/i)).toBeInTheDocument();
    expect(screen.queryByText(/click anywhere on the map/i)).not.toBeInTheDocument();
  });
});

describe("PoiFormModal correctness (Task 20)", () => {
  const props = { categories: cats, onSubmit: () => {}, onClose: () => {}, onCheckDuplicate: () => {}, duplicateId: null };

  it("escape in open tag suggestions does not close form", async () => {
    const onClose = vi.fn();
    render(<PoiFormModal mode="add" initial={null} coords={{ lng: 4.9, lat: 52.37 }} {...props} onClose={onClose} tagSuggestions={[{ tag: "cafe", count: 3 }]} />);
    await userEvent.click(screen.getByLabelText(/^tags$/i));
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    // A second Escape (list closed) now closes the pristine form.
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes a pristine form without asking", async () => {
    const onClose = vi.fn();
    render(<PoiFormModal mode="add" initial={null} coords={null} {...props} onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: /^close$/i }));
    expect(screen.queryByRole("group", { name: "Discard changes?" })).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("invalid phone warning persists", async () => {
    render(<PoiFormModal mode="add" initial={null} coords={null} {...props} />);
    await userEvent.type(screen.getByPlaceholderText("20 308 0090"), "12");
    expect(screen.getByText(/not a valid number yet/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText("20 308 0090")).toHaveValue("12");
  });

  it("enter submits current phone value", async () => {
    const onSubmit = vi.fn();
    render(<PoiFormModal mode="add" initial={null} coords={{ lng: 4.9, lat: 52.37 }} {...props} onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText(/^name$/i), "Phone Spot");
    await userEvent.type(screen.getByPlaceholderText("20 308 0090"), "203080090{Enter}");
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ phone: "+31203080090" }));
  });

  it("applying draft without image keeps uploaded photo", async () => {
    const onUploadImage = vi.fn().mockResolvedValue({ url: "/images/up.webp" });
    const onEnrich = vi.fn().mockResolvedValue({ ...draft, image_url: null });
    const onSubmit = vi.fn();
    render(<PoiFormModal mode="add" initial={null} coords={null} {...props} onSubmit={onSubmit} onUploadImage={onUploadImage} onEnrich={onEnrich} />);
    await userEvent.upload(screen.getByLabelText(/add photo/i), new File(["x"], "p.png", { type: "image/png" }));
    await screen.findByLabelText(/image preview/i);
    await userEvent.type(screen.getByLabelText(/enrich from url/i), "https://e.example");
    await userEvent.click(screen.getByRole("button", { name: /^enrich$/i }));
    await screen.findByDisplayValue("Enriched Spot");
    await userEvent.click(screen.getByRole("button", { name: /add place/i }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ image_url: "/images/up.webp" }));
  });

  it("source_url sent on create", async () => {
    const onEnrich = vi.fn().mockResolvedValue(draft);
    const onSubmit = vi.fn();
    render(<PoiFormModal mode="add" initial={null} coords={null} {...props} onSubmit={onSubmit} onEnrich={onEnrich} />);
    await userEvent.type(screen.getByLabelText(/enrich from url/i), "https://e.example");
    await userEvent.click(screen.getByRole("button", { name: /^enrich$/i }));
    await screen.findByDisplayValue("Enriched Spot");
    await userEvent.click(screen.getByRole("button", { name: /add place/i }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ source_url: "https://e.example" }));
  });

  it("submit disabled during upload", async () => {
    let resolveUpload: (v: { url: string }) => void = () => {};
    const onUploadImage = vi.fn().mockReturnValue(new Promise<{ url: string }>((r) => { resolveUpload = r; }));
    render(<PoiFormModal mode="add" initial={null} coords={{ lng: 4.9, lat: 52.37 }} {...props} onUploadImage={onUploadImage} />);
    await userEvent.upload(screen.getByLabelText(/add photo/i), new File(["x"], "p.png", { type: "image/png" }));
    expect(screen.getByRole("button", { name: /add place/i })).toBeDisabled();
    resolveUpload({ url: "/images/up.webp" });
    await screen.findByLabelText(/image preview/i);
    await waitFor(() => expect(screen.getByRole("button", { name: /add place/i })).toBeEnabled());
  });

  it("duplicate check parses comma decimals", async () => {
    const onCheckDuplicate = vi.fn();
    render(<PoiFormModal mode="add" initial={null} coords={null} {...props} onCheckDuplicate={onCheckDuplicate} />);
    await userEvent.type(screen.getByLabelText(/latitude/i), "52,37");
    await userEvent.type(screen.getByLabelText(/longitude/i), "4,9");
    await userEvent.type(screen.getByLabelText(/^name$/i), "Comma");
    await userEvent.tab();
    expect(onCheckDuplicate).toHaveBeenLastCalledWith(expect.objectContaining({ name: "Comma", lat: 52.37, lng: 4.9 }));
  });
});

describe("PoiFormModal in the shared shell", () => {
  const form = (props: Partial<Parameters<typeof PoiFormModal>[0]> = {}) => (
    <PoiFormModal mode="add" initial={null} categories={cats} coords={null} onSubmit={() => {}} onClose={() => {}} onCheckDuplicate={() => {}} duplicateId={null} getMapCenter={() => ({ lng: 4.9, lat: 52.37 })} {...props} />
  );
  const backdrop = () => screen.getByRole("dialog").parentElement as HTMLElement;
  const crosshair = () => backdrop().querySelector(':scope > [aria-hidden="true"]');
  let width: ReturnType<typeof stubPhoneWidth> | undefined;
  beforeEach(() => { width = stubPhoneWidth(true); });
  afterEach(() => { width?.restore(); vi.restoreAllMocks(); });

  it("renders outside the route sheet it can be opened from", () => {
    const { container } = render(<div style={{ transform: "translateY(400px)" }}>{form()}</div>);
    expect(container.contains(screen.getByRole("dialog"))).toBe(false);
  });

  it("leaves the map in use while adding on a phone, also while picking", () => {
    const onClose = vi.fn();
    render(form({ onClose }));
    const isOpenToTheMap = () => {
      expect(backdrop().style.background).toBe("");
      expect(backdrop().style.pointerEvents).toBe("none");
      fireEvent.click(backdrop());
      expect(onClose).not.toHaveBeenCalled();
    };
    isOpenToTheMap();
    expect(crosshair()).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /pick on map/i }));
    isOpenToTheMap();
    expect(crosshair()).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(crosshair()).toBeNull();
  });

  it("covers the page while editing on a phone", () => {
    render(form({ mode: "edit", initial: editInitial }));
    expect(backdrop()).toHaveStyle({ background: theme.scrim, zIndex: "2000" });
  });

  describe("with something typed", () => {
    const question = () => screen.queryByRole("group", { name: "Discard changes?" });
    const nameField = () => screen.getByLabelText(/^name$/i);
    const pressBack = () => act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    const tick = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, 20); }));
    const ways: [string, () => void | Promise<void>][] = [
      ["Escape", () => userEvent.keyboard("{Escape}")],
      ["Back", pressBack],
      ["a click outside", () => { fireEvent.click(backdrop()); }],
      ["the close button", () => userEvent.click(screen.getByRole("button", { name: "Close" }))],
      ["Cancel", () => userEvent.click(screen.getByRole("button", { name: "Cancel" }))],
    ];
    async function openTyped(props: Parameters<typeof form>[0] = {}) {
      // Let the history echo of the test before this one pass.
      await tick();
      const onClose = vi.fn();
      render(form({ mode: "edit", initial: editInitial, onClose, ...props }));
      fireEvent.change(nameField(), { target: { value: "Typed" } });
      nameField().focus();
      return onClose;
    }

    it.each(ways)("asks once on %s, and closes only after Discard", async (_way, close) => {
      const browserConfirm = vi.spyOn(window, "confirm").mockReturnValue(true);
      const onClose = await openTyped();
      await close();
      expect(question()).toBeInTheDocument();
      expect(within(question()!).getByRole("button", { name: "Cancel" })).toHaveFocus();
      expect(onClose).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole("button", { name: "Discard" }));
      expect(onClose).toHaveBeenCalledOnce();
      expect(browserConfirm).not.toHaveBeenCalled();
    });

    it.each(ways)("keeps the text when %s is called off, and asks again the next time", async (_way, close) => {
      const onClose = await openTyped();
      for (let i = 0; i < 2; i++) {
        await close();
        await tick();
        await userEvent.click(within(question()!).getByRole("button", { name: "Cancel" }));
        expect(question()).not.toBeInTheDocument();
        expect(nameField()).toHaveValue("Typed");
        expect(document.body).not.toHaveFocus();
      }
      expect(onClose).not.toHaveBeenCalled();
    });

    it("puts the history entry back after Back, so the next Back asks too", async () => {
      await openTyped();
      const push = vi.spyOn(window.history, "pushState");
      pressBack();
      await tick();
      expect(push).toHaveBeenCalledOnce();
    });

    it("closes only the question on Escape, and returns to the field", async () => {
      const onClose = await openTyped();
      await userEvent.keyboard("{Escape}{Escape}");
      expect(question()).not.toBeInTheDocument();
      expect(nameField()).toHaveFocus();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("goes back to the question when closing again from elsewhere", async () => {
      const onClose = await openTyped();
      await userEvent.keyboard("{Escape}");
      nameField().focus();
      await userEvent.keyboard("{Escape}");
      expect(within(question()!).getByRole("button", { name: "Cancel" })).toHaveFocus();
      pressBack();
      fireEvent.click(backdrop());
      expect(screen.getAllByRole("group", { name: "Discard changes?" })).toHaveLength(1);
      expect(onClose).not.toHaveBeenCalled();
    });

    it("does not save on Enter in a field while the question is open", async () => {
      const onSubmit = vi.fn();
      await openTyped({ onSubmit });
      await userEvent.keyboard("{Escape}");
      await userEvent.type(nameField(), "{Enter}");
      expect(onSubmit).not.toHaveBeenCalled();
      expect(question()).toBeInTheDocument();
    });

    it("asks while a location is being picked, and goes back to picking", async () => {
      const onClose = await openTyped({ mode: "add", initial: null });
      await userEvent.click(screen.getByRole("button", { name: /pick on map/i }));
      await userEvent.keyboard("{Escape}");
      expect(question()).toBeInTheDocument();
      await userEvent.keyboard("{Escape}");
      expect(screen.getByRole("button", { name: "Use this location" })).toHaveFocus();
      expect(crosshair()).not.toBeNull();
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  it("keeps the text when the phone is turned into desktop width", () => {
    render(form());
    fireEvent.change(screen.getByLabelText(/^name$/i), { target: { value: "Typed" } });
    width!.setPhone(false);
    expect(backdrop()).toHaveStyle({ width: "480px", zIndex: "1500" });
    expect(screen.getByLabelText(/^name$/i)).toHaveValue("Typed");
  });

  it("moves the focus to the first wrong field", () => {
    render(form());
    fireEvent.click(screen.getByRole("button", { name: /add place/i }));
    expect(screen.getByLabelText(/^name$/i)).toHaveFocus();
  });
});
