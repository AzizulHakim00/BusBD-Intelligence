package com.busbd.intelligence.config;

import com.busbd.intelligence.security.JwtAuthenticationFilter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration
@EnableMethodSecurity
public class SecurityConfig {
  @Bean
  PasswordEncoder passwordEncoder() {
    return new BCryptPasswordEncoder(12);
  }

  @Bean
  SecurityFilterChain filterChain(HttpSecurity http, JwtAuthenticationFilter jwtFilter)
      throws Exception {
    return http.csrf(csrf -> csrf.disable())
        .cors(Customizer.withDefaults())
        .headers(headers -> headers.frameOptions(frame -> frame.sameOrigin()))
        .exceptionHandling(
            errors ->
                errors.authenticationEntryPoint(
                    (request, response, error) -> {
                      response.setStatus(401);
                      response.setContentType("application/json");
                      response.getWriter().write("{\"error\":\"Please sign in to continue\"}");
                    }))
        .sessionManagement(
            session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .authorizeHttpRequests(
            auth ->
                auth.requestMatchers(
                        "/",
                        "/index.html",
                        "/login",
                        "/register",
                        "/account",
                        "/driver",
                        "/operations",
                        "/trips",
                        "/support",
                        "/tracking",
                        "/dashboard",
                        "/booking/**",
                        "/assets/**",
                        "/app/**",
                        "/favicon.svg",
                        "/manifest.webmanifest",
                        "/sw.js",
                        "/deployment.json",
                        "/error")
                    .permitAll()
                    .requestMatchers(
                        "/api/auth/login",
                        "/api/auth/register",
                        "/api/auth/options",
                        "/api/auth/demo/**",
                        "/api/public/**",
                        "/api/assistant/status",
                        "/api/assistant/chat",
                        "/ws/**")
                    .permitAll()
                    .requestMatchers(
                        "/swagger-ui/**",
                        "/swagger-ui.html",
                        "/api-docs/**",
                        "/actuator/health",
                        "/actuator/health/**",
                        "/actuator/info",
                        "/h2-console/**")
                    .permitAll()
                    .requestMatchers(
                        HttpMethod.GET,
                        "/api/trips/**",
                        "/api/bookings/{reference}",
                        "/api/tracking/locations",
                        "/api/tracking/trips/**")
                    .permitAll()
                    .requestMatchers(
                        HttpMethod.POST,
                        "/api/seat-holds",
                        "/api/bookings",
                        "/api/bookings/{reference}/cancel",
                        "/api/complaints",
                        "/api/tickets/verify")
                    .permitAll()
                    .anyRequest()
                    .authenticated())
        .addFilterBefore(jwtFilter, UsernamePasswordAuthenticationFilter.class)
        .build();
  }
}
