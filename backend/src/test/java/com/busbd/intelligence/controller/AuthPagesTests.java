package com.busbd.intelligence.controller;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.busbd.intelligence.config.SecurityConfig;
import com.busbd.intelligence.security.JwtAuthenticationFilter;
import com.busbd.intelligence.security.JwtService;
import com.busbd.intelligence.service.AuthService;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;

@WebMvcTest(
    controllers = {AuthController.class, SpaController.class},
    properties = "busbd.demo-mode=true")
@Import({SecurityConfig.class, JwtAuthenticationFilter.class})
class AuthPagesTests {
  @Autowired MockMvc mvc;
  @MockitoBean AuthService auth;
  @MockitoBean JwtService jwt;
  @MockitoBean com.busbd.intelligence.security.SessionTokens sessions;
  @MockitoBean com.busbd.intelligence.repository.PlatformStore store;

  @Test
  void loginAndRegistrationArePublicPageRoutes() throws Exception {
    for (String path : new String[] {"/login", "/register", "/account", "/operations"}) {
      mvc.perform(get(path)).andExpect(status().isOk()).andExpect(forwardedUrl("/index.html"));
    }
  }

  @Test
  void demoOptionsArePublic() throws Exception {
    mvc.perform(get("/api/auth/options"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.demoEnabled").value(true));
  }

  @Test
  void passengerAndAdminDemoUseRealAuthenticationService() throws Exception {
    when(auth.login("passenger@busbd.local", "Passenger123!"))
        .thenReturn(Map.of("token", "passenger-token"));
    when(auth.login("admin@busbd.local", "Admin123!")).thenReturn(Map.of("token", "admin-token"));
    mvc.perform(post("/api/auth/demo/passenger"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.token").value("passenger-token"));
    mvc.perform(post("/api/auth/demo/admin"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.token").value("admin-token"));
    verify(auth).login("passenger@busbd.local", "Passenger123!");
    verify(auth).login("admin@busbd.local", "Admin123!");
  }

  @Test
  void unknownDemoRoleCannotAuthenticate() throws Exception {
    mvc.perform(post("/api/auth/demo/superuser")).andExpect(status().isNotFound());
    verifyNoInteractions(auth);
  }

  @Test
  void disabledDemoNeverAuthenticates() {
    AuthController disabled = new AuthController(auth, false);
    assertEquals(false, disabled.options().get("demoEnabled"));
    for (String role : new String[] {"admin", "passenger"}) {
      ResponseStatusException error =
          assertThrows(ResponseStatusException.class, () -> disabled.demo(role));
      assertEquals(404, error.getStatusCode().value());
    }
    verifyNoInteractions(auth);
  }

  @Test
  void missingCredentialsAreRejectedBeforeServiceInvocation() throws Exception {
    mvc.perform(
            post("/api/auth/register")
                .contentType("application/json")
                .content("{\"fullName\":\"Test User\"}"))
        .andExpect(status().isBadRequest());
    mvc.perform(
            post("/api/auth/login")
                .contentType("application/json")
                .content("{\"password\":\"password\"}"))
        .andExpect(status().isBadRequest());
    verifyNoInteractions(auth);
  }
}
