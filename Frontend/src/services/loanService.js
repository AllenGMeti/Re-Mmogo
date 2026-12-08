import apiClient from "./ApiClient";

class LoanService {
  getLoans(groupId) {
    return apiClient.get(`/groups/${groupId}/loans`);
  }

  createLoan(groupId, payload) {
    return apiClient.post(`/groups/${groupId}/loans`, payload);
  }

  approveLoan(groupId, loanId) {
    return apiClient.put(`/groups/${groupId}/loans/${loanId}/approve`);
  }

  rejectLoan(groupId, loanId, reason) {
    return apiClient.put(`/groups/${groupId}/loans/${loanId}/reject`, { reason });
  }

  disburseLoan(groupId, loanId) {
    return apiClient.put(`/groups/${groupId}/loans/${loanId}/disburse`);
  }

  getPayments(groupId, loanId) {
    return apiClient.get(`/groups/${groupId}/loans/${loanId}/payments`);
  }

  getPendingPayments(groupId) {
    return apiClient.get(`/groups/${groupId}/loans/payments/pending`);
  }

  // formData carries the amount and the optional proof file
  makePayment(groupId, loanId, formData) {
    return apiClient.post(`/groups/${groupId}/loans/${loanId}/payments`, formData);
  }

  approvePayment(groupId, paymentId) {
    return apiClient.put(`/groups/${groupId}/loans/payments/${paymentId}/approve`);
  }

  rejectPayment(groupId, paymentId, reason) {
    return apiClient.put(`/groups/${groupId}/loans/payments/${paymentId}/reject`, { reason });
  }
}

export default new LoanService();
