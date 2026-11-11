import { describe, expect, it } from "vitest";
import { haversineDistanceKm } from "./geo";
import { rankCandidates } from "./candidate-selection";

describe("dispatch geography", () => {
  it("returns zero for identical coordinates", () => {
    expect(haversineDistanceKm(12.9716, 77.5946, 12.9716, 77.5946)).toBe(0);
  });

  it("calculates a known distance", () => {
    expect(haversineDistanceKm(0, 0, 0, 1)).toBeCloseTo(111.19, 1);
  });

  it("handles different hemispheres", () => {
    expect(haversineDistanceKm(10, -20, -10, 20)).toBeGreaterThan(4000);
  });

  it("rejects invalid coordinates", () => {
    expect(() => haversineDistanceKm(91, 0, 0, 0)).toThrow();
    expect(() => haversineDistanceKm(0, 181, 0, 0)).toThrow();
  });

  it("ranks by distance and breaks ties by agent ID", () => {
    const candidates = rankCandidates([
      { id: "b-agent", latitude: 0, longitude: 1 },
      { id: "a-agent", latitude: 0, longitude: -1 },
      { id: "nearest", latitude: 0, longitude: 0.1 },
    ], 0, 0);

    expect(candidates.map((candidate) => candidate.id)).toEqual(["nearest", "a-agent", "b-agent"]);
  });
});
