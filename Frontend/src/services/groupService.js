import apiClient from "./ApiClient";

class GroupService {
  getGroups() {
    return apiClient.get("/groups");
  }

  createGroup(payload) {
    return apiClient.post("/groups", payload);
  }

  getSummary(groupId) {
    return apiClient.get(`/groups/${groupId}/summary`);
  }
}

export default new GroupService();
