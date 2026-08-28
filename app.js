/* ============================================================================
 * Foldrly — app logic (100% client-side, no backend)
 * ----------------------------------------------------------------------------
 * Flow:  API key → time range → connect Gmail (GIS) → scan + X-ray →
 *        Gemini designs labels → review/checkboxes/custom → apply + undo.
 *
 * Nothing is persisted. The Gemini key lives in `state.apiKey` (a variable),
 * the Gmail token lives in `state.token`. Close the tab and both are gone.
 * ==========================================================================*/

const CFG = window.FOLDRLY_CONFIG;

const state = {
  apiKey: "",          // Gemini key — memory only
  token: null,         // Gmail OAuth access token — memory only
  email: "",
  rangeDays: 30,
  customFrom: null,
  customTo: null,
  emails: [],          // [{id, from, fromName, subject, snippet, date}]
  labels: [],          // proposed + custom labels
  applied: [],         // [{messageId, labelId}] for undo
  requestCount: 0,
  schedTimer: null,
  demo: false,        // test mode: sample inbox, no login / no key
};

/* Sample inbox for zero-setup testing (no Google, no Gemini). 40 emails
 * across 8 categories, interleaved so senders/categories spread naturally
 * across the 8-week volume chart instead of clustering by date. */
const DEMO_EMAILS = [
  ["Chase Bank", "chase.com", "Your March statement is ready to view"],
  ["Amazon", "amazon.com", "Your order has shipped — arriving Tuesday"],
  ["Delta Air Lines", "delta.com", "Check in now for your flight to SFO"],
  ["Medium Daily Digest", "medium.com", "7 stories picked for you today"],
  ["GitHub", "github.com", "[repo] 3 new pull requests need review"],
  ["Google", "accounts.google.com", "Security alert: new sign-in on Windows"],
  ["Uber", "uber.com", "Your Friday night trip receipt — $18.40"],
  ["Eventbrite", "eventbrite.com", "Your ticket for DevFest DC is confirmed"],

  ["Chase Bank", "chase.com", "Payment due reminder — autopay scheduled"],
  ["Amazon", "amazon.com", "Deal of the day: 30% off headphones"],
  ["Airbnb", "airbnb.com", "Your reservation in Austin is confirmed"],
  ["The Hustle", "thehustle.co", "The AI startup eating its own market"],
  ["Slack", "slack.com", "You have 12 unread messages in #general"],
  ["Apple", "apple.com", "Your Apple ID was used to sign in on a new device"],
  ["DoorDash", "doordash.com", "Your order from Sweetgreen has been delivered"],
  ["Peloton", "onepeloton.com", "Your weekly ride summary"],

  ["Bank of America", "bankofamerica.com", "Your $84.20 payment posted"],
  ["Etsy", "etsy.com", "Your order from LinenCo is on its way"],
  ["United Airlines", "united.com", "Your itinerary for next week's trip"],
  ["Morning Brew", "morningbrew.com", "Markets rally as tech earnings beat expectations"],
  ["Notion", "notion.so", "Weekly digest: 4 pages updated"],
  ["LinkedIn", "linkedin.com", "New login from a device we don't recognize"],
  ["Lyft", "lyft.com", "Thanks for riding with us — receipt attached"],
  ["Spotify", "spotify.com", "Your monthly Premium receipt"],

  ["Capital One", "capitalone.com", "Your April statement is now available"],
  ["Target", "target.com", "Your Target order is ready for pickup"],
  ["Marriott Bonvoy", "marriott.com", "Your hotel stay is confirmed for Friday"],
  ["Substack", "substack.com", "New post from a writer you follow"],
  ["Zoom", "zoom.us", "Your meeting recording is ready"],
  ["Dropbox", "dropbox.com", "New device linked to your account"],
  ["Starbucks", "starbucks.com", "Your mobile order receipt"],
  ["Duolingo", "duolingo.com", "You're on a 12-day streak!"],

  ["Wells Fargo", "wellsfargo.com", "Low balance alert on checking account"],
  ["Best Buy", "bestbuy.com", "Price drop alert: items in your cart are on sale"],
  ["Hertz", "hertz.com", "Your rental car reservation is confirmed"],
  ["TLDR Newsletter", "tldr.tech", "Today's top 5 stories in tech"],
  ["Linear", "linear.app", "2 issues assigned to you this week"],
  ["Chase Bank", "chase.com", "Suspicious activity detected on your card"],
  ["Instacart", "instacart.com", "Your grocery delivery is complete — receipt inside"],
  ["Meetup", "meetup.com", "New RSVP for Saturday's meetup"],
];
const DEMO_LABELS = [
  { name: "💰 Finance", description: "Bank statements, payments and billing", match: /bank|statement|payment|posted|autopay|chase|america|capital one|wells fargo|balance/i, confidence: 95 },
  { name: "📦 Shopping", description: "Orders, shipping, deals and receipts", match: /order|shipped|deal|etsy|amazon|arriving|target|best buy|price drop|pickup/i, confidence: 91 },
  { name: "✈️ Travel", description: "Flights, stays and trip logistics", match: /flight|check in|reservation|delta|airbnb|austin|sfo|united|marriott|hotel|rental|hertz|itinerary/i, confidence: 93 },
  { name: "📰 Newsletters", description: "Digests and reading", match: /digest|stories|hustle|medium|weekly|morning brew|markets|substack|tldr|newsletter/i, confidence: 83 },
  { name: "💼 Work", description: "Code, team chat and productivity", match: /pull request|github|slack|notion|unread|repo|zoom|recording|linear|issues/i, confidence: 79 },
  { name: "🔒 Security & Alerts", description: "Sign-ins and account notices", match: /security|sign-in|alert|apple id|new device|suspicious|login|dropbox/i, confidence: 89 },
  { name: "🧾 Receipts", description: "Trip and purchase receipts", match: /receipt|trip|\$|delivered|delivery|mobile order/i, confidence: 81 },
  { name: "🎟️ Events & Subscriptions", description: "Tickets, memberships and streaks", match: /eventbrite|ticket|peloton|spotify|duolingo|streak|meetup|rsvp|premium/i, confidence: 85 },
];

