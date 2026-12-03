package com.busbd.intelligence.config;

import com.github.benmanes.caffeine.cache.*;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class RequestThrottleFilter extends OncePerRequestFilter {
  private final Cache<String, AtomicInteger> counts =
      Caffeine.newBuilder().maximumSize(10000).expireAfterWrite(Duration.ofMinutes(1)).build();

  @Override
  protected void doFilterInternal(
      HttpServletRequest req, HttpServletResponse res, FilterChain chain)
      throws java.io.IOException, ServletException {
    String path = req.getRequestURI();
    int max =
        path.equals("/api/assistant/chat")
            ? 12
            : path.startsWith("/api/auth/") ? 40 : path.equals("/api/seat-holds") ? 30 : 60;
    if ("POST".equals(req.getMethod())
        && (path.startsWith("/api/auth/")
            || path.equals("/api/assistant/chat")
            || path.equals("/api/seat-holds")
            || path.equals("/api/complaints"))) {
      String key = req.getRemoteAddr() + ":" + path;
      if (counts.get(key, k -> new AtomicInteger()).incrementAndGet() > max) {
        res.setStatus(429);
        res.setHeader("Retry-After", "60");
        res.setContentType("application/json");
        res.getWriter().write("{\"error\":\"Too many requests. Try again in one minute.\"}");
        return;
      }
    }
    chain.doFilter(req, res);
  }
}
