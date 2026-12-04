package com.busbd.intelligence.service;

import com.busbd.intelligence.domain.*;
import com.busbd.intelligence.repository.DriverProfileRepository;
import com.busbd.intelligence.repository.PlatformStore;
import jakarta.transaction.Transactional;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;

@Service
@Transactional
public class TrackingService {
  @org.springframework.beans.factory.annotation.Value("${busbd.demo-mode:false}")
  private boolean demoMode;

  private final PlatformStore store;
  private final DriverProfileRepository drivers;
  private final SimpMessagingTemplate messaging;
  private final RoadRouteService roads;

  public TrackingService(
      PlatformStore store,
      DriverProfileRepository drivers,
      SimpMessagingTemplate messaging,
      RoadRouteService roads) {
    this.store = store;
    this.drivers = drivers;
    this.messaging = messaging;
    this.roads = roads;
  }

  public Map<String, Object> updateAuthorized(
      Authentication authentication,
      UUID busId,
      UUID tripId,
      double lat,
      double lng,
      double speed,
      double heading) {
    if (authentication == null || !authentication.isAuthenticated())
      throw new SecurityException("Driver authentication is required");
    Trip trip = store.trip(tripId).orElseThrow(() -> new NoSuchElementException("Trip not found"));
    if (!trip.getBusId().equals(busId))
      throw new IllegalArgumentException("This bus is not assigned to the selected trip");
    boolean privileged =
        authentication.getAuthorities().stream()
            .anyMatch(
                a -> Set.of("ROLE_SUPER_ADMIN", "ROLE_FLEET_MANAGER").contains(a.getAuthority()));
    if (!privileged) {
      UserAccount user =
          store
              .userByEmail(authentication.getName())
              .orElseThrow(() -> new SecurityException("Driver account not found"));
      DriverProfile driver =
          drivers
              .findByUserId(user.getId())
              .orElseThrow(
                  () -> new SecurityException("Driver profile is not linked to this account"));
      if (!Objects.equals(trip.getDriverId(), driver.getId()))
        throw new SecurityException("This trip is assigned to another driver");
    }
    validateCoordinates(lat, lng, speed, heading);
    return persist(busId, tripId, lat, lng, speed, heading, false);
  }

  public List<Map<String, Object>> current() {
    return store.latestLocations().stream().map(this::view).toList();
  }

  public Map<String, Object> trip(UUID tripId) {
    Trip trip = store.trip(tripId).orElseThrow(() -> new NoSuchElementException("Trip not found"));
    Bus bus = store.bus(trip.getBusId()).orElseThrow();
    RoutePlan route = store.route(trip.getRouteId()).orElseThrow();
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("tripId", trip.getId());
    map.put("busId", bus.getId());
    map.put("status", trip.getStatus());
    map.put("origin", route.getOrigin());
    map.put("destination", route.getDestination());
    map.put("stops", csv(route.getStopsCsv()));
    map.put("registrationNumber", bus.getRegistrationNumber());
    map.put("bus", bus.getModel());
    map.put("route", roads.view(route));
    map.put(
        "latestLocation",
        store
            .latestLocation(bus.getId())
            .filter(location -> tripId.equals(location.getTripId()))
            .map(this::view)
            .orElse(null));
    return map;
  }

  @Scheduled(fixedDelay = 8000, initialDelay = 5000)
  public void simulate() {
    if (!demoMode) return;
    List<Trip> candidates =
        store.futureTrips().stream().filter(t -> "SCHEDULED".equals(t.getStatus())).toList();
    Set<UUID> simulated = new HashSet<>();
    for (Trip trip : candidates) {
      if (!simulated.add(trip.getBusId()) || simulated.size() > 3) continue;
      RoutePlan route = store.route(trip.getRouteId()).orElse(null);
      if (route == null) continue;
      var road = roads.road(route).filter(RoadRouteService.Road::roadMatched).orElse(null);
      if (road == null) continue;
      VehicleLocation previous = store.latestLocation(trip.getBusId()).orElse(null);
      long elapsed =
          previous == null
              ? 8
              : Math.max(0, Duration.between(previous.getRecordedAt(), Instant.now()).toSeconds());
      if (previous != null && !previous.isSimulation() && elapsed < 60) continue;
      double distance = road.lengthKm() * (.08 + .04 * simulated.size());
      if (previous != null && trip.getId().equals(previous.getTripId())) {
        var projection =
            road.project(
                new RoadRouteService.Point(previous.getLatitude(), previous.getLongitude()));
        if (projection.deviationKm() < 5) distance = projection.distanceKm();
      }
      double next = Math.min(road.lengthKm(), distance + 52 * Math.min(16, elapsed) / 3600d);
      var position = road.at(next);
      persist(
          trip.getBusId(),
          trip.getId(),
          position.point().latitude(),
          position.point().longitude(),
          next >= road.lengthKm() ? 0 : 52,
          position.heading(),
          true);
    }
  }

