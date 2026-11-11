import { ApplicationError } from "@/lib/api/application-error";

const EARTH_RADIUS_KILOMETRES = 6371;

function validateLatitude(latitude: number) {
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw new ApplicationError("Latitude must be between -90 and 90", "VALIDATION_ERROR", 400);
  }
}

function validateLongitude(longitude: number) {
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new ApplicationError("Longitude must be between -180 and 180", "VALIDATION_ERROR", 400);
  }
}

export function haversineDistanceKm(
  firstLatitude: number,
  firstLongitude: number,
  secondLatitude: number,
  secondLongitude: number,
) {
  validateLatitude(firstLatitude);
  validateLongitude(firstLongitude);
  validateLatitude(secondLatitude);
  validateLongitude(secondLongitude);

  const toRadians = (degrees: number) => degrees * (Math.PI / 180);
  const latitudeDifference = toRadians(secondLatitude - firstLatitude);
  const longitudeDifference = toRadians(secondLongitude - firstLongitude);
  const firstLatitudeRadians = toRadians(firstLatitude);
  const secondLatitudeRadians = toRadians(secondLatitude);
  const haversine = Math.sin(latitudeDifference / 2) ** 2
    + Math.cos(firstLatitudeRadians) * Math.cos(secondLatitudeRadians)
    * Math.sin(longitudeDifference / 2) ** 2;

  return EARTH_RADIUS_KILOMETRES * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}
