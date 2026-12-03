import { FormEvent, useEffect, useState } from "react";
import { api } from "./api";
import type { User } from "./types";
type Tab =
  | "overview"
  | "buses"
  | "routes"
  | "trips"
  | "bookings"
  | "complaints"
  | "audit";
const labels: Record<Tab, string> = {
  overview: "Overview",
  buses: "Fleet",
  routes: "Routes",
  trips: "Departures",
  bookings: "Bookings",
  complaints: "Support",
  audit: "Activity",
};
export default function OperationsWorkspace({
  user,
  onExit,
  onLogout,
}: {
  user: User;
  onExit: () => void;
  onLogout: () => void;
}) {
  const [tab, setTab] = useState<Tab>("overview"),
    [rows, setRows] = useState<any[]>([]),
    [overview, setOverview] = useState<Record<string, number>>({}),
    [page, setPage] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [filter, setFilter] = useState("");
  const [operators, setOperators] = useState<any[]>([]),
    [routes, setRoutes] = useState<any[]>([]),
    [buses, setBuses] = useState<any[]>([]),
    [drivers, setDrivers] = useState<any[]>([]),
    [form, setForm] = useState<Record<string, string>>({}),
    [editing, setEditing] = useState<string>();
  const manager = user.role !== "SUPPORT_AGENT",
    admin = user.role === "SUPER_ADMIN";
  const load = async () => {
    setBusy(true);
    setError("");
    try {
      const [o, operators, routes, buses, drivers] = await Promise.all([
        api.overview(),
        api.operators(),
        api.routes(),
        api.buses(),
        api.operation("drivers"),
      ]);
      setOverview(o);
      setOperators(operators);
      setRoutes(routes);
      setBuses(buses);
      setDrivers(drivers);
      setRows(
        tab === "overview"
          ? []
          : tab === "routes"
            ? routes
            : await api.operation(tab, page),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    load();
  }, [tab, page]);
  const select = (next: Tab) => {
    setTab(next);
    setPage(0);
    setFilter("");
    setForm({});
    setEditing(undefined);
    setNotice("");
  };
  const field = (
    name: string,
    label: string,
    type = "text",
    required = true,
  ) => (
    <label>
      {label}
      <input
        aria-label={label}
        required={required}
        type={type}
        min={type === "number" ? "1" : undefined}
        max={name === "seatCount" ? "100" : undefined}
        value={form[name] || ""}
        onChange={(e) => setForm((old) => ({ ...old, [name]: e.target.value }))}
      />
    </label>
  );
  const choice = (
    name: string,
    label: string,
    options: any[],
    text: (o: any) => string,
    required = true,
  ) => (
    <label>
      {label}
      <select
        aria-label={label}
        required={required}
        value={form[name] || ""}
        onChange={(e) => setForm((old) => ({ ...old, [name]: e.target.value }))}
      >
        <option value="">Select {label.toLowerCase()}</option>
        {options.map((o) => (
          <option value={o.id} key={o.id}>
            {text(o)}
          </option>
        ))}
      </select>
    </label>
  );
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      let payload: any = { ...form };
      if (tab === "buses")
        payload = { ...payload, seatCount: Number(form.seatCount) };
      if (tab === "routes")
        payload = { ...payload, distanceKm: Number(form.distanceKm) };
      if (tab === "trips")
        payload = {
          ...payload,
          fare: Number(form.fare),
          driverId: form.driverId || null,
          departureTime: new Date(form.departureTime + "+06:00").toISOString(),
          arrivalTime: new Date(form.arrivalTime + "+06:00").toISOString(),
        };
      await api.mutate(
        `/api/operations/${tab}${editing ? "/" + editing : ""}`,
        editing ? "PUT" : "POST",
        payload,
      );
      setNotice("Saved successfully.");
      setForm({});
      setEditing(undefined);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const update = async (path: string, status: string) => {
    setBusy(true);
    setError("");
    try {
      await api.mutate(path, "PATCH", { status });
      setNotice("Status updated.");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const cancel = async (reference: string) => {
    if (!window.confirm(`Cancel ${reference} and record its demo refund?`))
      return;
    setBusy(true);
    try {
      await api.mutate(`/api/operations/bookings/${reference}/cancel`, "POST");
      setNotice("Booking cancelled; demo refund recorded.");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const shown = rows.filter((row) =>
    JSON.stringify(row).toLowerCase().includes(filter.toLowerCase()),
  );
  return (
    <section className="workspace">
      <aside className="workspace-nav">
        <span className="eyebrow">BusBD workspace</span>
        <h2>Operations</h2>
        <p>
          {user.name}
          <small>{user.role.replaceAll("_", " ")}</small>
        </p>
        <nav aria-label="Operations sections">
          {(Object.keys(labels) as Tab[])
            .filter((t) => t !== "audit" || admin)
            .map((t) => (
              <button
                key={t}
                className={tab === t ? "active" : ""}
                onClick={() => select(t)}
              >
                {labels[t]}
              </button>
            ))}
        </nav>
        <button onClick={onExit}>← Passenger site</button>
        <button onClick={onLogout}>Sign out</button>
      </aside>
      <div className="workspace-main">
        <header>
          <div>
            <span className="eyebrow">Manage your transport network</span>
            <h1>{labels[tab]}</h1>
            <p>Manage schedules, passengers and support in one workspace.</p>
          </div>
          <button className="secondary-action" onClick={load} disabled={busy}>
            {busy ? "Refreshing…" : "Refresh"}
          </button>
        </header>
        {error && (
          <div role="alert" className="platform-error">
            {error}
          </div>
        )}
        {notice && (
          <div role="status" className="platform-notice">
            {notice}
          </div>
        )}
        {tab === "overview" ? (
          <>
            <div className="workspace-kpis">
              {[
                ["Managed buses", overview.buses],
                ["Scheduled records", overview.trips],
                ["Bookings", overview.bookings],
                ["Open cases", overview.openComplaints],
                [
                  "Confirmed demo revenue",
                  `৳${Number(overview.revenue || 0).toLocaleString()}`,
                ],
              ].map(([label, value]) => (
                <article key={label}>
                  <span>{label}</span>
                  <strong>{value || 0}</strong>
                </article>
              ))}
            </div>
            <div className="workspace-intro">
              <h2>A clear view of your network.</h2>
              <p>
                Use the sections to maintain fleet records, add departures,
                manage passenger bookings and resolve support cases. The Ask
                BusBD assistant can help you find journey information.
              </p>
              <p>
                Payments and refunds in this demonstration are simulated. No
                money is transferred.
              </p>
              <button
                className="primary-action"
                onClick={() => select("trips")}
              >
                Manage departures →
              </button>
            </div>
          </>
        ) : (
          <>
            {manager && ["buses", "routes", "trips"].includes(tab) && (
              <form className="workspace-form" onSubmit={save}>
                <h2>
                  {editing
                    ? "Edit fleet record"
                    : `Add ${tab === "buses" ? "a bus" : tab === "routes" ? "a route" : "a departure"}`}
                </h2>
                <div>
                  {tab === "buses" && (
                    <>
                      {choice(
                        "operatorId",
                        "Operator",
                        operators,
                        (o) => o.name,
                      )}
                      {field("registrationNumber", "Registration number")}
                      {field("model", "Model")}
                      {field("coachType", "Coach type")}
                      {field("seatCount", "Seat capacity", "number")}
                    </>
                  )}
                  {tab === "routes" && (
                    <>
                      {field("origin", "Origin")}
                      {field("destination", "Destination")}
                      {field("distanceKm", "Distance (km)", "number")}
                      {field(
                        "stopsCsv",
                        "Stops separated by commas",
                        "text",
                        false,
                      )}
                    </>
                  )}
                  {tab === "trips" && (
                    <>
                      {choice(
                        "busId",
                        "Bus",
                        buses,
                        (b) => `${b.registrationNumber} · ${b.model}`,
                      )}
                      {choice(
                        "routeId",
                        "Route",
                        routes,
                        (r) => `${r.origin} → ${r.destination}`,
                      )}
                      {choice(
                        "driverId",
                        "Driver",
                        drivers,
                        (d) => d.fullName,
                        false,
                      )}
                      {field(
                        "departureTime",
                        "Departure (Bangladesh time)",
                        "datetime-local",
                      )}
                      {field(
                        "arrivalTime",
                        "Arrival (Bangladesh time)",
                        "datetime-local",
                      )}
                      {field("fare", "Fare (BDT)", "number")}
                    </>
                  )}
                </div>
                <button className="primary-action" disabled={busy}>
                  Save{" "}
                  {tab === "buses"
                    ? "bus"
                    : tab === "routes"
                      ? "route"
                      : "departure"}
                </button>
                {editing && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(undefined);
                      setForm({});
                    }}
                  >
                    Cancel edit
                  </button>
                )}
              </form>
            )}
            <div className="workspace-list-head">
              <label>
                Find in this page
                <input
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Search records…"
                />
              </label>
              <span>
                {rows.length} records · Page {page + 1}
              </span>
            </div>
            <div className="workspace-table">
              <table>
                <thead>
                  <tr>
                    {(tab === "buses"
                      ? ["Registration", "Model", "Coach", "Seats", "Actions"]
                      : tab === "routes"
                        ? ["Origin", "Destination", "Distance", "Stops"]
                        : tab === "trips"
                          ? [
                              "Departure",
                              "Arrival",
                              "Fare",
                              "Status",
                              "Actions",
                            ]
                          : tab === "bookings"
                            ? [
                                "Reference",
                                "Passenger",
                                "Seats",
                                "Total",
                                "Status",
                                "Actions",
                              ]
                            : tab === "complaints"
                              ? [
                                  "Category",
                                  "Message",
                                  "Email",
                                  "Status",
                                  "Actions",
                                ]
                              : ["Time", "Actor", "Action", "Resource"]
                    ).map((v, i) => (
                      <th key={i}>{v}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((row, i) => (
                    <tr key={row.id || i}>
                      {tab === "buses" && (
                        <>
                          <td>{row.registrationNumber}</td>
                          <td>{row.model}</td>
                          <td>{row.coachType}</td>
                          <td>{row.seatCount}</td>
                          <td>
                            {manager && (
                              <button
                                onClick={() => {
                                  setEditing(row.id);
                                  setForm({
                                    operatorId: row.operatorId,
                                    registrationNumber: row.registrationNumber,
                                    model: row.model,
                                    coachType: row.coachType,
                                    seatCount: String(row.seatCount),
                                  });
                                  window.scrollTo({
                                    top: 0,
                                    behavior: "smooth",
                                  });
                                }}
                              >
                                Edit
                              </button>
                            )}
                          </td>
                        </>
                      )}
                      {tab === "routes" && (
                        <>
                          <td>{row.origin}</td>
                          <td>{row.destination}</td>
                          <td>{row.distanceKm} km</td>
                          <td>{row.stopsCsv}</td>
                        </>
                      )}
                      {tab === "trips" && (
                        <>
                          <td>
                            {new Date(row.departureTime).toLocaleString(
                              "en-BD",
                              { timeZone: "Asia/Dhaka" },
                            )}
                          </td>
                          <td>
                            {new Date(row.arrivalTime).toLocaleString("en-BD", {
                              timeZone: "Asia/Dhaka",
                            })}
                          </td>
                          <td>৳{row.fare}</td>
                          <td>{row.status}</td>
                          <td>
                            {manager &&
                              ["SCHEDULED", "CANCELLED"].includes(
                                row.status,
                              ) && (
                                <button
                                  disabled={busy}
                                  onClick={() =>
                                    update(
                                      `/api/operations/trips/${row.id}`,
                                      row.status === "SCHEDULED"
                                        ? "CANCELLED"
                                        : "SCHEDULED",
                                    )
                                  }
                                >
                                  {row.status === "SCHEDULED"
                                    ? "Cancel departure"
                                    : "Reopen"}
                                </button>
                              )}
                          </td>
                        </>
                      )}
                      {tab === "bookings" && (
                        <>
                          <td>{row.reference}</td>
                          <td>
                            {row.passengerName}
                            <small>{row.passengerEmail}</small>
                          </td>
                          <td>{row.seatNumbers}</td>
                          <td>৳{row.totalAmount}</td>
                          <td>{row.status}</td>
                          <td>
                            {row.status === "CONFIRMED" && (
                              <button
                                disabled={busy}
                                onClick={() => cancel(row.reference)}
                              >
                                Cancel and refund
                              </button>
                            )}
                          </td>
                        </>
                      )}
                      {tab === "complaints" && (
                        <>
                          <td>{row.category}</td>
                          <td>{row.message}</td>
                          <td>{row.passengerEmail}</td>
                          <td>{row.status}</td>
                          <td>
                            <select
                              aria-label={`Case status ${i + 1}`}
                              disabled={busy}
                              value={row.status}
                              onChange={(e) =>
                                update(
                                  `/api/operations/complaints/${row.id}`,
                                  e.target.value,
                                )
                              }
                            >
                              {["OPEN", "IN_PROGRESS", "RESOLVED"].map((s) => (
                                <option key={s}>{s}</option>
                              ))}
                            </select>
                          </td>
                        </>
                      )}
                      {tab === "audit" && (
                        <>
                          <td>{new Date(row.createdAt).toLocaleString()}</td>
                          <td>{row.actor}</td>
                          <td>{row.action}</td>
                          <td>{row.resourceId}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              {!shown.length && !busy && (
                <p className="workspace-empty">No records to show.</p>
              )}
              {busy && <p role="status">Loading records…</p>}
            </div>
            {!["routes", "audit"].includes(tab) && (
              <div className="workspace-pagination">
                <button
                  disabled={!page || busy}
                  onClick={() => setPage((p) => p - 1)}
                >
                  ← Previous
                </button>
                <button
                  disabled={rows.length < 25 || busy}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next →
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
