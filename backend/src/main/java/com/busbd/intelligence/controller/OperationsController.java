package com.busbd.intelligence.controller;

import com.busbd.intelligence.domain.*;
import com.busbd.intelligence.repository.PlatformStore;
import com.busbd.intelligence.service.*;
import jakarta.transaction.Transactional;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/operations")
@Transactional
@PreAuthorize("hasAnyRole('OPERATOR_STAFF','FLEET_MANAGER','SUPER_ADMIN','SUPPORT_AGENT')")
public class OperationsController {
  public record BusRequest(
      @NotNull UUID operatorId,
      @NotBlank @Size(max = 120) String registrationNumber,
      @NotBlank @Size(max = 160) String model,
      @NotBlank String coachType,
      @Min(1) @Max(100) int seatCount) {}

  public record RouteRequest(
      @NotBlank String origin,
      @NotBlank String destination,
      @Positive double distanceKm,
      String stopsCsv) {}

  public record TripRequest(
      @NotNull UUID busId,
      @NotNull UUID routeId,
      UUID driverId,
      @NotNull OffsetDateTime departureTime,
      @NotNull OffsetDateTime arrivalTime,
      @NotNull @Positive BigDecimal fare) {}

  public record StatusRequest(@NotBlank String status) {}

  private final PlatformStore store;
  private final OperationsService scope;
  private final PlatformChanges changes;
  private final BookingService booking;

  public OperationsController(
      PlatformStore store,
      OperationsService scope,
      PlatformChanges changes,
      BookingService booking) {
    this.store = store;
    this.scope = scope;
    this.changes = changes;
    this.booking = booking;
  }

  private <T> List<T> page(List<T> list, int page, int size) {
    if (page < 0 || page > 10000 || size < 1 || size > 100)
      throw new IllegalArgumentException("Invalid page or size");
    return list.stream().skip((long) page * size).limit(size).toList();
  }

  @GetMapping("/overview")
  public Map<String, Object> overview(Authentication auth) {
    var bookings = scope.bookings(auth);
    return Map.of(
        "operators",
        scope.admin(auth) ? store.count(TransportOperator.class) : 1,
        "buses",
        scope.buses(auth).size(),
        "routes",
        store.count(RoutePlan.class),
        "trips",
        scope.trips(auth).size(),
        "bookings",
        bookings.size(),
        "openComplaints",
        scope.complaints(auth).stream().filter(c -> !"RESOLVED".equals(c.getStatus())).count(),
        "revenue",
        bookings.stream()
            .filter(b -> "CONFIRMED".equals(b.getStatus()))
            .map(Booking::getTotalAmount)
            .reduce(BigDecimal.ZERO, BigDecimal::add));
  }

