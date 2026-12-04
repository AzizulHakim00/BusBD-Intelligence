package com.busbd.intelligence;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.busbd.intelligence.domain.*;
import com.busbd.intelligence.repository.PlatformStore;
import com.busbd.intelligence.service.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest(
    properties = {
      "busbd.demo-mode=true",
      "spring.datasource.url=jdbc:h2:mem:reliability;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE",
      "spring.data.redis.url=${BUSBD_TEST_REDIS_URL:redis://127.0.0.1:16379}"
    })
@AutoConfigureMockMvc
@EnabledIfEnvironmentVariable(named = "BUSBD_REDIS_TESTS", matches = "true")
class BookingReliabilityTests {
  @Autowired PlatformStore store;
  @Autowired BookingService booking;
  @Autowired SeatLockService locks;
  @Autowired PublicDataService data;
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired PlatformTransactionManager transactionManager;
  @Autowired org.springframework.cache.CacheManager cacheManager;
  Trip trip;

  @BeforeEach
  void setup() {
    new TransactionTemplate(transactionManager)
        .execute(
            status -> {
              var operator = store.operators().getFirst();
              var bus =
                  store.save(
                      new Bus(
                          operator.getId(), "TEST-" + UUID.randomUUID(), "Test Coach", "AC", 12));
              bus.setBlockedSeats("1A");
              bus.setWomenReservedSeats("1B");
              store.save(bus);
              var route = store.routes().getFirst();
              trip =
                  store.save(
                      new Trip(
                          bus.getId(),
                          route.getId(),
                          null,
                          OffsetDateTime.now().plusDays(3),
                          OffsetDateTime.now().plusDays(3).plusHours(7),
                          new BigDecimal("1000"),
                          12));
              return null;
            });
    cacheManager.getCacheNames().forEach(name -> cacheManager.getCache(name).clear());
  }

  BookingService.BookingCommand command(SeatLockService.SeatHold h, String email, String provider) {
    return new BookingService.BookingCommand(
        h.id(),
        "Test Passenger",
        email,
        "+8801700000000",
        provider,
        null,
        null,
        null,
        "test-" + h.id(),
        List.of());
  }

  @Test
  void blockedSeatsAndUnsupportedProvidersAreRejected() {
    assertThrows(
        IllegalArgumentException.class,
        () -> booking.hold(trip.getId(), List.of("1A"), "p@example.com"));
    var hold = booking.hold(trip.getId(), List.of("1C"), "p@example.com");
    assertThrows(
        IllegalArgumentException.class,
        () -> booking.confirm(command(hold, "p@example.com", "BKASH")));
  }

  @Test
  void womenSeatRequiresEligibility() {
    var hold = booking.hold(trip.getId(), List.of("1B"), "p@example.com");
    assertThrows(
        IllegalArgumentException.class,
        () -> booking.confirm(command(hold, "p@example.com", "MOCK")));
  }

  @Test
  void cancelledTripIsRecheckedAtConfirmation() {
    var hold = booking.hold(trip.getId(), List.of("1C"), "p@example.com");
    new TransactionTemplate(transactionManager)
        .execute(
            s -> {
              var t = store.lockedTrip(trip.getId());
              t.setStatus("CANCELLED");
              store.save(t);
              return null;
            });
    assertThrows(
        IllegalStateException.class, () -> booking.confirm(command(hold, "p@example.com", "MOCK")));
  }

  @Test
  void holdCollisionFailsAndSeatMapReflectsLock() {
    var hold = booking.hold(trip.getId(), List.of("1C"), "p@example.com");
    assertNotNull(hold.id());
    assertThrows(
        IllegalStateException.class,
        () -> booking.hold(trip.getId(), List.of("1C"), "q@example.com"));
    assertTrue(booking.seatMap(trip.getId()).toString().contains("LOCKED"));
  }

