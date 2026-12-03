package com.busbd.intelligence.controller;

import com.busbd.intelligence.service.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.Map;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/assistant")
public class AssistantController {
  public record ChatRequest(
      @Size(max = 80) String sessionId, @NotBlank @Size(max = 2000) String message) {}

  private final AssistantService assistant;
  private final AssistantActions actions;

  public AssistantController(AssistantService assistant, AssistantActions actions) {
    this.assistant = assistant;
    this.actions = actions;
  }

  @GetMapping("/status")
  public Map<String, Object> status() {
    return assistant.status();
  }

  @PostMapping("/chat")
  public Map<String, Object> chat(@Valid @RequestBody ChatRequest r, Authentication a) {
    return assistant.chat(r.sessionId(), r.message(), a);
  }

  @PostMapping("/actions/{token}/confirm")
  public Map<String, Object> confirm(@PathVariable String token, Authentication a) {
    return actions.confirm(a.getName(), token);
  }
}
