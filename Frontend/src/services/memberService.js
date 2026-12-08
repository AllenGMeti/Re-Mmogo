import apiClient from "./ApiClient";

class MemberService {
  getMembers(groupId) {
    return apiClient.get(`/groups/${groupId}/members?include_inactive=true`);
  }

  createMember(groupId, payload) {
    return apiClient.post(`/groups/${groupId}/members`, payload);
  }

  updateMember(groupId, memberId, payload) {
    return apiClient.put(`/groups/${groupId}/members/${memberId}`, payload);
  }

  removeMember(groupId, memberId) {
    return apiClient.delete(`/groups/${groupId}/members/${memberId}`);
  }
}

export default new MemberService();
