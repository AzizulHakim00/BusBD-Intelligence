package com.busbd.intelligence.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.busbd.intelligence.domain.*;
import com.busbd.intelligence.repository.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.test.util.ReflectionTestUtils;

class TrackingMotionTests {
  private final PlatformStore store = mock(PlatformStore.class);
  private final SimpMessagingTemplate messaging = mock(SimpMessagingTemplate.class);
  private final RoadRouteService roads = new RoadRouteService(new ObjectMapper());
  private final TrackingService service =
      new TrackingService(store, mock(DriverProfileRepository.class), messaging, roads);
  private RoutePlan route;
  private Trip trip;
  private VehicleLocation previous;

  @BeforeEach
  void setup() {
    ReflectionTestUtils.setField(service, "demoMode", true);
    route = new RoutePlan("Dhaka", "Chattogram", 264, "Dhaka,Cumilla,Feni,Chattogram");
    route.setId(UUID.randomUUID());
    trip =
        new Trip(
            UUID.randomUUID(),
            route.getId(),
            UUID.randomUUID(),
            OffsetDateTime.now().plusDays(1),
            OffsetDateTime.now().plusDays(1).plusHours(8),
            new java.math.BigDecimal("1600"),
            40);
    trip.setId(UUID.randomUUID());
    var position = roads.road(route).orElseThrow().at(40);
    previous =
        new VehicleLocation(
            trip.getBusId(),
            trip.getId(),
            position.point().latitude(),
            position.point().longitude(),
            52,
            position.heading());
    previous.setSimulation(true);
    previous.setRecordedAt(Instant.now().minusSeconds(8));
    when(store.futureTrips()).thenReturn(List.of(trip));
    when(store.trip(trip.getId())).thenReturn(Optional.of(trip));
    when(store.route(route.getId())).thenReturn(Optional.of(route));
    Bus bus = new Bus();
    bus.setId(trip.getBusId());
    bus.setRegistrationNumber("GPS-TEST");
    bus.setModel("Test coach");
    when(store.bus(trip.getBusId())).thenReturn(Optional.of(bus));
    when(store.latestLocation(trip.getBusId())).thenReturn(Optional.of(previous));
    when(store.save(any(VehicleLocation.class))).thenAnswer(call -> call.getArgument(0));
  }

  @Test
  void demoMovesAtReportedSpeedInsteadOfJumpingBetweenCities() {
    service.simulate();
    var captured = ArgumentCaptor.forClass(VehicleLocation.class);
    verify(store).save(captured.capture());
    var next = captured.getValue();
    double travelled =
        RoadRouteService.distance(
            new RoadRouteService.Point(previous.getLatitude(), previous.getLongitude()),
            new RoadRouteService.Point(next.getLatitude(), next.getLongitude()));
    assertTrue(travelled > .05 && travelled < .3, "Eight seconds must advance metres, not cities");
    assertTrue(next.isSimulation());
    assertTrue(next.getHeading() >= 0 && next.getHeading() < 360);
  }

  @Test
  void freshDriverGpsIsNeverOverwrittenByDemoSimulation() {
    previous.setSimulation(false);
    previous.setRecordedAt(Instant.now());
    service.simulate();
    verify(store, never()).save(any(VehicleLocation.class));
    verifyNoInteractions(messaging);
  }

  @Test
  void locationSourceReflectsTheReportInsteadOfGlobalDemoMode() {
    previous.setSimulation(false);
    when(store.latestLocations()).thenReturn(List.of(previous));
    assertEquals(false, service.current().getFirst().get("simulation"));
    assertTrue(service.trip(trip.getId()).containsKey("route"));
  }
}