  @GetMapping("/buses")
  public List<Bus> buses(
      Authentication a,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "50") int size) {
    return page(scope.buses(a), page, size);
  }

  @GetMapping("/trips")
  public List<Trip> trips(
      Authentication a,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "50") int size) {
    return page(scope.trips(a), page, size);
  }

  @GetMapping("/bookings")
  public List<Booking> bookings(
      Authentication a,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "50") int size) {
    return page(scope.bookings(a), page, size);
  }

  @GetMapping("/complaints")
  public List<Complaint> complaints(
      Authentication a,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "50") int size) {
    return page(scope.complaints(a), page, size);
  }

  @GetMapping("/drivers")
  public List<DriverProfile> drivers(Authentication a) {
    return store.drivers().stream()
        .filter(d -> scope.admin(a) || Objects.equals(d.getOperatorId(), scope.operator(a)))
        .toList();
  }

  @GetMapping("/counters")
  public List<Counter> counters(Authentication a) {
    return store.counters().stream()
        .filter(c -> scope.admin(a) || Objects.equals(c.getOperatorId(), scope.operator(a)))
        .toList();
  }

  @GetMapping("/audit")
  @PreAuthorize("hasRole('SUPER_ADMIN')")
  public List<AuditLog> audit() {
    return store.audits();
  }

  @PostMapping("/buses")
  @PreAuthorize("hasAnyRole('SUPER_ADMIN','OPERATOR_STAFF','FLEET_MANAGER')")
  public Bus createBus(@Valid @RequestBody BusRequest r, Authentication a) {
    scope.requireOperator(a, r.operatorId());
    if (store.operators().stream().noneMatch(o -> o.getId().equals(r.operatorId())))
      throw new IllegalArgumentException("Operator not found");
    Bus b =
        store.save(
            new Bus(
                r.operatorId(), r.registrationNumber(), r.model(), r.coachType(), r.seatCount()));
    note(a, "BUS_CREATED", b.getId());
    changes.invalidate();
    return b;
  }

  @PutMapping("/buses/{id}")
  @PreAuthorize("hasAnyRole('SUPER_ADMIN','OPERATOR_STAFF','FLEET_MANAGER')")
  public Bus updateBus(@PathVariable UUID id, @Valid @RequestBody BusRequest r, Authentication a) {
    Bus b = store.bus(id).orElseThrow();
    scope.requireOperator(a, b.getOperatorId());
    scope.requireOperator(a, r.operatorId());
    if (b.getSeatCount() != r.seatCount()
        && store.trips().stream().anyMatch(t -> t.getBusId().equals(id)))
      throw new IllegalArgumentException(
          "Capacity cannot change while this bus has scheduled/history trips");
    b.setModel(r.model());
    b.setRegistrationNumber(r.registrationNumber());
    b.setCoachType(r.coachType());
    b.setSeatCount(r.seatCount());
    store.save(b);
    note(a, "BUS_UPDATED", id);
    changes.invalidate();
    return b;
  }

  @PostMapping("/routes")
  @PreAuthorize("hasAnyRole('SUPER_ADMIN','OPERATOR_STAFF')")
  public RoutePlan route(@Valid @RequestBody RouteRequest r, Authentication a) {
    if (r.origin().equalsIgnoreCase(r.destination()))
      throw new IllegalArgumentException("Choose different cities");
    var route =
        store.save(new RoutePlan(r.origin(), r.destination(), r.distanceKm(), r.stopsCsv()));
    note(a, "ROUTE_CREATED", route.getId());
    changes.invalidate();
    return route;
  }

  @PostMapping("/trips")
  @PreAuthorize("hasAnyRole('SUPER_ADMIN','OPERATOR_STAFF','FLEET_MANAGER')")
  public Trip trip(@Valid @RequestBody TripRequest r, Authentication a) {
    var bus = store.bus(r.busId()).orElseThrow();
    scope.requireOperator(a, bus.getOperatorId());
    if (!bus.isActive()
        || !r.departureTime().isAfter(OffsetDateTime.now())
        || !r.arrivalTime().isAfter(r.departureTime()))
      throw new IllegalArgumentException("Invalid trip schedule");
    store.route(r.routeId()).orElseThrow();
    if (r.driverId() != null)
      store.drivers().stream()
          .filter(
              d -> d.getId().equals(r.driverId()) && d.getOperatorId().equals(bus.getOperatorId()))
          .findFirst()
          .orElseThrow(() -> new IllegalArgumentException("Driver belongs to another operator"));
    if (store.trips().stream()
        .anyMatch(
            t ->
                !"CANCELLED".equals(t.getStatus())
                    && t.getDepartureTime().isBefore(r.arrivalTime())
                    && t.getArrivalTime().isAfter(r.departureTime())
                    && (t.getBusId().equals(r.busId())
                        || (r.driverId() != null && r.driverId().equals(t.getDriverId())))))
      throw new IllegalArgumentException("Bus or driver already has an overlapping trip");
    var trip =
        store.save(
            new Trip(
                r.busId(),
                r.routeId(),
                r.driverId(),
                r.departureTime(),
                r.arrivalTime(),
                r.fare(),
                bus.getSeatCount()));
    note(a, "TRIP_CREATED", trip.getId());
    changes.invalidate();
    return trip;
  }

  @PatchMapping("/trips/{id}")
  @PreAuthorize("hasAnyRole('SUPER_ADMIN','OPERATOR_STAFF','FLEET_MANAGER')")
  public Trip status(@PathVariable UUID id, @Valid @RequestBody StatusRequest r, Authentication a) {
    scope.requireTrip(a, id);
    var t = store.lockedTrip(id);
    if (!Set.of("SCHEDULED", "CANCELLED").contains(r.status()))
      throw new IllegalArgumentException("Use driver workflow for start/end");
    if (!store.bookingsForTrip(id).isEmpty())
      throw new IllegalStateException("Cancel passenger bookings before changing this trip");
    if (!t.getDepartureTime().isAfter(OffsetDateTime.now()))
      throw new IllegalStateException("Past trips cannot be reopened");
    t.setStatus(r.status());
    store.save(t);
    note(a, "TRIP_STATUS_" + r.status(), id);
    changes.invalidate();
    return t;
  }

  @PatchMapping("/complaints/{id}")
  public Complaint complaint(
      @PathVariable UUID id, @Valid @RequestBody StatusRequest r, Authentication a) {
    var c =
        scope.complaints(a).stream()
            .filter(item -> item.getId().equals(id))
            .findFirst()
            .orElseThrow(() -> new SecurityException("Case outside your workspace"));
    if (!Set.of("OPEN", "IN_PROGRESS", "RESOLVED").contains(r.status()))
      throw new IllegalArgumentException("Invalid case status");
    c.setStatus(r.status());
    store.save(c);
    note(a, "SUPPORT_" + r.status(), id);
    return c;
  }

  @PostMapping("/bookings/{reference}/cancel")
  public Map<String, Object> cancel(@PathVariable String reference, Authentication a) {
    var b = store.bookingByReference(reference).orElseThrow();
    scope.requireTrip(a, b.getTripId());
    return booking.cancel(reference, a.getName(), true, "Operations cancellation");
  }

  private void note(Authentication a, String action, UUID id) {
    store.save(
        new AuditLog(
            a.getName(),
            action,
            "Operations",
            id.toString(),
            "Recorded by the operations workspace"));
  }
}
