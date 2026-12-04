package com.busbd.intelligence.service;

import static org.junit.jupiter.api.Assertions.*;

import com.busbd.intelligence.domain.RoutePlan;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

class RoadRouteServiceTests {
  private final RoadRouteService service = new RoadRouteService(new ObjectMapper());

  @Test
  void dhakaChattogramFollowsRoadsWithDistanceBasedProgress() {
    var route = new RoutePlan("Dhaka", "Chattogram", 264, "Dhaka,Cumilla,Feni,Chattogram");
    var road = service.road(route).orElseThrow();
    assertTrue(road.roadMatched());
    assertTrue(road.points().size() > 1000);
    assertTrue(road.lengthKm() > 250 && road.lengthKm() < 300);
    var middle = road.at(road.lengthKm() * .5);
    var recovered = road.project(middle.point());
    assertEquals(road.lengthKm() * .5, recovered.distanceKm(), .01);
    assertTrue(recovered.deviationKm() < .01);
    assertEquals(4, road.stops().size());
    assertEquals("Dhaka", road.stops().getFirst().name());
    assertEquals("Chattogram", road.stops().getLast().name());
  }

  @Test
  void reverseRouteKeepsOppositeDirectionAndBothEndpoints() {
    var forward =
        service
            .road(new RoutePlan("Dhaka", "Sylhet", 240, "Dhaka,Bhairab,Sreemangal,Sylhet"))
            .orElseThrow();
    var reverse =
        service
            .road(new RoutePlan("Sylhet", "Dhaka", 240, "Sylhet,Sreemangal,Bhairab,Dhaka"))
            .orElseThrow();
    assertTrue(reverse.roadMatched());
    assertEquals(forward.points().getFirst(), reverse.points().getLast());
    assertEquals(forward.lengthKm(), reverse.lengthKm(), .001);
  }

  @Test
  void unknownStopsDoNotInventRoads() {
    assertTrue(
        service
            .road(new RoutePlan("Dhaka", "Unknown District", 100, "Dhaka,Unknown District"))
            .isEmpty());
    var guide = service.road(new RoutePlan("Feni", "Sylhet", 100, "Feni,Sylhet")).orElseThrow();
    assertFalse(guide.roadMatched());
    assertEquals(
        "Stop-to-stop guide",
        service.view(new RoutePlan("Feni", "Sylhet", 100, "Feni,Sylhet")).get("source"));
  }
}
