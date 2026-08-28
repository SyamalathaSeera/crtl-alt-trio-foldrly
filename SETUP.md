# Setup — 10 minutes, once

You need two free things: a **Google OAuth Client ID** (so the app can talk to Gmail) and a
**Gemini API key** (the user pastes this at runtime — you don't configure it).

---

## A) Gemini API key (for the demo / users)

1. Go to <https://aistudio.google.com/apikey>.
2. Click **Create API key** → copy it.
3. That's it. Users paste this into the app's first screen. It is never stored.

*(Grab yours the night before Friday — conference Wi-Fi is not where you want to be verifying accounts.)*

---

## B) Google OAuth Client ID (for Gmail access)

### 1. Create a Google Cloud project
- Go to <https://console.cloud.google.com/> → project dropdown → **New Project** → name it → **Create**.

### 2. Enable the Gmail API
- <https://console.cloud.google.com/apis/library/gmail.googleapis.com> → **Enable**.

### 3. Configure the OAuth consent screen
- **APIs & Services → OAuth consent screen**.
- User type: **External** → **Create**.
- App name (e.g. `InboxAlchemy`), your support email, developer email → **Save and continue**.
- **Scopes:** click **Add or remove scopes**, search for and add
  `https://www.googleapis.com/auth/gmail.modify` → **Update** → **Save and continue**.
- **Test users:** click **Add users** and add **every Google account you'll demo with**
  (your own, teammates'). ⚠️ In "Testing" mode only these accounts can sign in — that's fine for a
  hackathon and needs no Google verification. → **Save**.

### 4. Create the OAuth Client ID
- **APIs & Services → Credentials → Create credentials → OAuth client ID**.
- Application type: **Web application**.
- **Authorized JavaScript origins** — add each origin you'll open the app from (no trailing slash):
  - `http://localhost:5173` (local testing)
  - `https://YOUR-APP.vercel.app` (your deployed URL — add it after step C)
- Leave **Authorized redirect URIs** empty (the token flow doesn't use one).
- **Create** → copy the **Client ID** (ends in `.apps.googleusercontent.com`).

### 5. Paste it into the app
Open `config.js` and set:
```js
GOOGLE_CLIENT_ID: "1234567890-abc123.apps.googleusercontent.com",
```
This ID is public and safe to commit.

---

## C) Deploy to Vercel

**Option 1 — drag & drop (fastest):**
1. <https://vercel.com/new> → scroll to **deploy a static project** / use the CLI, or
2. Install CLI: `npm i -g vercel`, then from this folder run `vercel` and follow prompts.
   It's a static site (no build step), so accept the defaults.

**Option 2 — GitHub import (recommended for the rubric's public-repo requirement):**
1. Push this folder to a **public** GitHub repo.
2. <https://vercel.com/new> → **Import** the repo → **Deploy** (Framework preset: *Other*, no build command).
3. Copy the live URL, e.g. `https://inbox-alchemy.vercel.app`.

**Then finish the OAuth link:**
- Go back to your OAuth client (step B4) → add the Vercel URL to **Authorized JavaScript origins** → **Save**.
- Wait ~1 minute for Google to propagate, then open the live URL in an **incognito window** and test.

---

## Troubleshooting
| Symptom | Fix |
|---|---|
| `redirect_uri_mismatch` / origin error | The exact origin (scheme + host, no path) must be in **Authorized JavaScript origins**. |
| "Access blocked: app not verified" | Expected in Testing mode — click **Continue** (advanced), or make sure your account is added as a **Test user**. |
| `That key didn't work` | Regenerate the Gemini key; make sure the **Generative Language API** is enabled for its project. |
| No emails found | Widen the time range on step 2. |
| Label color error | Handled automatically — the app retries without a custom color. |

---

## Rubric checklist (DevFest DC 2026)
- ✅ **Deployed public URL** a judge can open on their phone → Vercel link.
- ✅ **Public repo** with this README (project name, description, run steps, team).
- ✅ **90-sec video** — record it right after you deploy (see README's demo flow: X-ray → generate → apply → undo).
- ✅ **One-line description** ready: *"InboxAlchemy — AI designs Gmail labels that fit your inbox and applies them, 100% in your browser, storing nothing."*
