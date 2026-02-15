import { MixedbreadClient } from "./lib/mxbai.js";

const form = document.getElementById("setup-form");
const apiKeyInput = document.getElementById("api-key");
const topicNameInput = document.getElementById("topic-name");
const addTopicBtn = document.getElementById("add-topic-btn");
const topicListEl = document.getElementById("topic-list");
const saveBtn = document.getElementById("save-btn");
const statusEl = document.getElementById("status");

let topics = [];

function showStatus(message, type = "info") {
  statusEl.textContent = message;
  statusEl.className = `status status-${type}`;
  statusEl.style.display = "block";
}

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
    removeBtn.addEventListener("click", () => {
      topics.splice(i, 1);
      renderTopics();
    });

    li.appendChild(info);
    li.appendChild(removeBtn);
    topicListEl.appendChild(li);
  }
}

addTopicBtn.addEventListener("click", () => {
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
});

topicNameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    addTopicBtn.click();
  }
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const apiKey = apiKeyInput.value.trim();
  if (!apiKey) return;

  saveBtn.disabled = true;
  showStatus("Validating API key...", "loading");

  const client = new MixedbreadClient(apiKey);

  const valid = await client.validateKey();
  if (!valid) {
    showStatus("Invalid API key. Please check and try again.", "error");
    saveBtn.disabled = false;
    return;
  }

  showStatus("Setting up store...", "loading");

  try {
    const store = await client.createStore(
      "bcall-pages",
      "Browsing history indexed by bcall"
    );

    const config = {
      apiKey,
      historyStoreId: store.id,
    };

    if (topics.length > 0) {
      config.interests = topics;
    }

    await chrome.storage.local.set(config);

    await chrome.runtime.sendMessage({ action: "setup-complete" });

    showStatus("Setup complete! You can close this tab.", "success");
  } catch (err) {
    showStatus(`Setup failed: ${err.message}`, "error");
    saveBtn.disabled = false;
  }
});
