import apiClient, { TOKEN_KEY, USER_KEY } from "./ApiClient";

class AuthService {
  saveSession(session) {
    localStorage.setItem(TOKEN_KEY, session.token);
    localStorage.setItem(USER_KEY, JSON.stringify(session.user));
  }

  getStoredSession() {
    try {
      const token = localStorage.getItem(TOKEN_KEY);
      const user = localStorage.getItem(USER_KEY);
      return token && user ? { token, user: JSON.parse(user) } : null;
    } catch {
      return null;
    }
  }

  async login(credentials) {
    const session = await apiClient.post("/auth/login", credentials);
    this.saveSession(session);
    return session;
  }

  async register(payload) {
    const session = await apiClient.post("/auth/register", payload);
    this.saveSession(session);
    return session;
  }

  changePassword(payload) {
    return apiClient.put("/auth/password", payload);
  }

  logout() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }
}

export default new AuthService();
