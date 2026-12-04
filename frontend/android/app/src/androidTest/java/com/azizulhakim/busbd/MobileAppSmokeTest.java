package com.azizulhakim.busbd;

import static org.junit.Assert.*;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONObject;
import org.json.JSONTokener;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class MobileAppSmokeTest {
    private String evaluate(ActivityScenario<MainActivity> scenario, String script) throws Exception {
        CountDownLatch done = new CountDownLatch(1);
        AtomicReference<String> result = new AtomicReference<>("null");
        scenario.onActivity(activity -> activity.getBridge().getWebView().evaluateJavascript(script, value -> {
            result.set(value); done.countDown();
        }));
        assertTrue("WebView did not respond", done.await(5, TimeUnit.SECONDS));
        Object decoded = new JSONTokener(result.get()).nextValue();
        return decoded == JSONObject.NULL ? "null" : String.valueOf(decoded);
    }

    @Test(timeout = 360000)
    public void bundledInterfaceSecureStorageAndNativeHttpWork() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            JSONObject state = new JSONObject();
            for (int retry = 0; retry < 100; retry++) {
                String value = evaluate(scenario, "JSON.stringify({ready:!!document.querySelector('.mobile-navigation'),native:!!window.Capacitor&&Capacitor.isNativePlatform(),secure:!!window.Capacitor&&Capacitor.isPluginAvailable('SecureStorage'),text:document.body.innerText})");
                if (!value.equals("null")) state = new JSONObject(value);
                if (state.optBoolean("ready")) break;
                Thread.sleep(500);
            }
            assertTrue("The bundled mobile screen did not render: " + state.optString("text"), state.optBoolean("ready"));
            assertTrue("Not running in the native Capacitor runtime", state.optBoolean("native"));
            assertTrue("Secure session storage is not registered", state.optBoolean("secure"));
            assertTrue(state.optString("text").contains("BusBD"));
            assertFalse("Secure vault initialization failed", state.optString("text").contains("Secure sign-in storage is unavailable"));
            boolean healthy = false;
            for (int retry = 0; retry < 48; retry++) {
                evaluate(scenario, "if(!window.__busbdHealthPending){window.__busbdHealthPending=true;fetch('https://busbd-intelligence.onrender.com/actuator/health').then(r=>r.json()).then(v=>window.__busbdHealth=v.status).catch(()=>window.__busbdHealth='RETRY').finally(()=>window.__busbdHealthPending=false)}");
                if ("UP".equals(evaluate(scenario, "window.__busbdHealth"))) { healthy = true; break; }
                Thread.sleep(5000);
            }
            assertTrue("Native HTTPS transport could not reach the BusBD backend", healthy);
        }
    }
}
