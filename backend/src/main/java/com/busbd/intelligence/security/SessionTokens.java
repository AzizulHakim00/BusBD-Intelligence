package com.busbd.intelligence.security;

import com.github.benmanes.caffeine.cache.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.*;
import java.util.HexFormat;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
public class SessionTokens {
  private final Cache<String, Boolean> revoked;
  private final JdbcTemplate database;
  private final long minutes;

  public SessionTokens(
      JdbcTemplate database, @Value("${busbd.jwt.expiration-minutes:120}") long minutes) {
    this.database = database;
    this.minutes = minutes;
    revoked =
        Caffeine.newBuilder()
            .maximumSize(10000)
            .expireAfterWrite(Duration.ofMinutes(minutes))
            .build();
  }

  public void revoke(String token) {
    String hash = hash(token);
    try {
      database.update(
          "insert into revoked_sessions(token_hash, expires_at) values (?, ?)",
          hash,
          OffsetDateTime.now().plusMinutes(minutes));
    } catch (org.springframework.dao.DuplicateKeyException alreadyRevoked) {
      /* A retried logout is already complete. */
    }
    revoked.put(hash, true);
  }

  public boolean revoked(String token) {
    String hash = hash(token);
    if (revoked.getIfPresent(hash) != null) return true;
    boolean exists =
        database.queryForObject(
                "select count(*) from revoked_sessions where token_hash=? and expires_at>?",
                Integer.class,
                hash,
                OffsetDateTime.now())
            > 0;
    if (exists) revoked.put(hash, true);
    return exists;
  }

  @Scheduled(fixedDelay = 3600000, initialDelay = 3600000)
  public void removeExpired() {
    database.update("delete from revoked_sessions where expires_at<?", OffsetDateTime.now());
  }

  private String hash(String value) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }
}
