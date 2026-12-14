# Chess App Native Release Build Guide

This project builds the native apps from the Vite React frontend in `chess-app/` using Capacitor 9.

The important rule is: after any frontend change in `src/`, `public/`, `index.html`, `vite.config.ts`, or `capacitor.config.ts`, rebuild the web app and run Capacitor sync before building iOS or Android. The native apps embed the generated web bundle.

## Current Native Configuration

| Item | Value |
| --- | --- |
| Capacitor app id | `io.levelg.chess` |
| App name | `Chess Tempo` |
| Web output | `chess-app/dist` |
| Android package | `io.levelg.chess` |
| Android min/target/compile SDK | `24` / `36` / `36` |
| iOS bundle id | `io.levelg.chess` |
| iOS deployment target | `16.0` |
| iOS project | `chess-app/ios/App/App.xcodeproj` |
| iOS lifecycle | SwiftUI App + `UIApplicationSceneManifest` (Capacitor 9) |
| iOS dependency style | Swift Package Manager, no CocoaPods workspace |

Do not use `ios/App/App.xcworkspace`; this project currently uses `App.xcodeproj` directly.

## Prerequisites

- Node.js/npm that can install and run the versions in `chess-app/package-lock.json`.
- Android Studio or Android SDK with JDK, build tools, and SDK 36 installed.
- Xcode with iOS SDK and a valid Apple Developer team for signed archives.
- First iOS build needs Swift Package Manager access to `https://github.com/ionic-team/capacitor-swift-pm.git` unless the package is already cached.

## Build And Sync The Frontend

Run this from the repo root:

```bash
cd chess-app
npm install
npm run build
npx cap sync
```

`npm run build` runs TypeScript and Vite, then writes `dist/`.

`npx cap sync` copies the current `dist/` into:

- `chess-app/android/app/src/main/assets/public`
- `chess-app/ios/App/App/public`

This sync step is the mobile-side fix required after frontend changes. Do not hand-edit the generated native `public` folders; update the frontend source, rebuild, then sync.

## Android Release

Build an unsigned release APK:

```bash
cd chess-app/android
./gradlew :app:assembleRelease
```

Output:

```text
chess-app/android/app/build/outputs/apk/release/app-release-unsigned.apk
```

Build a release Android App Bundle for Play Console:

```bash
cd chess-app/android
./gradlew :app:bundleRelease
```

Output:

```text
chess-app/android/app/build/outputs/bundle/release/app-release.aab
```

For distribution, configure release signing before publishing. Prefer keeping secrets out of git by putting values in `~/.gradle/gradle.properties` or environment variables, then reading them from `android/app/build.gradle`.

Minimum `android/app/build.gradle` shape:

```gradle
android {
    signingConfigs {
        release {
            storeFile file(System.getenv("CHESS_ANDROID_KEYSTORE"))
            storePassword System.getenv("CHESS_ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("CHESS_ANDROID_KEY_ALIAS")
            keyPassword System.getenv("CHESS_ANDROID_KEY_PASSWORD")
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.release
            minifyEnabled false
            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
        }
    }
}
```

With Capacitor 9 and no Cordova plugins, the generated `capacitor-cordova-android-plugins/build.gradle` can reference `cdvPluginPostBuildExtras` before it is defined. If Gradle fails with `Could not get unknown property 'cdvPluginPostBuildExtras'`, initialize it near the bottom of that file:

```gradle
if (!project.hasProperty('cdvPluginPostBuildExtras')) {
    ext.cdvPluginPostBuildExtras = []
}
```

The file is gitignored and owned by `cap sync android`.

Install a locally signed APK on a device:

```bash
adb uninstall io.levelg.chess
adb install -r chess-app/android/app/build/outputs/apk/release/app-release.apk```

If you only have `app-release-unsigned.apk`, sign it with `zipalign` and `apksigner`; do not use `jarsigner` for modern Android releases.

## iOS Release

Capacitor 9 uses the SwiftUI scene lifecycle. The App target must contain `App.swift`, `CapacitorView.swift`, and `SceneDelegate.swift`; `AppDelegate.swift` is a `UIApplicationDelegateAdaptor`, and `Info.plist` declares `UIApplicationSceneManifest` with `UIApplicationSupportsMultipleScenes` false. `Main.storyboard` is not part of the Capacitor 9 layout. If iOS 27 crashes at launch with `UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`, the project is still on the old AppDelegate/window lifecycle — run Capacitor's SwiftUI migration or compare against the files above.

The iOS target builds from `chess-app/ios/App/App.xcodeproj`, scheme `App`.

Quick compile check without code signing:

