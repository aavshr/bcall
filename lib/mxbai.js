const BASE_URL = "https://api.mixedbread.com/v1";

export class MixedbreadClient {
  constructor(apiKey) {
    this.apiKey = apiKey;
  }

  async _request(method, path, body, isFormData = false) {
    const headers = { Authorization: `Bearer ${this.apiKey}` };
    if (!isFormData) {
      headers["Content-Type"] = "application/json";
    }

    const res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: isFormData ? body : body ? JSON.stringify(body) : undefined,
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Mixedbread API error ${res.status}: ${text}`);
    }

    return res.json();
  }

  // --- Stores ---

  async createStore(name, description) {
    try {
      return await this._request("POST", "/stores", {
        name,
        description,
        config: { save_content: true, contextualization: { with_metadata: true } },
      });
    } catch (err) {
      // If store already exists, find and return it
      if (err.message && err.message.includes("409")) {
        return this.findStoreByName(name);
      }
      throw err;
    }
  }

  async findStoreByName(name) {
    const stores = await this.listStores();
    const match = (stores.data || []).find((s) => s.name === name);
    if (!match) throw new Error(`Store "${name}" not found`);
    return match;
  }

  async listStores() {
    return this._request("GET", "/stores");
  }

  async deleteStore(storeId) {
    return this._request("DELETE", `/stores/${storeId}`);
  }

  // --- Files ---

  async uploadTextAsFile(content, filename) {
    const blob = new Blob([content], { type: "text/plain" });
    const form = new FormData();
    form.append("file", blob, filename);
    return this._request("POST", "/files", form, true);
  }

  async addFileToStore(storeId, fileId, metadata, externalId) {
    const body = { file_id: fileId, metadata };
    if (externalId) {
      body.external_id = externalId;
      body.overwrite = true;
    }
    return this._request("POST", `/stores/${storeId}/files`, body);
  }

  async deleteStoreFile(storeId, fileId) {
    return this._request("DELETE", `/stores/${storeId}/files/${fileId}`);
  }

  async getStoreFile(storeId, fileId) {
    return this._request("GET", `/stores/${storeId}/files/${fileId}`);
  }

  async listStoreFiles(storeId) {
    return this._request("GET", `/stores/${storeId}/files`);
  }

  async pollFileUntilReady(storeId, fileId, intervalMs = 1000, timeoutMs = 60000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const file = await this.getStoreFile(storeId, fileId);
      if (file.status === "completed") return file;
      if (file.status === "failed") throw new Error(`File processing failed: ${file.last_error}`);
      await new Promise((r) => setTimeout(r, intervalMs));
    }
    throw new Error("File processing timed out");
  }

  // --- Search ---

  async search(storeIds, query, topK = 10) {
    return this._request("POST", "/stores/search", {
      query,
      store_identifiers: storeIds,
      top_k: topK,
      search_options: {
        return_metadata: true,
      },
    });
  }

  // --- Convenience ---

  async uploadAndIndex(storeId, content, filename, metadata, externalId) {
    const file = await this.uploadTextAsFile(content, filename);
    return this.addFileToStore(storeId, file.id, metadata, externalId);
  }

  async validateKey() {
    try {
      await this.listStores();
      return true;
    } catch {
      return false;
    }
  }
}
