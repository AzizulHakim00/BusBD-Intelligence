import { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { api } from "../api";
import type { Location } from "../types";

const BUS_GLYPH =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="17" rx="4"/><path d="M5 11h14M9 3v8M15 3v8M8 20v2M16 20v2"/><circle cx="8.5" cy="16" r=".8"/><circle cx="15.5" cy="16" r=".8"/></svg>';

function busIcon(location: Location, selected: boolean) {
  const content = document.createElement("div");
  content.className = `bus-map-pin${selected ? " selected" : ""}${location.stale ? " stale" : ""}`;
  const glyph = document.createElement("span");
  glyph.className = "bus-map-glyph";
  glyph.innerHTML = BUS_GLYPH;
  const label = document.createElement("span");
  label.className = "bus-map-label";
  label.textContent = (location.registrationNumber || "Bus").slice(-4);
  content.append(glyph, label);
  return L.divIcon({
    html: content,
    className: "tracking-bus-marker",
    iconSize: [48, 62],
    iconAnchor: [24, 46],
    popupAnchor: [0, -48],
  });
}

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
      marker
        .setLatLng([location.latitude, location.longitude])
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
      }
    });
    const selected = locations.find(
      (location) => location.busId === selectedBus,
    );
    if (selected && follow) {
      if (focused.current !== selectedBus)
        instance.setView([selected.latitude, selected.longitude], 11, {
          animate: false,
        });
      else
        instance.panTo([selected.latitude, selected.longitude], {
          animate: false,
        });
      focused.current = selectedBus;
    }
  }, [locations, selectedBus, follow]);

  const selected = locations.find((location) => location.busId === selectedBus);
  const center = selected
    ? `${selected.latitude},${selected.longitude}`
    : "23.8103,90.4125";
  const googleTraffic = `https://www.google.com/maps/@?api=1&map_action=map&center=${encodeURIComponent(center)}&zoom=13&basemap=roadmap&layer=traffic`;
  const recenter = () => {
    setFollow(true);
    if (selected)
      map.current?.setView([selected.latitude, selected.longitude], 12, {
        animate: false,
      });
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
          <small>Traffic opens in Google Maps in a new tab.</small>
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
