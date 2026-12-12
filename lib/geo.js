// Listing locations for MongoDB's 2dsphere index, and the distance the
// in-memory store works out in its place.

// The radius MongoDB uses for spherical distances, so both stores agree.
const EARTH_RADIUS_METERS = 6378100;

// A GeoJSON point (longitude first), or null unless both are numbers.
function toPoint(latitude, longitude) {
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return null;
  return { type: 'Point', coordinates: [longitude, latitude] };
}

// A listing with its `location` point added, when it has both coordinates.
// `latitude` and `longitude` stay as they are: the front end reads those.
function withLocation(listing) {
  const location = toPoint(listing.latitude, listing.longitude);
  return location ? { ...listing, location } : listing;
}

// Great-circle (haversine) distance between two [longitude, latitude] pairs, in meters.
function distanceMeters([lng1, lat1], [lng2, lat2]) {
  const rad = degrees => degrees * Math.PI / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(a)));
}

module.exports = { toPoint, withLocation, distanceMeters };
