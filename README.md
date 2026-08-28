# 🧪 InboxAlchemy — AI Gmail Labeler

**Turn inbox chaos into clean, AI-designed labels — 100% in your browser, storing nothing.**

InboxAlchemy connects to your Gmail, reads your recent emails, and uses **Google Gemini** to
design a set of smart labels that actually fit *your* inbox. You review them with checkboxes,
tweak names and colors, add your own, and apply them to your real emails in one click — with a
one-click **Undo**. There is no backend: your Gemini API key and Gmail token live only in the
browser tab and vanish when you close it.

> Built for the **DevFest DC 2026 Build-a-thon** (Fuse at Mason Square, Arlington VA).

**Team:** Ctrl+Alt+Trio
**Members:** Syama Latha Seera, Puja Ankitha Ivaturi, Kavya Tolety
**Team lead email:** syamalathaseera@gmail.com

---

## What it does (the two–three things a judge should see)

1. **Inbox X-ray** — instantly visualizes your inbox: total emails, unique senders, top senders,
   and volume-by-week, before touching anything.
2. **AI label design** — Gemini reads your subjects + senders and proposes 5–9 non-overlapping
   labels, each with a confidence score and a preview of the emails it matched.
3. **Review & apply** — pick labels with checkboxes, edit names/colors, add your own with a
   *natural-language rule* ("anything about invoices or receipts"), then apply to real Gmail —
   with **dry-run** and **undo**.

### Creative extras
- **Zero-storage privacy badge** + a live "what's sent?" ledger that counts every outbound request.
- **Confidence slider** to auto-select only high-confidence labels.
- **Natural-language custom labels** matched by Gemini at apply time.
- **In-tab auto-relabel scheduler** (pick a time / interval).

---

## Architecture (why it's clean and safe)

- **No server, no database, no secrets.** Pure static site: `index.html` + `styles.css` + `app.js`.
- **Gmail** via [Google Identity Services](https://developers.google.com/identity/oauth2/web/guides/overview)
  token client — browser-only OAuth, no client secret. Scope: `gmail.modify` (read + label; never
  send, delete, or read attachments).
- **Gemini** called directly from the browser with the user's own key (CORS-enabled endpoint).
- **The Gemini key is never stored** — it lives in a JS variable for the tab's lifetime only.
- The Google **OAuth Client ID** in `config.js` is public by design (it is not a secret and safe to commit).

```
Browser tab ──▶ accounts.google.com     (sign-in popup)
            ──▶ gmail.googleapis.com     (read messages, create + apply labels)
            ──▶ generativelanguage.googleapis.com  (Gemini designs labels)
```

That's every network call the app makes. Nothing else.

---

## Run it locally

It's a static site — any static server works:

```bash
# from this folder
python3 -m http.server 5173
# open http://localhost:5173
```

Then follow **[SETUP.md](./SETUP.md)** to create a Google OAuth Client ID (5 minutes) and paste it
into `config.js`. Grab a free Gemini key at <https://aistudio.google.com/apikey>.

## Deploy (Vercel)

See **[SETUP.md](./SETUP.md)** — drag-and-drop or GitHub import, then add your live URL as an
**Authorized JavaScript origin** on the OAuth client. Done.

---

## How to use

1. Paste your **Gemini API key** (validated instantly).
2. Choose a **time range** (past week → 1 year, or custom).
3. **Connect Gmail** (Google popup, your account).
4. Watch the **Inbox X-ray**, then **Generate smart labels**.
5. **Review** — check/uncheck, rename, recolor, add custom labels.
6. **Apply** (try **Dry run** first). Use **Undo** if you change your mind.

## Safety notes
- We only ever **add** labels. We never delete, move, send, or trash email.
- **Undo** removes exactly the labels applied in the last run from those messages.
- Gmail label colors are chosen from Gmail's allowed palette; unknown colors fall back gracefully.
