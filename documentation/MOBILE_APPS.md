# BusBD for Android and iOS

The `mobile-apps` branch adds Capacitor native applications to the existing React and Spring Boot project. `main` remains the website deployment branch. The apps bundle the interface locally and use the existing HTTPS backend at `https://busbd-intelligence.onrender.com`. The app is not configured to load a remote website in place of its bundled interface.

## What is included

- Android Studio project, iOS Xcode project with Swift Package Manager dependencies, BusBD icons and launch screens.
- Phone navigation for Search, Track, My trips and Tools, plus Admin or Drive for the appropriate role.
- Full-page login/register and Demo Passenger/Admin access, search, seat selection, holds, simulated payment, tickets, cancellation, support and Ask BusBD.
- Native ticket sharing, location permissions, clipboard, external-link browser, connection status, keyboard handling, haptics and Android Back handling.
- Authentication tokens stored in iOS Keychain or encrypted Android Keystore-backed storage. Tokens are not stored in native WebView localStorage. A storage failure is reported and leaves only an in-memory session.
- Passenger location stays on the device. Authenticated drivers can explicitly send GPS while the app is open. Backgrounding stops location watches; drivers must restart sharing after returning. There is no background-location service.
- `busbd://tracking`, `busbd://account`, `busbd://trips`, `busbd://support` and role-protected operational deep links.

The same demo limitations apply to both platforms: payments/refunds are simulated, simulated buses are labelled, maps require network access, Google traffic opens externally, and real driver tracking needs a driver sending GPS. The app does not invent real bus positions or Google traffic data. The Render backend may take time to wake after inactivity; retry if the initial request times out. Transactions and AI require an internet connection.

## Download a build

