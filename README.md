# Realms Scorer

Punkte zählen für das Kartenspiel *Fantastische Reiche* (*Fantasy Realms*): Handkarten mit der Kamera scannen oder antippen, und die App rechnet Punkte und Rangliste aus. Läuft auf iPhone, iPad und Android, auf Deutsch und Englisch und auch ohne Internet.

- **iPhone, iPad und Android:** [Web-App öffnen](https://invictu520.github.io/realms/)
- **Android als APK:** [Version 1.3 laden](https://invictu520.github.io/realms/realms-scorer.apk)

[English version below](#in-english)

## Installieren

### iPhone und iPad

1. Die [Web-App](https://invictu520.github.io/realms/) in Safari öffnen und auf „Teilen“ tippen. Auf neueren iPhones steckt „Teilen“ im Menü mit den drei Punkten.
2. „Zum Home-Bildschirm“ wählen und bestätigen.
3. Die App mit Internet über das neue Symbol starten und kurz offen lassen. Sie lädt dann bis zu 20 MB und läuft danach auch ohne Internet.

Der Kartenscan braucht iOS 16.4 oder neuer. Für den Spielverlauf die App immer über das Symbol öffnen: Was in einem Safari-Tab gespeichert ist, löscht Safari nach sieben Tagen ohne Besuch der Seite.

### Android

1. Die [APK](https://invictu520.github.io/realms/realms-scorer.apk) laden und öffnen (ab Android 8).
2. Wenn Android fragt, dem Browser das Installieren von Apps erlauben.

Ohne APK geht es auch: die Web-App in Chrome öffnen und im Menü „App installieren“ wählen.

## Was die App kann

- **Scannen:** Die Kamera liest die Namen oben auf den Karten, deutsch oder englisch. Ein Foto geht auch. Gelesen wird auf dem Handy, kein Bild verlässt das Gerät.
- **Rechnen:** Alle Karten des Grundspiels, die Promokarten Hofnarr und Phönix und die Erweiterung „Der verfluchte Schatz“. Bei Karten mit freier Wahl sucht die App die beste.
- **Spielverlauf:** Jede Runde wird nach Tagen gespeichert, mit Spielern, Karten und Punkten. Runden lassen sich einzeln, nach Alter oder alle auf einmal löschen. Die Daten bleiben auf dem Gerät; nach gut 2000 Runden machen die ältesten Platz.
- **Einstellen:** Promokarten, Erweiterung und Spielverlauf lassen sich an- und ausschalten.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `docs/` | Die App selbst. Genau diese Dateien liegen auf der Webseite, auch die APK. |
| `reader/` | Quelltext des Kartenlesers, wird zu `docs/scan/worker.js`. |
| `android/` | Die Hülle, die aus `docs/` eine Android-App macht. |

Nach Änderungen in `docs/` oder `reader/` einmal `python update.py` ausführen, sonst bemerken installierte Web-Apps die neue Version nicht. `python android/build.py` baut die APK neu.

## Herkunft

Inoffizielles Fan-Projekt ohne Verbindung zu WizKids oder Strohmann Games. *Fantasy Realms* ist ein Spiel von Bruce Glassco.

Kartendaten und Regeln stützen sich auf [Fantasy Realms Scoring](https://github.com/benjamin-klamerek/fantasy-realm-scoring) von Benjamin Klamerek und auf [fantasy-realms.github.io](https://github.com/fantasy-realms/fantasy-realms.github.io). Der Kartenleser nutzt Textmodelle von [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) und [ONNX Runtime](https://github.com/microsoft/onnxruntime). Die Lizenzen stehen in [docs/LICENSES.txt](docs/LICENSES.txt) und [docs/scan/LICENSES.txt](docs/scan/LICENSES.txt).

## In English

Score calculator for the card game *Fantasy Realms*. Scan your hand with the camera or tap the cards, and the app works out points and ranking. A match history, which can be cleared and switched off, keeps every round by day with players, cards and points. It runs on iPhone, iPad and Android, in German and English, and also offline.

- **iPhone and iPad:** open the [web app](https://invictu520.github.io/realms/) in Safari, tap Share, then “Add to Home Screen”.
- **Android:** install the [APK](https://invictu520.github.io/realms/realms-scorer.apk), or open the web app in Chrome and choose “Install app”.

Unofficial fan project, not affiliated with WizKids or Strohmann Games.
