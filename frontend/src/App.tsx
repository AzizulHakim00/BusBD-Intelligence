import { isMobileApp } from "./mobile/platform";
import { MobileHeader, MobileNavigation } from "./mobile/MobileShell";
import { consumeInitialRoute } from "./mobile/device";
import {
  FormEvent,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api, saveToken, token } from "./api";
import type { Location, Seat, Trip, User } from "./types";
import AuthPage from "./AuthPage";
import AccountV23 from "./v23/AccountV23";
import ExperienceLayer from "./experience/ExperienceLayer";
import FeatureHub from "./features/FeatureHub";
import "./v23.css";
const OperationsWorkspace = lazy(() => import("./OperationsWorkspace"));
import SmartAssistant from "./SmartAssistant";
import PassengerBookingV23 from "./v23/PassengerBookingV23";
const LiveMapV23 = lazy(() => import("./v23/LiveMapV23"));
const DriverV23 = lazy(() => import("./v23/DriverV23"));
import "./platform.css";
import RecoveryBoundary from "./RecoveryBoundary";

type Page =
  | "search"
  | "tracking"
  | "trips"
  | "support"
  | "operations"
  | "login"
  | "register"
  | "account"
  | "driver";
const operationalRoles = new Set([
  "SUPER_ADMIN",
  "OPERATOR_STAFF",
  "FLEET_MANAGER",
  "SUPPORT_AGENT",
]);
const pageFromPath = (): Page => {
  const path = window.location.pathname.slice(1);
  return [
    "tracking",
    "trips",
    "support",
    "operations",
    "login",
    "register",
    "account",
    "driver",
  ].includes(path)
    ? (path as Page)
    : "search";
};
type Notice = { text: string; tone?: "normal" | "error" };

type BookingView = {
  reference: string;
  tripId: string;
  passengerName: string;
  passengerEmail: string;
  seats: string[];
  totalAmount: number;
  status: string;
  paymentProvider: string;
  paymentReference: string;
  qrCode: string;
  createdAt: string;
};

const navItems: { id: Page; label: string }[] = [
  { id: "search", label: "Search" },
  { id: "tracking", label: "Live tracking" },
  { id: "trips", label: "My trips" },
  { id: "support", label: "Support" },
];

const cities = ["Dhaka", "Chattogram", "Sylhet", "Rajshahi", "Cox's Bazar"];
const money = (value: number | string) =>
  `৳${Number(value || 0).toLocaleString("en-BD")}`;
const clock = (value: string) =>
  new Date(value).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
const dateTime = (value: string) =>
  new Date(value).toLocaleString("en-BD", {
    dateStyle: "medium",
    timeStyle: "short",
  });
const duration = (start: string, end: string) => {
  const minutes = Math.max(
    0,
    Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000),
  );
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};
const operatorCode = (name: string) =>
  name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
const delayLabel = (risk: number) =>
  risk <= 0.15 ? "Low" : risk <= 0.35 ? "Medium" : "High";

