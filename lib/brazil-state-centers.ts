export type BrazilPoint = {
  lat: number;
  lng: number;
};

export const BRAZIL_STATE_CENTERS: Record<string, BrazilPoint> = {
  AC: { lat: -9.97, lng: -67.81 },
  AL: { lat: -9.66, lng: -35.73 },
  AP: { lat: 0.03, lng: -51.05 },
  AM: { lat: -3.1, lng: -60.02 },
  BA: { lat: -12.97, lng: -38.5 },
  CE: { lat: -3.73, lng: -38.52 },
  DF: { lat: -15.78, lng: -47.93 },
  ES: { lat: -20.31, lng: -40.33 },
  GO: { lat: -16.68, lng: -49.25 },
  MA: { lat: -2.53, lng: -44.3 },
  MT: { lat: -15.6, lng: -56.1 },
  MS: { lat: -20.45, lng: -54.61 },
  MG: { lat: -19.92, lng: -43.94 },
  PA: { lat: -1.45, lng: -48.5 },
  PB: { lat: -7.12, lng: -34.86 },
  PR: { lat: -25.43, lng: -49.27 },
  PE: { lat: -8.05, lng: -34.9 },
  PI: { lat: -5.09, lng: -42.8 },
  RJ: { lat: -22.91, lng: -43.17 },
  RN: { lat: -5.79, lng: -35.21 },
  RS: { lat: -30.03, lng: -51.23 },
  RO: { lat: -8.76, lng: -63.9 },
  RR: { lat: 2.82, lng: -60.67 },
  SC: { lat: -27.59, lng: -48.55 },
  SP: { lat: -23.55, lng: -46.63 },
  SE: { lat: -10.91, lng: -37.07 },
  TO: { lat: -10.18, lng: -48.33 }
};

const BRAZIL_LAT_MIN = -33.8;
const BRAZIL_LAT_MAX = 5.3;
const BRAZIL_LNG_MIN = -73.99;
const BRAZIL_LNG_MAX = -34.79;

export function projectBrazilPoint(point: BrazilPoint) {
  const x =
    ((point.lng - BRAZIL_LNG_MIN) / (BRAZIL_LNG_MAX - BRAZIL_LNG_MIN)) * 100;
  const y =
    (1 - (point.lat - BRAZIL_LAT_MIN) / (BRAZIL_LAT_MAX - BRAZIL_LAT_MIN)) * 100;

  return {
    x: Math.max(0, Math.min(100, Number(x.toFixed(2)))),
    y: Math.max(0, Math.min(100, Number(y.toFixed(2))))
  };
}

export function haversineDistanceKm(origin: BrazilPoint, destination: BrazilPoint) {
  const earthRadiusKm = 6371;
  const deltaLat = toRadians(destination.lat - origin.lat);
  const deltaLng = toRadians(destination.lng - origin.lng);
  const originLat = toRadians(origin.lat);
  const destinationLat = toRadians(destination.lat);

  const a =
    Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
    Math.sin(deltaLng / 2) *
      Math.sin(deltaLng / 2) *
      Math.cos(originLat) *
      Math.cos(destinationLat);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Number((earthRadiusKm * c).toFixed(2));
}

function toRadians(degrees: number) {
  return (degrees * Math.PI) / 180;
}
