package com.busbd.intelligence.config;

import com.github.benmanes.caffeine.cache.Caffeine;
import java.time.Duration;
import java.util.List;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.cache.caffeine.CaffeineCache;
import org.springframework.cache.support.SimpleCacheManager;
import org.springframework.context.annotation.*;

@Configuration
@EnableCaching
public class CacheConfig {
  @Bean
  public SimpleCacheManager cacheManager() {
    SimpleCacheManager manager = new SimpleCacheManager();
    manager.setCaches(List.of(cache("trips", 10), cache("summary", 30), cache("catalog", 300)));
    return manager;
  }

  private CaffeineCache cache(String name, long seconds) {
    return new CaffeineCache(
        name,
        Caffeine.newBuilder()
            .maximumSize(500)
            .expireAfterWrite(Duration.ofSeconds(seconds))
            .build());
  }
}
