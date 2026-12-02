# Together

Groceries, chores and shared money for two people. A calm, simple app that runs as a
home-screen web app on iPhone. Data lives in your own Google Sheet; the app stores nothing.
Languages: English, Deutsch, Română, Magyar.

See **SETUP.md** for the Google and hosting setup. Without it, use **Try the demo**.

Code map:
- `src/lib/store.tsx`: app state and all actions (instant on screen, then saved to the sheet)
- `src/lib/backend.ts`: Google Sheet backend and in-memory demo backend
- `src/lib/google.ts`: Google sign-in, Sheets and Drive calls (browser only)
- `src/lib/sheet-schema.ts`: how each list maps to a sheet tab
- `src/lib/i18n.tsx`, `src/lib/translations.ts`: languages
- `src/routes/*`: the screens
