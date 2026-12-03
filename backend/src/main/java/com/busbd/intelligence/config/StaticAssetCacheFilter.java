package com.busbd.intelligence.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Prevents a cached HTML shell from referencing a JavaScript bundle that no longer exists after a
 * new Render deployment. Hashed Vite assets remain cacheable because their URL changes whenever
 * their content changes.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 20)
public class StaticAssetCacheFilter extends OncePerRequestFilter {

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
      throws ServletException, IOException {
    String uri = request.getRequestURI();
    if (!uri.startsWith("/swagger") && !uri.startsWith("/h2-console"))
      response.setHeader(
          "Content-Security-Policy",
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'"
              + " data: https://*.tile.openstreetmap.org; font-src 'self'; connect-src 'self' ws:"
              + " wss:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'");
    response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");

    if (isApplicationShell(uri)) {
      response.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
      response.setHeader("Pragma", "no-cache");
      response.setDateHeader("Expires", 0);
    } else if (uri.startsWith("/assets/")) {
      response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    }

    filterChain.doFilter(request, response);
  }

  private boolean isApplicationShell(String uri) {
    return uri.equals("/")
        || uri.equals("/index.html")
        || uri.equals("/deployment.json")
        || uri.equals("/sw.js")
        || uri.equals("/login")
        || uri.equals("/register")
        || uri.equals("/account")
        || uri.equals("/driver")
        || uri.equals("/dashboard")
        || uri.equals("/tracking")
        || uri.equals("/trips")
        || uri.equals("/support")
        || uri.equals("/operations")
        || uri.startsWith("/booking/")
        || uri.equals("/app")
        || uri.startsWith("/app/");
  }
}
