import apiClient from "./ApiClient";

class ContributionService {
  getContributions(groupId) {
    return apiClient.get(`/groups/${groupId}/contributions`);
  }

  // payload is a FormData so the proof-of-payment file can be attached
  createContribution(groupId, formData) {
    return apiClient.post(`/groups/${groupId}/contributions`, formData);
  }

  getBalances(groupId, year) {
    return apiClient.get(`/groups/${groupId}/contributions/balances?year=${year}`);
  }

  approve(groupId, id) {
    return apiClient.put(`/groups/${groupId}/contributions/${id}/approve`);
  }

  reject(groupId, id, reason) {
    return apiClient.put(`/groups/${groupId}/contributions/${id}/reject`, { reason });
  }
}

export default new ContributionService();
