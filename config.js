/* ============================================================================
 * InboxAlchemy — configuration
 * ----------------------------------------------------------------------------
 * The ONLY thing you set here is your Google OAuth *Client ID*.
 *
 * A web OAuth Client ID is PUBLIC by design (Google shows it in the URL during
 * sign-in), so it is safe to commit to a public repo. It is NOT a secret and
 * NOT an API key. There is no client secret anywhere in this app — the whole
 * OAuth flow runs in the browser using Google Identity Services.
 *
 * Your Gemini API key is NEVER stored here or anywhere else. The user types it
 * in at runtime and it lives only in memory for the life of the tab.
 *
 * See SETUP.md for the 5-minute Google Cloud walkthrough.
 * ==========================================================================*/

window.INBOX_ALCHEMY_CONFIG = {
  // 1) Paste your OAuth 2.0 Web Client ID here (ends in .apps.googleusercontent.com)
  GOOGLE_CLIENT_ID: "PASTE_YOUR_GOOGLE_OAUTH_CLIENT_ID_HERE.apps.googleusercontent.com",

  // 2) Gmail scope. gmail.modify = read messages + create/apply labels.
  //    We never delete, send, or read attachments.
  GMAIL_SCOPE: "https://www.googleapis.com/auth/gmail.modify",

  // 3) How many messages to pull metadata for when analysing (higher = slower).
  //    500 is a good demo default and stays well under Gmail rate limits.
  MAX_MESSAGES_TO_SCAN: 500,

  // 4) Gemini model used for label generation (browser-callable, CORS-enabled).
  GEMINI_MODEL: "gemini-2.0-flash",
};
