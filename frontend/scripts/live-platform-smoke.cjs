// Run only against an isolated seeded demo: this test creates and cancels a booking.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
let failurePage;
(async () => {
  const base = process.env.BUSBD_BASE_URL || "http://127.0.0.1:8080";
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
      : {}),
    args: ["--no-sandbox"],
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1050 },
    permissions: ["geolocation"],
    geolocation: { latitude: 23.8103, longitude: 90.4125, accuracy: 20 },
  });
  await context.addInitScript(() =>
    localStorage.setItem("busbd_driver_gps_queue", "null"),
  );
  const page = await context.newPage();
  failurePage = page;
  page.setDefaultTimeout(20000);
  const dateSearches = [];
  page.on("response", (r) => {
    if (
      r.url().includes("/api/public/trips?") &&
      r.url().includes("date=") &&
      r.ok()
    )
      dateSearches.push(r.url());
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  const tomorrow = new Date(Date.now() + 86400000).toLocaleDateString("en-CA", {
    timeZone: "Asia/Dhaka",
  });
  await page.goto(base + "/login");
  await page.getByRole("button", { name: "Demo Passenger" }).click();
  await page.waitForURL("**/account");
  await page
    .getByRole("heading", { name: "My account", exact: true })
    .waitFor();
  await page
    .getByLabel("Emergency contact", { exact: true })
    .fill("+8801800000011");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await page
    .getByText("Profile and emergency contact saved.", { exact: true })
    .waitFor();
  await page.reload();
  await page.getByLabel("Emergency contact", { exact: true }).waitFor();
  assert.equal(
    await page.getByLabel("Emergency contact", { exact: true }).inputValue(),
    "+8801800000011",
  );
  await page.getByRole("button", { name: "BusBD home" }).click();
  await page.locator(".search-panel input[type=date]").fill(tomorrow);
  await page
    .getByRole("button", { name: "Search buses", exact: false })
    .click();
  await page
    .getByRole("button", { name: "View seats", exact: true })
    .first()
    .waitFor();
  assert(dateSearches.some((url) => url.includes("date=" + tomorrow)));
  await page
    .getByRole("button", { name: "View seats", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: "Book your journey" });
  await dialog.getByRole("button", { name: "2A", exact: true }).click();
  await dialog.getByLabel("Passenger 2A name").fill("Browser Test Passenger");
  await dialog.getByRole("button", { name: "Hold selected seats" }).click();
  await dialog
    .getByRole("status")
    .filter({ hasText: "Seats held for" })
    .waitFor();
  const bookingResponse = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/bookings") &&
      r.request().method() === "POST" &&
      r.ok(),
  );
  await dialog
    .getByRole("button", { name: "Confirm demo payment and issue ticket" })
    .click();
  const booking = await (await bookingResponse).json();
  assert.equal(booking.status, "CONFIRMED");
  assert.equal(booking.paymentProvider, "MOCK");
  assert(booking.ticketToken.startsWith("BBDT."));
  await dialog.getByRole("heading", { name: "Journey confirmed" }).waitFor();
  await dialog.getByRole("button", { name: "Close booking" }).click();
  await page.getByRole("button", { name: "My trips", exact: true }).click();
  await page.waitForURL("**/account");
  await page.getByText(booking.reference, { exact: true }).waitFor();
  await page.getByAltText("QR ticket " + booking.reference).waitFor();
  assert(
    await page
      .getByAltText("QR ticket " + booking.reference)
      .evaluate((img) => img.complete && img.naturalWidth > 0),
  );
  await page
    .getByPlaceholder("Paste the BBDT signed token")
    .fill(booking.ticketToken);
  await page
    .getByRole("button", { name: "Verify ticket", exact: true })
    .click();
  await page
    .locator(".v23-verify pre")
    .filter({ hasText: '"travelAllowed": true' })
    .waitFor();
  const cancellation = page.waitForResponse(
    (r) =>
      r.url().includes("/cancel") && r.request().method() === "POST" && r.ok(),
  );
  await page
    .getByRole("button", { name: "Cancel", exact: true })
    .first()
    .click();
  assert.equal((await (await cancellation).json()).refundStatus, "SIMULATED");
  await page.getByText("CANCELLED", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Verify ticket", exact: true })
    .click();
  await page
    .locator(".v23-verify pre")
    .filter({ hasText: '"travelAllowed": false' })
    .waitFor();
  const tripState = await context.request.get(
    base + "/api/tracking/trips/" + booking.tripId,
  );
  assert.notEqual(
    (await tripState.json()).status,
    "CANCELLED",
    "Cancelling a booking cancelled the bus trip",
  );
  const supportMessage = "Browser support verification " + Date.now();
  await page.getByRole("button", { name: "Support", exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill("passenger@busbd.local");
  await page.getByRole("combobox").selectOption("Refund");
  await page.getByLabel("Message", { exact: true }).fill(supportMessage);
  await page.getByRole("button", { name: "Submit case", exact: false }).click();
  await page
    .getByText(
      "Support case submitted. Our support workspace has received your message.",
      { exact: true },
    )
    .waitFor();
  await page.goto(base + "/account");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.waitForURL("**/login");
  await page.getByRole("button", { name: "Demo Admin" }).click();
  await page.waitForURL("**/operations");
  await page
    .locator(".workspace-nav")
    .getByRole("button", { name: "Fleet", exact: true })
    .click();
  await page.getByLabel("Operator", { exact: true }).selectOption({ index: 1 });
  await page.getByLabel("Registration number").fill("BROWSER-" + Date.now());
  await page.getByLabel("Model", { exact: true }).fill("Smart Coach");
  await page.getByLabel("Coach type", { exact: true }).fill("AC");
  await page.getByLabel("Seat capacity").fill("32");
  await page.getByRole("button", { name: "Save bus", exact: true }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Saved successfully" })
    .waitFor();
  await page
    .locator(".workspace-nav")
    .getByRole("button", { name: "Routes", exact: true })
    .click();
  await page.getByLabel("Origin", { exact: true }).fill("Dhaka");
  await page
    .getByLabel("Destination", { exact: true })
    .fill("Browser District");
  await page.getByLabel("Distance (km)").fill("150");
  await page.getByRole("button", { name: "Save route", exact: true }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Saved successfully" })
    .waitFor();
  await page
    .locator(".workspace-nav")
    .getByRole("button", { name: "Departures", exact: true })
    .click();
  await page.getByLabel("Bus", { exact: true }).selectOption({ index: 1 });
  await page.getByLabel("Route", { exact: true }).selectOption({ index: 1 });
  const date = new Date(Date.now() + 86400000 * 10).toISOString().slice(0, 10);
  await page.getByLabel("Departure (Bangladesh time)").fill(date + "T10:00");
  await page.getByLabel("Arrival (Bangladesh time)").fill(date + "T18:00");
  await page.getByLabel("Fare (BDT)").fill("1200");
  await page
    .getByRole("button", { name: "Save departure", exact: true })
    .click();
  await page
    .getByRole("status")
    .filter({ hasText: "Saved successfully" })
    .waitFor();
  await page
    .locator(".workspace-nav")
    .getByRole("button", { name: "Support", exact: true })
    .click();
  const supportRow = page
    .locator("tbody tr")
    .filter({ hasText: supportMessage });
  await supportRow.waitFor();
  await supportRow.getByRole("combobox").selectOption("RESOLVED");
  await page
    .getByRole("status")
    .filter({ hasText: "Status updated." })
    .waitFor();
  await page.reload();
  await page
    .locator(".workspace-nav")
    .getByRole("button", { name: "Support", exact: true })
    .click();
  assert.equal(
    await page
      .locator("tbody tr")
      .filter({ hasText: supportMessage })
      .getByRole("combobox")
      .inputValue(),
    "RESOLVED",
  );
  console.log(
    "PASS: profile persistence, QR verification, cancelled-ticket rejection, support submission and admin resolution",
  );
  if (process.env.BUSBD_TEST_LIVE_AI === "true") {
    await page.getByRole("button", { name: "Ask BusBD", exact: false }).click();
    const chat = page.waitForResponse(
      (r) => r.url().endsWith("/api/assistant/chat"),
      { timeout: 85000 },
    );
    await page
      .getByLabel("Your question")
      .fill(
        "What is the cancellation policy? Please check the current policy tool.",
      );
    await page.getByRole("button", { name: "Send message" }).click();
    const result = await chat;
    const answer = await result.json();
    assert.equal(result.status(), 200, JSON.stringify(answer));
    assert(answer.toolsUsed.some((t) => t.name === "cancellation_policy"));
    assert(answer.reply.length > 20);
    const bangla = page.waitForResponse(
      (r) => r.url().endsWith("/api/assistant/chat"),
      { timeout: 85000 },
    );
    await page
      .getByLabel("Your question")
      .fill(
        "বাংলায় বলুন: আগামীকাল ঢাকা থেকে চট্টগ্রাম যাওয়ার বাস খুঁজুন। সঠিক সময় ও ভাড়া দেখান।",
      );
    await page.getByRole("button", { name: "Send message" }).click();
    const br = await bangla;
    const ba = await br.json();
    assert.equal(br.status(), 200, JSON.stringify(ba));
    assert(ba.toolsUsed.some((t) => t.name === "search_trips"));
    assert(/[\u0980-\u09ff]/.test(ba.reply));
    console.log("PASS: live Groq tool loop in English and Bangla");
  }
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.waitForURL("**/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("driver@busbd.local");
  await page.getByLabel("Password", { exact: true }).fill("Driver123!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/driver");
  const started = page.waitForResponse(
    (r) => r.url().endsWith("/start") && r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Start journey", exact: true })
    .click();
  const driverTrip = await (await started).json();
  assert.equal(driverTrip.status, "IN_PROGRESS");
  const gps = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/tracking/locations") &&
      r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Share phone GPS", exact: true })
    .click();
  assert.equal((await (await gps).json()).simulation, false);
  await page.waitForTimeout(9000);
  const positions = await (
    await context.request.get(base + "/api/tracking/locations")
  ).json();
  assert.equal(
    positions.find((p) => p.busId === driverTrip.busId).simulation,
    false,
    "Simulator overwrote driver GPS",
  );
  await context.setOffline(true);
  await context.setGeolocation({
    latitude: 23.8098,
    longitude: 90.413,
    accuracy: 15,
  });
  await page.getByRole("button", { name: /Retry 1 queued points/ }).waitFor();
  await context.setOffline(false);
  const synced = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/tracking/locations") &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: /Retry 1 queued points/ }).click();
  assert.equal((await synced).status(), 200);
  await page
    .getByText("Offline GPS queue synchronized.", { exact: true })
    .waitFor();
  await page
    .getByLabel("Message", { exact: true })
    .fill("Browser test incident; no passenger emergency.");
  await page
    .getByRole("button", { name: "Report incident", exact: true })
    .click();
  await page
    .getByText("Incident reported to operations.", { exact: true })
    .waitFor();
  await page.getByRole("button", { name: "End journey", exact: true }).click();
  await page.getByText("Journey completed.", { exact: true }).waitFor();
  console.log(
    "PASS: driver login, start/end, phone GPS, simulator isolation, offline queue/retry and incidents",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "/login");
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  assert.equal(errors.length, 0, errors.join("\n"));
  console.log(
    "PASS: real Redis/DB browser journey, date search, hold timer, QR booking, cancellation/refund, admin fleet/route/departure creation, mobile layout and no JavaScript errors",
  );
  await browser.close();
})().catch(async (e) => {
  await failurePage?.screenshot({path:"/tmp/busbd-interface-failure.png",fullPage:true}).catch(()=>undefined);
  console.error(e);
  process.exit(1);
});
