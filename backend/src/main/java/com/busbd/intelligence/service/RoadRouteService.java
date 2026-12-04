package com.busbd.intelligence.service;

import com.busbd.intelligence.domain.RoutePlan;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

@Service
public class RoadRouteService {
  public record Point(double latitude, double longitude) {}

  public record Position(Point point, double heading, double distanceKm, double deviationKm) {}

  public record Stop(String name, Point point, double distanceKm) {}

  public record Road(
      List<Point> points,
      List<Double> distances,
      List<Stop> stops,
      double lengthKm,
      boolean roadMatched) {
    public Position at(double distance) {
      double target = Math.max(0, Math.min(lengthKm, distance));
      int index = Collections.binarySearch(distances, target);
      if (index < 0) index = -index - 1;
      index = Math.max(1, Math.min(points.size() - 1, index));
      Point a = points.get(index - 1), b = points.get(index);
      double length = distances.get(index) - distances.get(index - 1);
      double ratio = length <= 0 ? 0 : (target - distances.get(index - 1)) / length;
      return new Position(
          new Point(
              a.latitude + (b.latitude - a.latitude) * ratio,
              a.longitude + (b.longitude - a.longitude) * ratio),
          bearing(a, b),
          target,
          0);
    }

    public Position project(Point point) {
      double best = Double.MAX_VALUE, along = 0, heading = 0;
      Point closest = points.getFirst();
      double scale = Math.cos(Math.toRadians(point.latitude));
      for (int i = 1; i < points.size(); i++) {
        Point a = points.get(i - 1), b = points.get(i);
        double x = (b.longitude - a.longitude) * scale, y = b.latitude - a.latitude;
        double denominator = x * x + y * y;
        double ratio =
            denominator == 0
                ? 0
                : Math.max(
                    0,
                    Math.min(
                        1,
                        (((point.longitude - a.longitude) * scale) * x
                                + (point.latitude - a.latitude) * y)
                            / denominator));
        Point candidate =
            new Point(
                a.latitude + (b.latitude - a.latitude) * ratio,
                a.longitude + (b.longitude - a.longitude) * ratio);
        double distance = distance(point, candidate);
        if (distance < best) {
          best = distance;
          closest = candidate;
          along = distances.get(i - 1) + (distances.get(i) - distances.get(i - 1)) * ratio;
          heading = bearing(a, b);
        }
      }
      return new Position(closest, heading, along, best);
    }
  }

  private static final Map<String, Point> CITIES =
      Map.ofEntries(
          Map.entry("Dhaka", new Point(23.8103, 90.4125)),
          Map.entry("Cumilla", new Point(23.4607, 91.1809)),
          Map.entry("Feni", new Point(22.9409, 91.4034)),
          Map.entry("Chattogram", new Point(22.3569, 91.7832)),
          Map.entry("Cox's Bazar", new Point(21.4272, 92.0058)),
          Map.entry("Bhairab", new Point(24.0524, 90.9764)),
          Map.entry("Sreemangal", new Point(24.3065, 91.7296)),
          Map.entry("Sylhet", new Point(24.8949, 91.8687)));
  private final Map<String, List<Point>> snapshots = new HashMap<>();
  private final Map<String, Optional<Road>> roads = new ConcurrentHashMap<>();

  public RoadRouteService(ObjectMapper mapper) {
    load(mapper, "Dhaka", "Chattogram", "dhaka-chattogram");
    load(mapper, "Dhaka", "Cox's Bazar", "dhaka-coxs-bazar");
    load(mapper, "Dhaka", "Sylhet", "dhaka-sylhet");
  }

  private void load(ObjectMapper mapper, String origin, String destination, String file) {
    try (var input = new ClassPathResource("tracking-routes/" + file + ".json").getInputStream()) {
      JsonNode document = mapper.readTree(input);
      List<Point> points = new ArrayList<>();
      for (JsonNode point : document.path("coordinates"))
        points.add(new Point(point.get(0).asDouble(), point.get(1).asDouble()));
      if (points.size() < 2) throw new IllegalStateException("Empty road geometry");
      snapshots.put(origin + ">" + destination, List.copyOf(points));
      List<Point> reverse = new ArrayList<>(points);
      Collections.reverse(reverse);
      snapshots.put(destination + ">" + origin, List.copyOf(reverse));
    } catch (Exception exception) {
      throw new IllegalStateException("Cannot load bundled route " + file, exception);
    }
  }

  public Optional<Road> road(RoutePlan route) {
    String key = route.getOrigin() + ">" + route.getDestination() + ":" + route.getStopsCsv();
    return roads.computeIfAbsent(key, unused -> build(route));
  }