export default function App() {
  const [page, setPage] = useState<Page>(pageFromPath);
  const [user, setUser] = useState<User | null>(null);
  const [sessionLoading, setSessionLoading] = useState(!!token());
  const [notice, setNotice] = useState<Notice | null>(null);
  const [language, setLanguage] = useState<"EN" | "বাংলা">(() =>
    localStorage.getItem("busbd_language") === "BN" ? "বাংলা" : "EN",
  );
  useEffect(() => {
    localStorage.setItem("busbd_language", language === "EN" ? "EN" : "BN");
    document.documentElement.lang = language === "EN" ? "en" : "bn";
  }, [language]);
  const [busy, setBusy] = useState(false);

  const navigate = useCallback((path: string, replace = false) => {
    if (replace) window.history.replaceState({}, "", path);
    else if (window.location.pathname + window.location.search !== path) window.history.pushState({}, "", path);
    setPage(pageFromPath());
    window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    const back = () => setPage(pageFromPath());
    const external = (event: Event) =>
      navigate((event as CustomEvent<string>).detail);
    const expired = () => {
      saveToken(null);
      setUser(null);
      navigate("/login", isMobileApp);
    };
    window.addEventListener("busbd:session-expired", expired);
    window.addEventListener("popstate", back);
    const launchRoute = consumeInitialRoute();
    if (launchRoute) navigate(launchRoute, true);
    window.addEventListener("busbd:navigate", external);
    return () => {
      window.removeEventListener("busbd:session-expired", expired);
      window.removeEventListener("popstate", back);
      window.removeEventListener("busbd:navigate", external);
    };
  }, [navigate]);
  useEffect(() => {
    const initialToken = token();
    if (!initialToken) return;
    let active = true;
    api
      .me()
      .then((value) => {
        if (active && token() === initialToken) {
          setUser(value);
          window.dispatchEvent(new CustomEvent("busbd:session-unavailable", { detail: false }));
        }
      })
      .catch(() => {
        // A temporary network outage must not delete a valid mobile session.
        if (active && token() === initialToken) {
          if (!isMobileApp) saveToken(null);
          else window.dispatchEvent(new CustomEvent("busbd:session-unavailable", { detail: true }));
        }
      })
      .finally(() => {
        if (active) setSessionLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (sessionLoading) return;
    if ((page === "account" || page === "driver") && !user) navigate("/login", isMobileApp);
    if (page === "driver" && user && user.role !== "DRIVER")
      navigate("/account");
    if (page === "operations" && (!user || !operationalRoles.has(user.role)))
      navigate(user ? "/account" : "/login", isMobileApp);
  }, [page, user, sessionLoading, navigate]);
  const go = (next: Page) => navigate(next === "search" ? "/" : `/${next}`);
  const logout = () => {
    api
      .logout()
      .catch(() => undefined)
      .finally(() => {
        saveToken(null);
        setUser(null);
        navigate("/login", isMobileApp);
      });
  };
  const showNotice = useCallback(
    (text: string, tone: Notice["tone"] = "normal") => {
      setNotice({ text, tone });
      window.setTimeout(
        () => setNotice((current) => (current?.text === text ? null : current)),
        5000,
      );
    },
    [],
  );
  const authenticated = (result: { token: string; user: User }) => {
    saveToken(result.token);
    setUser(result.user);
    navigate(
      operationalRoles.has(result.user.role)
        ? "/operations"
        : result.user.role === "DRIVER"
          ? "/driver"
          : "/account",
      isMobileApp,
    );
  };
  if (page === "login" || page === "register")
    return (
      <AuthPage mode={page} navigate={navigate} onSuccess={authenticated} />
    );
  return (
    <main className="site-shell">
      {busy && <div className="loading-line" />}
      {isMobileApp ? <MobileHeader user={user} language={language} toggleLanguage={() => setLanguage(value => value === 'EN' ? 'বাংলা' : 'EN')} /> : <Topbar
        page={page}
        language={language}
        setLanguage={setLanguage}
        go={go}
        user={user}
      />}
      {isMobileApp && <MobileNavigation page={page} user={user} />}
      {notice && (
        <div className="notice-bar">
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)}>×</button>
        </div>
      )}
      {page === "search" && (
        <SearchPage
          go={go}
          showNotice={showNotice}
          setBusy={setBusy}
          user={user}
        />
      )}
      {page === "tracking" && <TrackingPage onBack={() => go("search")} />}
      {page === "trips" && (
        <TripsPage showNotice={showNotice} setBusy={setBusy} />
      )}
      {page === "support" && (
        <SupportPage showNotice={showNotice} setBusy={setBusy} />
      )}
      {page === "operations" && user && operationalRoles.has(user.role) && (
        <Suspense fallback={<p role="status">Loading operations…</p>}>
          <OperationsWorkspace
            user={user}
            onExit={() => go("search")}
            onLogout={logout}
          />
        </Suspense>
      )}
      {sessionLoading && (page === "account" || page === "operations") && (
        <p role="status">Loading your account…</p>
      )}
      {page === "account" && user && (
        <section className="auth-account">
          <header>
            <h1>My account</h1>
            <button onClick={logout}>Sign out</button>
          </header>
          <AccountV23
            user={user}
            onAuth={authenticated}
            setUser={setUser}
            message={(text, error) =>
              showNotice(text, error ? "error" : "normal")
            }
          />
        </section>
      )}
      {page === "driver" && user?.role === "DRIVER" && (
        <section className="auth-account">
          <header>
            <h1>Driver workspace</h1>
            <button onClick={logout}>Sign out</button>
          </header>
          <Suspense fallback={<p role="status">Loading driver workspace…</p>}>
            <DriverV23
              user={user}
              onAuth={authenticated}
              message={(text, error) =>
                showNotice(text, error ? "error" : "normal")
              }
              setBusy={setBusy}
            />
          </Suspense>
        </section>
      )}
      <RecoveryBoundary title="Journey tools are temporarily unavailable.">
        <ExperienceLayer />
      </RecoveryBoundary>
      <RecoveryBoundary title="Travel tools are temporarily unavailable.">
        <FeatureHub />
      </RecoveryBoundary>
      <RecoveryBoundary title="Ask BusBD could not open.">
        <SmartAssistant user={user} />
      </RecoveryBoundary>
    </main>
  );
}

