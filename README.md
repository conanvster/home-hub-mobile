# Home Hub — mobile app

React Native (Expo) client for [home-hub](https://github.com/conanvster/home-hub), a home
dashboard with GPS vehicle tracking, Home Assistant, a knowledge base and task boards.
The history of this repository is extracted from the `mobile/` directory of the main project.

## Stack

Expo SDK 55 · React Native 0.83 · React 19 · Expo Router (file-based routing, tabs) ·
Zustand · AsyncStorage · expo-location + expo-task-manager (background location) ·
expo-notifications · expo-updates (OTA) · react-native-webview · EAS Build

## Screens

| Route | Purpose |
|---|---|
| `app/(auth)/login.jsx` | Sign-in against the cloud API (JWT) |
| `app/(tabs)/_layout.jsx` | Bottom tab bar: Трекінг, Канбан, Чат, Форма + «Ще» (hidden when the feature is off) |
| `app/(tabs)/more/index.jsx` | «Ще»: home-server services (Дім, Фото, Файли — only when the local server is online) and settings |
| `app/(tabs)/tracking.jsx` | Vehicle tracking map |
| `app/(tabs)/more/ha.jsx` | Home Assistant: cameras and devices through the local server |
| `app/(tabs)/kanban.jsx` | Task board |
| `app/(tabs)/chat.jsx` | Chat with the AI agent |
| `app/(tabs)/fitness.jsx` | 💪 Форма: day plan, workout log, body metrics, progress, interval timer, exercise library, local reminders (`src/services/fitnessReminders.js`) |
| `app/(tabs)/more/photos.jsx`, `files.jsx` | Photo library and file storage |
| `app/(tabs)/more/settings.jsx` | Local server address, font scale, tracking options |

## Structure

```
app/                  routes (Expo Router): (auth) and (tabs) groups
src/services/api.js   two back ends: cloud API and local home server, bearer token
src/services/notifications.js
src/store/            Zustand stores: auth, settings
src/tasks/locationTask.js   background task that reports the phone's position
src/components/, src/utils/
```

The app talks to two servers: the cloud one (authentication, trackers) and the local home
server (Home Assistant, kanban), whose address is set in Settings.

## Running

```bash
npm install
npx expo start            # development
eas build -p android --profile preview      # APK
eas build -p android --profile production   # app bundle
```

Background location needs a development or EAS build; it does not work in Expo Go.
The API addresses in `src/services/api.js` and `src/tasks/locationTask.js` point to the
author's servers — replace them with your own.
