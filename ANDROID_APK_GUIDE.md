# ANURAG CHAT — Android APK Build & Installation Guide

Tagline: **Connect. Chat. Share.**

This repository includes the full native **Capacitor Android project** (`android/`) pre-configured for `com.anuragchat.messenger`, permissions (`INTERNET`, `CAMERA`, `RECORD_AUDIO`, `POST_NOTIFICATIONS`, and WhatsApp `<queries>`), and an automated GitHub Actions APK build workflow (`.github/workflows/build-android-apk.yml`).

> **Note about AI Studio Cloud Preview:** The AI Studio browser container runs Node.js without Java JDK or the Android SDK installed, so the `.apk` binary itself cannot be compiled inside the live web sandbox. Use any of the three verified paths below to generate or install the Android app on your phone.

---

## Option 1: Build Native `.apk` Locally (Android Studio / Gradle)
Prerequisites: **Node.js 20+**, **Java JDK 17**, and **Android Studio / Android SDK 34+**.

```bash
# 1. Install dependencies & sync latest web build into android/
npm install
npm run android:sync

# 2. Build the installable Debug APK
cd android
./gradlew assembleDebug
# Output APK: android/app/build/outputs/apk/debug/app-debug.apk

# 3. Or open in Android Studio to generate a signed Release APK
npx cap open android
```

---

## Option 2: Automated Cloud APK Build (GitHub Actions — No Android Studio Needed)
1. Push this project to a GitHub repository.
2. Open the **Actions** tab → **Build Android APK** → click **Run workflow**.
3. Download **`ANURAG-CHAT-debug-apk`** (`app-debug.apk`) directly from the workflow artifacts and install it on your Android phone.

---

## Option 3: Instant Android APK via PWABuilder or Chrome PWA Install
- **Direct Android Install (Zero Build):** Open the live Shared App URL in **Google Chrome on Android**, tap **Install App** inside ANURAG CHAT (or Chrome menu → **Install app**) to install it immediately with your app icon.
- **Generate Signed `.apk` Online:** Paste the live Shared App URL into [PWABuilder](https://www.pwabuilder.com/) → **Package for Stores → Android** to download a ready-to-install `.apk` in your browser.
