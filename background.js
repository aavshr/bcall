import { MixedbreadClient } from "./lib/mxbai.js";

// --- Helpers ---

// Default hostnames that are always blocked from indexing
const DEFAULT_BLOCKED_HOSTNAMES = [
  "google.com",
  "slack.com",
  "discord.com",
  "messenger.com",
  "web.whatsapp.com",
  "mail.google.com",
  "outlook.live.com",
  "outlook.office.com",
  "chase.com",
  "bankofamerica.com",
  "wellsfargo.com",
  "citi.com",
  "capitalone.com",
  "usbank.com",
  "paypal.com",
  "venmo.com",
  "mint.com",
  "1password.com",
  "bitwarden.com",
  "lastpass.com",
];

async function getConfig() {
  return chrome.storage.local.get([
    "apiKey",
    "historyStoreId",
    "interests",
    "blockedHostnames",
    "paused",
  ]);
}

function getClient(apiKey) {
  return new MixedbreadClient(apiKey);
}

function hashUrl(url) {
  let hash = 0;
  for (let i = 0; i < url.length; i++) {
    hash = ((hash << 5) - hash + url.charCodeAt(i)) | 0;
  }
  return "url_" + Math.abs(hash).toString(36);
}

// --- URL Privacy Filtering ---

// Pages that should never be sent externally
const BLOCKED_PATH_PATTERNS = [
  /\/login/i,
  /\/signin/i,
  /\/sign-in/i,
  /\/signup/i,
  /\/sign-up/i,
  /\/register/i,
  /\/auth/i,
  /\/oauth/i,
  /\/sso/i,
  /\/saml/i,
  /\/callback/i,
  /\/logout/i,
  /\/password/i,
  /\/reset-password/i,
  /\/forgot-password/i,
  /\/verify/i,
  /\/confirm/i,
  /\/2fa/i,
  /\/mfa/i,
  /\/account\/security/i,
  /\/checkout/i,
  /\/payment/i,
  /\/billing/i,
  /\/settings\/security/i,
];


function isUrlBlocked(url) {
  try {
    const parsed = new URL(url);

    // Block non-http(s) schemes
    if (!parsed.protocol.startsWith("http")) return true;

    // Block internal/private addresses
    const hostname = parsed.hostname;
    if (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "0.0.0.0" ||
      hostname.endsWith(".local") ||
      hostname.endsWith(".internal") ||
      /^(10|172\.(1[6-9]|2\d|3[01])|192\.168)\./.test(hostname)
    ) {
      return true;
    }

    // Block sensitive paths
    const path = parsed.pathname;
    for (const pattern of BLOCKED_PATH_PATTERNS) {
      if (pattern.test(path)) return true;
    }

    return false;
  } catch {
    return true; // malformed URL, block it
  }
}

function isHostnameBlocked(url, blockedHostnames) {
  try {
    const hostname = new URL(url).hostname;
    // Merge user-blocked with defaults
    const allBlocked = [...DEFAULT_BLOCKED_HOSTNAMES, ...(blockedHostnames || [])];
    for (const blocked of allBlocked) {
      if (hostname === blocked || hostname.endsWith(`.${blocked}`)) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

const SENSITIVE_TITLE_PATTERNS = [
  /sign\s*in/i,
  /log\s*in/i,
  /sign\s*up/i,
  /register/i,
  /authenticate/i,
  /two.factor/i,
  /2fa/i,
  /verify your/i,
  /reset password/i,
  /forgot password/i,
  /enter your password/i,
];

function isTitleSensitive(title) {
  if (!title) return false;
  for (const pattern of SENSITIVE_TITLE_PATTERNS) {
    if (pattern.test(title)) return true;
  }
  return false;
}

function sanitizeUrl(url) {
  try {
    const parsed = new URL(url);
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return url;
  }
}

// --- Page Content Extraction ---

const MAX_BODY_TEXT_LENGTH = 3000;

async function extractPageInfo(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const getMeta = (name) => {
          const el =
            document.querySelector(`meta[name="${name}"]`) ||
            document.querySelector(`meta[property="${name}"]`);
          return el?.content?.trim() || "";
        };

        const description = getMeta("description") || getMeta("og:description") || getMeta("twitter:description");
        const keywords = getMeta("keywords");
        const ogTitle = getMeta("og:title");

        // Grab body text for richer indexing
        const main = document.querySelector("main, article, [role='main']");
        const el = main || document.body;
        const bodyText = el?.innerText || "";

        return { description, keywords, ogTitle, bodyText };
      },
    });
    return results?.[0]?.result || {};
  } catch (err) {
    console.warn("Could not extract page info:", err.message);
    return {};
  }
}

// --- Indexing (everything that passes privacy filters + blocklist) ---

