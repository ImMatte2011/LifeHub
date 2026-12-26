# LifeHub Countdown — Companion App per Google Pixel 11

Progetto Android (Kotlin) pronto per essere aperto in **Android Studio** e compilato come APK (`Build > Build APK(s)`).

## Funzionalità
- **Home Screen Widget** (`CountdownWidgetProvider`): interroga `/api/events/countdowns` su LifeHub e mostra il prossimo evento con giorni/ore/minuti rimanenti.
- **Sveglia Pixel**: bottone rapido che apre l'app Orologio nativa di Pixel (`AlarmClock.ACTION_SET_ALARM`).
- **Google Calendar**: collegamento rapido a Google Calendar (dove puoi anche sottoscrivere il feed `/api/events/feed.ics` di LifeHub).
