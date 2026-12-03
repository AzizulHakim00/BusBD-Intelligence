package com.busbd.intelligence.service;

import com.busbd.intelligence.domain.*;
import com.busbd.intelligence.repository.PlatformStore;
import java.util.*;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;

@Service
public class OperationsService {
  private final PlatformStore store;

  public OperationsService(PlatformStore store) {
    this.store = store;
  }

  public boolean admin(Authentication auth) {
    return auth.getAuthorities().stream()
        .anyMatch(a -> a.getAuthority().equals("ROLE_SUPER_ADMIN"));
  }

  public UUID operator(Authentication auth) {
    return store.userByEmail(auth.getName()).orElseThrow().getOperatorId();
  }

  public void requireOperator(Authentication auth, UUID id) {
    if (!admin(auth) && !Objects.equals(operator(auth), id))
      throw new SecurityException("This resource belongs to another operator");
  }

  public List<Bus> buses(Authentication auth) {
    return store.buses().stream()
        .filter(b -> admin(auth) || Objects.equals(b.getOperatorId(), operator(auth)))
        .toList();
  }

  public List<Trip> trips(Authentication auth) {
    Set<UUID> ids = new HashSet<>();
    buses(auth).forEach(b -> ids.add(b.getId()));
    return store.trips().stream().filter(t -> ids.contains(t.getBusId())).toList();
  }

  public List<Booking> bookings(Authentication auth) {
    Set<UUID> ids = new HashSet<>();
    trips(auth).forEach(t -> ids.add(t.getId()));
    return store.bookings().stream().filter(b -> ids.contains(b.getTripId())).toList();
  }

  public List<Complaint> complaints(Authentication auth) {
    Set<String> emails = new HashSet<>();
    bookings(auth).forEach(b -> emails.add(b.getPassengerEmail()));
    return store.complaints().stream()
        .filter(c -> admin(auth) || emails.contains(c.getPassengerEmail()))
        .toList();
  }

  public void requireTrip(Authentication auth, UUID trip) {
    requireOperator(
        auth, store.bus(store.trip(trip).orElseThrow().getBusId()).orElseThrow().getOperatorId());
  }
}
