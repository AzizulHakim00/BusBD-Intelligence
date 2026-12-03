package com.busbd.intelligence.controller;

import com.busbd.intelligence.service.AuthService;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    public record LoginRequest(@NotBlank @Email String email, @NotBlank @Size(max = 72) String password) { }
    public record RegisterRequest(@NotBlank String fullName, @NotBlank @Email String email, @NotBlank @Size(min = 8, max = 72) String password,
                                  String phone, String preferredLanguage) { }
    public record ProfileRequest(String fullName, String phone, String emergencyContact, String preferredLanguage) { }
    private final AuthService authService;
    private final boolean demoMode;
    public AuthController(AuthService authService, @Value("${busbd.demo-mode:false}") boolean demoMode) {
        this.authService = authService; this.demoMode = demoMode;
    }
    @GetMapping("/options")
    public Map<String, Object> options() { return Map.of("demoEnabled", demoMode); }

    @PostMapping("/demo/{role}")
    public Map<String, Object> demo(@PathVariable String role) {
        if (!demoMode) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return switch (role) {
            case "passenger" -> authService.login("passenger@busbd.local", "Passenger123!");
            case "admin" -> authService.login("admin@busbd.local", "Admin123!");
            default -> throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        };
    }


    @PostMapping("/register")
    public Map<String, Object> register(@Valid @RequestBody RegisterRequest request) {
        return authService.register(new AuthService.RegisterCommand(request.fullName(), request.email(), request.password(), request.phone(), request.preferredLanguage()));
    }
    @PostMapping("/login") public Map<String, Object> login(@Valid @RequestBody LoginRequest request) { return authService.login(request.email(), request.password()); }
    @GetMapping("/me") public Map<String, Object> me(Authentication authentication) { return authService.profile(authentication.getName()); }
    @PutMapping("/me")
    public Map<String, Object> update(@RequestBody ProfileRequest request, Authentication authentication) {
        return authService.updateProfile(authentication.getName(), new AuthService.ProfileCommand(request.fullName(), request.phone(), request.emergencyContact(), request.preferredLanguage()));
    }
    @DeleteMapping("/me")
    public Map<String, Object> delete(Authentication authentication) {
        return authService.deleteAccount(authentication.getName());
    }
}