  private Optional<Road> build(RoutePlan route) {
    List<String> names = new ArrayList<>();
    names.add(canonical(route.getOrigin()));
    if (route.getStopsCsv() != null)
      Arrays.stream(route.getStopsCsv().split(","))
          .map(String::strip)
          .map(RoadRouteService::canonical)
          .filter(s -> !s.isBlank())
          .forEach(names::add);
    names.add(canonical(route.getDestination()));
    names = names.stream().distinct().toList();
    if (names.stream().anyMatch(name -> !CITIES.containsKey(name))) return Optional.empty();
    List<Point> points = snapshots.get(names.getFirst() + ">" + names.getLast());
    boolean matched = points != null;
    if (points == null) points = names.stream().map(CITIES::get).toList();
    if (points.size() < 2) return Optional.empty();
    List<Double> distances = new ArrayList<>();
    distances.add(0d);
    for (int i = 1; i < points.size(); i++)
      distances.add(distances.getLast() + distance(points.get(i - 1), points.get(i)));
    Road base = new Road(points, List.copyOf(distances), List.of(), distances.getLast(), matched);
    List<Stop> stops =
        names.stream()
            .map(
                name ->
                    new Stop(name, CITIES.get(name), base.project(CITIES.get(name)).distanceKm()))
            .toList();
    boolean outOfOrder = false;
    for (int i = 1; i < stops.size(); i++)
      if (stops.get(i).distanceKm() + .5 < stops.get(i - 1).distanceKm()) outOfOrder = true;
    if (matched
        && (outOfOrder
            || stops.stream().anyMatch(stop -> base.project(stop.point()).deviationKm() > 5))) {
      List<Point> fallback = names.stream().map(CITIES::get).toList();
      List<Double> lengths = new ArrayList<>();
      lengths.add(0d);
      for (int i = 1; i < fallback.size(); i++)
        lengths.add(lengths.getLast() + distance(fallback.get(i - 1), fallback.get(i)));
      List<Stop> guideStops = new ArrayList<>();
      for (int i = 0; i < names.size(); i++)
        guideStops.add(new Stop(names.get(i), fallback.get(i), lengths.get(i)));
      return Optional.of(
          new Road(
              fallback, List.copyOf(lengths), List.copyOf(guideStops), lengths.getLast(), false));
    }
    return Optional.of(
        new Road(points, List.copyOf(distances), stops, distances.getLast(), matched));
  }

  public Map<String, Object> view(RoutePlan route) {
    return road(route)
        .<Map<String, Object>>map(
            road ->
                Map.of(
                    "coordinates",
                    road.points().stream().map(p -> List.of(p.latitude(), p.longitude())).toList(),
                    "stops",
                    road.stops().stream()
                        .map(
                            s ->
                                Map.of(
                                    "name",
                                    s.name(),
                                    "latitude",
                                    s.point().latitude(),
                                    "longitude",
                                    s.point().longitude()))
                        .toList(),
                    "distanceKm",
                    Math.round(road.lengthKm() * 10) / 10d,
                    "roadMatched",
                    road.roadMatched(),
                    "source",
                    road.roadMatched() ? "OSRM / OpenStreetMap snapshot" : "Stop-to-stop guide",
                    "retrievedOn",
                    road.roadMatched() ? "2026-12-04" : ""))
        .orElseGet(
            () ->
                Map.of(
                    "coordinates",
                    List.of(),
                    "stops",
                    List.of(),
                    "roadMatched",
                    false,
                    "source",
                    "Route geometry is not configured for these stops"));
  }

  private static String canonical(String name) {
    String normalized = TravelNames.city(name);
    return CITIES.keySet().stream()
        .filter(city -> city.equalsIgnoreCase(normalized))
        .findFirst()
        .orElse(normalized);
  }

  public static double distance(Point a, Point b) {
    double dLat = Math.toRadians(b.latitude - a.latitude),
        dLon = Math.toRadians(b.longitude - a.longitude);
    double value =
        Math.sin(dLat / 2) * Math.sin(dLat / 2)
            + Math.cos(Math.toRadians(a.latitude))
                * Math.cos(Math.toRadians(b.latitude))
                * Math.sin(dLon / 2)
                * Math.sin(dLon / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(Math.max(0, 1 - value)));
  }

  private static double bearing(Point a, Point b) {
    double longitude = Math.toRadians(b.longitude - a.longitude),
        lat1 = Math.toRadians(a.latitude),
        lat2 = Math.toRadians(b.latitude);
    return (Math.toDegrees(
                Math.atan2(
                    Math.sin(longitude) * Math.cos(lat2),
                    Math.cos(lat1) * Math.sin(lat2)
                        - Math.sin(lat1) * Math.cos(lat2) * Math.cos(longitude)))
            + 360)
        % 360;
  }
}