  @Test
  void guestLookupDoesNotLeakQrOrSignedToken() throws Exception {
    var hold = booking.hold(trip.getId(), List.of("1C"), "guest@example.com");
    var result = booking.confirm(command(hold, "guest@example.com", "MOCK"));
    String ref = result.get("reference").toString();
    mvc.perform(get("/api/bookings/" + ref).param("email", "guest@example.com"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.qrCode").doesNotExist())
        .andExpect(jsonPath("$.ticketToken").doesNotExist())
        .andExpect(jsonPath("$.passengerPhone").doesNotExist());
    mvc.perform(get("/api/bookings/" + ref).param("email", "other@example.com"))
        .andExpect(status().isNotFound());
  }

  @Test
  void twoConcurrentBookingsKeepAccurateInventoryAndCancellationIsIdempotent() throws Exception {
    var a = booking.hold(trip.getId(), List.of("1C"), "one@example.com");
    var b = booking.hold(trip.getId(), List.of("1D"), "two@example.com");
    var pool = Executors.newFixedThreadPool(2);
    try {
      var first = pool.submit(() -> booking.confirm(command(a, "one@example.com", "MOCK")));
      var second = pool.submit(() -> booking.confirm(command(b, "two@example.com", "MOCK")));
      var ra = first.get(15, TimeUnit.SECONDS);
      second.get(15, TimeUnit.SECONDS);
      assertEquals(10, store.trip(trip.getId()).orElseThrow().getAvailableSeats());
      var replay = booking.confirm(command(a, "one@example.com", "MOCK"));
      assertEquals(ra.get("reference"), replay.get("reference"));
      var cancel1 =
          pool.submit(
              () ->
                  booking.cancel(ra.get("reference").toString(), "one@example.com", false, "test"));
      var cancel2 =
          pool.submit(
              () ->
                  booking.cancel(ra.get("reference").toString(), "one@example.com", false, "test"));
      cancel1.get(15, TimeUnit.SECONDS);
      cancel2.get(15, TimeUnit.SECONDS);
      assertEquals(11, store.trip(trip.getId()).orElseThrow().getAvailableSeats());
    } finally {
      pool.shutdownNow();
    }
  }

  @Test
  void publishedCancellationPolicyMatchesRefundWindowsAndCutoff() {
    var policy = booking.cancellationPolicy();
    var earlyHold = booking.hold(trip.getId(), List.of("2A"), "policy@example.com");
    var early = booking.confirm(command(earlyHold, "policy@example.com", "MOCK"));
    var earlyCancelled =
        booking.cancel(early.get("reference").toString(), "policy@example.com", false, "test");
    assertEquals(new BigDecimal("900.00"), earlyCancelled.get("refundAmount"));
    assertEquals(90, policy.get("earlyRefundPercent"));
    trip.setDepartureTime(OffsetDateTime.now().plusHours(12));
    store.save(trip);
    var lateHold = booking.hold(trip.getId(), List.of("2B"), "policy@example.com");
    var late = booking.confirm(command(lateHold, "policy@example.com", "MOCK"));
    var lateCancelled =
        booking.cancel(late.get("reference").toString(), "policy@example.com", false, "test");
    assertEquals(new BigDecimal("700.00"), lateCancelled.get("refundAmount"));
    assertEquals(70, policy.get("lateRefundPercent"));
    trip.setDepartureTime(OffsetDateTime.now().plusHours(3));
    store.save(trip);
    var closedHold = booking.hold(trip.getId(), List.of("2C"), "policy@example.com");
    var closed = booking.confirm(command(closedHold, "policy@example.com", "MOCK"));
    assertThrows(
        IllegalStateException.class,
        () ->
            booking.cancel(
                closed.get("reference").toString(), "policy@example.com", false, "test"));
    assertEquals(6L, policy.get("cutoffHours"));
    assertFalse(policy.containsKey("fullRefundHours"));
  }

  @Test
  void banglaNamesAndEnglishAliasesFindTheSameScheduledJourney() {
    var route =
        store.save(new RoutePlan("Dhaka", "Chattogram", 264, "Dhaka,Cumilla,Feni,Chattogram"));
    trip.setRouteId(route.getId());
    store.save(trip);
    var date = trip.getDepartureTime().atZoneSameInstant(ZoneId.of("Asia/Dhaka")).toLocalDate();
    for (String[] names :
        List.of(
            new String[] {"Dhaka", "Chattogram"},
            new String[] {"ঢাকা", "চট্টগ্রাম"},
            new String[] {"Dacca", "Chittagong"})) {
      assertTrue(
          data.trips(names[0], names[1], date, 0, 100).stream()
              .anyMatch(row -> trip.getId().equals(row.get("id"))));
    }
    assertEquals(
        date,
        TravelNames.date(
            date.toString()
                .chars()
                .mapToObj(
                    c ->
                        c >= '0' && c <= '9'
                            ? String.valueOf((char) ('০' + c - '0'))
                            : String.valueOf((char) c))
                .collect(java.util.stream.Collectors.joining())));
  }

  @Test
  void searchUsesBangladeshDateAndCacheEvictsAfterBooking() {
    String origin = store.route(trip.getRouteId()).orElseThrow().getOrigin(),
        destination = store.route(trip.getRouteId()).orElseThrow().getDestination();
    LocalDate date =
        trip.getDepartureTime().atZoneSameInstant(ZoneId.of("Asia/Dhaka")).toLocalDate();
    var result = data.trips(origin, destination, date, 0, 100);
    assertTrue(result.stream().anyMatch(t -> trip.getId().equals(t.get("id"))));
    assertFalse(
        data.trips(origin, destination, date.plusDays(5), 0, 100).stream()
            .anyMatch(t -> trip.getId().equals(t.get("id"))));
    var held = booking.hold(trip.getId(), List.of("1C"), "cache@example.com");
    booking.confirm(command(held, "cache@example.com", "MOCK"));
    var changed =
        data.trips(origin, destination, date, 0, 100).stream()
            .filter(t -> trip.getId().equals(t.get("id")))
            .findFirst()
            .orElseThrow();
    assertEquals(11, changed.get("availableSeats"));
  }
}
