import type {
  BookingView,
  DriverAssignment,
  Location,
  PassengerInput,
  Seat,
  Trip,
  User,
} from "./types";

const tokenKey = "busbd_token";
export const token = () => localStorage.getItem(tokenKey);
const reads = new Map<string, { until: number; value: unknown }>();
const pending = new Map<string, Promise<unknown>>();
let generation = 0;
export const invalidateReads = () => {
  generation++;
  reads.clear();
  pending.clear();
};
export const saveToken = (value: string | null) => {
  invalidateReads();
  value
    ? localStorage.setItem(tokenKey, value)
    : localStorage.removeItem(tokenKey);
};

export async function request<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const method = init.method || "GET";
  const ttl =
    method === "GET" && path.startsWith("/api/public/")
      ? path.includes("/trips")
        ? 10000
        : 30000
      : 0;
  const key = `${token() || "guest"}:${path}`;
  const cached = reads.get(key);
  if (ttl && cached && cached.until > Date.now()) return cached.value as T;
  if (method === "GET" && pending.has(key))
    return pending.get(key) as Promise<T>;
  const current = generation;
  const work = async () => {
    const headers = new Headers(init.headers);
    if (init.body) headers.set("Content-Type", "application/json");
    if (token()) headers.set("Authorization", `Bearer ${token()}`);
    let response: Response;
    try {
      response = await fetch(path, {
        ...init,
        headers,
        cache: "no-store",
        signal: init.signal
          ? AbortSignal.any([
              init.signal,
              AbortSignal.timeout(
                path.includes("/assistant/chat") ? 85000 : 20000,
              ),
            ])
          : AbortSignal.timeout(
              path.includes("/assistant/chat") ? 85000 : 20000,
            ),
      });
    } catch (error) {
      throw new Error(
        (error as Error).name === "TimeoutError"
          ? "The request took too long. Please try again."
          : "Unable to connect. Check your connection and try again.",
      );
    }
    if (!response.ok) {
      const body = await response
        .json()
        .catch(() => ({ error: response.statusText }));
      if (response.status === 401)
        window.dispatchEvent(new Event("busbd:session-expired"));
      throw new Error(body.error || body.message || response.statusText);
    }
    const value =
      response.status === 204 ? (undefined as T) : await response.json();
    if (method !== "GET") invalidateReads();
    else if (ttl && generation === current)
      reads.set(key, { until: Date.now() + ttl, value });
    return value as T;
  };
  const promise = work();
  if (method === "GET") pending.set(key, promise);
  try {
    return await promise;
  } finally {
    if (pending.get(key) === promise) pending.delete(key);
  }
}

export const api = {
  assistantStatus: () =>
    request<{ enabled: boolean; model: string }>("/api/assistant/status"),
  chat: (message: string, sessionId?: string, signal?: AbortSignal) =>
    request<any>("/api/assistant/chat", {
      method: "POST",
      body: JSON.stringify({ message, sessionId }),
      signal,
    }),
  confirmAction: (action: string) =>
    request<any>(`/api/assistant/actions/${action}/confirm`, {
      method: "POST",
    }),
  operation: (name: string, page = 0) =>
    request<any[]>(`/api/operations/${name}?page=${page}&size=25`),
  mutate: (path: string, method: string, payload: object = {}) =>
    request<any>(path, { method, body: JSON.stringify(payload) }),
  operators: () => request<any[]>("/api/public/operators"),
  routes: () => request<any[]>("/api/public/routes"),
  summary: () =>
    request<Record<string, number | string>>("/api/public/summary"),
  trips: (origin = "", destination = "", date = "") =>
    request<Trip[]>(
      `/api/public/trips?origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}${date ? `&date=${encodeURIComponent(date)}` : ""}`,
    ),
  seats: (tripId: string) =>
    request<{
      seats: Seat[];
      seatCount: number;
      coachType: string;
      seatLayout: string;
      lockMinutes: number;
    }>(`/api/trips/${tripId}/seats`),
  hold: (tripId: string, seats: string[], ownerEmail: string) =>
    request<{ id: string; expiresAt: string }>("/api/seat-holds", {
      method: "POST",
      body: JSON.stringify({ tripId, seats, ownerEmail }),
    }),
  book: (payload: {
    holdId: string;
    passengerName: string;
    passengerEmail: string;
    passengerPhone: string;
    paymentProvider: string;
    boardingPoint?: string;
    droppingPoint?: string;
    promoCode?: string;
    idempotencyKey?: string;
    passengers?: PassengerInput[];
  }) => {
    return request<BookingView>("/api/bookings", {
      method: "POST",
      headers: payload.idempotencyKey
        ? { "Idempotency-Key": payload.idempotencyKey }
        : {},
      body: JSON.stringify(payload),
    });
  },
  booking: (reference: string, email: string) =>
    request<BookingView>(
      `/api/bookings/${encodeURIComponent(reference)}?email=${encodeURIComponent(email.trim())}`,
    ),
  myBookings: () => request<BookingView[]>("/api/bookings"),
  cancelBooking: (reference: string, reason = "Passenger cancellation") =>
    request<BookingView>(
      `/api/bookings/${encodeURIComponent(reference)}/cancel`,
      { method: "POST", body: JSON.stringify({ reason }) },
    ),
  verifyTicket: (ticketToken: string) =>
    request<Record<string, unknown>>("/api/tickets/verify", {
      method: "POST",
      body: JSON.stringify({ token: ticketToken }),
    }),
  locations: () => request<Location[]>("/api/tracking/locations"),
  tripTracking: (tripId: string) =>
    request<Record<string, unknown>>(`/api/tracking/trips/${tripId}`),
  complaint: (payload: object) =>
    request("/api/complaints", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  logout: () => request("/api/auth/logout", { method: "POST" }),
  authOptions: () => request<{ demoEnabled: boolean }>("/api/auth/options"),
  demoLogin: (role: "passenger" | "admin") =>
    request<{ token: string; user: User }>(`/api/auth/demo/${role}`, {
      method: "POST",
    }),
  login: (email: string, password: string) =>
    request<{ token: string; user: User; message?: string }>(
      "/api/auth/login",
      { method: "POST", body: JSON.stringify({ email, password }) },
    ),
  register: (payload: {
    fullName: string;
    email: string;
    password: string;
    phone: string;
    preferredLanguage: string;
  }) =>
    request<{ token: string; user: User; message: string }>(
      "/api/auth/register",
      { method: "POST", body: JSON.stringify(payload) },
    ),
  me: () => request<User>("/api/auth/me"),
  updateProfile: (payload: Partial<User>) =>
    request<User>("/api/auth/me", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  driverAssignments: () =>
    request<DriverAssignment[]>("/api/driver/assignments"),
  startTrip: (tripId: string) =>
    request<DriverAssignment>(`/api/driver/trips/${tripId}/start`, {
      method: "POST",
    }),
  endTrip: (tripId: string) =>
    request<DriverAssignment>(`/api/driver/trips/${tripId}/end`, {
      method: "POST",
    }),
  driverLocation: (payload: {
    busId: string;
    tripId: string;
    latitude: number;
    longitude: number;
    speedKph: number;
    heading: number;
  }) =>
    request<Location>("/api/tracking/locations", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  driverIncident: (payload: {
    tripId: string;
    category: string;
    message: string;
    severity: string;
  }) =>
    request("/api/driver/incidents", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  overview: () => request<Record<string, number>>("/api/operations/overview"),
  buses: () => request<any[]>("/api/operations/buses"),
  bookings: () => request<any[]>("/api/operations/bookings"),
  complaints: () => request<any[]>("/api/operations/complaints"),
};
