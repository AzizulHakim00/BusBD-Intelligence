package com.busbd.intelligence.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.busbd.intelligence.domain.Complaint;
import com.busbd.intelligence.domain.RoutePlan;
import com.busbd.intelligence.repository.PlatformStore;
import com.fasterxml.jackson.databind.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.web.server.ResponseStatusException;

class AssistantServiceTests {
  private final ObjectMapper mapper = new ObjectMapper().findAndRegisterModules();

  @Test
  void modelCallsRealSearchAndReceivesItsResult() throws Exception {
    GroqClient provider = mock(GroqClient.class);
    PublicDataService data = mock(PublicDataService.class);
    when(provider.model()).thenReturn("test-model");
    when(data.trips("Dhaka", "Sylhet", java.time.LocalDate.of(2026, 12, 5), 0, 30))
        .thenReturn(
            List.of(
                Map.of(
                    "operator",
                    "Test Bus",
                    "fare",
                    1200,
                    "departureTime",
                    java.time.OffsetDateTime.parse("2026-12-04T22:30:00Z"),
                    "arrivalTime",
                    java.time.OffsetDateTime.parse("2026-12-05T07:10:00Z"))));
    when(provider.complete(anyList(), anyList()))
        .thenReturn(
            mapper.readTree(
                "{\"role\":\"assistant\",\"content\":null,\"tool_calls\":[{\"id\":\"call1\",\"type\":\"function\",\"function\":{\"name\":\"search_trips\",\"arguments\":\"{\\\"origin\\\":\\\"Dhaka\\\",\\\"destination\\\":\\\"Sylhet\\\",\\\"date\\\":\\\"2026-12-05\\\"}\"}}]}"),
            mapper.readTree("{\"content\":\"Test Bus costs ৳9999 and arrives at 1 AM.\"}"));
    var service =
        new AssistantService(
            provider,
            mapper,
            data,
            mock(BookingService.class),
            mock(TrackingService.class),
            mock(AssistantActions.class));
    var result = service.chat(null, "Find a trip", null);
    String reply = result.get("reply").toString();
    assertTrue(reply.contains("Test Bus"));
    assertTrue(reply.contains("৳1200"));
    assertTrue(reply.contains("Departure: 2026-12-05 04:30"));
    assertTrue(reply.contains("Arrival: 2026-12-05 13:10"));
    assertTrue(reply.contains("Bangladesh time (24-hour)"));
    assertFalse(reply.contains("9999"));
    assertFalse(reply.contains("1 AM"));
    verify(data).trips("Dhaka", "Sylhet", java.time.LocalDate.of(2026, 12, 5), 0, 30);
    var calls = org.mockito.ArgumentCaptor.forClass(List.class);
    verify(provider, times(2)).complete(calls.capture(), anyList());
    assertTrue(calls.getAllValues().getLast().toString().contains("Test Bus"));
    String context = calls.getAllValues().getLast().toString();
    assertTrue(context.contains("2026-12-05 04:30"));
    assertTrue(context.contains("2026-12-05 13:10"));
    assertTrue(context.contains("+06:00"));
    assertFalse(context.contains("2026-12-04T22:30"));
  }

  @Test
  void banglaSearchCanUseRouteCatalogAndBanglaDateDigits() throws Exception {
    GroqClient provider = mock(GroqClient.class);
    PublicDataService data = mock(PublicDataService.class);
    when(provider.model()).thenReturn("test-model");
    when(data.routes())
        .thenReturn(List.of(new RoutePlan("Dhaka", "Chattogram", 264, "Dhaka,Chattogram")));
    when(data.trips("ঢাকা", "চট্টগ্রাম", java.time.LocalDate.of(2026, 12, 5), 0, 30))
        .thenReturn(
            List.of(
                Map.of(
                    "operator",
                    "Actual Bus",
                    "fare",
                    1600,
                    "departureTime",
                    java.time.OffsetDateTime.parse("2026-12-04T22:30:00Z"),
                    "arrivalTime",
                    java.time.OffsetDateTime.parse("2026-12-05T07:10:00Z"))));
    var catalog =
        mapper.valueToTree(
            Map.of(
                "role",
                "assistant",
                "tool_calls",
                List.of(
                    Map.of(
                        "id",
                        "catalog",
                        "type",
                        "function",
                        "function",
                        Map.of("name", "list_routes", "arguments", "{}")))));
    var search =
        mapper.valueToTree(
            Map.of(
                "role",
                "assistant",
                "tool_calls",
                List.of(
                    Map.of(
                        "id",
                        "search",
                        "type",
                        "function",
                        "function",
                        Map.of(
                            "name",
                            "search_trips",
                            "arguments",
                            mapper.writeValueAsString(
                                Map.of(
                                    "origin",
                                    "ঢাকা",
                                    "destination",
                                    "চট্টগ্রাম",
                                    "date",
                                    "২০২৬-১২-০৫")))))));
    when(provider.complete(anyList(), anyList()))
        .thenReturn(
            catalog,
            search,
            mapper.valueToTree(Map.of("content", "ভাড়া ৳9999; রাত ১টায় পৌঁছাবে।")));
    var service =
        new AssistantService(
            provider,
            mapper,
            data,
            mock(BookingService.class),
            mock(TrackingService.class),
            mock(AssistantActions.class));
    var result = service.chat(null, "বাংলায় বাস খুঁজুন", null);
    assertTrue(result.get("reply").toString().contains("1600"));
    assertTrue(result.get("reply").toString().contains("যাত্রা: 2026-12-05 04:30"));
    assertTrue(result.get("reply").toString().contains("পৌঁছানো: 2026-12-05 13:10"));
    assertFalse(result.get("reply").toString().contains("9999"));
    assertFalse(result.get("reply").toString().contains("রাত ১টায়"));
    verify(data).routes();
    verify(data).trips("ঢাকা", "চট্টগ্রাম", java.time.LocalDate.of(2026, 12, 5), 0, 30);
    verify(provider, times(3)).complete(anyList(), anyList());
  }

