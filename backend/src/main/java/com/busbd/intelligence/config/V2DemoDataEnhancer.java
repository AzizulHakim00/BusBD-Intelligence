package com.busbd.intelligence.config;

import com.busbd.intelligence.repository.DriverProfileRepository;
import com.busbd.intelligence.repository.PlatformStore;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "busbd.demo-mode", havingValue = "true")
public class V2DemoDataEnhancer {
  private final PlatformStore store;
  private final DriverProfileRepository drivers;

  public V2DemoDataEnhancer(PlatformStore store, DriverProfileRepository drivers) {
    this.store = store;
    this.drivers = drivers;
  }

  @EventListener(ApplicationReadyEvent.class)
  public void enhanceSeedData() {
    store
        .userByEmail("passenger@busbd.local")
        .ifPresent(
            user -> {
              user.setEmailVerified(true);
              user.setPhone("+8801700000000");
              user.setEmergencyContact("+8801800000000");
              store.save(user);
            });
    store
        .users()
        .forEach(
            user -> {
              if (!user.isEmailVerified()) {
                user.setEmailVerified(true);
                store.save(user);
              }
            });
    store
        .userByEmail("driver@busbd.local")
        .ifPresent(
            user -> {
              var profiles = drivers.findAll();
              if (profiles.stream().anyMatch(driver -> user.getId().equals(driver.getUserId())))
                return;
              profiles.stream()
                  .filter(driver -> "DHA-DRV-1001".equals(driver.getLicenseNumber()))
                  .filter(driver -> driver.getUserId() == null)
                  .findFirst()
                  .ifPresent(
                      driver -> {
                        driver.setUserId(user.getId());
                        drivers.save(driver);
                      });
            });
    store.operators().stream()
        .filter(op -> "GL".equals(op.getCode()))
        .findFirst()
        .ifPresent(
            op -> {
              for (String email :
                  java.util.List.of(
                      "operator@busbd.local", "fleet@busbd.local", "support@busbd.local")) {
                store
                    .userByEmail(email)
                    .ifPresent(
                        user -> {
                          user.setOperatorId(op.getId());
                          store.save(user);
                        });
              }
            });
    store
        .buses()
        .forEach(
            bus -> {
              if (bus.getCoachType().toLowerCase().contains("sleeper")) bus.setSeatLayout("1X1");
              else bus.setSeatLayout("2X2");
              if (bus.getWomenReservedSeats() == null)
                bus.setWomenReservedSeats(
                    bus.getSeatLayout().equals("1X1") ? "1A,1B" : "1A,1B,1C,1D");
              store.save(bus);
            });
    store
        .routes()
        .forEach(
            route -> {
              if (route.getBoardingPointsCsv() == null || route.getBoardingPointsCsv().isBlank())
                route.setBoardingPointsCsv(
                    route.getOrigin().equalsIgnoreCase("Dhaka")
                        ? "Arambagh,Kalyanpur,Abdullahpur"
                        : route.getOrigin());
              if (route.getDroppingPointsCsv() == null || route.getDroppingPointsCsv().isBlank())
                route.setDroppingPointsCsv(
                    route.getDestination().equalsIgnoreCase("Chattogram")
                        ? "Dampara,AK Khan,Chattogram"
                        : route.getDestination());
              store.save(route);
            });
  }
}
