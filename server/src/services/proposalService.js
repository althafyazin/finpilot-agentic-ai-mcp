const mongoose = require('mongoose');
const Category = require('../models/Category');
const Budget = require('../models/Budget');
const ActionProposal = require('../models/ActionProposal');
const ActionAuditLog = require('../models/ActionAuditLog');
const budgetService = require('./budgetService');
const categoryService = require('./categoryService');
const {
  DEFAULT_TTL_MS,
  generateProposalToken,
  verifyProposalToken,
} = require('../utils/proposalToken');
const AppError = require('../utils/AppError');

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

class ProposalService {
  /**
   * Generates a signed proposal to create or update a category budget limit.
   * Does NOT mutate the database budget record; returns a proposal awaiting explicit user approval.
   *
   * @param {string} userId - Authenticated user ID
   * @param {Object} options
   * @param {string} options.categoryName - Name of category (case-insensitive)
   * @param {number} options.amountLimit - Target budget limit
   * @param {number} [options.month] - Month (1-12, default current)
   * @param {number} [options.year] - Year (e.g. 2026, default current)
   * @param {Object} [options.context] - Optional request metadata (ip, userAgent)
   * @returns {Promise<Object>}
   */
  async proposeBudgetLimit(userId, options = {}) {
    const { categoryName, amountLimit, month, year, context = {} } = options;

    if (!categoryName || typeof categoryName !== 'string' || categoryName.trim().length === 0) {
      return {
        status: 'error',
        message: 'A valid category name is required to propose a budget limit.',
      };
    }

    const parsedLimit = parseFloat(amountLimit);
    if (isNaN(parsedLimit) || parsedLimit <= 0) {
      return {
        status: 'error',
        message: 'Proposed amount limit must be a positive number.',
      };
    }

    const now = new Date();
    const targetMonth = month ? parseInt(month, 10) : now.getUTCMonth() + 1;
    const targetYear = year ? parseInt(year, 10) : now.getUTCFullYear();

    if (targetMonth < 1 || targetMonth > 12) {
      return {
        status: 'error',
        message: 'Month must be an integer between 1 and 12.',
      };
    }

    // Resolve category against system defaults or user custom categories
    const category = await Category.findOne({
      name: { $regex: new RegExp(`^${categoryName.trim()}$`, 'i') },
      $or: [{ user: null }, { user: userId }],
    });

    if (!category) {
      return {
        status: 'error',
        message: `Category "${categoryName.trim()}" was not found. Please verify the category name or propose creating it first.`,
      };
    }

    // Check if an existing budget exists for this category/month/year
    const existingBudget = await Budget.findOne({
      user: userId,
      category: category._id,
      month: targetMonth,
      year: targetYear,
    });

    const isUpdate = Boolean(existingBudget);
    const actionType = isUpdate ? 'UPDATE_BUDGET_LIMIT' : 'CREATE_BUDGET';
    const prevLimit = existingBudget ? existingBudget.amountLimit : 0;
    const delta = parsedLimit - prevLimit;

    let financialImpact = '';
    if (!existingBudget) {
      financialImpact = `+$${parsedLimit.toFixed(2)}/mo allocated limit`;
    } else if (delta > 0) {
      financialImpact = `+$${delta.toFixed(2)}/mo (+$${(delta * 12).toFixed(2)}/yr spending limit)`;
    } else if (delta < 0) {
      financialImpact = `-$${Math.abs(delta).toFixed(2)}/mo (-$${(Math.abs(delta) * 12).toFixed(2)}/yr spending limit)`;
    } else {
      financialImpact = '$0.00 (Limit unchanged)';
    }

    const periodStr = `${MONTH_NAMES[targetMonth - 1]} ${targetYear}`;
    const title = `${isUpdate ? 'Update' : 'Set'} ${category.name} Budget (${periodStr})`;
    const description = isUpdate
      ? `Adjust monthly budget limit for "${category.name}" from $${prevLimit.toFixed(2)} to $${parsedLimit.toFixed(2)} for ${periodStr}.`
      : `Establish a new monthly budget limit of $${parsedLimit.toFixed(2)} for "${category.name}" in ${periodStr}.`;

    const proposalId = new mongoose.Types.ObjectId();
    const expiresAt = new Date(Date.now() + DEFAULT_TTL_MS);

    const parameters = {
      categoryId: category._id.toString(),
      categoryName: category.name,
      amountLimit: parsedLimit,
      month: targetMonth,
      year: targetYear,
    };

    const diff = {
      before: {
        exists: Boolean(existingBudget),
        amountLimit: prevLimit,
      },
      after: {
        exists: true,
        amountLimit: parsedLimit,
        categoryName: category.name,
        month: targetMonth,
        year: targetYear,
      },
    };

    const token = generateProposalToken(
      proposalId,
      userId,
      actionType,
      parameters,
      expiresAt.getTime()
    );

    const proposal = await ActionProposal.create({
      _id: proposalId,
      user: userId,
      actionType,
      title,
      description,
      parameters,
      diff,
      financialImpact,
      status: 'pending',
      proposalToken: token,
      expiresAt,
    });

    // Create initial audit log tracking the proposal creation
    const auditLog = await ActionAuditLog.create({
      user: userId,
      actionType,
      proposal: proposal._id,
      status: 'PROPOSED',
      parameters,
      diff,
      ipAddress: context.ipAddress || '127.0.0.1',
      userAgent: context.userAgent || 'FinanceFlow AI Agent',
    });

    proposal.auditLog = auditLog._id;
    await proposal.save();

    return {
      status: 'proposal_created',
      proposalId: proposal._id.toString(),
      token,
      actionType,
      title,
      description,
      diff,
      financialImpact,
      parameters,
      expiresAt: expiresAt.toISOString(),
      requiresUserApproval: true,
      message: `I have prepared a proposal to ${isUpdate ? 'update' : 'set'} your ${category.name} budget limit to $${parsedLimit.toFixed(2)}. Explicit user approval is required to apply this change.`,
    };
  }

