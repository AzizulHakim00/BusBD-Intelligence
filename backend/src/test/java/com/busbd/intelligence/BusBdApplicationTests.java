package com.busbd.intelligence;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(
    properties = {"spring.data.redis.repositories.enabled=false", "busbd.demo-mode=true"})
@AutoConfigureMockMvc
class BusBdApplicationTests {
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired com.busbd.intelligence.repository.PlatformStore store;

  @Test
  void contextLoads() {}

  @Test
  void demoSessionsUseSeededAccountsAndValidTokens() throws Exception {
    for (String role : new String[] {"passenger", "admin"}) {
      String expected = role.equals("admin") ? "SUPER_ADMIN" : "PASSENGER";
      String body =
          mvc.perform(post("/api/auth/demo/" + role))
              .andExpect(status().isOk())
              .andExpect(jsonPath("$.user.role").value(expected))
              .andReturn()
              .getResponse()
              .getContentAsString();
      String token = mapper.readTree(body).get("token").asText();
      mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.role").value(expected));
    }
  }

  @Test
  void registrationCreatesASignedInPassenger() throws Exception {
    String email = "auth-" + UUID.randomUUID() + "@example.com";
    String body =
        mvc.perform(
                post("/api/auth/register")
                    .contentType("application/json")
                    .content(
                        mapper.writeValueAsString(
                            java.util.Map.of(
                                "fullName",
                                "Auth Test Traveller",
                                "email",
                                email,
                                "password",
                                "Traveller123!",
                                "phone",
                                "+8801700000000",
                                "preferredLanguage",
                                "EN"))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.user.role").value("PASSENGER"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    String token = mapper.readTree(body).get("token").asText();
    mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.email").value(email));
    mvc.perform(get("/api/operations/overview").header("Authorization", "Bearer " + token))
        .andExpect(status().isForbidden());
  }

  @Test
  void operatorCannotCreateFleetForAnotherCompany() throws Exception {
    var foreign =
        store.operators().stream().filter(o -> "SH".equals(o.getCode())).findFirst().orElseThrow();
    String body =
        mvc.perform(
                post("/api/auth/login")
                    .contentType("application/json")
                    .content("{\"email\":\"operator@busbd.local\",\"password\":\"Operator123!\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    String token = mapper.readTree(body).get("token").asText();
    mvc.perform(
            post("/api/operations/buses")
                .header("Authorization", "Bearer " + token)
                .contentType("application/json")
                .content(
                    mapper.writeValueAsString(
                        java.util.Map.of(
                            "operatorId",
                            foreign.getId(),
                            "registrationNumber",
                            "DENIED-TEST",
                            "model",
                            "Test",
                            "coachType",
                            "AC",
                            "seatCount",
                            30))))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/operations/buses").header("Authorization", "Bearer " + token))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[?(@.operatorId == '" + foreign.getId() + "')]").isEmpty());
  }

  @Test
  void administratorCanCreateFleetAndRouteWithValidation() throws Exception {
    String body =
        mvc.perform(post("/api/auth/demo/admin"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    String token = mapper.readTree(body).get("token").asText();
    mvc.perform(
            post("/api/operations/routes")
                .header("Authorization", "Bearer " + token)
                .contentType("application/json")
                .content(
                    "{\"origin\":\"Dhaka\",\"destination\":\"Test"
                        + " District\",\"distanceKm\":123,\"stopsCsv\":\"Dhaka,Test District\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.destination").value("Test District"));
    mvc.perform(
            post("/api/operations/routes")
                .header("Authorization", "Bearer " + token)
                .contentType("application/json")
                .content("{\"origin\":\"Dhaka\",\"destination\":\"Dhaka\",\"distanceKm\":-1}"))
        .andExpect(status().isBadRequest());
  }

  @Test
  void signingOutRevokesTheServerToken() throws Exception {
    String body =
        mvc.perform(post("/api/auth/demo/passenger"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    String token = mapper.readTree(body).get("token").asText();
    mvc.perform(post("/api/auth/logout").header("Authorization", "Bearer " + token))
        .andExpect(status().isOk());
    mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
        .andExpect(status().isUnauthorized());
  }
}
