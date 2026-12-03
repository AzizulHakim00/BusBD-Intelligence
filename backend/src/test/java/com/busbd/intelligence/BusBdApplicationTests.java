package com.busbd.intelligence;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;
import java.util.UUID;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.data.redis.repositories.enabled=false",
        "busbd.demo-mode=true"
})
@AutoConfigureMockMvc
class BusBdApplicationTests {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Test void contextLoads() { }

    @Test void demoSessionsUseSeededAccountsAndValidTokens() throws Exception {
        for (String role : new String[]{"passenger", "admin"}) {
            String expected = role.equals("admin") ? "SUPER_ADMIN" : "PASSENGER";
            String body = mvc.perform(post("/api/auth/demo/" + role)).andExpect(status().isOk())
                    .andExpect(jsonPath("$.user.role").value(expected)).andReturn().getResponse().getContentAsString();
            String token = mapper.readTree(body).get("token").asText();
            mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.role").value(expected));
        }
    }
    @Test void registrationCreatesASignedInPassenger() throws Exception {
        String email = "auth-" + UUID.randomUUID() + "@example.com";
        String body = mvc.perform(post("/api/auth/register").contentType("application/json")
                        .content(mapper.writeValueAsString(java.util.Map.of("fullName", "Auth Test Traveller", "email", email,
                                "password", "Traveller123!", "phone", "+8801700000000", "preferredLanguage", "EN"))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.user.role").value("PASSENGER"))
                .andReturn().getResponse().getContentAsString();
        String token = mapper.readTree(body).get("token").asText();
        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andExpect(jsonPath("$.email").value(email));
        mvc.perform(get("/api/operations/overview").header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden());
    }
}