  /**
   * Generates a signed proposal to create a new custom expense or income category.
   *
   * @param {string} userId - Authenticated user ID
   * @param {Object} options
   * @param {string} options.name - Category name
   * @param {string} options.type - 'expense' | 'income'
   * @param {string} [options.color] - Hex color code (e.g., '#10B981')
   * @param {string} [options.icon] - Icon name (e.g., 'tag')
   * @param {Object} [options.context]
   * @returns {Promise<Object>}
   */
  async proposeCategoryCreation(userId, options = {}) {
    const { name, type, color, icon, context = {} } = options;

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return {
        status: 'error',
        message: 'A valid category name is required to propose category creation.',
      };
    }

    const cleanType = String(type || '').trim().toLowerCase();
    if (!['expense', 'income'].includes(cleanType)) {
      return {
        status: 'error',
        message: 'Category type must be either "expense" or "income".',
      };
    }

    const cleanColor = color || (cleanType === 'expense' ? '#EF4444' : '#10B981');
    const cleanIcon = icon || 'tag';

    // Check if category already exists for user or defaults
    const existing = await Category.findOne({
      name: { $regex: new RegExp(`^${name.trim()}$`, 'i') },
      $or: [{ user: null }, { user: userId }],
    });

    if (existing) {
      return {
        status: 'error',
        message: `Category "${name.trim()}" already exists.`,
      };
    }

    const actionType = 'CREATE_CATEGORY';
    const title = `Create Custom ${cleanType === 'expense' ? 'Expense' : 'Income'} Category "${name.trim()}"`;
    const description = `Create a new custom ${cleanType} category "${name.trim()}" with icon "${cleanIcon}" and color "${cleanColor}".`;
    const financialImpact = `New custom ${cleanType} category for transaction classification`;

    const proposalId = new mongoose.Types.ObjectId();
    const expiresAt = new Date(Date.now() + DEFAULT_TTL_MS);

    const parameters = {
      name: name.trim(),
      type: cleanType,
      color: cleanColor,
      icon: cleanIcon,
    };

    const diff = {
      before: {
        exists: false,
      },
      after: {
        exists: true,
        name: name.trim(),
        type: cleanType,
        color: cleanColor,
        icon: cleanIcon,
      },
    };

