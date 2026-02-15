const searchInput = document.getElementById("search-input");
const resultsList = document.getElementById("results");
const emptyState = document.getElementById("empty-state");
const statusEl = document.getElementById("status");
const optionsLink = document.getElementById("options-link");
const interestsBar = document.getElementById("interests-bar");
const pauseBtn = document.getElementById("pause-btn");

let debounceTimer = null;

optionsLink.addEventListener("click", (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

function showStatus(message, type = "info") {
  statusEl.textContent = message;
  statusEl.className = `status status-${type}`;
  statusEl.style.display = "block";
}

function hideStatus() {
  statusEl.style.display = "none";
}

function updatePauseButton(paused) {
  pauseBtn.textContent = paused ? "Resume" : "Pause";
  pauseBtn.classList.toggle("paused", !!paused);
}

pauseBtn.addEventListener("click", async () => {
  try {
    const resp = await chrome.runtime.sendMessage({ action: "toggle-pause" });
    updatePauseButton(resp.paused);
  } catch (err) {
    console.error("Failed to toggle pause:", err);
  }
});

function renderResults(data) {
  resultsList.innerHTML = "";

  if (!data || data.length === 0) {
    emptyState.querySelector("p").textContent = "No results found";
    emptyState.style.display = "block";
    return;
  }

  emptyState.style.display = "none";

  for (const item of data) {
    const li = document.createElement("li");
    li.className = "result-item";

    const metadata = item.metadata || {};
    const title = metadata.title || item.filename || "Untitled";
    const url = metadata.url || "";
    const score = Math.round((item.score || 0) * 100);

    li.innerHTML = `
      <div class="result-title">${escapeHtml(title)}</div>
      <div class="result-url">${escapeHtml(url)}</div>
      <div class="result-meta">
        <span class="result-score">${score}% match</span>
      </div>
    `;

    if (url) {
      li.addEventListener("click", () => {
        chrome.tabs.create({ url });
      });
    }

    resultsList.appendChild(li);
  }
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

async function doSearch(query) {
  if (!query.trim()) {
    resultsList.innerHTML = "";
    emptyState.querySelector("p").textContent = "Type to search your history";
    emptyState.style.display = "block";
    hideStatus();
    return;
  }

  hideStatus();

  try {
    const response = await chrome.runtime.sendMessage({
      action: "search",
      query: query.trim(),
      topK: 10,
    });

    if (response.error) {
      showStatus(response.error, "error");
      return;
    }

    renderResults(response.data || []);
  } catch (err) {
    showStatus(`Search failed: ${err.message}`, "error");
  }
}

searchInput.addEventListener("input", () => {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    doSearch(searchInput.value);
  }, 300);
});

// --- Quick Search Topics ---

function renderInterests(interests) {
  interestsBar.innerHTML = "";

  if (!interests || interests.length === 0) {
    interestsBar.style.display = "none";
    return;
  }

  interestsBar.style.display = "flex";

  for (const interest of interests) {
    const name = typeof interest === "string" ? interest : interest.name;
    const chip = document.createElement("button");
    chip.className = "interest-chip";
    chip.textContent = name;
    chip.addEventListener("click", () => {
      searchInput.value = name;
      doSearch(name);
    });
    interestsBar.appendChild(chip);
  }
}

// Init
(async () => {
  const config = await chrome.storage.local.get(["apiKey", "interests", "paused"]);
  if (!config.apiKey) {
    emptyState.querySelector("p").textContent = "Not configured yet";
    showStatus("Open Settings to set up your API key.", "info");
    pauseBtn.style.display = "none";
    return;
  }
  renderInterests(config.interests || []);
  updatePauseButton(config.paused);
})();
