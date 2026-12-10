const proposalService = require('../services/proposalService');
const { sendSuccess } = require('../utils/response');

/**
 * Controller for Human-in-the-Loop (HITL) Action Proposals & Execution.
 */

const executeAction = async (req, res, next) => {
  try {
    const { proposalId, token } = req.body;
    const ipAddress = req.ip || req.connection?.remoteAddress;
    const userAgent = req.headers['user-agent'];

    const result = await proposalService.executeProposal(req.user._id, {
      proposalId,
      token,
      ipAddress,
      userAgent,
    });

    return sendSuccess(res, 200, result.message, result);
  } catch (error) {
    next(error);
  }
};

const rejectAction = async (req, res, next) => {
  try {
    const { proposalId, token, reason } = req.body;
    const ipAddress = req.ip || req.connection?.remoteAddress;
    const userAgent = req.headers['user-agent'];

    const result = await proposalService.rejectProposal(req.user._id, {
      proposalId,
      token,
      reason,
      ipAddress,
      userAgent,
    });

    return sendSuccess(res, 200, result.message, result);
  } catch (error) {
    next(error);
  }
};

const getPendingProposals = async (req, res, next) => {
  try {
    const proposals = await proposalService.getPendingProposals(req.user._id);
    return sendSuccess(res, 200, 'Pending proposals retrieved successfully', proposals);
  } catch (error) {
    next(error);
  }
};

const getAuditLogs = async (req, res, next) => {
  try {
    const { page, limit } = req.query;
    const result = await proposalService.getAuditLogs(req.user._id, { page, limit });
    return sendSuccess(res, 200, 'Audit history retrieved successfully', result);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  executeAction,
  rejectAction,
  getPendingProposals,
  getAuditLogs,
};

