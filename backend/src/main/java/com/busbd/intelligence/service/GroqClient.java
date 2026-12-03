package com.busbd.intelligence.service;

import com.fasterxml.jackson.databind.*;
import java.net.*;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class GroqClient {
  private final ObjectMapper mapper;
  private final String key, secondary, model, url;
  private final HttpClient client;

  public GroqClient(
      ObjectMapper mapper,
      @Value("${busbd.ai.key:}") String key,
      @Value("${busbd.ai.secondary-key:}") String secondary,
      @Value("${busbd.ai.model:openai/gpt-oss-120b}") String model,
      @Value("${busbd.ai.url:https://api.groq.com/openai/v1/chat/completions}") String url) {
    this.mapper = mapper;
    this.key = key;
    this.secondary = secondary;
    this.model = model;
    this.url = url;
    var builder = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8));
    String proxy = System.getenv("HTTPS_PROXY");
    if (proxy != null
        && !proxy.isBlank()
        && !Set.of("127.0.0.1", "localhost").contains(URI.create(url).getHost())) {
      URI p = URI.create(proxy);
      builder.proxy(ProxySelector.of(new InetSocketAddress(p.getHost(), p.getPort())));
    }
    client = builder.build();
  }

  public boolean enabled() {
    return !key.isBlank();
  }

  public String model() {
    return model;
  }

  public JsonNode complete(List<Map<String, Object>> messages, List<Map<String, Object>> tools) {
    if (!enabled())
      throw new ResponseStatusException(
          HttpStatus.SERVICE_UNAVAILABLE,
          "The AI assistant is not configured. Search and support are still available.");
    List<String> keys = secondary.isBlank() ? List.of(key) : List.of(key, secondary);
    for (int attempt = 0; attempt < keys.size(); attempt++) {
      try {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("model", model);
        payload.put("messages", messages);
        payload.put("max_completion_tokens", 1400);
        payload.put("reasoning_effort", "low");
        payload.put("tools", tools);
        payload.put("tool_choice", "auto");
        payload.put("parallel_tool_calls", false);
        HttpRequest request =
            HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(18))
                .header("Authorization", "Bearer " + keys.get(attempt))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(payload)))
                .build();
        var response = client.send(request, HttpResponse.BodyHandlers.ofString());
        int code = response.statusCode();
        if ((code == 401 || code == 403) && attempt + 1 < keys.size()) continue;
        if (code == 429)
          throw new ResponseStatusException(
              HttpStatus.TOO_MANY_REQUESTS, "The AI provider is busy. Please try again later.");
        if (code != 200)
          throw new ResponseStatusException(
              HttpStatus.SERVICE_UNAVAILABLE, "The AI provider is temporarily unavailable.");
        return mapper.readTree(response.body()).path("choices").path(0).path("message");
      } catch (ResponseStatusException ex) {
        throw ex;
      } catch (InterruptedException ex) {
        Thread.currentThread().interrupt();
        throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "AI request interrupted");
      } catch (Exception ex) {
        throw new ResponseStatusException(
            HttpStatus.SERVICE_UNAVAILABLE, "Unable to reach the AI provider. Please try again.");
      }
    }
    throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "AI authentication failed");
  }
}