```bash
cd chess-app
xcodebuild \
  -project ios/App/App.xcodeproj \
  -scheme App \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  -derivedDataPath ios/DerivedData-release-check \
  CODE_SIGNING_ALLOWED=NO \
  build
```

Archive with automatic signing:

```bash
cd chess-app
xcodebuild \
  -project ios/App/App.xcodeproj \
  -scheme App \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  -archivePath "$PWD/ios/output/ChessTempo.xcarchive" \
  archive
```

If automatic signing does not pick the right team, pass the team explicitly:

```bash
xcodebuild \
  -project ios/App/App.xcodeproj \
  -scheme App \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  -archivePath "$PWD/ios/output/ChessTempo.xcarchive" \
  DEVELOPMENT_TEAM=<apple-team-id> \
  CODE_SIGN_STYLE=Automatic \
  archive
```

Capacitor 9 requires iOS 16. Keep `IPHONEOS_DEPLOYMENT_TARGET = 16.0` in `project.pbxproj`: `npx cap sync ios` reads it and regenerates `CapApp-SPM/Package.swift` with the matching `.iOS(.v16)` platform.

### Device install when Xcode's preferred certificate is not in the profile

Automatic signing can fail with `Provisioning profile ... doesn't include signing certificate ...` when the keychain holds a newer certificate than the installed profile. Build unsigned, then sign with the certificate the profile actually contains:

```bash
cd chess-app
xcodebuild \
  -project ios/App/App.xcodeproj \
  -scheme App \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  -derivedDataPath ios/DerivedData-device \
  CODE_SIGNING_ALLOWED=NO \
  CODE_SIGNING_REQUIRED=NO \
  build

APP=ios/DerivedData-device/Build/Products/Release-iphoneos/App.app
PROFILE="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles/<profile-uuid>.mobileprovision"

security cms -D -i "$PROFILE" > /tmp/ios-profile.plist
python3 - <<'PY'
import plistlib
p = plistlib.load(open('/tmp/ios-profile.plist', 'rb'))
plistlib.dump(p['Entitlements'], open('/tmp/ios-entitlements.plist', 'wb'))
PY

cp "$PROFILE" "$APP/embedded.mobileprovision"
codesign -f -s "<identity listed inside the profile>" \
  --entitlements /tmp/ios-entitlements.plist \
  --timestamp=none -v "$APP"

xcrun devicectl device install app --device <device-udid> "$APP"
xcrun devicectl device process launch --device <device-udid> io.levelg.chess
```

`security find-identity -v -p codesigning` lists the identities; compare the certificate fingerprint with `DeveloperCertificates` in the profile if there is more than one.

Export an IPA from the archive:

```bash
xcodebuild -exportArchive \
  -archivePath "$PWD/ios/output/ChessTempo.xcarchive" \
  -exportPath "$PWD/ios/output/export" \
  -exportOptionsPlist "$PWD/ios/export-options.plist"
```

Example `ios/export-options.plist` for App Store/TestFlight:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key>
  <string>app-store-connect</string>
  <key>teamID</key>
  <string>&lt;apple-team-id&gt;</string>
  <key>signingStyle</key>
  <string>automatic</string>
