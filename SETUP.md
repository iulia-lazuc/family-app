# Together — setup

Live app: **https://our-together.vercel.app**

Together is a household app for two people: groceries, chores and money.
**It stores nothing itself.** All data lives in a Google Sheet in your own Google Drive.
The app talks to Google straight from the phone. Which sheet belongs to your account is saved in
a hidden app folder in your own Drive (Google's "app data" folder), so it works on every device.
The phone only remembers the language and your last Google email.

Without the Google part, the app runs in **demo mode** (sample data, kept in memory only).

---

## 1. Google Cloud project (once, about 10 minutes)

Everything here is free.

1. Go to <https://console.cloud.google.com/> → project menu → **New project** → name it `Together`.
2. **APIs & Services → Library**. Enable **Google Sheets API**, **Google Drive API** and
   **Gmail API** (Gmail is only used to send the partner invitation from your own address).
3. **Google Auth Platform** (or "OAuth consent screen"):
   - **Branding**: app name `Together`, your email as support and developer contact.
   - **Audience**: User type **External**, publishing status **Testing**.
     Under **Test users**, add your Gmail address and Armin's.
   - **Data access**: add these scopes:
     `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`,
     `.../auth/spreadsheets`, `.../auth/drive.file`, `.../auth/drive.appdata`, `.../auth/gmail.send`.
     (gmail.send is asked for only when you send an invitation.)
4. **Clients → Create client → Web application**:
   - **Authorized JavaScript origins**: `https://our-together.vercel.app`
     (and `http://localhost:5173` for local testing).
   - **Authorized redirect URIs**: `https://our-together.vercel.app/api/auth/callback`
     (used by "stay signed in").
   - No redirect URIs needed.
   - Copy the **Client ID** (ends in `.apps.googleusercontent.com`).

> While the app is in "Testing", Google shows a screen saying the app isn't verified.
> Tap **Continue**. That's expected for a private app with two users, and you don't need
> to submit it for verification.

### Stay signed in

The app keeps you signed in with a tiny Vercel function (`/api/auth`). It stores nothing; Google's
renewal key is kept encrypted in a secure cookie on your own phone. It needs:

- Vercel → Settings → Environment Variables: **`GOOGLE_CLIENT_SECRET`** = the Client secret of the
  Google client (type **Sensitive**). Redeploy afterwards.
- Google Auth Platform → **Audience → Publish app** (status "In production"). While the app is in
  "Testing", Google ends the sign-in every 7 days. Publishing is fine for a private app: you still
  see the "unverified app" screen once, and up to 100 people can use it without Google's review.

Without the secret, the app still works but asks you to tap "Continue" again after a while.

## 2. Put it online (Vercel)

1. Push this folder to a GitHub repo.
2. In Vercel: **Add New → Project** → import the repo. Vercel detects the settings. The build
   produces a fully static app (no server), so it's served straight from Vercel's CDN.
3. **Settings → Environment Variables**: add `VITE_GOOGLE_CLIENT_ID` = the Client ID from step 1.4.
4. Deploy, then copy the address into step 1.4 (Authorized JavaScript origins) if you haven't yet.

## 3. On your iPhones

Open the app address in **Safari** → **Share** → **Add to Home Screen**.
It now has its own icon and opens full screen, like a normal app. Updates arrive automatically.

## 4. First use

- **Julix**: Continue with Google. On the first sign-in, the app creates your household sheet
  ("Together · Our home") in your Drive and links it to your account. After that, every sign-in on
  any device opens it directly. In **Settings → Invite your partner**, enter Armin's Gmail and tap
  **Send invitation**. The app gives him access to the sheet (without Google's "shared" email) and
  sends him an invitation from your Gmail with an **Open Together** button.
- **Armin**: tap the link → Continue with Google → done. You both see the same lists.

To use your own Excel file instead, go to **Settings → Use another sheet → Import from Excel**.

If you opened a sheet that the app didn't create, the app can't share it for you. Settings then
shows how to share it in Google Sheets yourself, plus the link to send.

---

## How the sheet looks

One tab per list. The first row holds the column names. You can edit the sheet by hand,
reorder columns or add your own (the app leaves unknown columns alone).

| Tab | Columns |
|---|---|
| Members | email, name, joinedAt |
| Groceries | id, name, quantity, done, createdAt |
| Chores | id, title, assignee (email, empty = either of you), dueDate, repeat (none/daily/weekly/monthly), anchorDay, doneAt, doneBy |
| Expenses | id, date, description, category, amount (lei), paidBy (email), split (shared/personal), private (TRUE/FALSE), createdAt |
| Settlements | id, month, settledAt, settledBy, amount, from, to |
| Settings | key, value (householdName) |

"Private" expenses are hidden from the partner **in the app only**. They are still rows in the
shared sheet.

Changes from the other phone show up within about 20 seconds, and immediately when you open the app.
In the background the app only asks Google "has the sheet changed?" (a few bytes) and reads the
sheet only when the answer is yes.

## Local development

```sh
bun install          # or npm install
cp .env.example .env.local   # paste your Client ID
bun run dev          # http://localhost:5173
bun run test
```