function Topbar({
  page,
  language,
  setLanguage,
  go,
  user,
}: {
  user: User | null;
  page: Page;
  language: "EN" | "বাংলা";
  setLanguage: (value: "EN" | "বাংলা") => void;
  go: (page: Page) => void;
}) {
  return (
    <header className="topbar">
      <button
        className="brand"
        onClick={() => go("search")}
        aria-label="BusBD home"
      >
        <span className="brand-mark" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span>
          BusBD <strong>Intelligence</strong>
        </span>
      </button>
      <nav className="main-nav" aria-label="Primary navigation">
        {navItems.map((item) => (
          <button
            key={item.id}
            className={page === item.id ? "active" : ""}
            onClick={() =>
              go(item.id === "trips" && user ? "account" : item.id)
            }
          >
            {language === "EN"
              ? item.label
              : (
                  {
                    search: "খুঁজুন",
                    tracking: "বাস ট্র্যাকিং",
                    trips: "আমার ভ্রমণ",
                    support: "সহায়তা",
                  } as Record<string, string>
                )[item.id] || item.label}
          </button>
        ))}
      </nav>
      <div className="header-actions">
        <button
          className="language"
          onClick={() => setLanguage(language === "EN" ? "বাংলা" : "EN")}
        >
          <span aria-hidden="true">◎</span>{" "}
          {language === "EN" ? "বাংলা / EN" : "EN / বাংলা"}
        </button>
        <button
          className="language"
          onClick={() =>
            go(user?.role === "DRIVER" ? "driver" : user ? "account" : "login")
          }
        >
          {language === "EN"
            ? user
              ? "My account"
              : "Sign in"
            : user
              ? "আমার অ্যাকাউন্ট"
              : "সাইন ইন"}
        </button>
        <button className="ops-button" onClick={() => go("operations")}>
          <span className="live-dot" />{" "}
          {language === "EN" ? "Operations" : "অপারেশন"}
        </button>
      </div>
    </header>
  );
}