</dict>
</plist>
```

For ad hoc device distribution, use `method` value `ad-hoc` and make sure the target device UDIDs are in the provisioning profile.

## Course Content Changes

Theory School changes are bundled into the web app and also seeded into PostgreSQL:

```bash
cd /Users/carlos/chess-project
node scripts/validate-lessons.mjs chess-app/src/data/theory/lessons
cd chess-app
PATH=/opt/homebrew/bin:$PATH npx vitest run tests/unit/theoryContent.test.ts
PATH=/opt/homebrew/bin:$PATH npm run build
PATH=/opt/homebrew/bin:$PATH npx cap sync
```

Then deploy the frontend/backend and reseed:

```bash
oc exec -n chess-project deploy/backend -- node dist/db/seed-theory.js
```

Lesson schema, exercise semantics, progress encoding, and helper scripts are in `docs/THEORY-SCHOOL.md`.

## OpenShift Deployment After A Change

The live platform is in project `chess-project`. BuildConfigs `backend` and `chess` pull Git `main` with `contextDir` `backend` and `chess-app`.

Git-triggered build:

```bash
oc start-build backend -n chess-project --follow
oc start-build chess -n chess-project --follow
```

Uncommitted local tree (binary archive): the archive root must contain `backend/` or `chess-app/` because the BuildConfig still applies its `contextDir`.

```bash
cd /Users/carlos/chess-project
zip -qr /tmp/chess-backend-context.zip backend -x "backend/node_modules/*" "backend/dist/*" "backend/.git/*"
zip -qr /tmp/chess-app-context.zip chess-app -x "chess-app/node_modules/*" "chess-app/dist/*" "chess-app/ios/*" "chess-app/android/*" "chess-app/.git/*"
oc start-build backend -n chess-project --from-archive=/tmp/chess-backend-context.zip --follow
oc start-build chess -n chess-project --from-archive=/tmp/chess-app-context.zip --follow
```

A completed ImageStream build does not update the Deployment. Set the image, restart, and verify:

```bash
oc set image deployment/backend backend=image-registry.openshift-image-registry.svc:5000/chess-project/backend:latest -n chess-project
oc set image deployment/chess chess=image-registry.openshift-image-registry.svc:5000/chess-project/chess:latest -n chess-project
oc rollout restart deployment/backend deployment/chess -n chess-project
oc rollout status deployment/backend -n chess-project --timeout=180s
oc rollout status deployment/chess -n chess-project --timeout=180s
oc exec -n chess-project deploy/backend -- node dist/db/seed-theory.js
```

Verify the Route, API lesson count, and backend health:

```bash
curl -fsS https://chess-chess-project.apps.ocp-think.levelg.io/ >/dev/null
curl -fsS https://chess-chess-project.apps.ocp-think.levelg.io/api/theory/lessons | python3 -c 'import sys,json; print(len(json.load(sys.stdin)))'
oc exec -n chess-project deploy/backend -- wget -qO- http://localhost:3000/health
```

## Frontend Notes That Affect Native Builds

- Native routing is already handled in `src/App.tsx`: native protocols use `HashRouter`, web uses `BrowserRouter`.
- Native API/WebSocket traffic is already routed to `VITE_REMOTE_APP_ORIGIN` or the default `https://chess-chess-project.apps.ocp-think.levelg.io` in `src/lib/auth.ts`.
- Stockfish 19 Lite and Patricia 5.1 live under `public/engines/`; because they are in `public/`, `npm run build` and `npx cap sync` must run before native builds. Patricia is a custom single-threaded WASM build under `public/engines/patricia/5.1-single-3/`; the pthread release and reused URLs fail in WKWebView. Build it with a 16 MB stack and 128 MB initial memory; the default stack aborts with “memory access out of bounds”. See `docs/ENGINE-OPTIONS.md` for the build recipe, versioned-path rule, and failure table.
- Chess piece SVGs are also loaded from `public/staunty` and `public/avatars`; missing public assets can break native rendering even when native compilation succeeds.

## Verified On This Worktree

These commands were run successfully on December 13, 2026:

```bash
cd chess-app
npm run build
npx cap sync
cd android && ./gradlew :app:assembleRelease
cd android && ./gradlew :app:bundleRelease
cd chess-app && xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' -derivedDataPath ios/DerivedData-release-check CODE_SIGNING_ALLOWED=NO build
cd chess-app && xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' -archivePath /private/tmp/chess-app-release-check.xcarchive -derivedDataPath ios/DerivedData-archive-check CODE_SIGNING_ALLOWED=NO archive
```

The iOS unsigned archive check proves the project compiles and archives. A distributable IPA still requires valid Apple signing and export options.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| iOS says `App.xcworkspace does not exist` | Use `-project ios/App/App.xcodeproj`; there is no CocoaPods workspace in this project. |
| iOS crashes with `UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption` | Run the Capacitor SwiftUI/scene migration: the target needs `App.swift`, `CapacitorView.swift`, `SceneDelegate.swift`, `UIApplicationSceneManifest`, and no `UIMainStoryboardFile`. |
| iOS app launches then exits with no crash report | Confirm `App.swift` is in the App target and `Info.plist` has `UIApplicationSceneManifest`; rebuild after `npx cap sync ios`. |
| iOS Swift package resolution fails | Re-run with network access or open the project in Xcode once so SwiftPM can fetch `capacitor-swift-pm`. |
| iOS archive fails only during signing | Check `DEVELOPMENT_TEAM`, bundle id `io.levelg.chess`, provisioning profile, and certificate access in Keychain. |
| Xcode automatic signing rejects the certificate | The profile may not include Xcode's preferred certificate; use the profile-bound manual signing flow above. |
| Android Gradle fails with `Could not get unknown property 'cdvPluginPostBuildExtras'` | Re-add the `if (!project.hasProperty(...)) { ext.cdvPluginPostBuildExtras = [] }` guard after `cap sync android`. |
| Android install fails with `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | Uninstall the existing app first; it was signed with a different key. |
| Android release APK cannot install | Sign the APK with `apksigner`, or configure `signingConfigs.release` and rebuild. |
| Native app shows stale UI | Run `npm run build && npx cap sync` before native builds. |
| Stockfish or pieces missing on device | Confirm the files exist under `dist/`, then re-run `npx cap sync`. |
