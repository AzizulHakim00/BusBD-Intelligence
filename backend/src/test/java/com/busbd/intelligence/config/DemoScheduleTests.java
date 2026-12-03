package com.busbd.intelligence.config;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.busbd.intelligence.domain.*;
import com.busbd.intelligence.repository.PlatformStore;
import com.busbd.intelligence.service.PlatformChanges;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;

class DemoScheduleTests {
  private final PlatformStore store = mock(PlatformStore.class);
  private final PlatformChanges changes = mock(PlatformChanges.class);
  private final List<Trip> trips = new ArrayList<>();
  private final Bus bus = new Bus(UUID.randomUUID(), "DHAKA-METRO-B-15-2088", "Coach", "AC", 40);
  private final UUID route = UUID.randomUUID(), driver = UUID.randomUUID();
  private final Clock clock = Clock.fixed(Instant.parse("2026-12-31T20:00:00Z"), ZoneOffset.UTC);

  private DemoSchedule schedule() {
    bus.setId(UUID.randomUUID());
    Trip old =
        new Trip(
            bus.getId(),
            route,
            driver,
            OffsetDateTime.parse("2026-12-01T18:00:00+06:00"),
            OffsetDateTime.parse("2026-12-02T02:40:00+06:00"),
            new BigDecimal("1600"),
            40);
    trips.addFirst(old);
    when(store.buses()).thenReturn(List.of(bus));
    when(store.lockedBus(bus.getId())).thenReturn(bus);
    when(store.trips()).thenAnswer(i -> new ArrayList<>(trips));
    when(store.save(any(Trip.class)))
        .thenAnswer(
            i -> {
              Trip t = i.getArgument(0);
              trips.add(t);
              return t;
            });
    return new DemoSchedule(store, changes, clock);
  }

  @Test
  void replenishesFutureBangladeshDatesAcrossUtcYearBoundaryWithoutDuplicates() {
    DemoSchedule schedule = schedule();
    schedule.refresh();
    assertEquals(8, trips.size());
    assertEquals(LocalDate.of(2027, 1, 2), trips.get(1).getDepartureTime().toLocalDate());
    assertEquals(ZoneOffset.ofHours(6), trips.get(1).getDepartureTime().getOffset());
    schedule.refresh();
    assertEquals(8, trips.size());
    verify(changes, times(1)).invalidate();
  }

  @Test
  void preservesCancelledDeparturesAndTheirInventory() {
    DemoSchedule schedule = schedule();
    Trip cancelled =
        new Trip(
            bus.getId(),
            route,
            driver,
            OffsetDateTime.parse("2027-01-02T22:30:00+06:00"),
            OffsetDateTime.parse("2027-01-03T07:10:00+06:00"),
            BigDecimal.TEN,
            12);
    cancelled.setStatus("CANCELLED");
    trips.add(cancelled);
    schedule.refresh();
    assertEquals(8, trips.size());
    assertEquals(12, cancelled.getAvailableSeats());
    assertEquals("CANCELLED", cancelled.getStatus());
    assertEquals(
        1,
        trips.stream()
            .filter(t -> t.getDepartureTime().toLocalDate().equals(LocalDate.of(2027, 1, 2)))
            .count());
  }

  @Test
  void skipsDepartureWhenDriverAlreadyAssignedToAnotherBus() {
    DemoSchedule schedule = schedule();
    Trip other =
        new Trip(
            UUID.randomUUID(),
            route,
            driver,
            OffsetDateTime.parse("2027-01-02T17:00:00+06:00"),
            OffsetDateTime.parse("2027-01-03T03:00:00+06:00"),
            BigDecimal.TEN,
            40);
    trips.add(other);
    schedule.refresh();
    assertFalse(
        trips.stream()
            .anyMatch(
                t ->
                    bus.getId().equals(t.getBusId())
                        && t.getDepartureTime().toLocalDate().equals(LocalDate.of(2027, 1, 2))));
  }
}
