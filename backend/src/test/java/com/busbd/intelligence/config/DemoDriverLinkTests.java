package com.busbd.intelligence.config;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.busbd.intelligence.domain.*;
import com.busbd.intelligence.repository.*;
import java.util.*;
import org.junit.jupiter.api.Test;

class DemoDriverLinkTests {
  private final PlatformStore store = mock(PlatformStore.class);
  private final DriverProfileRepository drivers = mock(DriverProfileRepository.class);
  private final UserAccount user = new UserAccount("Demo", "driver@busbd.local", "hash", "DRIVER");

  private V2DemoDataEnhancer enhancer(List<DriverProfile> profiles) {
    user.setId(UUID.randomUUID());
    when(store.userByEmail("driver@busbd.local")).thenReturn(Optional.of(user));
    when(drivers.findAll()).thenReturn(profiles);
    return new V2DemoDataEnhancer(store, drivers);
  }

  @Test
  void preservesExistingLinkRegardlessOfDatabaseRowOrder() {
    var unlinked = new DriverProfile(UUID.randomUUID(), "Seed driver", "DHA-DRV-1001", "");
    var linked = new DriverProfile(UUID.randomUUID(), "Previously linked", "DHA-DRV-1002", "");
    var enhancer = enhancer(List.of(unlinked, linked));
    linked.setUserId(user.getId());
    enhancer.enhanceSeedData();
    assertNull(unlinked.getUserId());
    verify(drivers, never()).save(any());
  }

  @Test
  void initialLinkUsesKnownDemoProfileAndIsIdempotent() {
    var unrelated = new DriverProfile(UUID.randomUUID(), "Unrelated", "OTHER", "");
    var target = new DriverProfile(UUID.randomUUID(), "Seed driver", "DHA-DRV-1001", "");
    var enhancer = enhancer(List.of(unrelated, target));
    enhancer.enhanceSeedData();
    enhancer.enhanceSeedData();
    assertNull(unrelated.getUserId());
    assertEquals(user.getId(), target.getUserId());
    verify(drivers, times(1)).save(target);
  }
}