function SearchPage({
  go,
  showNotice,
  setBusy,
  user,
}: {
  user: User | null;
  go: (page: Page) => void;
  showNotice: (message: string, tone?: Notice["tone"]) => void;
  setBusy: (busy: boolean) => void;
}) {
  const [origin, setOrigin] = useState("Dhaka");
  const [destination, setDestination] = useState("Chattogram");
  const [travelDate, setTravelDate] = useState(() =>
    new Date(Date.now() + 86400000).toISOString().slice(0, 10),
  );
  const [passengers, setPassengers] = useState(1);
  const [searched, setSearched] = useState(false);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [summary, setSummary] = useState<Record<string, number | string>>({});
  const [selectedTrip, setSelectedTrip] = useState<Trip | null>(null);
  const closeBooking = useCallback(() => setSelectedTrip(null), []);
  const [sort, setSort] = useState("recommended");
  const sortedTrips = [...trips].sort((a, b) =>
    sort === "fare"
      ? Number(a.fare) - Number(b.fare)
      : sort === "duration"
        ? new Date(a.arrivalTime).getTime() -
          new Date(a.departureTime).getTime() -
          (new Date(b.arrivalTime).getTime() -
            new Date(b.departureTime).getTime())
        : new Date(a.departureTime).getTime() -
          new Date(b.departureTime).getTime(),
  );

  useEffect(() => {
    api
      .summary()
      .then(setSummary)
      .catch(() => undefined);
  }, []);

  const search = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      if (origin === destination)
        throw new Error("Choose two different cities.");
      const result = (await api.trips(origin, destination, travelDate)).filter(
        (trip) => trip.availableSeats >= passengers,
      );
      setTrips(result);
      setSearched(true);
      window.setTimeout(
        () =>
          document
            .getElementById("results")
            ?.scrollIntoView({ behavior: "smooth" }),
        80,
      );
      if (!result.length)
        showNotice(
          "No scheduled buses found for this route. Try another destination.",
          "error",
        );
    } catch (error) {
      showNotice((error as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const liveTrip = trips[0];

  return (
    <>
      <section className="hero">
        <div className="route-atmosphere" aria-hidden="true">
          <svg viewBox="0 0 720 680" preserveAspectRatio="none">
            <path
              className="route-faint"
              d="M-20 110 C130 10 190 210 330 150 S520 90 750 5"
            />
            <path
              className="route-faint"
              d="M40 680 C110 540 210 590 280 500 S420 390 520 430 S650 350 750 265"
            />
            <path
              className="route-live"
              d="M-20 110 C130 10 190 210 330 150 S520 90 750 5"
            />
            <circle cx="330" cy="150" r="7" />
            <circle cx="520" cy="86" r="7" />
            <circle cx="280" cy="500" r="7" />
            <circle cx="520" cy="430" r="7" />
          </svg>
        </div>
        <div className="hero-copy">
          <span className="eyebrow">
            <span className="spark">✦</span> Bangladesh moves smarter
          </span>
          <h1>
            Every journey,
            <br />
            <span>intelligently connected.</span>
          </h1>
          <p>
            Search, book and track trusted buses across Bangladesh—with clear
            schedules, GPS reports and journey support.
          </p>
          <form className="search-panel" onSubmit={search}>
            <label>
              <span>From</span>
              <div className="field-value">
                <b className="pin">●</b>
                <select
                  value={origin}
                  onChange={(event) => setOrigin(event.target.value)}
                >
                  {cities.map((city) => (
                    <option key={city}>{city}</option>
                  ))}
                </select>
              </div>
            </label>
            <button
              className="swap"
              type="button"
              onClick={() => {
                setOrigin(destination);
                setDestination(origin);
              }}
              aria-label="Swap origin and destination"
            >
              ⇄
            </button>
            <label>
              <span>To</span>
              <div className="field-value">
                <b className="pin outline">◆</b>
                <select
                  value={destination}
                  onChange={(event) => setDestination(event.target.value)}
                >
                  {cities.map((city) => (
                    <option key={city}>{city}</option>
                  ))}
                </select>
              </div>
            </label>
            <label>
              <span>Date</span>
              <div className="field-value">
                <b>▣</b>
                <input
                  type="date"
                  value={travelDate}
                  min={new Date().toISOString().slice(0, 10)}
                  onChange={(event) => setTravelDate(event.target.value)}
                />
              </div>
            </label>
            <label>
              <span>Passengers</span>
              <div className="field-value">
                <b>♙</b>
                <select
                  value={passengers}
                  onChange={(event) =>
                    setPassengers(Number(event.target.value))
                  }
                >
                  {[1, 2, 3, 4].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </div>
            </label>
            <button className="primary-action" type="submit">
              Search buses <span>→</span>
            </button>
          </form>
          <div className="quick-routes">
            <span>Popular now</span>
            <button
              onClick={() => {
                setOrigin("Dhaka");
                setDestination("Cox's Bazar");
              }}
            >
              Dhaka → Cox&apos;s Bazar
            </button>
            <button
              onClick={() => {
                setOrigin("Dhaka");
                setDestination("Sylhet");
              }}
            >
              Dhaka → Sylhet
            </button>
          </div>
        </div>
        <aside className="live-card" aria-label="Journey planning">
          <div className="card-kicker">
            <span className="live-dot" /> Journey snapshot{" "}
            <span className="signal">Schedule data</span>
          </div>
          <div className="operator-row">
            <span className="bus-avatar">▰</span>
            <div>
              <h2>{liveTrip?.operator || "Your next journey"}</h2>
              <p>
                {liveTrip
                  ? `${liveTrip.bus} · ${liveTrip.coachType}`
                  : "Search a route to compare available departures."}
              </p>
            </div>
          </div>
          {liveTrip ? (
            <>
              <div className="time-row">
                <div>
                  <span>Departure</span>
                  <strong>{clock(liveTrip.departureTime)}</strong>
                </div>
                <div>
                  <span>Scheduled arrival</span>
                  <strong>{clock(liveTrip.arrivalTime)}</strong>
                </div>
              </div>
              <p>
                {liveTrip.origin} → {liveTrip.destination}
              </p>
              <div className="risk-row">
                <span>Available seats</span>
                <strong>{liveTrip.availableSeats}</strong>
              </div>
            </>
          ) : (
            <div className="time-row">
              <div>
                <span>Plan</span>
                <strong>Find a route</strong>
              </div>
              <div>
                <span>Travel</span>
                <strong>Keep it simple</strong>
              </div>
            </div>
          )}
          <button className="track-link" onClick={() => go("tracking")}>
            Open fleet tracking <span>↗</span>
          </button>
        </aside>
      </section>
      <section className="signal-strip" aria-label="Network statistics">
        <Stat
          value={summary.districtsConnected || 0}
          label="districts connected"
        />
        <Stat
          value={summary.verifiedOperators || 0}
          label="verified operators"
        />
        <Stat value={summary.buses || 0} label="managed buses" />
        <Stat
          value={summary.scheduledTrips || 0}
          label="scheduled departures"
        />
        <span className="network-live">
          <i className="live-dot" /> Schedule network
        </span>
      </section>
      <section className="results-section" id="results">
        <div className="section-heading">
          <div>
            <span className="eyebrow">
              {searched ? "Live availability" : "Plan with confidence"}
            </span>
            <h2>
              {searched
                ? `${origin} to ${destination}`
                : "Intelligence at every step"}
            </h2>
          </div>
          <p>
            {searched
              ? `${trips.length} recommended trip${trips.length === 1 ? "" : "s"} · ${passengers} passenger${passengers > 1 ? "s" : ""} · ${travelDate}`
              : "Real operational data, translated into a simpler journey."}
          </p>
        </div>
        {searched && (
          <label className="sort-control">
            Sort departures{" "}
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="recommended">Departure time</option>
              <option value="fare">Lowest fare</option>
              <option value="duration">Shortest journey</option>
            </select>
          </label>
        )}
        {searched ? (
          <div className="trip-list">
            {sortedTrips.map((trip, index) => (
              <TripCard
                key={trip.id}
                trip={trip}
                recommended={index === 0}
                onChoose={() => setSelectedTrip(trip)}
              />
            ))}
          </div>
        ) : (
          <FeatureGrid go={go} />
        )}
      </section>
      {selectedTrip && (
        <BookingDialog
          user={user}
          trip={selectedTrip}
          passengerCount={passengers}
          onClose={closeBooking}
          showNotice={showNotice}
          setBusy={setBusy}
        />
      )}
    </>
  );
}

function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <div>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

function FeatureGrid({ go }: { go: (page: Page) => void }) {
  return (
    <div className="feature-grid">
      <article>
        <span className="feature-icon">⌁</span>
        <h3>Live route intelligence</h3>
        <p>
          Follow every active bus with location freshness, speed and
          route-deviation monitoring.
        </p>
        <button onClick={() => go("tracking")}>See live map →</button>
      </article>
      <article>
        <span className="feature-icon">✦</span>
        <h3>Clear journey planning</h3>
        <p>
          Compare scheduled departure and arrival times, fares and current seat
          availability.
        </p>
        <small>Final availability is checked when you book.</small>
      </article>
      <article className="dark-feature">
        <span className="feature-icon">◎</span>
        <h3>Built for operators too</h3>
        <p>
          Turn demand, fleet health and driver signals into decisions your team
          can act on.
        </p>
        <button onClick={() => go("operations")}>Open operations →</button>
      </article>
    </div>
  );
}

function TripCard({
  trip,
  recommended,
  onChoose,
}: {
  trip: Trip;
  recommended: boolean;
  onChoose: () => void;
}) {
  const risk = delayLabel(trip.delayRisk);
  return (
    <article className={`trip-card ${recommended ? "recommended" : ""}`}>
      {recommended && <span className="recommended-label">Best match</span>}
      <div className="trip-operator">
        <span className="operator-logo">{operatorCode(trip.operator)}</span>
        <div>
          <h3>{trip.operator}</h3>
          <p>
            {trip.bus} · {trip.coachType}
          </p>
        </div>
      </div>
      <div className="trip-time">
        <strong>{clock(trip.departureTime)}</strong>
        <div>
          <span>{duration(trip.departureTime, trip.arrivalTime)}</span>
          <i />
        </div>
        <strong>{clock(trip.arrivalTime)}</strong>
        <small>
          {trip.origin} → {trip.destination}
        </small>
      </div>
      <div className="trip-meta">
        <span>★ 4.8</span>
        <span>{trip.availableSeats} seats</span>
        <span className={risk === "Low" ? "safe" : "watch"}>
          {risk} delay risk
        </span>
      </div>
      <div className="trip-price">
        <span>from</span>
        <strong>{money(trip.fare)}</strong>
        <button disabled={trip.availableSeats === 0} onClick={onChoose}>
          {trip.availableSeats ? "View seats" : "Sold out"}
        </button>
      </div>
    </article>
  );
}

function BookingDialog({
  trip,
  passengerCount,
  onClose,
  showNotice,
  user,
}: {
  user: User | null;
  trip: Trip;
  passengerCount: number;
  onClose: () => void;
  showNotice: (message: string, tone?: Notice["tone"]) => void;
  setBusy: (busy: boolean) => void;
}) {
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("keydown", close);
      previous?.focus();
    };
  }, [onClose]);
  return (
    <div
      className="booking-shade"
      role="dialog"
      aria-modal="true"
      aria-label="Book your journey"
    >
      <section className="booking-dialog">
        <button
          className="close-button"
          aria-label="Close booking"
          onClick={onClose}
        >
          ×
        </button>
        <PassengerBookingV23
          onDone={onClose}
          user={user}
          initialTrip={trip}
          passengerCount={passengerCount}
          message={(text, error) =>
            showNotice(text, error ? "error" : "normal")
          }
          onOpenAccount={() => {
            onClose();
            window.dispatchEvent(
              new CustomEvent("busbd:navigate", { detail: "/register" }),
            );
          }}
        />
      </section>
    </div>
  );
}
function TrackingPage({ onBack }: { onBack: () => void }) {
  return (
    <section className="portal-page">
      <div className="portal-title">
        <div>
          <button className="secondary-action" onClick={onBack}>
            ← Back to search
          </button>
          <h1>Fleet tracking</h1>
          <p>
            Current GPS reports with timestamps. Demo locations are labelled.
          </p>
        </div>
      </div>
      <RecoveryBoundary title="The tracking map could not open.">
        <Suspense fallback={<p role="status">Loading map…</p>}>
          <LiveMapV23 message={() => undefined} />
        </Suspense>
      </RecoveryBoundary>
    </section>
  );
}

