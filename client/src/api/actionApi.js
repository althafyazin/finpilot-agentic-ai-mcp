import axiosInstance from './axiosInstance';

/**
 * API client for Human-in-the-Loop (HITL) Action Proposals and Executions.
 */
const actionApi = {
  /**
   * Executes a cryptographically verified and user-approved proposal.
   * @param {string} proposalId
   * @param {string} token - Signed proposal token
   * @returns {Promise<Object>}
   */
  executeAction: (proposalId, token) =>
    axiosInstance.post('/ai/action/execute', { proposalId, token }),

  /**
   * Rejects an active proposal.
   * @param {string} proposalId
   * @param {string} token
   * @param {string} [reason]
   * @returns {Promise<Object>}
   */
  rejectAction: (proposalId, token, reason) =>
    axiosInstance.post('/ai/action/reject', { proposalId, token, reason }),

  /**
   * Retrieves pending unexpired proposals for the current user.
   * @returns {Promise<Object>}
   */
  getPendingProposals: () =>
    axiosInstance.get('/ai/action/pending'),

  /**
   * Retrieves action audit log history.
   * @param {Object} [params]
   * @returns {Promise<Object>}
   */
  getAuditLogs: (params) =>
    axiosInstance.get('/ai/action/audit', { params }),
};

export default actionApi;