  @Test
  void bookingToolUsesAuthenticatedIdentityAndRedactsTicketSecrets() throws Exception {
    GroqClient provider = mock(GroqClient.class);
    when(provider.model()).thenReturn("test-model");
    BookingService bookings = mock(BookingService.class);
    when(bookings.bookingsForUser("owner@example.com"))
        .thenReturn(
            List.of(
                Map.of("reference", "BBD123456", "ticketToken", "SECRET", "qrCode", "SECRET_QR")));
    when(provider.complete(anyList(), anyList()))
        .thenReturn(
            mapper.readTree(
                "{\"role\":\"assistant\",\"tool_calls\":[{\"id\":\"call1\",\"type\":\"function\",\"function\":{\"name\":\"my_bookings\",\"arguments\":\"{\\\"email\\\":\\\"victim@example.com\\\"}\"}}]}"),
            mapper.readTree("{\"content\":\"Your booking is BBD123456.\"}"));
    var service =
        new AssistantService(
            provider,
            mapper,
            mock(PublicDataService.class),
            bookings,
            mock(TrackingService.class),
            mock(AssistantActions.class));
    var auth =
        new UsernamePasswordAuthenticationToken(
            "owner@example.com", null, List.of(new SimpleGrantedAuthority("ROLE_PASSENGER")));
    service.chat(null, "My bookings", auth);
    verify(bookings).bookingsForUser("owner@example.com");
    verify(bookings, never()).bookingsForUser("victim@example.com");
    var calls = org.mockito.ArgumentCaptor.forClass(List.class);
    verify(provider, times(2)).complete(calls.capture(), anyList());
    assertFalse(calls.getAllValues().getLast().toString().contains("SECRET_QR"));
  }

  @Test
  void guestCannotReadBookings() throws Exception {
    GroqClient provider = mock(GroqClient.class);
    when(provider.model()).thenReturn("test-model");
    BookingService bookings = mock(BookingService.class);
    when(provider.complete(anyList(), anyList()))
        .thenReturn(
            mapper.readTree(
                "{\"role\":\"assistant\",\"tool_calls\":[{\"id\":\"call1\",\"type\":\"function\",\"function\":{\"name\":\"my_bookings\",\"arguments\":\"{}\"}}]}"),
            mapper.readTree("{\"content\":\"Please sign in.\"}"));
    new AssistantService(
            provider,
            mapper,
            mock(PublicDataService.class),
            bookings,
            mock(TrackingService.class),
            mock(AssistantActions.class))
        .chat(null, "Bookings", null);
    verifyNoInteractions(bookings);
  }

  @Test
  void supportProposalRequiresOwnerConfirmationAndIsSingleUse() {
    PlatformStore store = mock(PlatformStore.class);
    when(store.save(any()))
        .thenAnswer(
            invocation -> {
              var entity = invocation.getArgument(0);
              if (entity instanceof Complaint c) c.setId(UUID.randomUUID());
              return entity;
            });
    var actions = new AssistantActions(store);
    var proposal = actions.prepare("owner@example.com", "Refund", "Please check my refund");
    String token = proposal.get("token").toString();
    verifyNoInteractions(store);
    assertThrows(SecurityException.class, () -> actions.confirm("other@example.com", token));
    assertEquals(true, actions.confirm("owner@example.com", token).get("submitted"));
    assertThrows(SecurityException.class, () -> actions.confirm("owner@example.com", token));
  }

  @Test
  void unconfiguredProviderReturnsUnavailable() {
    var provider =
        new GroqClient(
            mapper,
            "",
            "",
            "openai/gpt-oss-120b",
            "https://api.groq.com/openai/v1/chat/completions");
    assertFalse(provider.enabled());
    assertThrows(ResponseStatusException.class, () -> provider.complete(List.of(), List.of()));
  }
}
