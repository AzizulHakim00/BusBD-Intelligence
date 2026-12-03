package com.busbd.intelligence.config;

import com.busbd.intelligence.domain.*;
import com.busbd.intelligence.repository.PlatformStore;
import com.busbd.intelligence.service.PlatformChanges;
import java.time.*;
import java.util.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@ConditionalOnProperty(name = "busbd.demo-mode", havingValue = "true")
public class DemoSchedule {
  private static final ZoneId DHAKA = ZoneId.of("Asia/Dhaka");
  private static final List<String> DEMO_BUSES =
      List.of("DHAKA-METRO-B-15-2088", "DHAKA-METRO-B-14-1777");
  private final PlatformStore store;
  private final PlatformChanges changes;
  private final Clock clock;

  @org.springframework.beans.factory.annotation.Autowired
  public DemoSchedule(PlatformStore store, PlatformChanges changes) {
    this(store, changes, Clock.systemUTC());
  }

  DemoSchedule(PlatformStore store, PlatformChanges changes, Clock clock) {
    this.store = store;
    this.changes = changes;
    this.clock = clock;
  }

  @EventListener(ApplicationReadyEvent.class)
  @Scheduled(fixedDelay = 3600000, initialDelay = 60000)
  @Transactional
  public void refresh() {
    LocalDate today = LocalDate.now(clock.withZone(DHAKA));
    boolean changed = false;
    for (String registration : DEMO_BUSES) {
      var found =
          store.buses().stream()
              .filter(b -> registration.equals(b.getRegistrationNumber()))
              .findFirst();
      if (found.isEmpty()) continue;
      Bus bus = store.lockedBus(found.get().getId());
      if (!bus.isActive()) continue;
      List<Trip> trips = new ArrayList<>(store.trips());
      var template = trips.stream().filter(t -> bus.getId().equals(t.getBusId())).findFirst();
      if (template.isEmpty()) continue;
      Trip source = template.get();
      Duration duration = Duration.between(source.getDepartureTime(), source.getArrivalTime());
      for (int day = 1; day <= 7; day++) {
        LocalDate date = today.plusDays(day);
        // Preserve each existing departure, cancellation, seat allocation and booking.
        if (trips.stream()
            .anyMatch(
                t ->
                    bus.getId().equals(t.getBusId())
                        && date.equals(
                            t.getDepartureTime().atZoneSameInstant(DHAKA).toLocalDate()))) continue;
        OffsetDateTime departure =
            date.atTime(18, registration.equals(DEMO_BUSES.getFirst()) ? 0 : 45)
                .atZone(DHAKA)
                .toOffsetDateTime();
        OffsetDateTime arrival = departure.plus(duration);
        if (trips.stream()
            .anyMatch(
                t ->
                    !"CANCELLED".equals(t.getStatus())
                        && (bus.getId().equals(t.getBusId())
                            || source.getDriverId() != null
                                && source.getDriverId().equals(t.getDriverId()))
                        && departure.isBefore(t.getArrivalTime())
                        && arrival.isAfter(t.getDepartureTime()))) continue;
        Trip trip =
            new Trip(
                bus.getId(),
                source.getRouteId(),
                source.getDriverId(),
                departure,
                arrival,
                source.getFare(),
                bus.getSeatCount());
        trip.setBoardingPoint(source.getBoardingPoint());
        trip.setDroppingPoint(source.getDroppingPoint());
        store.save(trip);
        trips.add(trip);
        changed = true;
      }
    }
    if (changed) changes.invalidate();
  }
}
