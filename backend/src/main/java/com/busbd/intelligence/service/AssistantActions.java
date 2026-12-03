package com.busbd.intelligence.service;

import com.busbd.intelligence.domain.*;
import com.busbd.intelligence.repository.PlatformStore;
import com.github.benmanes.caffeine.cache.*;
import jakarta.transaction.Transactional;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;

@Service
public class AssistantActions {
  private record Proposal(String owner, String category, String message, Instant expiresAt) {}

  private final Cache<String, Proposal> pending =
      Caffeine.newBuilder().maximumSize(1000).expireAfterWrite(Duration.ofMinutes(10)).build();
  private final PlatformStore store;

  public AssistantActions(PlatformStore store) {
    this.store = store;
  }

  public Map<String, Object> prepare(String owner, String category, String message) {
    if (message.isBlank()
        || message.length() > 2500
        || category.isBlank()
        || category.length() > 120) throw new IllegalArgumentException("Invalid support case");
    String token = UUID.randomUUID().toString();
    var p = new Proposal(owner, category, message, Instant.now().plusSeconds(600));
    pending.put(token, p);
    return Map.of(
        "token",
        token,
        "type",
        "SUPPORT_CASE",
        "category",
        category,
        "message",
        message,
        "expiresAt",
        p.expiresAt());
  }

  @Transactional
  public Map<String, Object> confirm(String owner, String token) {
    var proposal = pending.getIfPresent(token);
    if (proposal == null || !proposal.owner().equals(owner))
      throw new SecurityException("This action is expired or belongs to another account");
    if (!pending.asMap().remove(token, proposal))
      throw new IllegalStateException("Action already processed");
    var complaint = store.save(new Complaint(owner, proposal.category(), proposal.message()));
    store.save(
        new AuditLog(
            owner,
            "AI_SUPPORT_CONFIRMED",
            "Complaint",
            complaint.getId().toString(),
            "Explicit user confirmation"));
    return Map.of("submitted", true, "id", complaint.getId(), "status", complaint.getStatus());
  }
}