function TripsPage({
  showNotice,
  setBusy,
}: {
  showNotice: (message: string, tone?: Notice["tone"]) => void;
  setBusy: (busy: boolean) => void;
}) {
  const [reference, setReference] = useState("");
  const [bookingEmail, setBookingEmail] = useState("");
  const [booking, setBooking] = useState<BookingView | null>(null);
  const lookup = async (event: FormEvent) => {
    event.preventDefault();
    if (!reference.trim()) return;
    setBusy(true);
    try {
      setBooking(
        (await api.booking(
          reference.trim().toUpperCase(),
          bookingEmail,
        )) as BookingView,
      );
    } catch (error) {
      setBooking(null);
      showNotice((error as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  const cancel = async () => {
    if (!booking || !window.confirm(`Cancel booking ${booking.reference}?`))
      return;
    setBusy(true);
    try {
      setBooking((await api.cancelBooking(booking.reference)) as BookingView);
      showNotice("Booking cancelled and mock refund initiated.");
    } catch (error) {
      showNotice((error as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="portal-page">
      <div className="portal-card">
        <div className="portal-title">
          <div>
            <span className="eyebrow">Digital ticket wallet</span>
            <h1>Your trips</h1>
            <p>
              Look up your journey with its booking reference and email. Sign in
              to access your signed ticket and manage cancellations.
            </p>
          </div>
        </div>
        <form className="ticket-lookup" onSubmit={lookup}>
          <input
            value={reference}
            onChange={(event) => setReference(event.target.value.toUpperCase())}
            placeholder="Enter booking reference, e.g. BBD123456"
          />
          <input
            required
            type="email"
            aria-label="Booking email"
            placeholder="Email used for this booking"
            value={bookingEmail}
            onChange={(e) => setBookingEmail(e.target.value)}
          />
          <button className="primary-action">Find ticket →</button>
        </form>
        {booking ? (
          <div className="ticket-view">
            {booking.qrCode && (
              <img
                src={booking.qrCode}
                alt={`QR ticket ${booking.reference}`}
              />
            )}
            <div>
              <span className="eyebrow">{booking.status}</span>
              <h2>{booking.reference}</h2>
              <p>{booking.passengerName}</p>
              <div className="ticket-details">
                <div>
                  <span>Seats</span>
                  <strong>{booking.seats.join(", ")}</strong>
                </div>
                <div>
                  <span>Total</span>
                  <strong>{money(booking.totalAmount)}</strong>
                </div>
                <div>
                  <span>Payment</span>
                  <strong>{booking.paymentProvider}</strong>
                </div>
                <div>
                  <span>Created</span>
                  <strong>{dateTime(booking.createdAt)}</strong>
                </div>
              </div>
              {booking.status !== "CANCELLED" && (
                <button
                  className="secondary-action"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent("busbd:navigate", { detail: "/account" }),
                    )
                  }
                >
                  Sign in to manage booking
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="empty-state">
            Your confirmed ticket will appear here after entering its reference.
          </div>
        )}
      </div>
    </section>
  );
}

function SupportPage({
  showNotice,
  setBusy,
}: {
  showNotice: (message: string, tone?: Notice["tone"]) => void;
  setBusy: (busy: boolean) => void;
}) {
  const [email, setEmail] = useState("passenger@example.com");
  const [category, setCategory] = useState("General support");
  const [message, setMessage] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.complaint({ email, category, message });
      setMessage("");
      showNotice(
        "Support case submitted. Our support workspace has received your message.",
      );
    } catch (error) {
      showNotice((error as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="portal-page">
      <div className="portal-card">
        <div className="portal-title">
          <div>
            <span className="eyebrow">Passenger care</span>
            <h1>How can we help?</h1>
            <p>Get help with tickets, refunds, lost items and trip problems.</p>
          </div>
        </div>
        <div className="support-grid">
          <form className="form-stack" onSubmit={submit}>
            <label>
              Email
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label>
              Category
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                <option>General support</option>
                <option>Refund</option>
                <option>Lost and found</option>
                <option>Payment issue</option>
                <option>Driver or safety report</option>
              </select>
            </label>
            <label>
              Message
              <textarea
                required
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Describe what happened"
              />
            </label>
            <button className="primary-action">Submit case →</button>
          </form>
          <div className="support-options">
            <div className="support-option">
              <b>✦ Support triage</b>
              <p>
                Your selected category routes the case to the appropriate
                support queue.
              </p>
            </div>
            <div className="support-option">
              <b>◎ Bangla / English ready</b>
              <p>
                The support workflow accepts either language. You can also use
                the BusBD assistant for journey questions.
              </p>
            </div>
            <div className="support-option">
              <b>⌁ Audit-safe workflow</b>
              <p>Support and booking changes are recorded for follow-up.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
