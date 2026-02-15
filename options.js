const apiKeyInput = document.getElementById("api-key");
const updateKeyBtn = document.getElementById("update-key-btn");
const topicNameInput = document.getElementById("topic-name");
const addTopicBtn = document.getElementById("add-topic-btn");
const topicListEl = document.getElementById("topic-list");
const blockedHostnameInput = document.getElementById("blocked-hostname");
const addBlockedBtn = document.getElementById("add-blocked-btn");
const blockedListEl = document.getElementById("blocked-list");
const defaultBlockedListEl = document.getElementById("default-blocked-list");
const statusEl = document.getElementById("status");
const storeInfoEl = document.getElementById("store-info");

let topics = [];
let blockedHostnames = [];

function showStatus(message, type = "info") {
  statusEl.textContent = message;
  statusEl.className = `status status-${type}`;
  statusEl.style.display = "block";
}

// --- Topic Management ---

function renderTopics() {
  topicListEl.innerHTML = "";
  for (let i = 0; i < topics.length; i++) {
    const li = document.createElement("li");
    li.className = "topic-item";

    const info = document.createElement("div");
    info.className = "topic-item-info";

    const name = document.createElement("div");
    name.className = "topic-item-name";
    name.textContent = topics[i];
    info.appendChild(name);

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "topic-remove-btn";
    removeBtn.textContent = "\u00D7";
    removeBtn.addEventListener("click", async () => {
      topics.splice(i, 1);
      renderTopics();
      await saveTopics();
    });

    li.appendChild(info);
    li.appendChild(removeBtn);
    topicListEl.appendChild(li);
  }
}

async function saveTopics() {
  await chrome.storage.local.set({ interests: topics });
  try {
    await chrome.runtime.sendMessage({
      action: "update-interests",
      interests: topics,
    });
  } catch (err) {
    console.error("Failed to save topics:", err);
  }
}

addTopicBtn.addEventListener("click", async () => {
  const name = topicNameInput.value.trim();
  if (!name) return;
  if (topics.includes(name)) {
    topicNameInput.focus();
    return;
  }

  topics.push(name);
  topicNameInput.value = "";
  topicNameInput.focus();
  renderTopics();
  showStatus("Saving...", "loading");
  await saveTopics();
  showStatus(`Added "${name}".`, "success");
});

topicNameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    addTopicBtn.click();
  }
});

// --- Blocked Hostnames ---

function renderBlockedHostnames() {
  blockedListEl.innerHTML = "";
  for (let i = 0; i < blockedHostnames.length; i++) {
    const li = document.createElement("li");
    li.className = "topic-item";

    const info = document.createElement("div");
    info.className = "topic-item-info";

    const name = document.createElement("div");
    name.className = "topic-item-name";
    name.textContent = blockedHostnames[i];
    info.appendChild(name);

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "topic-remove-btn";
    removeBtn.textContent = "\u00D7";
    removeBtn.addEventListener("click", async () => {
      blockedHostnames.splice(i, 1);
      renderBlockedHostnames();
      await saveBlockedHostnames();
    });

    li.appendChild(info);
    li.appendChild(removeBtn);
    blockedListEl.appendChild(li);
  }
}

function renderDefaultBlockedHostnames(defaults) {
  defaultBlockedListEl.innerHTML = "";
  for (const hostname of defaults) {
    const li = document.createElement("li");
    li.className = "topic-item";

    const info = document.createElement("div");
    info.className = "topic-item-info";

    const name = document.createElement("div");
    name.className = "topic-item-name";
    name.style.color = "#6b7280";
    name.textContent = hostname;
    info.appendChild(name);

    li.appendChild(info);
    defaultBlockedListEl.appendChild(li);
  }
}

async function saveBlockedHostnames() {
  try {
    await chrome.runtime.sendMessage({
      action: "update-blocked-hostnames",
      hostnames: blockedHostnames,
    });
  } catch (err) {
    console.error("Failed to save blocked hostnames:", err);
  }
}

addBlockedBtn.addEventListener("click", async () => {
  let hostname = blockedHostnameInput.value.trim().toLowerCase();
  if (!hostname) return;

  // Strip protocol and path if user pasted a full URL
  try {
    if (hostname.includes("://")) {
      hostname = new URL(hostname).hostname;
    } else if (hostname.includes("/")) {
      hostname = hostname.split("/")[0];
    }
  } catch {}

  if (blockedHostnames.includes(hostname)) {
    blockedHostnameInput.focus();
    return;
  }

  blockedHostnames.push(hostname);
  blockedHostnameInput.value = "";
  blockedHostnameInput.focus();
  renderBlockedHostnames();
  showStatus("Saving...", "loading");
  await saveBlockedHostnames();
  showStatus(`Blocked "${hostname}".`, "success");
});

blockedHostnameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    addBlockedBtn.click();
  }
});

// --- Config ---