  private Map<String, Object> persist(
      UUID busId,
      UUID tripId,
      double lat,
      double lng,
      double speed,
      double heading,
      boolean simulation) {
    VehicleLocation previous = store.latestLocation(busId).orElse(null);
    VehicleLocation location = new VehicleLocation(busId, tripId, lat, lng, speed, heading);
    double anomaly = speed > 110 ? .95 : speed < 1 ? .28 : .05;
    if (previous != null) {
      long seconds =
          Math.max(1, Duration.between(previous.getRecordedAt(), Instant.now()).toSeconds());
      double jumpKph =
          distanceKm(previous.getLatitude(), previous.getLongitude(), lat, lng) / (seconds / 3600d);
      if (jumpKph > 160) anomaly = Math.max(anomaly, .92);
    }
    location.setAnomalyScore(anomaly);
    location.setSimulation(simulation);
    store.save(location);
    Map<String, Object> event = view(location);
    messaging.convertAndSend("/topic/locations", event);
    return event;
  }

  private Map<String, Object> view(VehicleLocation location) {
    Trip trip = store.trip(location.getTripId()).orElse(null);
    Bus bus = trip == null ? null : store.bus(trip.getBusId()).orElse(null);
    RoutePlan route = trip == null ? null : store.route(trip.getRouteId()).orElse(null);
    Instant recorded = Optional.ofNullable(location.getRecordedAt()).orElse(Instant.now());
    long staleSeconds = Math.max(0, Duration.between(recorded, Instant.now()).toSeconds());
    RouteMetrics metrics =
        route == null
            ? new RouteMetrics(0, "Unknown", false)
            : metrics(route, location.getLatitude(), location.getLongitude());
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("busId", location.getBusId());
    map.put("tripId", location.getTripId());
    map.put("latitude", location.getLatitude());
    map.put("longitude", location.getLongitude());
    map.put("speedKph", location.getSpeedKph());
    map.put("heading", location.getHeading());
    map.put("anomalyScore", location.getAnomalyScore());
    map.put("recordedAt", recorded);
    map.put("simulation", location.isSimulation());
    map.put("staleSeconds", staleSeconds);
    map.put("stale", staleSeconds > 30);
    map.put("routeProgress", metrics.progress());
    map.put("nextStop", metrics.nextStop());
    map.put("routeDeviation", metrics.deviation());
    if (route != null) {
      map.put("origin", route.getOrigin());
      map.put("destination", route.getDestination());
    }
    if (bus != null) {
      map.put("bus", bus.getModel());
      map.put("registrationNumber", bus.getRegistrationNumber());
    }
    return map;
  }

  private RouteMetrics metrics(RoutePlan route, double lat, double lng) {
    var road = roads.road(route).orElse(null);
    if (road == null || road.lengthKm() <= 0)
      return new RouteMetrics(0, route.getDestination(), false);
    var position = road.project(new RoadRouteService.Point(lat, lng));
    String nextStop =
        road.stops().stream()
            .filter(stop -> stop.distanceKm() > position.distanceKm() + .2)
            .findFirst()
            .map(RoadRouteService.Stop::name)
            .orElse(route.getDestination());
    return new RouteMetrics(
        Math.max(0, Math.min(1, position.distanceKm() / road.lengthKm())),
        nextStop,
        position.deviationKm() > 5);
  }

  private List<String> csv(String value) {
    if (value == null || value.isBlank()) return List.of();
    return Arrays.stream(value.split(",")).map(String::trim).filter(s -> !s.isBlank()).toList();
  }

  private void validateCoordinates(double lat, double lng, double speed, double heading) {
    if (!Double.isFinite(lat)
        || !Double.isFinite(lng)
        || lat < 20
        || lat > 27
        || lng < 88
        || lng > 93)
      throw new IllegalArgumentException(
          "GPS coordinate is outside the supported Bangladesh service area");
    if (!Double.isFinite(speed) || speed < 0 || speed > 150)
      throw new IllegalArgumentException("Speed must be between 0 and 150 km/h");
    if (!Double.isFinite(heading) || heading < 0 || heading >= 360)
      throw new IllegalArgumentException("Heading must be between 0 and 359 degrees");
  }

  private double distanceKm(double lat1, double lon1, double lat2, double lon2) {
    double earth = 6371;
    double dLat = Math.toRadians(lat2 - lat1);
    double dLon = Math.toRadians(lon2 - lon1);
    double a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2)
            + Math.cos(Math.toRadians(lat1))
                * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLon / 2)
                * Math.sin(dLon / 2);
    return earth * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  private record RouteMetrics(double progress, String nextStop, boolean deviation) {}
}
