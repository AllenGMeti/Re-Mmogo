import apiClient from "./ApiClient";

class ReportService {
  getYearEndReport(groupId, year) {
    return apiClient.get(`/groups/${groupId}/reports/year-end?year=${year}`);
  }

  getContributionReport(groupId, year) {
    return apiClient.get(`/groups/${groupId}/reports/contribution-report?year=${year}`);
  }

  getLoanReport(groupId) {
    return apiClient.get(`/groups/${groupId}/reports/loan-report`);
  }
}

export default new ReportService();
