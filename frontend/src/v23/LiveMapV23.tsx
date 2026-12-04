import { deviceLocation } from "../mobile/location";
import { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { api } from "../api";
import type { Location } from "../types";
import { at, buildPath, distance, project, readRoad } from "./mapMotion";
import type { MotionPath, RoadGeometry } from "./mapMotion";

function busIcon(location: Location, selected: boolean) {
  const content = document.createElement("div");
  content.className = `bus-map-pin${selected ? " selected" : ""}${location.stale ? " stale" : ""}`;
  const glyph = document.createElement("span");
  glyph.className = "bus-map-glyph";
  glyph.innerHTML =
    '<span class="bus-ground-shadow"></span><span class="bus-model-heading"><span class="bus-model-vehicle"><span class="bus-face bus-roof"><i class="bus-windshield"></i><i class="bus-roof-hatch"></i><b>BD</b></span><span class="bus-face bus-side-left"></span><span class="bus-face bus-side-right"></span><span class="bus-face bus-front"></span><span class="bus-face bus-rear"></span><i class="bus-wheel wheel-lf"></i><i class="bus-wheel wheel-rf"></i><i class="bus-wheel wheel-lr"></i><i class="bus-wheel wheel-rr"></i></span></span>';
  const heading = glyph.querySelector<HTMLElement>(".bus-model-heading");
  if (heading)
    heading.style.transform = `rotate(${Number.isFinite(location.heading) ? location.heading : 0}deg)`;
  const label = document.createElement("span");
  label.className = "bus-map-label";
  label.textContent = (location.registrationNumber || "Bus").slice(-4);
  content.append(glyph, label);
  return L.divIcon({
    html: content,
    className: "tracking-bus-marker",
    iconSize: [68, 84],
    iconAnchor: [34, 36],
    popupAnchor: [0, -38],
  });
}

type Motion = {
  marker: L.Marker;
  from: L.LatLngTuple;
  to: L.LatLngTuple;
  started: number;
  duration: number;
  recordedAt: string;
  path?: MotionPath;
  fromDistance?: number;
  toDistance?: number;
  heading: number;
};

function validLocations(input: unknown): Location[] {
  if (!Array.isArray(input))
    throw new Error(
      "GPS updates are temporarily unavailable. Your last positions are still shown.",
    );
  return input
    .filter(
      (value): value is Location =>
        !!value &&
        typeof value === "object" &&
        typeof value.busId === "string" &&
        value.busId.length > 0 &&
        Number.isFinite(value.latitude) &&
        Math.abs(value.latitude) <= 90 &&
        Number.isFinite(value.longitude) &&
        Math.abs(value.longitude) <= 180,
    )
    .map((value) => ({
      ...value,
      heading: Number.isFinite(value.heading)
        ? ((value.heading % 360) + 360) % 360
        : 0,
      tripId: typeof value.tripId === "string" ? value.tripId : "",
      speedKph: Number.isFinite(value.speedKph) ? value.speedKph : 0,
      routeProgress: Number.isFinite(value.routeProgress)
        ? Math.max(0, Math.min(1, value.routeProgress!))
        : 0,
      anomalyScore: Number.isFinite(value.anomalyScore)
        ? value.anomalyScore
        : 0,
      registrationNumber:
        typeof value.registrationNumber === "string"
          ? value.registrationNumber
          : "BusBD bus",
      origin: typeof value.origin === "string" ? value.origin : "Route",
      destination:
        typeof value.destination === "string"
          ? value.destination
          : "Destination",
      nextStop:
        typeof value.nextStop === "string" ? value.nextStop : "Not reported",
      recordedAt: typeof value.recordedAt === "string" ? value.recordedAt : "",
    }));
}

export default function LiveMapV23({
  message,
}: {
  message: (text: string, error?: boolean) => void;
}) {
  const host = useRef<HTMLDivElement | null>(null);
  const map = useRef<L.Map | null>(null);
  const tiles = useRef<L.TileLayer | null>(null);
  const markers = useRef(new Map<string, L.Marker>());
  const motions = useRef(new Map<string, Motion>());
  const animation = useRef<number | null>(null);
  const routeLayers = useRef<L.LayerGroup | null>(null);
  const roadPath = useRef<{ tripId: string; path: MotionPath } | null>(null);
  const userMarker = useRef<L.CircleMarker | null>(null),
    accuracyCircle = useRef<L.Circle | null>(null);
  const locationWatch = useRef<number | null>(null);
  const followState = useRef(true),
    selectedState = useRef("");
  const alive = useRef(false),
    inFlight = useRef(false),
    report = useRef(message),
    focused = useRef("");
  report.current = message;
  const [locations, setLocations] = useState<Location[]>([]);
  const [selectedBus, setSelectedBus] = useState("");
  const [loading, setLoading] = useState(true);
  const [gpsError, setGpsError] = useState("");
  const [tileError, setTileError] = useState(false);
  const [follow, setFollow] = useState(true);
  const [road, setRoad] = useState<RoadGeometry | null>(null);
  const [roadStatus, setRoadStatus] = useState("");
  const [routeVersion, setRouteVersion] = useState(0);
  const [userPosition, setUserPosition] = useState<{
    latitude: number;
    longitude: number;
    accuracy: number;
  } | null>(null);
  const [locating, setLocating] = useState(false),
    [locationError, setLocationError] = useState("");
  followState.current = follow;
  selectedState.current = selectedBus;

  const animate = useCallback(() => {
    if (animation.current !== null) return;
    let lastPan = 0;
    const tick = (now: number) => {
      let moving = false;
      for (const [id, motion] of motions.current) {
        const ratio =
          motion.duration <= 0
            ? 1
            : Math.min(1, (now - motion.started) / motion.duration);
        if (ratio < 1) moving = true;
        const point =
          motion.path &&
          motion.fromDistance !== undefined &&
          motion.toDistance !== undefined
            ? at(
                motion.path,
                motion.fromDistance +
                  (motion.toDistance - motion.fromDistance) * ratio,
              )
            : ([
                motion.from[0] + (motion.to[0] - motion.from[0]) * ratio,
                motion.from[1] + (motion.to[1] - motion.from[1]) * ratio,
              ] as L.LatLngTuple);
        motion.marker.setLatLng(ratio >= 1 ? motion.to : point);
        if (
          followState.current &&
          selectedState.current === id &&
          now - lastPan > 120
        ) {
          map.current?.panTo(point, { animate: false });
          lastPan = now;
        }
      }
      animation.current = moving ? requestAnimationFrame(tick) : null;
    };
    animation.current = requestAnimationFrame(tick);
  }, []);

  useEffect(() => {
    if (!host.current) return;
    const instance = L.map(host.current, { zoomControl: true }).setView(
      [23.75, 90.4],
      7,
    );
    map.current = instance;
    const layer = L.tileLayer(
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19,
        keepBuffer: 3,
      },
    );
    tiles.current = layer;
    layer.on("tileerror", () => setTileError(true));
    layer.on("tileload", () => setTileError(false));
    layer.addTo(instance);
    instance.on("dragstart", () => setFollow(false));
    const resize = () => instance.invalidateSize({ pan: false });
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(host.current);
    window.addEventListener("resize", resize);
    return () => {
      if (animation.current !== null) cancelAnimationFrame(animation.current);
      animation.current = null;
      if (locationWatch.current !== null)
        deviceLocation.clearWatch(locationWatch.current);
      locationWatch.current = null;
      routeLayers.current = null;
      roadPath.current = null;
      userMarker.current = null;
      accuracyCircle.current = null;
      motions.current.clear();
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      layer.off();
      instance.remove();
      map.current = null;
      tiles.current = null;
      markers.current.clear();
      focused.current = "";
    };
  }, []);

  const load = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const result = validLocations(await api.locations());
      if (!alive.current) return;
      setLocations(result);
      setGpsError("");
      report.current("");
      setSelectedBus((current) =>
        result.some((location) => location.busId === current)
          ? current
          : result[0]?.busId || "",
      );
    } catch (error) {
      if (alive.current) {
        setGpsError((error as Error).message);
        report.current((error as Error).message, true);
      }
    } finally {
      inFlight.current = false;
      if (alive.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void load();
    const timer = window.setInterval(load, 5000);
    return () => {
      alive.current = false;
      window.clearInterval(timer);
    };
  }, [load]);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const active = new Set(locations.map((location) => location.busId));
    for (const location of locations) {
      const selected = location.busId === selectedBus;
      let marker = markers.current.get(location.busId);
      if (!marker) {
        marker = L.marker([location.latitude, location.longitude], {
          keyboard: true,
        })
          .on("click", () => {
            setSelectedBus(location.busId);
            setFollow(true);
          })
          .addTo(instance);
        markers.current.set(location.busId, marker);
      }
      const content = document.createElement("div");
      content.textContent = `${location.registrationNumber} · ${Math.round(location.speedKph)} km/h · ${location.stale ? "Stale GPS" : location.simulation ? "Demo GPS" : "Live GPS"}`;
      const previous = motions.current.get(location.busId);
      const point: L.LatLngTuple = [location.latitude, location.longitude];
      if (!previous || previous.recordedAt !== location.recordedAt) {
        const current = marker.getLatLng();
        const from: L.LatLngTuple = [current.lat, current.lng];
        const animateMovement =
          !!previous &&
          !location.stale &&
          !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
          distance(from, point) < 2;
        const motion: Motion = {
          marker,
          from,
          to: point,
          started: performance.now(),
          duration: animateMovement ? 5000 : 0,
          recordedAt: location.recordedAt,
          heading: location.heading,
        };
        const path =
          roadPath.current?.tripId === location.tripId
            ? roadPath.current.path
            : undefined;
        if (path && animateMovement) {
          const start = project(path, from),
            finish = project(path, point);
          if (start.error < 0.3 && finish.error < 0.3) {
            motion.path = path;
            motion.fromDistance = start.distance;
            motion.toDistance = finish.distance;
          }
        }
        motions.current.set(location.busId, motion);
        if (!animateMovement) marker.setLatLng(point);
      }
      marker
        .setIcon(busIcon(location, selected))
        .setZIndexOffset(selected ? 1000 : 0)
        .bindPopup(content);
      marker
        .getElement()
        ?.setAttribute("aria-label", `Bus ${location.registrationNumber}`);
    }
    markers.current.forEach((marker, id) => {
      if (!active.has(id)) {
        marker.remove();
        markers.current.delete(id);
        motions.current.delete(id);
      }
    });
    const selected = locations.find(
      (location) => location.busId === selectedBus,
    );
    if (selected && follow) {
      if (focused.current !== selectedBus)
        instance.setView([selected.latitude, selected.longitude], 14, {
          animate: false,
        });

      focused.current = selectedBus;
    }
    animate();
  }, [locations, selectedBus, follow, animate]);

  const selected = locations.find((location) => location.busId === selectedBus);
  useEffect(() => {
    if (!selected?.tripId || !map.current) {
      setRoad(null);
      setRoadStatus("");
      return;
    }
    let active = true;
    setRoad(null);
    setRoadStatus("Loading road route…");
    routeLayers.current?.remove();
    routeLayers.current = null;
    roadPath.current = null;
    api
      .tripTracking(selected.tripId)
      .then((result) => {
        if (!active || !map.current) return;
        const route = readRoad(result.route);
        if (!route) {
          setRoadStatus(
            "A road route is not configured for this trip. GPS positions are still available.",
          );
          return;
        }
        setRoad(route);
        setRoadStatus("");
        const layers = L.layerGroup().addTo(map.current);
        routeLayers.current = layers;
        L.polyline(route.coordinates, {
          color: "#fff",
          weight: 9,
          opacity: 0.95,
          interactive: false,
        }).addTo(layers);
        L.polyline(route.coordinates, {
          color: "#2673e8",
          weight: 5,
          opacity: 0.95,
          dashArray: route.roadMatched ? undefined : "8 9",
          interactive: false,
          className: "tracking-road-route",
        }).addTo(layers);
        if (route.roadMatched)
          roadPath.current = {
            tripId: selected.tripId,
            path: buildPath(route.coordinates),
          };
        route.stops.forEach((stop, index) => {
          const endpoint = index === 0 || index === route.stops.length - 1;
          const node = document.createElement("span");
          node.textContent = stop.name;
          L.circleMarker([stop.latitude, stop.longitude], {
            radius: endpoint ? 7 : 4,
            color: "#fff",
            weight: 3,
            fillColor: index === route.stops.length - 1 ? "#e45947" : "#2673e8",
            fillOpacity: 1,
          })
            .bindTooltip(node, {
              permanent: endpoint,
              direction: "top",
              offset: [0, -8],
              className: "tracking-stop-label",
            })
            .addTo(layers);
        });
        map.current.fitBounds(route.coordinates, {
          padding: [45, 55],
          animate: false,
        });
        setFollow(false);
      })
      .catch(() => {
        if (active)
          setRoadStatus(
            "The route could not load. GPS positions are still shown; refresh to try again.",
          );
      });
    return () => {
      active = false;
      routeLayers.current?.remove();
      routeLayers.current = null;
      roadPath.current = null;
    };
  }, [selected?.tripId, routeVersion]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !userPosition) return;
    const position: L.LatLngTuple = [
      userPosition.latitude,
      userPosition.longitude,
    ];
    if (!accuracyCircle.current)
      accuracyCircle.current = L.circle(position, {
        radius: userPosition.accuracy,
        color: "#2785f5",
        weight: 1,
        fillColor: "#2785f5",
        fillOpacity: 0.09,
        interactive: false,
      }).addTo(instance);
    accuracyCircle.current.setLatLng(position).setRadius(userPosition.accuracy);
    if (!userMarker.current)
      userMarker.current = L.circleMarker(position, {
        radius: 8,
        color: "#fff",
        weight: 3,
        fillColor: "#2785f5",
        fillOpacity: 1,
        className: "tracking-user-location",
      })
        .bindTooltip("Your location", { direction: "top", offset: [0, -10] })
        .addTo(instance);
    userMarker.current.setLatLng(position);
  }, [userPosition]);

  const locate = () => {
    setLocationError("");
    if (!deviceLocation.available()) {
      setLocationError(
        "Location is not supported by this browser. The bus map still works.",
      );
      return;
    }
    if (locationWatch.current !== null && userPosition) {
      setFollow(false);
      map.current?.setView(
        [userPosition.latitude, userPosition.longitude],
        14,
        { animate: false },
      );
      return;
    }
    setLocating(true);
    let first = true;
    locationWatch.current = deviceLocation.watchPosition(
      (position) => {
        if (!alive.current) return;
        const { latitude, longitude, accuracy } = position.coords;
        if (![latitude, longitude, accuracy].every(Number.isFinite)) return;
        setUserPosition({ latitude, longitude, accuracy });
        setLocating(false);
        setLocationError("");
        if (first) {
          first = false;
          setFollow(false);
          const points: L.LatLngTuple[] = [[latitude, longitude]];
          const bus = markers.current.get(selectedState.current);
          if (bus) points.push([bus.getLatLng().lat, bus.getLatLng().lng]);
          map.current?.fitBounds(points, {
            padding: [65, 65],
            maxZoom: 14,
            animate: false,
          });
        }
      },
      (error) => {
        if (!alive.current) return;
        setLocating(false);
        setLocationError(
          error.code === 1
            ? "Location permission was declined. Enable it in your browser to show your position; the bus map still works."
            : "Your location could not be found. Check device location settings and try again.",
        );
        if (locationWatch.current !== null)
          deviceLocation.clearWatch(locationWatch.current);
        locationWatch.current = null;
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    );
  };
  const hideLocation = () => {
    if (locationWatch.current !== null)
      deviceLocation.clearWatch(locationWatch.current);
    locationWatch.current = null;
    setUserPosition(null);
    setLocating(false);
    setLocationError("");
    userMarker.current?.remove();
    userMarker.current = null;
    accuracyCircle.current?.remove();
    accuracyCircle.current = null;
  };

  useEffect(() => { const pause = () => hideLocation(); const resume = () => { void load(); }; window.addEventListener('busbd:app-paused', pause); window.addEventListener('busbd:app-active', resume); return () => { window.removeEventListener('busbd:app-paused', pause); window.removeEventListener('busbd:app-active', resume); }; }, [load]);

  const center = selected
    ? `${selected.latitude},${selected.longitude}`
    : "23.8103,90.4125";
  const googleTraffic = `https://www.google.com/maps/@?api=1&map_action=map&center=${encodeURIComponent(center)}&zoom=13&basemap=roadmap&layer=traffic`;
  const recenter = () => {
    setFollow(true);
    if (selected)
      map.current?.setView([selected.latitude, selected.longitude], 15, {
        animate: false,
      });
  };
  const showRoute = () => {
    setFollow(false);
    if (road) {
      const points = [...road.coordinates];
      if (userPosition)
        points.push([userPosition.latitude, userPosition.longitude]);
      map.current?.fitBounds(points, { padding: [45, 55], animate: false });
    }
  };
  const showFleet = () => {
    setFollow(false);
    if (locations.length)
      map.current?.fitBounds(
        locations.map(
          (location) =>
            [location.latitude, location.longitude] as L.LatLngTuple,
        ),
        { padding: [55, 55], maxZoom: 12, animate: false },
      );
  };

  return (
    <div className="v23-map-layout">
      <section className="tracking-map-card" aria-label="Live bus map">
        <div className="tracking-map-toolbar">
          <div>
            <span className="live-dot" />
            <strong>Road map</strong>
            <small>OpenStreetMap</small>
          </div>
          <a href={googleTraffic} target="_blank" rel="noopener noreferrer">
            Google traffic ↗
          </a>
        </div>
        <div className="tracking-map-stage">
          <div className="v23-map" ref={host} />
          <div className="tracking-map-controls">
            <button
              onClick={recenter}
              disabled={!selected}
              aria-pressed={follow}
            >
              ⌖ {follow ? "Following bus" : "Follow bus"}
            </button>
            <button onClick={showRoute} disabled={!road}>
              Full route
            </button>
            <button onClick={locate} disabled={locating}>
              {locating ? "Locating…" : "My location"}
            </button>
            <button onClick={showFleet} disabled={!locations.length}>
              Show fleet
            </button>
          </div>
          {tileError && (
            <div role="status" className="tracking-tile-warning">
              Road tiles are slow to load. Bus positions are still updating.{" "}
              <button
                onClick={() => {
                  setTileError(false);
                  tiles.current?.redraw();
                }}
              >
                Retry map
              </button>
            </div>
          )}
        </div>
        <footer className="tracking-map-footer">
          <span>
            <i /> Bus position{" "}
            <span className="tracking-demo-label">
              {selected?.simulation ? "Simulated GPS" : "Driver GPS"}
            </span>
          </span>
          {userPosition && (
            <span className="tracking-user-legend">
              <i /> Your location ±{Math.round(userPosition.accuracy)} m{" "}
              <button onClick={hideLocation}>Hide location</button>
            </span>
          )}
          <small>
            Movement is smoothed between GPS reports. Traffic opens in Google
            Maps.
          </small>
        </footer>
      </section>
      <aside className="v23-card v23-fleet-list">
        <div className="v23-card-title">
          <div>
            <span className="eyebrow">
              <i className="live-dot" /> Five-second updates
            </span>
            <h3>Live fleet</h3>
          </div>
          <button onClick={load}>Refresh</button>
        </div>
        {(locationError || roadStatus) && (
          <p role="status" className="tracking-gps-warning">
            {locationError || roadStatus}
            {roadStatus.startsWith("The route could not load.") && (
              <button
                className="tracking-route-retry"
                onClick={() => setRouteVersion((value) => value + 1)}
              >
                Retry route
              </button>
            )}
          </p>
        )}
        {road && (
          <section className="tracking-route-summary">
            <span className="eyebrow">
              {road.roadMatched ? "Road route" : "Approximate stop guide"}
            </span>
            <strong>
              {selected?.origin} → {selected?.destination}
            </strong>
            <span>
              {road.distanceKm ? `${road.distanceKm} km · ` : ""}
              {road.source}
            </span>
            <small>
              Your location stays on this device. Use My location to show it.
            </small>
          </section>
        )}
        {gpsError && (
          <p role="alert" className="tracking-gps-warning">
            {gpsError}
          </p>
        )}
        {loading && <div className="v23-empty">Loading fleet locations…</div>}
        {!loading && !locations.length && (
          <div className="v23-empty">
            The GPS simulator or driver app has not sent a location yet.
          </div>
        )}
        {locations.map((location) => (
          <button
            key={location.busId}
            className={selectedBus === location.busId ? "active" : ""}
            onClick={() => {
              setSelectedBus(location.busId);
              setFollow(true);
            }}
          >
            <div>
              <strong>{location.registrationNumber}</strong>
              <span>
                {location.origin} → {location.destination}
              </span>
            </div>
            <div>
              <b>{Math.round(location.speedKph)} km/h</b>
              <small>
                {location.stale
                  ? "Signal delayed"
                  : location.simulation
                    ? "Demo GPS"
                    : "Live GPS"}
              </small>
            </div>
          </button>
        ))}
        {selected && (
          <section className="v23-live-detail">
            <div>
              <span>Route progress</span>
              <b>{Math.round((selected.routeProgress || 0) * 100)}%</b>
            </div>
            <progress max="1" value={selected.routeProgress || 0} />
            <div>
              <span>Next stop</span>
              <b>{selected.nextStop}</b>
            </div>
            <div>
              <span>Last update</span>
              <b>
                {Number.isNaN(Date.parse(selected.recordedAt))
                  ? "Not reported"
                  : new Date(selected.recordedAt).toLocaleTimeString("en-BD")}
              </b>
            </div>
            <div>
              <span>Location source</span>
              <b>{selected.simulation ? "Demo simulator" : "Driver device"}</b>
            </div>
            {selected.routeDeviation && (
              <p className="v23-warning">Route deviation reported</p>
            )}
            {selected.stale && (
              <p className="v23-warning">GPS signal is stale</p>
            )}
          </section>
        )}
      </aside>
    </div>
  );
}
