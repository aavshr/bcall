# bcall

Semantic search across your browsing history, powered by [Mixedbread](https://mixedbread.com).

bcall indexes pages as you browse and lets you search them semantically from the extension popup. No keyword matching — search by meaning.

## How it works

1. You visit a page
2. bcall checks it against privacy filters (see below)
3. If the page passes, bcall extracts the title, meta tags, and page content
4. The page is uploaded to your Mixedbread document store and embedded
5. You can search all indexed pages semantically from the popup

## Setup

1. Get a [Mixedbread API key](https://mixedbread.com)
2. Install the extension (load unpacked in `chrome://extensions`)
3. Enter your API key in the setup page
4. Optionally add quick search topics (these become shortcut buttons in the popup)
5. Browse normally — pages are indexed automatically

## Privacy & URL Filtering

bcall is designed to keep sensitive browsing data local. Every page goes through a multi-layer filtering pipeline before anything is sent to Mixedbread.

### 1. Scheme filtering

Only `http://` and `https://` pages are indexed. Chrome internal pages (`chrome://`, `chrome-extension://`, `file://`, etc.) are never sent.

### 2. Private/internal network blocking

Pages on local or private networks are never indexed:

- `localhost`, `127.0.0.1`, `0.0.0.0`
- `.local` and `.internal` domains
- RFC 1918 private ranges: `10.x.x.x`, `172.16-31.x.x`, `192.168.x.x`

### 3. Sensitive path blocking

Pages with these URL path patterns are never indexed:

`/login`, `/signin`, `/sign-in`, `/signup`, `/sign-up`, `/register`, `/auth`, `/oauth`, `/sso`, `/saml`, `/callback`, `/logout`, `/password`, `/reset-password`, `/forgot-password`, `/verify`, `/confirm`, `/2fa`, `/mfa`, `/account/security`, `/checkout`, `/payment`, `/billing`, `/settings/security`

### 4. Sensitive title blocking

Pages whose titles match these patterns are never indexed:

"sign in", "log in", "sign up", "register", "authenticate", "two factor", "2fa", "verify your", "reset password", "forgot password", "enter your password"

### 5. Hostname blocklist

Sites on the blocklist (including all subdomains) are never indexed. Default blocked sites:

- **Search/Email:** google.com, mail.google.com, outlook.live.com, outlook.office.com
- **Messaging:** slack.com, discord.com, messenger.com, web.whatsapp.com
- **Banking:** chase.com, bankofamerica.com, wellsfargo.com, citi.com, capitalone.com, usbank.com
- **Payments:** paypal.com, venmo.com
- **Finance:** mint.com
- **Password managers:** 1password.com, bitwarden.com, lastpass.com

You can add your own blocked sites in Settings. Subdomain matching is automatic — blocking `example.com` also blocks `sub.example.com`.

### 6. URL sanitization

Before any URL is sent to Mixedbread, query parameters and hash fragments are stripped. A URL like `https://example.com/page?token=secret&ref=campaign#section` becomes `https://example.com/page`.

### Pause

You can pause indexing at any time from the popup. Search still works while paused — only new page indexing stops.

## What gets sent to Mixedbread

For each indexed page, bcall sends:

- Page title
- Sanitized URL (no query params or hash)
- Meta description and keywords (if present)
- Page body text excerpt (first ~3000 characters of main content)
- Visit timestamp and count