async function loadConfig() {
  const config = await chrome.storage.local.get([
    "apiKey",
    "historyStoreId",
    "interests",
    "blockedHostnames",
    "paused",
  ]);

  if (config.apiKey) {
    apiKeyInput.value = config.apiKey;
  }

  topics = config.interests || [];
  renderTopics();

  blockedHostnames = config.blockedHostnames || [];
  renderBlockedHostnames();

  // Load default blocked hostnames
  try {
    const resp = await chrome.runtime.sendMessage({ action: "get-default-blocked-hostnames" });
    if (resp.data) {
      renderDefaultBlockedHostnames(resp.data);
    }
  } catch {}

  // Show store info
  const lines = [];
  if (config.historyStoreId) {
    lines.push(`Store: ${config.historyStoreId}`);
  }
  lines.push(`Indexing: ${config.paused ? "paused" : config.historyStoreId ? "active" : "not configured"}`);
  lines.push(`Search topics: ${topics.length}`);
  lines.push(`Blocked sites: ${blockedHostnames.length} custom + defaults`);
  storeInfoEl.textContent = lines.join("\n");

  if (!config.apiKey) {
    showStatus("No API key configured. Enter your key above.", "info");
  }
}

// Update API key
updateKeyBtn.addEventListener("click", async () => {
  const apiKey = apiKeyInput.value.trim();
  if (!apiKey) return;

  updateKeyBtn.disabled = true;
  showStatus("Validating...", "loading");

  const { MixedbreadClient } = await import("./lib/mxbai.js");
  const client = new MixedbreadClient(apiKey);
  const valid = await client.validateKey();

  if (!valid) {
    showStatus("Invalid API key.", "error");
    updateKeyBtn.disabled = false;
    return;
  }

  await chrome.storage.local.set({ apiKey });
  showStatus("API key updated.", "success");
  updateKeyBtn.disabled = false;
});


// --- Indexed Pages ---

const itemsCount = document.getElementById("items-count");
const itemsEmpty = document.getElementById("items-empty");
const itemsStatusEl = document.getElementById("items-status");
const itemsListEl = document.getElementById("items-list");
const refreshBtn = document.getElementById("refresh-btn");
const deleteAllBtn = document.getElementById("delete-all-btn");

function showItemsStatus(message, type = "loading") {
  itemsStatusEl.textContent = message;
  itemsStatusEl.className = `status status-${type}`;
  itemsStatusEl.style.display = "block";
}

function hideItemsStatus() {
  itemsStatusEl.style.display = "none";
}

async function loadItems() {
  itemsListEl.innerHTML = "";
  itemsEmpty.style.display = "none";
  showItemsStatus("Loading indexed pages...");

  try {
    const resp = await chrome.runtime.sendMessage({ action: "list-items" });
    if (resp.error) throw new Error(resp.error);

    hideItemsStatus();
    const items = resp.data || [];

    itemsCount.textContent = `${items.length} page${items.length !== 1 ? "s" : ""}`;

    if (items.length === 0) {
      itemsEmpty.style.display = "block";
      return;
    }

    for (const item of items) {
      const meta = item.metadata || {};
      const title = meta.title || item.filename || "Untitled";
      const url = meta.url || "";

      const li = document.createElement("li");
      li.className = "stored-item";

      const info = document.createElement("div");
      info.className = "stored-item-info";

      const titleRow = document.createElement("div");
      titleRow.className = "stored-item-title";
      titleRow.textContent = title;

      const urlRow = document.createElement("div");
      urlRow.className = "stored-item-url";
      if (url) {
        const link = document.createElement("a");
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = url;
        urlRow.appendChild(link);
      }

      info.appendChild(titleRow);
      info.appendChild(urlRow);

      const deleteBtn = document.createElement("button");
      deleteBtn.className = "btn btn-danger btn-sm stored-item-delete";
      deleteBtn.textContent = "Delete";
      deleteBtn.addEventListener("click", async () => {
        deleteBtn.disabled = true;
        deleteBtn.textContent = "...";
        try {
          const delResp = await chrome.runtime.sendMessage({
            action: "delete-item",
            fileId: item.id,
          });
          if (delResp.error) throw new Error(delResp.error);
          li.remove();
        } catch (err) {
          deleteBtn.disabled = false;
          deleteBtn.textContent = "Delete";
          showStatus(`Delete failed: ${err.message}`, "error");
        }
      });

      li.appendChild(info);
      li.appendChild(deleteBtn);
      itemsListEl.appendChild(li);
    }
  } catch (err) {
    showItemsStatus(`Failed to load: ${err.message}`, "error");
  }
}

refreshBtn.addEventListener("click", loadItems);

deleteAllBtn.addEventListener("click", async () => {
  if (!confirm("Delete all indexed pages?")) return;

  deleteAllBtn.disabled = true;
  showItemsStatus("Deleting all items...");

  try {
    const resp = await chrome.runtime.sendMessage({ action: "delete-all-items" });
    if (resp.error) throw new Error(resp.error);
    showStatus(`Deleted ${resp.deleted} item(s).`, "success");
    await loadItems();
  } catch (err) {
    showStatus(`Delete failed: ${err.message}`, "error");
  }

  deleteAllBtn.disabled = false;
});

loadConfig();
loadItems();
