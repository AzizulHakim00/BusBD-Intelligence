const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { resolve, extname } = require("node:path");
const root = resolve(__dirname, "../dist");
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const path =
      url.pathname.startsWith("/assets/") ||
      [
        "/sw.js",
        "/favicon.svg",
        "/manifest.webmanifest",
        "/deployment.json",
      ].includes(url.pathname)
        ? url.pathname
        : "/index.html";
    const file = resolve(root, "." + path);
    if (!file.startsWith(root + "/")) throw Error("Invalid asset");
    const bytes = await readFile(file);
    const types = {
      ".html": "text/html",
      ".js": "application/javascript",
      ".css": "text/css",
      ".webp": "image/webp",
      ".woff2": "font/woff2",
    };
    res.setHeader(
      "Content-Type",
      types[extname(file)] || "application/octet-stream",
    );
    res.end(bytes);
  } catch {
    res.statusCode = 404;
    res.end();
  }
});
(async () => {
  let browser;
  try {
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch({
      headless: true,
      ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
        ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
        : {}),
      args: ["--no-sandbox"],
    });
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    await page.addInitScript(() => {
      localStorage.setItem("busbd_saved_routes_v4", "null");
      localStorage.setItem("busbd_recent_plans_v4", "{}");
      localStorage.setItem("busbd_journey_watches_v1", '[null,{},"old data"]');
      localStorage.setItem("busbd_guard_contact_v1", "false");
      const nativeScroll = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (...args) {
        nativeScroll.apply(this, args);
        return Promise.resolve({ interrupted: false });
      };
    });
    let chatMode = "malformed";
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const report = (busId, latitude = 23.8103) => ({
      busId,
      tripId: "trip-" + busId,
      latitude,
      longitude: 90.4125,
      speedKph: 52,
      heading: 135,
      anomalyScore: 0,
      recordedAt: new Date().toISOString(),
      simulation: true,
      registrationNumber: "MAP-" + busId,
      origin: "Dhaka",
      destination: "Chattogram",
      nextStop: "Cumilla",
    });
    let reports = [report("1"), report("2", 23.9)],
      failing = false,
      requests = 0;
    await page.route("https://*.tile.openstreetmap.org/**", (r) =>
      r.fulfill({
        status: 200,
        contentType: "image/png",
        body: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
          "base64",
        ),
      }),
    );
    await page.route("**/api/**", (r) => {
      const path = new URL(r.request().url()).pathname;
      if (path === "/api/assistant/status")
        return r.fulfill({
          status: 200,
          contentType: "application/json",
          body: '{"enabled":true,"model":"test-model"}',
        });
      if (path === "/api/assistant/chat") {
        if (chatMode === "malformed")
          return r.fulfill({
            status: 200,
            contentType: "application/json",
            body: '{"reply":{"invalid":true},"actions":{}}',
          });
        if (chatMode === "failed")
          return r.fulfill({
            status: 503,
            contentType: "application/json",
            body: '{"error":"Provider temporarily unavailable"}',
          });
        if (chatMode === "slow")
          return new Promise((resolve) => setTimeout(resolve, 1200))
            .then(() =>
              r.fulfill({
                status: 200,
                contentType: "application/json",
                body: '{"reply":"Late cancelled response"}',
              }),
            )
            .catch(() => undefined);
        return r.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            reply: 'Checked the **current policy**. <img src=x onerror="alert(1)">',
            toolsUsed: [
              {
                name: "cancellation_policy",
                checkedAt: new Date().toISOString(),
              },
              null,
              {},
            ],
            actions: {},
            policy: {
              earlyMinimumHours: 24,
              earlyRefundPercent: 90,
              lateMinimumHours: 6,
              lateRefundPercent: 70,
              cutoffHours: 6,
            },
          }),
        });
      }
      if (path === "/api/tracking/locations") {
        requests++;
        return r.fulfill({
          status: failing ? 503 : 200,
          contentType: "application/json",
          body: JSON.stringify(
            failing ? { error: "GPS temporarily unavailable" } : reports,
          ),
        });
      }
      return r.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          path.endsWith("/options")
            ? { demoEnabled: true }
            : path.endsWith("/summary")
              ? {}
              : [],
        ),
      });
    });
    await page.goto(base + "/tracking");
    await page
      .getByRole("heading", { name: "Live fleet", exact: true })
      .waitFor();
    const markers = page.locator(".leaflet-marker-pane .tracking-bus-marker");
    await markers.nth(1).waitFor();
    assert.equal(errors.length, 0, errors.join("\n"));
    assert.equal(await markers.count(), 2);
    assert.equal(await page.locator(".bus-map-glyph svg").count(), 2);
    const traffic = new URL(
      await page
        .getByRole("link", { name: "Google traffic" })
        .getAttribute("href"),
    );
    assert.equal(traffic.hostname, "www.google.com");
    assert.equal(traffic.searchParams.get("layer"), "traffic");
    assert.equal(traffic.searchParams.get("api"), "1");
    const initial = requests;
    await page.waitForFunction(
      () =>
        document.querySelectorAll(".leaflet-marker-pane .tracking-bus-marker")
          .length === 2,
    );
    await page.waitForTimeout(5500);
    assert(requests > initial, "Five-second polling did not run");
    reports = [
      { ...report("1", 24), speedKph: 75 },
      report("2", 24.1),
      report("3", 24.2),
      { ...report("bad"), latitude: null },
    ];
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await page
      .locator(".v23-fleet-list > button")
      .filter({ hasText: "MAP-3" })
      .waitFor();
    assert.equal(await markers.count(), 3);
    await page
      .locator(".v23-fleet-list > button")
      .filter({ hasText: "MAP-1" })
      .click();
    await page.getByText("75 km/h", { exact: true }).waitFor();
    reports = [report("2"), report("3")];
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await page.waitForFunction(
      () =>
        document.querySelectorAll(".leaflet-marker-pane .tracking-bus-marker")
          .length === 2,
    );
    assert.match(
      await page.locator(".v23-fleet-list > button.active").innerText(),
      /MAP-2/,
    );
    failing = true;
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: "GPS temporarily unavailable" })
      .waitFor();
    assert.equal(await page.locator(".leaflet-container").count(), 1);
    assert.equal(await markers.count(), 2);
    failing = false;
    reports = [];
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await page
      .getByText("The GPS simulator or driver app has not sent a location yet.")
      .waitFor();
    assert.equal(await markers.count(), 0);
    await page.setViewportSize({ width: 390, height: 844 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page
      .getByRole("button", { name: "Back to search", exact: false })
      .click();
    await page.waitForURL(base + "/");
    reports = [report("4")];
    await page
      .getByRole("button", { name: "Live tracking", exact: true })
      .click();
    await markers.first().waitFor();
    assert.equal(await page.locator(".leaflet-container").count(), 1);
    await page.getByRole("button", { name: "Ask BusBD", exact: false }).click();
    await page
      .getByLabel("Your question")
      .fill("Check the cancellation policy");
    await page.getByRole("button", { name: "Send message" }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: "incomplete reply" })
      .waitFor();
    assert.equal(await page.locator(".leaflet-container").count(), 1);
    chatMode = "failed";
    await page.getByRole("button", { name: "Retry message" }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Provider temporarily unavailable" })
      .waitFor();
    chatMode = "good";
    await page.getByRole("button", { name: "Retry message" }).click();
    await page
      .getByText("Current cancellation rules", { exact: true })
      .waitFor();
    await page
      .getByText("24+ hours before departure: 90% refund.", { exact: true })
      .waitFor();
    assert.equal(
      await page
        .locator(".smart-message.assistant strong")
        .filter({ hasText: "current policy" })
        .count(),
      1,
    );
    assert.equal(await page.locator(".smart-message.assistant img").count(), 0);
    const answer = await page.locator(".smart-message.assistant").innerText();
    assert(answer.includes('<img src=x onerror="alert(1)">'));
    assert(!answer.includes("**"));
    assert.equal(await page.locator(".smart-message.user").count(), 1);
    chatMode = "slow";
    await page.getByLabel("Your question").fill("Check another trip");
    await page.getByRole("button", { name: "Send message" }).click();
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    await page.waitForTimeout(1500);
    assert.equal(
      await page.getByText("Late cancelled response", { exact: true }).count(),
      0,
    );
    assert.equal(await page.getByLabel("Your question").isEnabled(), true);
    await page.evaluate(() => {
      window.busbdOriginalTimeout = AbortSignal.timeout;
      AbortSignal.timeout = (delay) =>
        window.busbdOriginalTimeout(delay === 85000 ? 50 : delay);
    });
    await page.getByLabel("Your question").fill("Check timeout recovery");
    await page.getByRole("button", { name: "Send message" }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: "The request took too long" })
      .waitFor();
    assert.equal(await page.getByLabel("Your question").isEnabled(), true);
    await page.evaluate(() => {
      AbortSignal.timeout = window.busbdOriginalTimeout;
    });
    await page.getByRole("button", { name: "Close assistant" }).click();
    let blockChunk = true;
    await page.route("**/assets/LiveMapV23-*.js", (r) =>
      blockChunk
        ? r.fulfill({ status: 503, body: "Unavailable" })
        : r.continue(),
    );
    await page.evaluate(() =>
      sessionStorage.setItem("busbd_chunk_retry", Date.now().toString()),
    );
    await page.reload();
    await page
      .getByRole("heading", { name: "The tracking map could not open." })
      .waitFor();
    assert.equal(
      await page
        .getByRole("heading", { name: "Fleet tracking", exact: true })
        .count(),
      1,
    );
    await page.getByRole("button", { name: "Ask BusBD", exact: false }).click();
    await page.getByLabel("Your question").waitFor();
    await page.getByRole("button", { name: "Close assistant" }).click();
    blockChunk = false;
    await page.getByRole("button", { name: "Reload latest version" }).click();
    await page.locator(".tracking-bus-marker").first().waitFor();
    assert.equal(errors.length, 0, errors.join("\n"));
    const sw = await page.evaluate(async () => {
      await caches.open("busbd-shell-old-test");
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      await new Promise((resolve) => {
        if (navigator.serviceWorker.controller) return resolve();
        navigator.serviceWorker.addEventListener("controllerchange", resolve, {
          once: true,
        });
      });
      return {
        keys: await caches.keys(),
        controller: !!navigator.serviceWorker.controller,
      };
    });
    assert(sw.controller);
    assert(!sw.keys.includes("busbd-shell-old-test"));
    console.log(
      "PASS: map pins and polling, Google traffic URL, GPS failures, malformed saved data, assistant error/retry/stop, chunk-load recovery, service-worker upgrade, mobile and navigation (mocked API).",
    );
  } finally {
    await browser?.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
