# PflegeRunde Mobile (Expo / React Native)

Eigenständige mobile Anwendung für **PflegeRunde** (Aufgabe 5, Webtechnologien und mobile Anwendungen WiSe 2026/27).

Vollständige Dokumentation zu Architektur, Dual-Auth, `EXPO_PUBLIC_API_URL`, Tests und Docker-Compose-Betrieb findest du in der [Haupt-README](../README.md#mobile-anwendung-mobile--aufgabe-5).

```bash
npm ci
npx expo start          # Expo Go / Entwicklungsserver (Port 8081)
npx tsc --noEmit        # strikte TypeScript-Prüfung
npx expo export --platform web
```
