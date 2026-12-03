package com.busbd.intelligence.service;

import com.busbd.intelligence.domain.*;
import com.busbd.intelligence.repository.PlatformStore;
import java.time.LocalDate;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

@Service
public class PublicDataService {
  private final PlatformStore store;
  private final boolean demo;
  private final String database;

  public PublicDataService(
      PlatformStore store,
      @Value("${busbd.demo-mode:false}") boolean demo,
      @Value("${spring.datasource.url:}") String database) {
    this.store = store;
    this.demo = demo;
    this.database = database;
  }

  @Cacheable("summary")
  public Map<String, Object> summary() {
    Set<String> districts = new HashSet<>();
    for (var r : store.routes()) {
      districts.add(r.getOrigin());
      districts.add(r.getDestination());
    }
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("districtsConnected", districts.size());
    out.put(
        "verifiedOperators",
        store.operators().stream().filter(TransportOperator::isApproved).count());
    out.put("buses", store.count(Bus.class));
    out.put(
        "scheduledTrips",
        store.futureTrips().stream().filter(t -> "SCHEDULED".equals(t.getStatus())).count());
    out.put("networkStatus", "AVAILABLE");
    out.put("etaModel", "SCHEDULE_BASELINE");
    out.put("simulation", demo);
    out.put("persistent", database.startsWith("jdbc:postgresql:"));
    out.put(
        "storage",
        database.startsWith("jdbc:postgresql:") ? "POSTGRES_PERSISTENT" : "DEMO_IN_MEMORY");
    out.put("seatLocking", "REDIS_REQUIRED");
    return out;
  }

  @Cacheable(value = "catalog", key = "'operators'")
  public List<TransportOperator> operators() {
    return store.operators();
  }

  @Cacheable(value = "catalog", key = "'routes'")
  public List<RoutePlan> routes() {
    return store.routes();
  }

  @Cacheable("trips")
  public List<Map<String, Object>> trips(
      String origin, String destination, LocalDate date, int page, int size) {
    return store.searchTrips(origin, destination, date, page, size).stream()
        .map(
            row -> {
              Trip t = (Trip) row[0];
              Bus b = (Bus) row[1];
              RoutePlan r = (RoutePlan) row[2];
              TransportOperator o = (TransportOperator) row[3];
              Map<String, Object> v = new LinkedHashMap<>();
              v.put("id", t.getId());
              v.put("busId", b.getId());
              v.put("operatorId", o.getId());
              v.put("operator", o.getName());
              v.put("bus", b.getModel());
              v.put("registrationNumber", b.getRegistrationNumber());
              v.put("coachType", b.getCoachType());
              v.put("seatLayout", b.getSeatLayout());
              v.put("amenities", csv(b.getAmenities()));
              v.put("origin", r.getOrigin());
              v.put("destination", r.getDestination());
              v.put("stops", csv(r.getStopsCsv()));
              v.put(
                  "boardingPoints",
                  points(r.getBoardingPointsCsv(), t.getBoardingPoint(), r.getOrigin()));
              v.put(
                  "droppingPoints",
                  points(r.getDroppingPointsCsv(), t.getDroppingPoint(), r.getDestination()));
              v.put("departureTime", t.getDepartureTime());
              v.put("arrivalTime", t.getArrivalTime());
              v.put("fare", t.getFare());
              v.put("availableSeats", t.getAvailableSeats());
              v.put("delayRisk", t.getDelayRisk());
              v.put("status", t.getStatus());
              v.put("boardingPoint", t.getBoardingPoint());
              v.put("droppingPoint", t.getDroppingPoint());
              return v;
            })
        .toList();
  }

  private List<String> csv(String v) {
    return v == null || v.isBlank()
        ? List.of()
        : Arrays.stream(v.split(",")).map(String::trim).filter(s -> !s.isBlank()).toList();
  }

  private List<String> points(String csv, String point, String fallback) {
    Set<String> values = new LinkedHashSet<>(csv(csv));
    if (point != null && !point.isBlank()) values.add(point);
    if (values.isEmpty()) values.add(fallback);
    return new ArrayList<>(values);
  }
}