async function indexPage(client, historyStoreId, item, pageInfo, blockedHostnames) {
  if (!item.url) return false;

  // Privacy: block sensitive URLs entirely
  if (isUrlBlocked(item.url) || isTitleSensitive(item.title)) return false;

  // Hostname blocklist (defaults + user-configured)
  if (isHostnameBlocked(item.url, blockedHostnames)) return false;

  // Privacy: strip tokens/secrets from query params
  const cleanUrl = sanitizeUrl(item.url);

  const externalId = hashUrl(cleanUrl);
  const bodyExcerpt = (pageInfo.bodyText || "").slice(0, MAX_BODY_TEXT_LENGTH).trim();

  const contentLines = [
    `Title: ${item.title || "(untitled)"}`,
    `URL: ${cleanUrl}`,
    `Last Visited: ${new Date(item.lastVisitTime).toISOString()}`,
    `Visit Count: ${item.visitCount || 1}`,
  ];
  if (pageInfo.description) {
    contentLines.push(`Description: ${pageInfo.description}`);
  }
  if (pageInfo.keywords) {
    contentLines.push(`Keywords: ${pageInfo.keywords}`);
  }
  if (bodyExcerpt) {
    contentLines.push("", `Content:\n${bodyExcerpt}`);
  }
  const content = contentLines.join("\n");

  const filename = `page_${externalId}.txt`;

  await client.uploadAndIndex(historyStoreId, content, filename, {
    type: "page",
    url: cleanUrl,
    title: item.title || "",
    lastVisitTime: item.lastVisitTime,
    visitCount: item.visitCount,
  }, externalId);

  return true;
}

// --- Event Listeners ---

chrome.runtime.onInstalled.addListener(async () => {
  const config = await getConfig();
  if (!config.apiKey) {
    chrome.tabs.create({ url: chrome.runtime.getURL("setup.html") });
  }
});

// Index pages as they're visited (real-time, no polling)
chrome.webNavigation.onCompleted.addListener(async (details) => {
  // Only handle top-level frames
  if (details.frameId !== 0) return;

  const config = await getConfig();
  if (!config.apiKey || !config.historyStoreId) return;

  // Pause support
  if (config.paused) return;

  const url = details.url;
  if (!url || !url.startsWith("http")) return;

  // Look up the history item to get title and visit info
  const items = await chrome.history.search({ text: "", maxResults: 1, startTime: Date.now() - 60000 });
  const item = items.find((i) => i.url === url);
  if (!item) return;

  // Extract page info for richer indexing
  const pageInfo = await extractPageInfo(details.tabId);

  const client = getClient(config.apiKey);
  try {
    const indexed = await indexPage(client, config.historyStoreId, item, pageInfo, config.blockedHostnames);
    if (indexed) console.log(`Indexed: ${item.title || url}`);
  } catch (err) {
    console.error(`Failed to index ${url}:`, err);
  }
});

// --- Messages from popup/options/setup ---

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  handleMessage(msg).then(sendResponse).catch((err) => {
    sendResponse({ error: err.message });
  });
  return true;
});

async function handleMessage(msg) {
  const config = await getConfig();

  switch (msg.action) {
    case "setup-complete": {
      return { success: true };
    }

    case "update-interests": {
      const interests = msg.interests || [];
      await chrome.storage.local.set({ interests });
      return { success: true };
    }

    case "update-blocked-hostnames": {
      const blockedHostnames = msg.hostnames || [];
      await chrome.storage.local.set({ blockedHostnames });
      return { success: true };
    }

    case "get-default-blocked-hostnames": {
      return { data: DEFAULT_BLOCKED_HOSTNAMES };
    }

    case "toggle-pause": {
      const paused = !config.paused;
      await chrome.storage.local.set({ paused });
      return { paused };
    }

    case "list-items": {
      if (!config.apiKey) throw new Error("Not configured");
      if (!config.historyStoreId) throw new Error("Store not configured");
      const client = getClient(config.apiKey);
      const files = await client.listStoreFiles(config.historyStoreId);
      return { data: files.data || [] };
    }

    case "delete-item": {
      if (!config.apiKey) throw new Error("Not configured");
      if (!config.historyStoreId) throw new Error("Store not configured");
      const client = getClient(config.apiKey);
      await client.deleteStoreFile(config.historyStoreId, msg.fileId);
      return { success: true };
    }

    case "delete-all-items": {
      if (!config.apiKey) throw new Error("Not configured");
      if (!config.historyStoreId) throw new Error("Store not configured");
      const client = getClient(config.apiKey);
      const files = await client.listStoreFiles(config.historyStoreId);
      for (const file of files.data || []) {
        try {
          await client.deleteStoreFile(config.historyStoreId, file.id);
        } catch (err) {
          console.error(`Failed to delete file ${file.id}:`, err);
        }
      }
      return { success: true, deleted: (files.data || []).length };
    }

    case "search": {
      if (!config.apiKey) throw new Error("Not configured");
      if (!config.historyStoreId) throw new Error("Store not configured");
      const client = getClient(config.apiKey);
      // Request extra results so we have enough after deduplication
      const topK = msg.topK || 10;
      const results = await client.search(
        [config.historyStoreId],
        msg.query,
        topK * 3
      );

      // Deduplicate chunks: keep highest-scoring result per URL
      const seen = new Map();
      for (const item of results.data || []) {
        const url = item.metadata?.url || item.filename || item.id;
        if (!seen.has(url) || item.score > seen.get(url).score) {
          seen.set(url, item);
        }
      }
      results.data = [...seen.values()]
        .sort((a, b) => b.score - a.score)
        .slice(0, topK);

      return results;
    }

    default:
      throw new Error(`Unknown action: ${msg.action}`);
  }
}