/* ---- tiny helpers -------------------------------------------------------- */
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => (s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const plural = (n, word = "email") => `${n} ${word}${n === 1 ? "" : "s"}`;

function trackRequest() {
  state.requestCount++;
  const el = $("#reqCounter");
  if (el) el.textContent = `So far this session, ${state.requestCount} request(s) have gone out — all to the endpoints above.`;
}
async function api(url, opts = {}) {
  trackRequest();
  const r = await fetch(url, opts);
  if (!r.ok) {
    let msg = `${r.status} ${r.statusText}`;
    try { const j = await r.json(); msg = j.error?.message || j.error || msg; } catch {}
    throw new Error(msg);
  }
  return r.status === 204 ? {} : r.json();
}

/* ---- wizard navigation --------------------------------------------------- */
const ORDER = ["key", "range", "connect", "scan", "review", "apply"];
function goto(step) {
  $$(".panel").forEach((p) => p.classList.toggle("active", p.dataset.panel === step));
  const idx = ORDER.indexOf(step);
  $$(".steps li").forEach((li) => {
    const i = ORDER.indexOf(li.dataset.step);
    li.classList.toggle("active", li.dataset.step === step);
    li.classList.toggle("done", i > -1 && i < idx);
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
}
document.addEventListener("click", (e) => {
  const g = e.target.closest("[data-goto]");
  if (g) goto(g.dataset.goto);
});

/* ========================================================================== *
 * STEP 1 — API KEY
 * ========================================================================== */
const keyInput = $("#apiKey");
keyInput.addEventListener("input", () => {
  $("#keyNext").disabled = keyInput.value.trim().length < 10;
});
$("#toggleKey").addEventListener("click", () => {
  const t = keyInput.type === "password";
  keyInput.type = t ? "text" : "password";
  $("#toggleKey").textContent = t ? "hide" : "show";
});
$("#demoBtn").addEventListener("click", () => {
  state.demo = true;
  state.email = "you@example.com (sample inbox)";
  $("#acctEmail").textContent = state.email;
  $("#acctChip").hidden = false;
  state.emails = DEMO_EMAILS.map((r, i) => ({
    id: "demo" + i, from: r[0], fromName: r[0], fromDomain: r[1],
    subject: r[2], snippet: "", date: Date.now() - i * 1.4 * 864e5,
  }));
  // jump straight to the X-ray with the sample data
  $$(".steps li").forEach((li) => li.classList.remove("active"));
  goto("scan");
  $("#scanProgress").style.display = "none";
  renderXray();
  $("#genStatus").textContent = "Sample mode — Generate uses built-in demo labels (no key needed).";
});

$("#keyNext").addEventListener("click", async () => {
  state.apiKey = keyInput.value.trim();
  const st = $("#keyStatus");
  st.textContent = "Checking key…"; st.className = "status";
  try {
    // Lightweight validation: a 1-token generate call.
    await geminiGenerate("Reply with the single word: ok", 8);
    st.textContent = "Key works ✓"; st.className = "status ok";
    setTimeout(() => goto("range"), 350);
  } catch (err) {
    st.textContent = "That key didn't work: " + err.message; st.className = "status err";
  }
});

/* ========================================================================== *
 * STEP 2 — TIME RANGE
 * ========================================================================== */
$("#rangeGrid").addEventListener("click", (e) => {
  const b = e.target.closest(".range"); if (!b) return;
  $$(".range").forEach((x) => x.classList.remove("active"));
  b.classList.add("active");
  const d = b.dataset.days;
  $("#customRange").hidden = d !== "custom";
  state.rangeDays = d;
});
$("#rangeNext").addEventListener("click", () => {
  if (state.rangeDays === "custom") {
    state.customFrom = $("#dateFrom").value;
    state.customTo = $("#dateTo").value;
    if (!state.customFrom) { alert("Pick a start date."); return; }
  }
  goto("connect");
});
function gmailQuery() {
  if (state.rangeDays === "custom") {
    let q = `after:${state.customFrom.replace(/-/g, "/")}`;
    if (state.customTo) q += ` before:${state.customTo.replace(/-/g, "/")}`;
    return q;
  }
  return `newer_than:${state.rangeDays}d`;
}

/* ========================================================================== *
 * STEP 3 — CONNECT GMAIL  (Google Identity Services, browser-only)
 * ========================================================================== */
let tokenClient = null;
function initTokenClient() {
  if (tokenClient || !window.google?.accounts?.oauth2) return;
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: CFG.GOOGLE_CLIENT_ID,
    scope: CFG.GMAIL_SCOPE,
    callback: async (resp) => {
      if (resp.error) { setConnErr(resp.error); return; }
      state.token = resp.access_token;
      trackRequest();
      try {
        const prof = await api("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
          headers: { Authorization: "Bearer " + state.token },
        });
        state.email = prof.emailAddress;
        $("#acctEmail").textContent = state.email;
        $("#acctChip").hidden = false;
        goto("scan");
        scanInbox();
      } catch (err) { setConnErr(err.message); }
    },
  });
}
function setConnErr(m) {
  const st = $("#connectStatus");
  st.className = "status err";
  st.textContent = "Couldn't connect: " + m + (String(m).includes("client") ? " — check GOOGLE_CLIENT_ID in config.js and your Authorized JavaScript origins." : "");
}
$("#connectBtn").addEventListener("click", () => {
  if (CFG.GOOGLE_CLIENT_ID.startsWith("PASTE_")) {
    setConnErr("no Client ID set. Open config.js and paste your Google OAuth Client ID (see SETUP.md).");
    return;
  }
  initTokenClient();
  if (!tokenClient) { setConnErr("Google sign-in library still loading — try again in a second."); return; }
  $("#connectStatus").textContent = "Opening Google sign-in…";
  tokenClient.requestAccessToken({ prompt: "consent" });
});
$("#signOutBtn").addEventListener("click", () => {
  if (state.token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(state.token, () => {});
  state.token = null; state.email = ""; $("#acctChip").hidden = true;
  if (state.schedTimer) { clearInterval(state.schedTimer); state.schedTimer = null; }
  goto("connect");
});

/* ========================================================================== *
 * STEP 4 — SCAN INBOX + X-RAY
 * ========================================================================== */
const AUTH = () => ({ Authorization: "Bearer " + state.token });

async function scanInbox() {
  $("#xray").hidden = true;
  $("#scanProgress").style.display = "flex";
  $("#scanLabel").textContent = "Finding your emails…";
  $("#scanBar").style.width = "5%";

  // 1) list message ids in range
  let ids = [], pageToken = "";
  const q = encodeURIComponent(gmailQuery());
  do {
    const url = `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${q}&maxResults=500${pageToken ? "&pageToken=" + pageToken : ""}`;
    const j = await api(url, { headers: AUTH() });
    (j.messages || []).forEach((m) => ids.push(m.id));
    pageToken = j.nextPageToken || "";
    $("#scanCount").textContent = `${ids.length} emails found…`;
  } while (pageToken && ids.length < CFG.MAX_MESSAGES_TO_SCAN);
  ids = ids.slice(0, CFG.MAX_MESSAGES_TO_SCAN);

  if (!ids.length) {
    $("#scanLabel").textContent = "No emails in that time range. Go back and widen the window.";
    return;
  }

  // 2) fetch metadata with a concurrency pool
  $("#scanLabel").textContent = "Reading subjects & senders…";
  state.emails = [];
  let done = 0, failed = 0;
  await pool(ids, 18, async (id) => {
    const url = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`;
    try {
      const m = await api(url, { headers: AUTH() });
      const h = {};
      (m.payload?.headers || []).forEach((x) => (h[x.name.toLowerCase()] = x.value));
      const from = h.from || "";
      state.emails.push({
        id,
        from,
        fromName: parseName(from),
        fromDomain: parseDomain(from),
        subject: h.subject || "(no subject)",
        snippet: (m.snippet || "").slice(0, 120),
        date: +(m.internalDate || 0),
      });
    } catch { failed++; }
    done++;
    const pct = 10 + Math.round((done / ids.length) * 88);
    $("#scanBar").style.width = pct + "%";
    $("#scanCount").textContent = `${done} / ${ids.length} read` + (failed ? ` (${failed} failed to load)` : "");
  });

  $("#scanProgress").style.display = "none";
  renderXray();
}

// concurrency pool
async function pool(items, size, fn) {
  const q = [...items]; const workers = [];
  for (let i = 0; i < size; i++) {
    workers.push((async () => { while (q.length) await fn(q.shift()); })());
  }
  await Promise.all(workers);
}
function parseName(from) {
  const m = from.match(/^\s*"?([^"<]+?)"?\s*</);
  if (m) return m[1].trim();
  return (from.split("@")[0] || from).replace(/[<>]/g, "").trim();
}
function parseDomain(from) {
  const m = from.match(/@([^>\s]+)/);
  return m ? m[1].toLowerCase() : "";
}

function renderXray() {
  const em = state.emails;
  $("#xray").hidden = false;

  // stats
  const senders = new Set(em.map((e) => e.fromDomain)).size;
  // Ignore emails with a missing/zero internalDate (failed metadata) so one
  // bad record can't drag "oldest email age" back to the 1970 epoch.
  const dated = em.map((e) => e.date).filter((d) => d > 0);
  const span = dated.length ? Math.round((Date.now() - Math.min(...dated)) / 864e5) : 0;
  $("#xrayStats").innerHTML = [
    ["📬", em.length, "emails scanned"],
    ["👤", senders, "unique senders"],
    ["📆", span + "d", "oldest email age"],
    ["⚡", Math.round(em.length / Math.max(1, span / 7)), "emails / week"],
  ].map(([i, b, s]) => `<div class="stat"><b>${i} ${b}</b><small>${s}</small></div>`).join("");

  // top senders
  const counts = {};
  em.forEach((e) => (counts[e.fromName || e.fromDomain] = (counts[e.fromName || e.fromDomain] || 0) + 1));
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const max = top[0]?.[1] || 1;
  $("#topSenders").innerHTML = top.map(([n, c]) =>
    `<div class="hbar"><div class="nm">${esc(n)}</div><div>${c}</div><div class="track"><i style="width:${(c / max) * 100}%"></i></div></div>`
  ).join("");

  // volume by week (last 8 buckets)
  const now = Date.now(), weeks = 8, buckets = new Array(weeks).fill(0);
  em.forEach((e) => {
    const w = Math.floor((now - e.date) / (7 * 864e5));
    if (w >= 0 && w < weeks) buckets[weeks - 1 - w]++;
  });
  const vmax = Math.max(...buckets, 1);
  $("#volumeChart").innerHTML = buckets.map((v, i) =>
    `<div class="vbar" style="height:${(v / vmax) * 100}%" title="${v} emails"><span>${i === weeks - 1 ? "now" : "-" + (weeks - 1 - i) + "w"}</span></div>`
  ).join("");
}

/* ========================================================================== *
 * STEP 5 — GEMINI LABEL GENERATION
 * ========================================================================== */
async function geminiGenerate(prompt, maxTokens = 2048, json = false) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${CFG.GEMINI_MODEL}:generateContent?key=${encodeURIComponent(state.apiKey)}`;
  const body = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.35, maxOutputTokens: maxTokens, ...(json ? { responseMimeType: "application/json" } : {}) },
  };
  const j = await api(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return j.candidates?.[0]?.content?.parts?.[0]?.text || "";
}

$("#generateBtn").addEventListener("click", async () => {
  const st = $("#genStatus");
  st.className = "status"; st.textContent = "Gemini is studying your inbox…";
  $("#generateBtn").disabled = true;
  try {
    // Demo mode: build labels locally from the sample inbox, no network.
    if (state.demo) {
      state.labels = DEMO_LABELS.map((l, i) => {
        const indices = state.emails.map((e, idx) => (l.match.test(e.subject) || l.match.test(e.fromName)) ? idx : -1).filter((x) => x >= 0);
        return { id: "gen" + i, name: l.name, description: l.description, indices, confidence: l.confidence, color: COLORS[i % COLORS.length], checked: indices.length > 0, custom: false };
      }).filter((l) => l.indices.length);
      renderLabels(); goto("review");
      $("#generateBtn").disabled = false; return;
    }
    const lines = state.emails.map((e, i) => `${i}\t${e.fromName} <${e.fromDomain}>\t${e.subject}`).join("\n");
    const prompt = `You are an expert email organizer. Below are ${state.emails.length} emails as "index<TAB>sender<TAB>subject".
Design 5–9 clear, non-overlapping Gmail labels that would best segregate this person's inbox. Prefer meaningful categories (e.g. Finance, Travel, Work Projects, Newsletters, Shopping, Personal, Security/Alerts) that fit THIS inbox — not generic filler.
For each label return: a short name (with one leading emoji), a one-line description, and the list of email indices that belong to it, and a confidence 0-100 for the grouping.
Every email should ideally land in exactly one label, but an email may be left out if nothing fits.
Return ONLY JSON of shape:
{"labels":[{"name":"💰 Finance","description":"...","indices":[1,4,9],"confidence":88}]}

EMAILS:
${lines}`;
    const raw = await geminiGenerate(prompt, 4096, true);
    const parsed = JSON.parse(raw);
    state.labels = (parsed.labels || []).map((l, i) => ({
      id: "gen" + i,
      name: l.name || "Label",
      description: l.description || "",
      indices: (l.indices || []).filter((x) => x >= 0 && x < state.emails.length),
      confidence: Math.max(0, Math.min(100, l.confidence ?? 75)),
      color: COLORS[i % COLORS.length],
      checked: true,
      custom: false,
    }));
    if (!state.labels.length) throw new Error("Gemini returned no labels — try a wider time range.");
    renderLabels();
    goto("review");
  } catch (err) {
    st.className = "status err"; st.textContent = "Generation failed: " + err.message;
  } finally {
    $("#generateBtn").disabled = false;
  }
});

// Gmail-allowed label color pairs {backgroundColor, textColor}
const COLORS = [
  { backgroundColor: "#e4d7f5", textColor: "#41236d" },
  { backgroundColor: "#b9e4d0", textColor: "#0b4f30" },
  { backgroundColor: "#fce8b3", textColor: "#7a4706" },
  { backgroundColor: "#c9daf8", textColor: "#1c4587" },
  { backgroundColor: "#fbc8d9", textColor: "#711a36" },
  { backgroundColor: "#ffe6c7", textColor: "#7a2e0b" },
  { backgroundColor: "#b6cff5", textColor: "#0d3472" },
  { backgroundColor: "#c6f3de", textColor: "#04502e" },
  { backgroundColor: "#e3d7ff", textColor: "#3d188e" },
];

/* ========================================================================== *
 * STEP 5b — REVIEW UI
 * ========================================================================== */
function renderLabels() {
  const minConf = +$("#confSlider").value;
  $("#labelList").innerHTML = state.labels.map((l) => {
    const emails = l.indices.map((i) => state.emails[i]).filter(Boolean);
    const dim = l.confidence < minConf ? "opacity:.4" : "";
    const sw = l.color;
    return `<div class="label-card ${l.checked ? "on" : ""}" data-id="${l.id}" style="${dim}">
      <div class="label-head">
        <input type="checkbox" ${l.checked ? "checked" : ""} data-act="check" />
        <span class="chip" style="background:${sw.backgroundColor};color:${sw.textColor}">
          <button class="swatch" data-act="color" style="background:${sw.backgroundColor}"></button>
        </span>
        <input class="label-name-edit" value="${esc(l.name)}" data-act="name" />
      </div>
      <div class="label-desc">${esc(l.description)}</div>
      <div class="label-meta">
        <span>${plural(emails.length)} ${l.custom ? "· custom" : ""}</span>
        <span class="conf-pill">${l.confidence}% match</span>
      </div>
      ${emails.length ? `<span class="samples-toggle" data-act="toggle">▸ preview ${plural(emails.length)}</span>
      <div class="samples">${emails.slice(0, 6).map((e) => `<div class="sample"><b>${esc(e.fromName)}</b> — ${esc(e.subject)}</div>`).join("")}</div>` : ""}
    </div>`;
  }).join("");
}
$("#labelList").addEventListener("click", (e) => {
  const card = e.target.closest(".label-card"); if (!card) return;
  const lbl = state.labels.find((l) => l.id === card.dataset.id);
  const act = e.target.dataset.act;
  if (act === "check") { lbl.checked = e.target.checked; card.classList.toggle("on", lbl.checked); }
  else if (act === "toggle") { card.classList.toggle("open"); e.target.textContent = (card.classList.contains("open") ? "▾ hide" : "▸ preview " + plural(lbl.indices.length)); }
  else if (act === "color") { cycleColor(lbl); renderLabels(); }
});
$("#labelList").addEventListener("input", (e) => {
  if (e.target.dataset.act === "name") {
    const card = e.target.closest(".label-card");
    state.labels.find((l) => l.id === card.dataset.id).name = e.target.value;
  }
});
function cycleColor(lbl) {
  const i = COLORS.findIndex((c) => c.backgroundColor === lbl.color.backgroundColor);
  lbl.color = COLORS[(i + 1) % COLORS.length];
}
$("#checkAll").addEventListener("click", () => { state.labels.forEach((l) => (l.checked = true)); renderLabels(); });
$("#checkNone").addEventListener("click", () => { state.labels.forEach((l) => (l.checked = false)); renderLabels(); });
$("#confSlider").addEventListener("input", () => {
  $("#confOut").textContent = $("#confSlider").value + "%";
  state.labels.forEach((l) => { if (!l.custom) l.checked = l.confidence >= +$("#confSlider").value; });
  renderLabels();
});
$("#addCustomBtn").addEventListener("click", () => {
  const name = $("#customName").value.trim();
  const rule = $("#customRule").value.trim();
  if (!name) { alert("Give the label a name."); return; }
  state.labels.push({
    id: "cust" + Date.now(), name, description: rule || "Custom label",
    indices: [], confidence: 100, color: COLORS[state.labels.length % COLORS.length],
    checked: true, custom: true, rule,
  });
  $("#customName").value = ""; $("#customRule").value = "";
  renderLabels();
});

/* ========================================================================== *
 * STEP 6 — APPLY (+ dry run, undo)
 * ========================================================================== */
$("#reviewNext").addEventListener("click", async () => {
  goto("apply");
  // Resolve custom-label rules against scanned emails via Gemini — re-run
  // whenever the rule text has changed since the last resolution, not just once.
  const customs = state.labels.filter((l) => l.checked && l.custom && l.rule && l._resolvedRule !== l.rule);
  if (customs.length && state.demo) {
    // demo: naive keyword match against subject/sender
    customs.forEach((c) => {
      const words = c.rule.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
      c.indices = state.emails.map((e, i) => words.some((w) => (e.subject + " " + e.fromName).toLowerCase().includes(w)) ? i : -1).filter((x) => x >= 0);
      c._resolvedRule = c.rule;
    });
  } else if (customs.length) {
    $("#applySummary").innerHTML = `<div class="row"><span>Matching your custom rules with Gemini…</span></div>`;
    try {
      const lines = state.emails.map((e, i) => `${i}\t${e.fromName}\t${e.subject}`).join("\n");
      const rules = customs.map((c, i) => `RULE ${i} (${c.name}): ${c.rule}`).join("\n");
      const prompt = `Emails as "index<TAB>sender<TAB>subject":\n${lines}\n\nFor each rule below, list the indices of matching emails.\n${rules}\n\nReturn ONLY JSON: {"matches":[{"rule":0,"indices":[..]}]}`;
      const raw = await geminiGenerate(prompt, 4096, true);
      const parsed = JSON.parse(raw);
      (parsed.matches || []).forEach((m) => {
        const c = customs[m.rule];
        if (c) { c.indices = (m.indices || []).filter((x) => x >= 0 && x < state.emails.length); c._resolvedRule = c.rule; }
      });
    } catch (err) { console.warn("custom match failed", err); }
  }
  renderApplySummary();
});
function chosen() { return state.labels.filter((l) => l.checked && l.indices.length); }
function renderApplySummary() {
  const c = chosen();
  const total = new Set(c.flatMap((l) => l.indices)).size;
  $("#applySummary").innerHTML =
    `<div class="row"><b>${c.length} labels</b><span>${plural(total)} will be labeled</span></div>` +
    c.map((l) => `<div class="row"><span class="chip" style="background:${l.color.backgroundColor};color:${l.color.textColor}">${esc(l.name)}</span><span>${plural(l.indices.length)}</span></div>`).join("");
}

$("#applyBtn").addEventListener("click", async () => {
  const c = chosen();
  if (!c.length) { alert("Check at least one label with emails."); return; }
  const dry = $("#dryRun").checked || state.demo;   // demo can't write to a real inbox
  const prog = $("#applyProgress"); prog.hidden = false;
  $("#applyResult").hidden = true;
  state.applied = [];
  let step = 0;
  const totalOps = c.length + c.reduce((s, l) => s + l.indices.length, 0);

  try {
    for (const lbl of c) {
      // 1) create (or reuse) the Gmail label
      let labelId = lbl.gmailId;
      if (!dry && !labelId) {
        $("#applyLabel").textContent = `Creating label ${lbl.name}…`;
        labelId = await createLabel(lbl);
        lbl.gmailId = labelId;
      }
      step++; setApplyBar(step, totalOps);

      // 2) apply to each message
      const ids = lbl.indices.map((i) => state.emails[i]?.id).filter(Boolean);
      if (dry) { step += ids.length; setApplyBar(step, totalOps); continue; }
      await pool(ids, 12, async (mid) => {
        await api(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${mid}/modify`, {
          method: "POST", headers: { ...AUTH(), "Content-Type": "application/json" },
          body: JSON.stringify({ addLabelIds: [labelId] }),
        });
        state.applied.push({ messageId: mid, labelId });
        step++; setApplyBar(step, totalOps);
      });
    }
    prog.hidden = true;
    showResult(c, dry);
  } catch (err) {
    prog.hidden = true;
    const r = $("#applyResult"); r.hidden = false; r.className = "result err";
    r.innerHTML = `<h3 style="color:var(--danger)">Something went wrong</h3><p>${esc(err.message)}</p>`;
  }
});
function setApplyBar(step, total) {
  $("#applyBar").style.width = Math.round((step / total) * 100) + "%";
  $("#applyCount").textContent = `${step} / ${total} operations`;
}
async function createLabel(lbl) {
  const payload = {
    name: lbl.name, labelListVisibility: "labelShow", messageListVisibility: "show",
    color: lbl.color,
  };
  try {
    const j = await api("https://gmail.googleapis.com/gmail/v1/users/me/labels", {
      method: "POST", headers: { ...AUTH(), "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    return j.id;
  } catch (err) {
    // Label may already exist, or color rejected → look it up / retry without color.
    if (/already exists|Label name exists/i.test(err.message)) {
      const j = await api("https://gmail.googleapis.com/gmail/v1/users/me/labels", { headers: AUTH() });
      const found = (j.labels || []).find((x) => x.name === lbl.name);
      if (found) return found.id;
    }
    delete payload.color;
    const j = await api("https://gmail.googleapis.com/gmail/v1/users/me/labels", {
      method: "POST", headers: { ...AUTH(), "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    return j.id;
  }
}
function showResult(c, dry) {
  const r = $("#applyResult"); r.hidden = false; r.className = "result";
  const total = state.applied.length;
  const head = state.demo ? "Sample run complete 🧪" : dry ? "Dry run complete — nothing changed" : "Done! Your inbox is labeled 🎉";
  const sub = state.demo ? "This is exactly what would be applied to a real inbox. Connect your Gmail (step 1 → Continue) to do it for real."
    : dry ? "This is what would happen:" : `${total} labels applied across ${c.length} categories. Open Gmail to see them in the sidebar.`;
  r.innerHTML = `<h3>${head}</h3><p>${sub}</p>
    <ul>${c.map((l) => `<li>${esc(l.name)} → ${plural(l.indices.length)}</li>`).join("")}</ul>`;
  $("#undoBtn").hidden = dry || !total;
}
$("#undoBtn").addEventListener("click", async () => {
  const btn = $("#undoBtn"); btn.disabled = true; btn.textContent = "Undoing…";
  try {
    // group by label for fewer calls
    await pool(state.applied, 12, async (a) => {
      await api(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${a.messageId}/modify`, {
        method: "POST", headers: { ...AUTH(), "Content-Type": "application/json" },
        body: JSON.stringify({ removeLabelIds: [a.labelId] }),
      });
    });
    state.applied = [];
    $("#applyResult").innerHTML = `<h3>Reverted</h3><p>All labels from the last run were removed from those emails.</p>`;
    btn.hidden = true;
  } catch (err) { alert("Undo error: " + err.message); }
  finally { btn.disabled = false; btn.textContent = "↶ Undo last apply"; }
});

/* ---- scheduler (in-tab) -------------------------------------------------- */
$("#schedOn").addEventListener("change", updateSchedule);
$("#schedEvery").addEventListener("change", updateSchedule);
$("#schedTime").addEventListener("change", updateSchedule);
function updateSchedule() {
  if (state.schedTimer) { clearInterval(state.schedTimer); state.schedTimer = null; }
  const st = $("#schedStatus");
  if (!$("#schedOn").checked) { st.textContent = ""; return; }
  const every = $("#schedEvery").value;
  const ms = every === "hourly" ? 36e5 : every === "6" ? 6 * 36e5 : every === "12" ? 12 * 36e5 : 24 * 36e5;
  st.className = "status ok";
  st.textContent = `On — re-labeling ${every === "daily" ? "daily at " + $("#schedTime").value : "every " + every + "h"} while this tab is open.`;
  state.schedTimer = setInterval(async () => {
    if (!state.token) return;
    await scanInbox();
    // reuse existing chosen labels against fresh scan
    const c = chosen();
    for (const lbl of c) {
      const ids = lbl.indices.map((i) => state.emails[i]?.id).filter(Boolean);
      const labelId = lbl.gmailId || (lbl.gmailId = await createLabel(lbl));
      await pool(ids, 10, async (mid) => api(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${mid}/modify`, {
        method: "POST", headers: { ...AUTH(), "Content-Type": "application/json" }, body: JSON.stringify({ addLabelIds: [labelId] }),
      }));
    }
    st.textContent = `Last auto-run: ${new Date().toLocaleTimeString()} — ${c.length} labels refreshed.`;
  }, ms);
}

/* ---- privacy modal ------------------------------------------------------- */
$("#privacyInfoBtn").addEventListener("click", () => { $("#privacyModal").hidden = false; });
$("#closePrivacy").addEventListener("click", () => ($("#privacyModal").hidden = true));
$("#privacyModal").addEventListener("click", (e) => { if (e.target.id === "privacyModal") e.target.hidden = true; });

/* ---- boot ---------------------------------------------------------------- */
goto("key");

// Zero-click demo for judges: open the app with ?demo=1 (or #demo) and it
// jumps straight into the sample-inbox flow — no key, no login, no clicks.
if (/[?&#]demo(=1)?\b/.test(location.search + location.hash)) {
  $("#demoBtn").click();
}
