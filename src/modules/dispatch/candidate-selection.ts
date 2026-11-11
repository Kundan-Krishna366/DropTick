import { haversineDistanceKm } from "./geo";

export type DispatchCandidate = {
  id: string;
  latitude: number;
  longitude: number;
};

export type RankedCandidate = DispatchCandidate & { distanceKm: number };

export function rankCandidates(
  candidates: DispatchCandidate[],
  pickupLatitude: number,
  pickupLongitude: number,
) {
  return candidates
    .map((candidate) => ({
      ...candidate,
      distanceKm: haversineDistanceKm(candidate.latitude, candidate.longitude, pickupLatitude, pickupLongitude),
    }))
    .sort((first, second) => first.distanceKm - second.distanceKm || first.id.localeCompare(second.id));
}
