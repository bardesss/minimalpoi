import { describe, expect, it } from "vitest";
import {
  Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Sun,
} from "lucide-react";
import { formatTemps, weatherLook } from "./weatherCode";

describe("weatherLook", () => {
  it("maps every WMO group to its icon and label", () => {
    const cases: [number, unknown, string][] = [
      [0, Sun, "Clear"],
      [1, CloudSun, "Partly cloudy"],
      [2, CloudSun, "Partly cloudy"],
      [3, Cloud, "Overcast"],
      [45, CloudFog, "Fog"],
      [48, CloudFog, "Fog"],
      [51, CloudDrizzle, "Drizzle"],
      [55, CloudDrizzle, "Drizzle"],
      [57, CloudDrizzle, "Drizzle"],
      [61, CloudRain, "Rain"],
      [65, CloudRain, "Rain"],
      [67, CloudRain, "Rain"],
      [71, CloudSnow, "Snow"],
      [75, CloudSnow, "Snow"],
      [77, CloudSnow, "Snow"],
      [80, CloudRain, "Showers"],
      [82, CloudRain, "Showers"],
      [85, CloudSnow, "Snow showers"],
      [86, CloudSnow, "Snow showers"],
      [95, CloudLightning, "Thunderstorm"],
      [99, CloudLightning, "Thunderstorm"],
    ];
    for (const [code, icon, label] of cases) {
      expect(weatherLook(code), `code ${code}`).toEqual({ icon, label });
    }
  });

  it("falls back to a neutral cloud for a code it does not know", () => {
    // 4 sits in a gap between the mapped groups; 200 is past them all.
    for (const code of [4, 30, 44, 68, 79, 90, 200, -1]) {
      expect(weatherLook(code), `code ${code}`).toEqual({ icon: Cloud, label: "Unknown" });
    }
  });

  it("falls back rather than throwing on a non-finite code", () => {
    expect(weatherLook(NaN).label).toBe("Unknown");
    expect(weatherLook(Infinity).label).toBe("Unknown");
  });
});

describe("formatTemps", () => {
  it("renders both temperatures, rounded", () => {
    expect(formatTemps(23.6, 12.5)).toBe("24° / 13°");
  });

  it("renders one side when the other is missing", () => {
    expect(formatTemps(19.4, null)).toBe("19°");
    expect(formatTemps(null, 11.2)).toBe("11°");
  });

  it("renders nothing when both are missing, so no stray slash shows", () => {
    expect(formatTemps(null, null)).toBe("");
  });

  it("keeps a negative temperature's sign", () => {
    expect(formatTemps(-1.4, -7.8)).toBe("-1° / -8°");
  });
});