    const token = generateProposalToken(
      proposalId,
      userId,
      actionType,
      parameters,
      expiresAt.getTime()
    );

    const proposal = await ActionProposal.create({
      _id: proposalId,
      user: userId,
      actionType,
      title,
      description,
      parameters,
      diff,
      financialImpact,
      status: 'pending',
      proposalToken: token,
      expiresAt,
    });

    const auditLog = await ActionAuditLog.create({
      user: userId,
      actionType,
      proposal: proposal._id,
      status: 'PROPOSED',
      parameters,
      diff,
      ipAddress: context.ipAddress || '127.0.0.1',
      userAgent: context.userAgent || 'FinanceFlow AI Agent',
    });

    proposal.auditLog = auditLog._id;
    await proposal.save();

    return {
      status: 'proposal_created',
      proposalId: proposal._id.toString(),
      token,
      actionType,
      title,
      description,
      diff,
      financialImpact,
      parameters,
      expiresAt: expiresAt.toISOString(),
      requiresUserApproval: true,
      message: `I have prepared a proposal to create the "${name.trim()}" category. Explicit user approval is required to create this category.`,
    };
  }

  /**
   * Executes an approved proposal after rigorous cryptographic token and state verification.
   *
   * @param {string} userId - Authenticated user ID (from JWT)
   * @param {Object} payload
   * @param {string} payload.proposalId - ObjectId string
   * @param {string} payload.token - Cryptographic signed token
   * @param {string} [payload.ipAddress]
   * @param {string} [payload.userAgent]
   * @returns {Promise<Object>}
   */
  async executeProposal(userId, payload = {}) {
    const { proposalId, token, ipAddress = '127.0.0.1', userAgent = 'Web Client' } = payload;

    if (!proposalId || !token) {
      throw new AppError('Both proposalId and signed token are required for execution.', 400);
    }

    // 1. Cryptographic token verification (tamper detection & ownership)
    const verification = verifyProposalToken(token, proposalId, userId);
    if (!verification.valid) {
      // Record audit failure
      await ActionAuditLog.create({
        user: userId,
        actionType: 'UNKNOWN',
        status: 'FAILED',
        error: `Token verification failed: ${verification.error}`,
        ipAddress,
        userAgent,
      }).catch(() => {});

      throw new AppError(`Action verification failed: ${verification.error}`, 403);
    }

    // 2. Fetch proposal from database
    const proposal = await ActionProposal.findById(proposalId);
    if (!proposal) {
      throw new AppError('Action proposal not found.', 404);
    }

    // 3. User Ownership Invariant
    if (proposal.user.toString() !== String(userId)) {
      throw new AppError('Forbidden: Cannot execute another user\'s proposal.', 403);
    }

    // 4. Replay & State Protection: Cannot execute non-pending proposals
    if (proposal.status === 'executed' || proposal.status === 'approved') {
      throw new AppError('This action proposal has already been executed.', 400);
    }

    if (proposal.status === 'rejected') {
      throw new AppError('This action proposal was previously rejected.', 400);
    }

    // 5. Expiration Check (5-minute TTL)
    if (proposal.isExpired() || proposal.status === 'expired') {
      proposal.status = 'expired';
      await proposal.save();

      await ActionAuditLog.create({
        user: userId,
        actionType: proposal.actionType,
        proposal: proposal._id,
        status: 'FAILED',
        error: 'Proposal expired (5-minute TTL)',
        ipAddress,
        userAgent,
      });

      throw new AppError('Proposal has expired (5-minute limit). Please request a new proposal.', 400);
    }

    // 6. Dispatch Execution to real verified domain services
    let result = null;
    try {
      if (proposal.actionType === 'CREATE_BUDGET' || proposal.actionType === 'UPDATE_BUDGET_LIMIT') {
        result = await budgetService.createOrUpdateBudget(userId, {
          category: proposal.parameters.categoryId,
          amountLimit: proposal.parameters.amountLimit,
          month: proposal.parameters.month,
          year: proposal.parameters.year,
        });
      } else if (proposal.actionType === 'CREATE_CATEGORY') {
        result = await categoryService.createCustomCategory(userId, {
          name: proposal.parameters.name,
          type: proposal.parameters.type,
          color: proposal.parameters.color,
          icon: proposal.parameters.icon,
        });
      } else {
        throw new AppError(`Unsupported action type: ${proposal.actionType}`, 400);
      }
    } catch (execError) {
      // Record execution failure in audit log
      await ActionAuditLog.create({
        user: userId,
        actionType: proposal.actionType,
        proposal: proposal._id,
        status: 'FAILED',
        error: execError.message,
        parameters: proposal.parameters,
        diff: proposal.diff,
        ipAddress,
        userAgent,
      });
      throw execError;
    }

    // 7. Mark proposal as executed
    proposal.status = 'executed';
    proposal.executedAt = new Date();
    await proposal.save();

    // 8. Record immutable EXECUTED audit log
    const auditLog = await ActionAuditLog.create({
      user: userId,
      actionType: proposal.actionType,
      proposal: proposal._id,
      status: 'EXECUTED',
      parameters: proposal.parameters,
      diff: proposal.diff,
      ipAddress,
      userAgent,
    });

    proposal.auditLog = auditLog._id;
    await proposal.save();

    return {
      success: true,
      message: 'Proposal successfully approved and executed.',
      proposalId: proposal._id.toString(),
      actionType: proposal.actionType,
      result,
      auditLogId: auditLog._id.toString(),
    };
  }

  /**
   * Explicitly rejects a pending proposal.
   *
   * @param {string} userId - Authenticated user ID
   * @param {Object} payload
   * @param {string} payload.proposalId
   * @param {string} payload.token
   * @param {string} [payload.reason]
   * @param {string} [payload.ipAddress]
   * @param {string} [payload.userAgent]
   * @returns {Promise<Object>}
   */
  async rejectProposal(userId, payload = {}) {
    const { proposalId, token, reason, ipAddress = '127.0.0.1', userAgent = 'Web Client' } = payload;

    if (!proposalId || !token) {
      throw new AppError('Both proposalId and signed token are required to reject proposal.', 400);
    }

    const verification = verifyProposalToken(token, proposalId, userId);
    if (!verification.valid) {
      throw new AppError(`Rejection verification failed: ${verification.error}`, 403);
    }

    const proposal = await ActionProposal.findById(proposalId);
    if (!proposal) {
      throw new AppError('Action proposal not found.', 404);
    }

    if (proposal.user.toString() !== String(userId)) {
      throw new AppError('Forbidden: Cannot reject another user\'s proposal.', 403);
    }

    if (proposal.status !== 'pending') {
      throw new AppError(`Cannot reject proposal with status: ${proposal.status}.`, 400);
    }

    proposal.status = 'rejected';
    proposal.rejectionReason = reason || 'User rejected proposal';
    await proposal.save();

    const auditLog = await ActionAuditLog.create({
      user: userId,
      actionType: proposal.actionType,
      proposal: proposal._id,
      status: 'REJECTED',
      parameters: proposal.parameters,
      diff: proposal.diff,
      error: proposal.rejectionReason,
      ipAddress,
      userAgent,
    });

    return {
      success: true,
      message: 'Proposal was rejected.',
      proposalId: proposal._id.toString(),
      status: 'rejected',
      auditLogId: auditLog._id.toString(),
    };
  }

  /**
   * Retrieves active, unexpired pending proposals for the authenticated user.
   *
   * @param {string} userId
   * @returns {Promise<Array>}
   */
  async getPendingProposals(userId) {
    return ActionProposal.find({
      user: userId,
      status: 'pending',
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 });
  }

  /**
   * Retrieves paginated audit logs for the authenticated user.
   *
   * @param {string} userId
   * @param {Object} [options]
   * @returns {Promise<Object>}
   */
  async getAuditLogs(userId, options = {}) {
    const page = parseInt(options.page, 10) || 1;
    const limit = parseInt(options.limit, 10) || 20;
    const skip = (page - 1) * limit;

    const [logs, total] = await Promise.all([
      ActionAuditLog.find({ user: userId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('proposal', 'title actionType status'),
      ActionAuditLog.countDocuments({ user: userId }),
    ]);

    return {
      logs,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}

module.exports = new ProposalService();

