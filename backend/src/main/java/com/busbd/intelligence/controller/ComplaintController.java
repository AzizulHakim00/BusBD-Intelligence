package com.busbd.intelligence.controller;

import com.busbd.intelligence.domain.Complaint;
import com.busbd.intelligence.repository.PlatformStore;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/complaints")
public class ComplaintController {
  public record ComplaintRequest(
      @NotBlank @Email String email,
      @NotBlank @jakarta.validation.constraints.Size(max = 120) String category,
      @NotBlank @jakarta.validation.constraints.Size(max = 2500) String message) {}

  private final PlatformStore store;

  public ComplaintController(PlatformStore store) {
    this.store = store;
  }

  @PostMapping
  public Complaint create(@Valid @RequestBody ComplaintRequest request) {
    Complaint complaint = new Complaint(request.email(), request.category(), request.message());
    return store.save(complaint);
  }
}