The verified [4 December 2026 build](https://github.com/AzizulHakim00/BusBD-Intelligence/actions/runs/47344462233) passed interface checks, Android compilation/lint/emulator smoke checks, and iOS compilation/simulator launch. Signed-in GitHub users can download:

- [Android development APK ZIP](https://github.com/AzizulHakim00/BusBD-Intelligence/actions/runs/47344462233/artifacts/15844669383)
- [iOS simulator app and screenshot](https://github.com/AzizulHakim00/BusBD-Intelligence/actions/runs/47344462233/artifacts/15849780812)

These specific downloads expire on 3 January 2027. For newer builds, use the workflow below. The APK is installable on Android; the iOS download is for the Mac simulator only.

Open **Actions → BusBD Mobile Apps** in GitHub and select a successful run for the `mobile-apps` branch. Download artifacts while signed in to GitHub:

| Artifact | Use |
| --- | --- |
| `BusBD-Android-debug` | Extract `app-debug.apk` and install it on an Android device. Allow installation from the app used to open the APK. This is a debug-signed development build. If Android rejects an update from a previous CI run, uninstall the old development app first; CI debug signing keys can differ, and uninstalling removes local app data. |
| `BusBD-iOS-simulator` | An unsigned ARM64 simulator `.app` ZIP and iPhone simulator screenshot. It runs on an Apple Silicon Mac simulator, **not on a physical iPhone**. |
| `BusBD-Android-reports` | Android lint and instrumented test reports. |
| `BusBD-iOS-build-log` | Xcode build diagnostics. |

Artifacts expire after 30 days (diagnostics after 14). A new push to this branch creates fresh builds. A failed run must be investigated before calling its build verified.

## Build Android on Windows

Install Git, Node.js 22.12+ (or a supported newer LTS), Java **JDK 21**, and Android Studio with Android SDK platform 36/build tools 36.0.0. Set `JAVA_HOME` to the JDK and `ANDROID_HOME` to your SDK. Android Studio can configure the SDK path when the project opens.

In PowerShell:

```powershell
git clone --branch mobile-apps https://github.com/AzizulHakim00/BusBD-Intelligence.git
cd BusBD-Intelligence\frontend
npm ci
npm run mobile:doctor
npm run mobile:sync
npm run mobile:check
npx cap open android
```

In Android Studio, allow Gradle sync to finish, select a connected Android phone or emulator and click Run. Enable Developer options and USB debugging on a physical Android device.

To build an APK directly from the `frontend` folder in PowerShell:

```powershell
npm run mobile:apk
```

This command checks Node, JDK 21 and Android SDK requirements, builds and syncs the mobile UI, validates native configuration, then builds and lints the Android app. It prints the full APK path when successful. It discovers the standard Windows Android SDK location automatically. It uses a JDK 21 installation from `JAVA_HOME`, your PATH, or Android Studio's bundled runtime if that runtime is version 21; otherwise it tells you what to install. It does not change your saved Windows environment settings. `npm run mobile:doctor` checks prerequisites without building.

If you already cloned this repository, use `git switch mobile-apps` and `git pull --ff-only` before running these commands. Commit or stash any local edits before switching branches.

The file is `frontend/android/app/build/outputs/apk/debug/app-debug.apk`. For a public release, use Android Studio's **Generate Signed App Bundle** with your own release keystore. Keep the keystore and passwords out of Git. CI debug builds are for development and CV demonstrations, not Play Store release signing.

The minimum supported Android OS is Android 7/API 24 with a current Android System WebView (109+). Use a modern device for best performance. The project targets API 36.

## Build for a physical iPhone

The committed Xcode project targets iOS 16.4+, including iPhone 16 Pro Max. Native iPhone installation requires an Apple-signed device build. Windows cannot run Xcode, and the simulator ZIP cannot be installed on your iPhone.

On a Mac with Xcode 26+ and Node.js installed:

```sh
git clone --branch mobile-apps https://github.com/AzizulHakim00/BusBD-Intelligence.git
cd BusBD-Intelligence/frontend
npm ci
npm run mobile:sync
npx cap open ios
```

In Xcode select the **App** target → **Signing & Capabilities**, choose your Apple team, and use an available bundle identifier if `com.azizulhakim.busbd` is unavailable to that team. Connect your iPhone, enable Developer Mode if prompted, choose it as the destination and Run. For TestFlight/App Store distribution, use a paid Apple Developer team, Archive, and distribute through App Store Connect. Store submission and physical-device signing are separate from the unsigned CI simulator build.

Until a signed build is available, the existing website can be added to your iPhone's Home Screen from Safari. That uses the existing PWA; it does not install the native iOS binary.

## Backend and secrets

No backend redeployment is necessary for the default mobile app. `build:mobile` points to the existing Render service; the normal website build keeps its relative API paths. Capacitor's native HTTP transport carries HTTPS API requests, so the backend does not need permissive browser CORS settings for these native clients.

For a different deployment, set **only the public origin** in `frontend/.env.mobile.local`:

```dotenv
VITE_API_BASE_URL=https://your-busbd-backend.example
```

Then run `npm run mobile:sync`. Mobile API origins must be HTTPS with no path, credentials or query. Every `VITE_*` value is public in the bundle. Never put Groq keys, JWT secrets, database credentials or other private configuration there. AI continues to use server-side credentials and the existing tool-backed assistant.

Normal website builds still use `npm run build`. Changes made to React source must be built and synced before running native projects; `mobile:android` and `mobile:ios` do this automatically. To regenerate committed native icon assets after changing `resources/mobile-icon.svg`, run `npm run mobile:icons`.

## Verification

```sh
cd frontend
npm ci
npx playwright install --with-deps chromium
npm run build
npm run test:auth
npm run test:tracking
npm run mobile:sync
npm run mobile:check
npm run test:mobile
```

The mobile browser regression uses fixture APIs to check navigation, demo sign-in, seat holds, booking/cancellation, route/location rendering, tool access, AI layout, phone widths, the configured API origin and session retention during a service outage. It is not a real-device GPS or payment test.

The mobile workflow also compiles/lints Android, starts the app in an Android emulator, checks native secure-storage registration and real HTTPS access to the production health endpoint, then compiles iOS and launches it in an iPhone simulator. No production bookings are created by native startup tests. iOS simulator launch does not replace physical iPhone testing of location permission, keyboard, Keychain persistence and signing. Payments remain explicit demo operations.
