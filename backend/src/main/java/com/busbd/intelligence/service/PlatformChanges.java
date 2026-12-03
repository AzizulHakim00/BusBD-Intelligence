package com.busbd.intelligence.service;

import org.springframework.cache.CacheManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.*;

@Service
public class PlatformChanges {
  private final CacheManager caches;

  public PlatformChanges(CacheManager caches) {
    this.caches = caches;
  }

  public void afterCommit(Runnable action) {
    if (TransactionSynchronizationManager.isSynchronizationActive()) {
      TransactionSynchronizationManager.registerSynchronization(
          new TransactionSynchronization() {
            @Override
            public void afterCommit() {
              action.run();
            }
          });
    } else action.run();
  }

  public void invalidate() {
    afterCommit(
        () ->
            caches
                .getCacheNames()
                .forEach(
                    name -> {
                      var cache = caches.getCache(name);
                      if (cache != null) cache.clear();
                    }));
  }
}
