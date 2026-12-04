import type L from "leaflet";
export type RoadGeometry = {
  coordinates: L.LatLngTuple[];
  stops: Array<{ name: string; latitude: number; longitude: number }>;
  distanceKm?: number;
  roadMatched: boolean;
  source: string;
};
export function readRoad(value: unknown): RoadGeometry | null {
  const input = value as Partial<RoadGeometry> | null;
  if (!input || !Array.isArray(input.coordinates)) return null;
  const coordinates = input.coordinates.filter(
    (point): point is L.LatLngTuple =>
      Array.isArray(point) &&
      point.length === 2 &&
      point.every(Number.isFinite) &&
      Math.abs(point[0]) <= 90 &&
      Math.abs(point[1]) <= 180,
  );
  if (coordinates.length < 2) return null;
  return {
    coordinates,
    roadMatched: input.roadMatched === true,
    source: typeof input.source === "string" ? input.source : "Route guide",
    distanceKm: Number.isFinite(input.distanceKm)
      ? input.distanceKm
      : undefined,
    stops: Array.isArray(input.stops)
      ? input.stops.filter(
          (stop) =>
            stop &&
            typeof stop.name === "string" &&
            Number.isFinite(stop.latitude) &&
            Number.isFinite(stop.longitude),
        )
      : [],
  };
}
export function distance(a: L.LatLngTuple, b: L.LatLngTuple) {
  const radians = Math.PI / 180,
    latitude = ((a[0] + b[0]) / 2) * radians;
  return Math.hypot(
    (b[0] - a[0]) * 111.195,
    (b[1] - a[1]) * 111.195 * Math.cos(latitude),
  );
}
export function buildPath(points: L.LatLngTuple[]) {
  const distances = [0];
  for (let i = 1; i < points.length; i++)
    distances.push(distances[i - 1] + distance(points[i - 1], points[i]));
  return { points, distances };
}
export type MotionPath = ReturnType<typeof buildPath>;
export function project(path: MotionPath, point: L.LatLngTuple) {
  let best = Infinity,
    along = 0;
  const scale = Math.cos((point[0] * Math.PI) / 180);
  for (let i = 1; i < path.points.length; i++) {
    const a = path.points[i - 1],
      b = path.points[i];
    const x = (b[1] - a[1]) * scale,
      y = b[0] - a[0],
      denominator = x * x + y * y;
    const ratio = denominator
      ? Math.max(
          0,
          Math.min(
            1,
            ((point[1] - a[1]) * scale * x + (point[0] - a[0]) * y) /
              denominator,
          ),
        )
      : 0;
    const candidate: L.LatLngTuple = [
      a[0] + (b[0] - a[0]) * ratio,
      a[1] + (b[1] - a[1]) * ratio,
    ];
    const error = distance(point, candidate);
    if (error < best) {
      best = error;
      along =
        path.distances[i - 1] +
        (path.distances[i] - path.distances[i - 1]) * ratio;
    }
  }
  return { distance: along, error: best };
}
export function at(path: MotionPath, target: number): L.LatLngTuple {
  let low = 1,
    high = path.points.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (path.distances[middle] < target) low = middle + 1;
    else high = middle;
  }
  const a = path.points[low - 1],
    b = path.points[low];
  const length = path.distances[low] - path.distances[low - 1];
  const ratio = length
    ? Math.max(0, Math.min(1, (target - path.distances[low - 1]) / length))
    : 0;
  return [a[0] + (b[0] - a[0]) * ratio, a[1] + (b[1] - a[1]) * ratio];
}
