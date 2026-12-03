package com.busbd.intelligence.controller;

import com.busbd.intelligence.domain.*;
import com.busbd.intelligence.repository.PlatformStore;
import com.busbd.intelligence.service.PublicDataService;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/public")
public class PublicController {
  private final PlatformStore store;
  private final PublicDataService data;
  private final String databaseUrl;
  private final String redisUrl;

  public PublicController(
      PlatformStore store,
      PublicDataService data,
      @Value("${spring.datasource.url:}") String databaseUrl,
      @Value("${spring.data.redis.url:}") String redisUrl) {
    this.store = store;
    this.data = data;
    this.databaseUrl = databaseUrl;
    this.redisUrl = redisUrl;
  }

  @GetMapping("/summary")
  public Map<String, Object> summary() {
    return data.summary();
  }

  @GetMapping("/operators")
  public List<TransportOperator> operators() {
    return data.operators();
  }

  @GetMapping("/routes")
  public List<RoutePlan> routes() {
    return data.routes();
  }

  @GetMapping("/trips")
  public List<Map<String, Object>> trips(
      @RequestParam(defaultValue = "") String origin,
      @RequestParam(defaultValue = "") String destination,
      @RequestParam(required = false) java.time.LocalDate date,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "50") int size) {
    if (page < 0 || page > 10000 || size < 1 || size > 100)
      throw new IllegalArgumentException("Invalid page or size");
    return data.trips(origin, destination, date, page, size);
  }
}
