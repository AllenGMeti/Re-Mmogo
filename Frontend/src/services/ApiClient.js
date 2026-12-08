import { API_BASE_URL } from "../config/api";

export const TOKEN_KEY = "re-mmogo-token";
export const USER_KEY = "re-mmogo-user";

class ApiClient {
  getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  async request(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    // Let the browser set the multipart boundary for FormData bodies
    if (!(options.body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
    }

    const token = this.getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let response;
    try {
      response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
    } catch (error) {
      throw new Error("Cannot reach the server. Check your connection and try again.");
    }

    const isJson = (response.headers.get("content-type") || "").includes("application/json");
    const payload = isJson ? await response.json() : null;

    if (!response.ok) {
      // An expired or invalid token on a protected call signs the user out
      if (response.status === 401 && token && !path.startsWith("/auth/login")) {
        window.dispatchEvent(new Event("re-mmogo:unauthorized"));
      }
      throw new Error(payload?.error || payload?.message || `Request failed (${response.status}).`);
    }

    return payload;
  }

  // Proof-of-payment files need the login token, so they are fetched and shown from a blob URL.
  async openFile(path) {
    const viewer = window.open("", "_blank");
    try {
      const response = await fetch(`${API_BASE_URL}${path}`, {
        headers: { Authorization: `Bearer ${this.getToken()}` }
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || "Unable to open the file.");
      }
      const url = URL.createObjectURL(await response.blob());
      if (viewer) viewer.location.href = url;
      else window.location.href = url;
    } catch (error) {
      if (viewer) viewer.close();
      throw error;
    }
  }

  get(path) {
    return this.request(path, { method: "GET" });
  }

  post(path, body) {
    return this.request(path, {
      method: "POST",
      body: body instanceof FormData ? body : JSON.stringify(body || {})
    });
  }

  put(path, body) {
    return this.request(path, { method: "PUT", body: JSON.stringify(body || {}) });
  }

  delete(path) {
    return this.request(path, { method: "DELETE" });
  }
}

export default new ApiClient();
