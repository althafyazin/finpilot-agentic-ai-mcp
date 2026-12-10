const mongoose = require('mongoose');
const Category = require('../models/Category');
const Budget = require('../models/Budget');
const Expense = require('../models/Expense');
const Income = require('../models/Income');
const RecurringTransaction = require('../models/RecurringTransaction');
const ActionProposal = require('../models/ActionProposal');
const ActionAuditLog = require('../models/ActionAuditLog');
const budgetService = require('./budgetService');
const categoryService = require('./categoryService');
const expenseService = require('./expenseService');
const incomeService = require('./incomeService');
const recurringService = require('./recurringService');
const preferenceService = require('./preferenceService');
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

const PAYMENT_METHODS = ['cash', 'credit_card', 'debit_card', 'bank_transfer', 'other'];
const RECURRING_FREQUENCIES = ['daily', 'weekly', 'monthly', 'yearly'];

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildMonthDateRange(month, year) {
  if (!month && !year) return null;
  const now = new Date();
  const m = month ? parseInt(month, 10) : now.getUTCMonth() + 1;
  const y = year ? parseInt(year, 10) : now.getUTCFullYear();
  if (m < 1 || m > 12) return null;
  return {
    $gte: new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0)),
    $lte: new Date(Date.UTC(y, m, 0, 23, 59, 59, 999)),
  };
}

function formatShortDate(dateValue) {
  if (!dateValue) return 'Today';
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return String(dateValue);
  return d.toISOString().slice(0, 10);
}

class ProposalService {
  /**
   * Resolves a category by name (case-insensitive) for the authenticated user or system defaults.
   */
  async _resolveCategory(userId, categoryName, type) {
    if (!categoryName || typeof categoryName !== 'string' || !categoryName.trim()) {
      const available = await Category.find({
        $or: [{ user: null }, { user: userId }],
        ...(type ? { type } : {}),
      }).select('name');
      return {
        error: `A category name is required. Available${type ? ` ${type}` : ''} categories: ${available.map((c) => c.name).join(', ')}`,
      };
    }

    const trimmed = categoryName.trim();
    const filter = {
      name: { $regex: new RegExp(`^${escapeRegex(trimmed)}$`, 'i') },
      $or: [{ user: null }, { user: userId }],
    };
    if (type) filter.type = type;

    const category = await Category.findOne(filter);
    if (!category) {
      const available = await Category.find({
        $or: [{ user: null }, { user: userId }],
        ...(type ? { type } : {}),
      }).select('name');
      return {
        error: `Category "${trimmed}" was not found. Available${type ? ` ${type}` : ''} categories: ${available.map((c) => c.name).join(', ')}`,
      };
    }

    return { category };
  }

  /**
   * Persists a signed ActionProposal and initial PROPOSED ActionAuditLog.
   */
  async _createProposalRecord(
    userId,
    { actionType, title, description, financialImpact, parameters, diff, message, context = {} }
  ) {
    const proposalId = new mongoose.Types.ObjectId();
    const expiresAt = new Date(Date.now() + DEFAULT_TTL_MS);
    const safeTitle = String(title).slice(0, 120);
    const safeDescription = String(description).slice(0, 500);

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
      title: safeTitle,
      description: safeDescription,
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
      title: safeTitle,
      description: safeDescription,
      diff,
      financialImpact,
      parameters,
      expiresAt: expiresAt.toISOString(),
      requiresUserApproval: true,
      message,
    };
  }

  /**
   * Locates a single Expense record owned by userId by ID or search criteria.
   */
  async _findExpenseRecord(userId, { expenseId, title, amount, month, year }) {
    if (expenseId) {
      if (!mongoose.Types.ObjectId.isValid(expenseId)) {
        return { error: `Invalid expenseId "${expenseId}".` };
      }
      const doc = await Expense.findOne({ _id: expenseId, user: userId }).populate('category', 'name');
      if (!doc) return { error: `No expense found with ID "${expenseId}".` };
      return { doc };
    }

    const query = { user: userId };
    if (title && title.trim()) {
      query.title = { $regex: new RegExp(escapeRegex(title.trim()), 'i') };
    }
    if (amount !== undefined && amount !== null && !Number.isNaN(Number(amount))) {
      query.amount = Number(amount);
    }
    const dateRange = buildMonthDateRange(month, year);
    if (dateRange) {
      query.date = dateRange;
    }

    if (!query.title && query.amount === undefined && !query.date) {
      return { error: 'Please specify an expenseId, title, or amount to identify the expense.' };
    }

    const matches = await Expense.find(query)
      .populate('category', 'name')
      .sort({ date: -1 })
      .limit(5);

    if (matches.length === 0) {
      return { error: `No matching expense found for "${title || amount || 'your query'}".` };
    }
    if (matches.length > 1) {
      const list = matches
        .map(
          (m) =>
            `"${m.title}" ($${m.amount.toFixed(2)} on ${formatShortDate(m.date)}, id: ${m._id})`
        )
        .join('; ');
      return {
        error: `Multiple matching expenses found: ${list}. Please specify which one (by amount, date, or ID).`,
      };
    }

    return { doc: matches[0] };
  }

  /**
   * Locates a single Income record owned by userId by ID or search criteria.
   */
  async _findIncomeRecord(userId, { incomeId, source, amount, month, year }) {
    if (incomeId) {
      if (!mongoose.Types.ObjectId.isValid(incomeId)) {
        return { error: `Invalid incomeId "${incomeId}".` };
      }
      const doc = await Income.findOne({ _id: incomeId, user: userId }).populate('category', 'name');
      if (!doc) return { error: `No income record found with ID "${incomeId}".` };
      return { doc };
    }

    const query = { user: userId };
    if (source && source.trim()) {
      query.source = { $regex: new RegExp(escapeRegex(source.trim()), 'i') };
    }
    if (amount !== undefined && amount !== null && !Number.isNaN(Number(amount))) {
      query.amount = Number(amount);
    }
    const dateRange = buildMonthDateRange(month, year);
    if (dateRange) {
      query.date = dateRange;
    }

    if (!query.source && query.amount === undefined && !query.date) {
      return { error: 'Please specify an incomeId, source, or amount to identify the income record.' };
    }

    const matches = await Income.find(query)
      .populate('category', 'name')
      .sort({ date: -1 })
      .limit(5);

    if (matches.length === 0) {
      return { error: `No matching income record found for "${source || amount || 'your query'}".` };
    }
    if (matches.length > 1) {
      const list = matches
        .map(
          (m) =>
            `"${m.source}" ($${m.amount.toFixed(2)} on ${formatShortDate(m.date)}, id: ${m._id})`
        )
        .join('; ');
      return {
        error: `Multiple matching income records found: ${list}. Please specify which one (by amount, date, or ID).`,
      };
    }

    return { doc: matches[0] };
  }

  /**
   * Locates a single RecurringTransaction record owned by userId.
   */
  async _findRecurringRecord(userId, { recurringId, title, type }) {
    if (recurringId) {
      if (!mongoose.Types.ObjectId.isValid(recurringId)) {
        return { error: `Invalid recurringId "${recurringId}".` };
      }
      const doc = await RecurringTransaction.findOne({ _id: recurringId, user: userId }).populate(
        'category',
        'name'
      );
      if (!doc) return { error: `No recurring transaction found with ID "${recurringId}".` };
      return { doc };
    }

    const query = { user: userId };
    if (title && title.trim()) {
      query.title = { $regex: new RegExp(escapeRegex(title.trim()), 'i') };
    }
    if (type && ['expense', 'income'].includes(type)) {
      query.type = type;
    }

    if (!query.title) {
      return { error: 'Please specify a recurringId or title to identify the recurring transaction.' };
    }

    const matches = await RecurringTransaction.find(query).populate('category', 'name').limit(5);
    if (matches.length === 0) {
      return { error: `No matching recurring transaction found for "${title}".` };
    }
    if (matches.length > 1) {
      const list = matches
        .map((m) => `"${m.title}" (${m.type}, $${m.amount.toFixed(2)}/${m.frequency}, id: ${m._id})`)
        .join('; ');
      return {
        error: `Multiple matching recurring transactions found: ${list}. Please specify the exact ID or type.`,
      };
    }

    return { doc: matches[0] };
  }

  // ─── Budget Proposals ─────────────────────────────────────────────────────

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

    const { category, error } = await this._resolveCategory(userId, categoryName);
    if (error) {
      return { status: 'error', message: error };
    }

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

    return this._createProposalRecord(userId, {
      actionType,
      title,
      description,
      financialImpact,
      parameters: {
        categoryId: category._id.toString(),
        categoryName: category.name,
        amountLimit: parsedLimit,
        month: targetMonth,
        year: targetYear,
      },
      diff: {
        before: {
          exists: Boolean(existingBudget),
          amountLimit: prevLimit,
          summary: existingBudget ? `$${prevLimit.toFixed(2)}/mo` : 'No limit set',
        },
        after: {
          exists: true,
          amountLimit: parsedLimit,
          categoryName: category.name,
          month: targetMonth,
          year: targetYear,
          summary: `$${parsedLimit.toFixed(2)}/mo`,
        },
      },
      message: `I have prepared a proposal to ${isUpdate ? 'update' : 'set'} your ${category.name} budget limit to $${parsedLimit.toFixed(2)}. Explicit user approval is required to apply this change.`,
      context,
    });
  }

  async proposeBudgetDeletion(userId, options = {}) {
    const { categoryName, month, year, context = {} } = options;
    const now = new Date();
    const targetMonth = month ? parseInt(month, 10) : now.getUTCMonth() + 1;
    const targetYear = year ? parseInt(year, 10) : now.getUTCFullYear();

    const { category, error } = await this._resolveCategory(userId, categoryName);
    if (error) {
      return { status: 'error', message: error };
    }

    const existingBudget = await Budget.findOne({
      user: userId,
      category: category._id,
      month: targetMonth,
      year: targetYear,
    });

    if (!existingBudget) {
      return {
        status: 'error',
        message: `No budget found for "${category.name}" in ${MONTH_NAMES[targetMonth - 1]} ${targetYear}.`,
      };
    }

    const periodStr = `${MONTH_NAMES[targetMonth - 1]} ${targetYear}`;
    return this._createProposalRecord(userId, {
      actionType: 'DELETE_BUDGET',
      title: `Delete ${category.name} Budget (${periodStr})`,
      description: `Remove the monthly budget limit of $${existingBudget.amountLimit.toFixed(2)} for "${category.name}" in ${periodStr}.`,
      financialImpact: `-$${existingBudget.amountLimit.toFixed(2)}/mo tracked budget target`,
      parameters: {
        budgetId: existingBudget._id.toString(),
        categoryName: category.name,
        month: targetMonth,
        year: targetYear,
      },
      diff: {
        before: {
          exists: true,
          amountLimit: existingBudget.amountLimit,
          summary: `$${existingBudget.amountLimit.toFixed(2)}/mo`,
        },
        after: {
          exists: false,
          summary: 'Removed',
        },
      },
      message: `I have prepared a proposal to delete your ${category.name} budget for ${periodStr}. Click "Approve & Apply" to confirm.`,
      context,
    });
  }

  // ─── Category Proposals ───────────────────────────────────────────────────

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

    const existing = await Category.findOne({
      name: { $regex: new RegExp(`^${escapeRegex(name.trim())}$`, 'i') },
      $or: [{ user: null }, { user: userId }],
    });

    if (existing) {
      return {
        status: 'error',
        message: `Category "${name.trim()}" already exists.`,
      };
    }

    return this._createProposalRecord(userId, {
      actionType: 'CREATE_CATEGORY',
      title: `Create Custom ${cleanType === 'expense' ? 'Expense' : 'Income'} Category "${name.trim()}"`,
      description: `Create a new custom ${cleanType} category "${name.trim()}" with icon "${cleanIcon}" and color "${cleanColor}".`,
      financialImpact: `New custom ${cleanType} category for transaction classification`,
      parameters: {
        name: name.trim(),
        type: cleanType,
        color: cleanColor,
        icon: cleanIcon,
      },
      diff: {
        before: {
          exists: false,
          summary: 'Does not exist',
        },
        after: {
          exists: true,
          name: name.trim(),
          type: cleanType,
          color: cleanColor,
          icon: cleanIcon,
          summary: `${name.trim()} (${cleanType})`,
        },
      },
      message: `I have prepared a proposal to create the "${name.trim()}" category. Explicit user approval is required to create this category.`,
      context,
    });
  }

  async proposeCategoryDeletion(userId, options = {}) {
    const { categoryName, context = {} } = options;
    if (!categoryName || !categoryName.trim()) {
      return { status: 'error', message: 'Category name is required.' };
    }

    const category = await Category.findOne({
      name: { $regex: new RegExp(`^${escapeRegex(categoryName.trim())}$`, 'i') },
      $or: [{ user: null }, { user: userId }],
    });

    if (!category) {
      return { status: 'error', message: `Category "${categoryName.trim()}" was not found.` };
    }

    if (!category.isCustom || category.user === null) {
      return {
        status: 'error',
        message: `"${category.name}" is a system default category and cannot be deleted.`,
      };
    }

    return this._createProposalRecord(userId, {
      actionType: 'DELETE_CATEGORY',
      title: `Delete Custom Category "${category.name}"`,
      description: `Delete custom ${category.type} category "${category.name}".`,
      financialImpact: `Removes custom ${category.type} category`,
      parameters: {
        categoryId: category._id.toString(),
        name: category.name,
        type: category.type,
      },
      diff: {
        before: {
          exists: true,
          summary: `${category.name} (${category.type})`,
        },
        after: {
          exists: false,
          summary: 'Deleted',
        },
      },
      message: `I have prepared a proposal to delete custom category "${category.name}". Click "Approve & Apply" to confirm.`,
      context,
    });
  }

  // ─── Expense Proposals ────────────────────────────────────────────────────

  async proposeExpenseCreation(userId, options = {}) {
    const { title, amount, categoryName, date, paymentMethod, notes, context = {} } = options;

    if (!title || typeof title !== 'string' || !title.trim()) {
      return { status: 'error', message: 'Expense title is required.' };
    }

    const parsedAmount = parseFloat(amount);
    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      return { status: 'error', message: 'Expense amount must be a positive number.' };
    }

    const resolvedCatName = categoryName && categoryName.trim() ? categoryName.trim() : 'Other';
    let { category, error } = await this._resolveCategory(userId, resolvedCatName, 'expense');
    if (error && !categoryName) {
      // Fallback to any available expense category if user omitted categoryName and "Other" doesn't exist
      const fallbackCat = await Category.findOne({
        $or: [{ user: null }, { user: userId }],
        type: 'expense',
      });
      if (fallbackCat) {
        category = fallbackCat;
        error = null;
      }
    }
    if (error) {
      return { status: 'error', message: error };
    }

    const cleanMethod = PAYMENT_METHODS.includes(paymentMethod) ? paymentMethod : 'debit_card';
    const targetDate = date ? new Date(date) : new Date();
    if (Number.isNaN(targetDate.getTime())) {
      return { status: 'error', message: `Invalid date "${date}". Use YYYY-MM-DD format.` };
    }

    const cleanTitle = title.trim();
    const dateStr = formatShortDate(targetDate);

    return this._createProposalRecord(userId, {
      actionType: 'CREATE_EXPENSE',
      title: `Add Expense: "${cleanTitle}" ($${parsedAmount.toFixed(2)})`,
      description: `Log a $${parsedAmount.toFixed(2)} expense for "${cleanTitle}" under "${category.name}" on ${dateStr} (${cleanMethod.replace('_', ' ')}).`,
      financialImpact: `+$${parsedAmount.toFixed(2)} recorded expenses`,
      parameters: {
        title: cleanTitle,
        amount: parsedAmount,
        categoryId: category._id.toString(),
        categoryName: category.name,
        date: targetDate.toISOString(),
        paymentMethod: cleanMethod,
        notes: notes ? String(notes).trim().slice(0, 500) : '',
      },
      diff: {
        before: {
          exists: false,
          summary: 'Not recorded',
        },
        after: {
          exists: true,
          summary: `${cleanTitle} · $${parsedAmount.toFixed(2)} (${category.name})`,
        },
      },
      message: `I have prepared a proposal to add expense "${cleanTitle}" ($${parsedAmount.toFixed(2)} in ${category.name}). Click "Approve & Apply" to save it.`,
      context,
    });
  }

  async proposeExpenseUpdate(userId, options = {}) {
    const {
      expenseId,
      searchTitle,
      amount,
      month,
      year,
      newTitle,
      newAmount,
      newCategoryName,
      newDate,
      newPaymentMethod,
      newNotes,
      context = {},
    } = options;

    const { doc, error } = await this._findExpenseRecord(userId, {
      expenseId,
      title: searchTitle,
      amount,
      month,
      year,
    });
    if (error) return { status: 'error', message: error };

    const updateData = {};
    const changes = [];

    if (newTitle && newTitle.trim()) {
      updateData.title = newTitle.trim();
      changes.push(`title "${doc.title}" -> "${updateData.title}"`);
    }
    if (newAmount !== undefined && newAmount !== null) {
      const parsed = parseFloat(newAmount);
      if (Number.isNaN(parsed) || parsed <= 0) {
        return { status: 'error', message: 'New expense amount must be a positive number.' };
      }
      updateData.amount = parsed;
      changes.push(`amount $${doc.amount.toFixed(2)} -> $${parsed.toFixed(2)}`);
    }
    if (newCategoryName && newCategoryName.trim()) {
      const catRes = await this._resolveCategory(userId, newCategoryName, 'expense');
      if (catRes.error) return { status: 'error', message: catRes.error };
      updateData.category = catRes.category._id.toString();
      changes.push(`category "${doc.category?.name || 'Uncategorized'}" -> "${catRes.category.name}"`);
    }
    if (newDate) {
      const d = new Date(newDate);
      if (Number.isNaN(d.getTime())) {
        return { status: 'error', message: `Invalid newDate "${newDate}".` };
      }
      updateData.date = d.toISOString();
      changes.push(`date ${formatShortDate(doc.date)} -> ${formatShortDate(d)}`);
    }
    if (newPaymentMethod) {
      if (!PAYMENT_METHODS.includes(newPaymentMethod)) {
        return {
          status: 'error',
          message: `Invalid paymentMethod. Choose one of: ${PAYMENT_METHODS.join(', ')}`,
        };
      }
      updateData.paymentMethod = newPaymentMethod;
      changes.push(`method -> ${newPaymentMethod.replace('_', ' ')}`);
    }
    if (newNotes !== undefined) {
      updateData.notes = String(newNotes).trim().slice(0, 500);
      changes.push('updated notes');
    }

    if (changes.length === 0) {
      return { status: 'error', message: 'No updated fields were provided for the expense.' };
    }

    const oldAmt = doc.amount;
    const nextAmt = updateData.amount !== undefined ? updateData.amount : oldAmt;
    const delta = nextAmt - oldAmt;
    const impactStr =
      delta === 0
        ? 'Updates expense metadata (no net balance change)'
        : `${delta > 0 ? '+' : '-'}$${Math.abs(delta).toFixed(2)} net expense adjustment`;

    return this._createProposalRecord(userId, {
      actionType: 'UPDATE_EXPENSE',
      title: `Update Expense: "${doc.title}"`,
      description: `Modify expense "${doc.title}": ${changes.join(', ')}.`,
      financialImpact: impactStr,
      parameters: {
        expenseId: doc._id.toString(),
        updateData,
      },
      diff: {
        before: {
          exists: true,
          summary: `${doc.title} · $${doc.amount.toFixed(2)} (${doc.category?.name || 'Expense'})`,
        },
        after: {
          exists: true,
          summary: `${updateData.title || doc.title} · $${nextAmt.toFixed(2)}`,
        },
      },
      message: `I have prepared a proposal to update expense "${doc.title}". Click "Approve & Apply" to confirm.`,
      context,
    });
  }

  async proposeExpenseDeletion(userId, options = {}) {
    const { expenseId, title, amount, month, year, context = {} } = options;

    const { doc, error } = await this._findExpenseRecord(userId, {
      expenseId,
      title,
      amount,
      month,
      year,
    });
    if (error) return { status: 'error', message: error };

    return this._createProposalRecord(userId, {
      actionType: 'DELETE_EXPENSE',
      title: `Delete Expense: "${doc.title}" ($${doc.amount.toFixed(2)})`,
      description: `Permanently delete expense "${doc.title}" ($${doc.amount.toFixed(2)} on ${formatShortDate(doc.date)}, category: ${doc.category?.name || 'Uncategorized'}).`,
      financialImpact: `-$${doc.amount.toFixed(2)} recorded expenses`,
      parameters: {
        expenseId: doc._id.toString(),
        title: doc.title,
        amount: doc.amount,
      },
      diff: {
        before: {
          exists: true,
          summary: `${doc.title} · $${doc.amount.toFixed(2)} (${formatShortDate(doc.date)})`,
        },
        after: {
          exists: false,
          summary: 'Deleted',
        },
      },
      message: `I have prepared a proposal to delete expense "${doc.title}" ($${doc.amount.toFixed(2)}). Click "Approve & Apply" to confirm.`,
      context,
    });
  }

  // ─── Income Proposals ─────────────────────────────────────────────────────

  async proposeIncomeCreation(userId, options = {}) {
    const { source, amount, categoryName, date, notes, context = {} } = options;

    if (!source || typeof source !== 'string' || !source.trim()) {
      return { status: 'error', message: 'Income source is required.' };
    }

    const parsedAmount = parseFloat(amount);
    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      return { status: 'error', message: 'Income amount must be a positive number.' };
    }

    const resolvedCatName = categoryName && categoryName.trim() ? categoryName.trim() : 'Salary';
    let { category, error } = await this._resolveCategory(userId, resolvedCatName, 'income');
    if (error && !categoryName) {
      const fallbackCat = await Category.findOne({
        $or: [{ user: null }, { user: userId }],
        type: 'income',
      });
      if (fallbackCat) {
        category = fallbackCat;
        error = null;
      }
    }
    if (error) {
      return { status: 'error', message: error };
    }

    const targetDate = date ? new Date(date) : new Date();
    if (Number.isNaN(targetDate.getTime())) {
      return { status: 'error', message: `Invalid date "${date}". Use YYYY-MM-DD format.` };
    }

    const cleanSource = source.trim();
    const dateStr = formatShortDate(targetDate);

    return this._createProposalRecord(userId, {
      actionType: 'CREATE_INCOME',
      title: `Add Income: "${cleanSource}" ($${parsedAmount.toFixed(2)})`,
      description: `Log $${parsedAmount.toFixed(2)} income from "${cleanSource}" under "${category.name}" on ${dateStr}.`,
      financialImpact: `+$${parsedAmount.toFixed(2)} recorded income`,
      parameters: {
        source: cleanSource,
        amount: parsedAmount,
        categoryId: category._id.toString(),
        categoryName: category.name,
        date: targetDate.toISOString(),
        notes: notes ? String(notes).trim().slice(0, 500) : '',
      },
      diff: {
        before: {
          exists: false,
          summary: 'Not recorded',
        },
        after: {
          exists: true,
          summary: `${cleanSource} · $${parsedAmount.toFixed(2)} (${category.name})`,
        },
      },
      message: `I have prepared a proposal to add income "${cleanSource}" ($${parsedAmount.toFixed(2)} in ${category.name}). Click "Approve & Apply" to save it.`,
      context,
    });
  }

  async proposeIncomeUpdate(userId, options = {}) {
    const {
      incomeId,
      searchSource,
      amount,
      month,
      year,
      newSource,
      newAmount,
      newCategoryName,
      newDate,
      newNotes,
      context = {},
    } = options;

    const { doc, error } = await this._findIncomeRecord(userId, {
      incomeId,
      source: searchSource,
      amount,
      month,
      year,
    });
    if (error) return { status: 'error', message: error };

    const updateData = {};
    const changes = [];

    if (newSource && newSource.trim()) {
      updateData.source = newSource.trim();
      changes.push(`source "${doc.source}" -> "${updateData.source}"`);
    }
    if (newAmount !== undefined && newAmount !== null) {
      const parsed = parseFloat(newAmount);
      if (Number.isNaN(parsed) || parsed <= 0) {
        return { status: 'error', message: 'New income amount must be a positive number.' };
      }
      updateData.amount = parsed;
      changes.push(`amount $${doc.amount.toFixed(2)} -> $${parsed.toFixed(2)}`);
    }
    if (newCategoryName && newCategoryName.trim()) {
      const catRes = await this._resolveCategory(userId, newCategoryName, 'income');
      if (catRes.error) return { status: 'error', message: catRes.error };
      updateData.category = catRes.category._id.toString();
      changes.push(`category "${doc.category?.name || 'Uncategorized'}" -> "${catRes.category.name}"`);
    }
    if (newDate) {
      const d = new Date(newDate);
      if (Number.isNaN(d.getTime())) {
        return { status: 'error', message: `Invalid newDate "${newDate}".` };
      }
      updateData.date = d.toISOString();
      changes.push(`date ${formatShortDate(doc.date)} -> ${formatShortDate(d)}`);
    }
    if (newNotes !== undefined) {
      updateData.notes = String(newNotes).trim().slice(0, 500);
      changes.push('updated notes');
    }

    if (changes.length === 0) {
      return { status: 'error', message: 'No updated fields were provided for the income record.' };
    }

    const oldAmt = doc.amount;
    const nextAmt = updateData.amount !== undefined ? updateData.amount : oldAmt;
    const delta = nextAmt - oldAmt;
    const impactStr =
      delta === 0
        ? 'Updates income metadata (no net balance change)'
        : `${delta > 0 ? '+' : '-'}$${Math.abs(delta).toFixed(2)} net income adjustment`;

    return this._createProposalRecord(userId, {
      actionType: 'UPDATE_INCOME',
      title: `Update Income: "${doc.source}"`,
      description: `Modify income "${doc.source}": ${changes.join(', ')}.`,
      financialImpact: impactStr,
      parameters: {
        incomeId: doc._id.toString(),
        updateData,
      },
      diff: {
        before: {
          exists: true,
          summary: `${doc.source} · $${doc.amount.toFixed(2)} (${doc.category?.name || 'Income'})`,
        },
        after: {
          exists: true,
          summary: `${updateData.source || doc.source} · $${nextAmt.toFixed(2)}`,
        },
      },
      message: `I have prepared a proposal to update income "${doc.source}". Click "Approve & Apply" to confirm.`,
      context,
    });
  }

  async proposeIncomeDeletion(userId, options = {}) {
    const { incomeId, source, amount, month, year, context = {} } = options;

    const { doc, error } = await this._findIncomeRecord(userId, {
      incomeId,
      source,
      amount,
      month,
      year,
    });
    if (error) return { status: 'error', message: error };

    return this._createProposalRecord(userId, {
      actionType: 'DELETE_INCOME',
      title: `Delete Income: "${doc.source}" ($${doc.amount.toFixed(2)})`,
      description: `Permanently delete income "${doc.source}" ($${doc.amount.toFixed(2)} on ${formatShortDate(doc.date)}, category: ${doc.category?.name || 'Uncategorized'}).`,
      financialImpact: `-$${doc.amount.toFixed(2)} recorded income`,
      parameters: {
        incomeId: doc._id.toString(),
        source: doc.source,
        amount: doc.amount,
      },
      diff: {
        before: {
          exists: true,
          summary: `${doc.source} · $${doc.amount.toFixed(2)} (${formatShortDate(doc.date)})`,
        },
        after: {
          exists: false,
          summary: 'Deleted',
        },
      },
      message: `I have prepared a proposal to delete income "${doc.source}" ($${doc.amount.toFixed(2)}). Click "Approve & Apply" to confirm.`,
      context,
    });
  }

  // ─── Recurring Transaction Proposals ──────────────────────────────────────

  async proposeRecurringCreation(userId, options = {}) {
    const {
      title,
      amount,
      type,
      categoryName,
      frequency = 'monthly',
      nextDueDate,
      description,
      context = {},
    } = options;

    if (!title || typeof title !== 'string' || !title.trim()) {
      return { status: 'error', message: 'Title is required for a recurring transaction.' };
    }

    const parsedAmount = parseFloat(amount);
    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      return { status: 'error', message: 'Recurring amount must be a positive number.' };
    }

    const cleanType = String(type || '').trim().toLowerCase();
    if (!['expense', 'income'].includes(cleanType)) {
      return { status: 'error', message: 'Recurring type must be "expense" or "income".' };
    }

    const cleanFreq = String(frequency || 'monthly').trim().toLowerCase();
    if (!RECURRING_FREQUENCIES.includes(cleanFreq)) {
      return {
        status: 'error',
        message: `Frequency must be one of: ${RECURRING_FREQUENCIES.join(', ')}.`,
      };
    }

    const { category, error } = await this._resolveCategory(userId, categoryName, cleanType);
    if (error) {
      return { status: 'error', message: error };
    }

    const dueDate = nextDueDate ? new Date(nextDueDate) : new Date();
    if (Number.isNaN(dueDate.getTime())) {
      return { status: 'error', message: `Invalid nextDueDate "${nextDueDate}".` };
    }

    const cleanTitle = title.trim();

    return this._createProposalRecord(userId, {
      actionType: 'CREATE_RECURRING',
      title: `Add Recurring ${cleanType === 'expense' ? 'Expense' : 'Income'}: "${cleanTitle}"`,
      description: `Schedule recurring ${cleanFreq} ${cleanType} "${cleanTitle}" of $${parsedAmount.toFixed(2)} in "${category.name}" starting ${formatShortDate(dueDate)}.`,
      financialImpact: `${cleanType === 'expense' ? '-' : '+'}$${parsedAmount.toFixed(2)}/${cleanFreq}`,
      parameters: {
        title: cleanTitle,
        amount: parsedAmount,
        type: cleanType,
        categoryId: category._id.toString(),
        categoryName: category.name,
        frequency: cleanFreq,
        nextDueDate: dueDate.toISOString(),
        description: description ? String(description).trim().slice(0, 250) : '',
      },
      diff: {
        before: {
          exists: false,
          summary: 'Not scheduled',
        },
        after: {
          exists: true,
          summary: `${cleanTitle} · $${parsedAmount.toFixed(2)}/${cleanFreq} (${cleanType})`,
        },
      },
      message: `I have prepared a proposal to create recurring ${cleanType} "${cleanTitle}" ($${parsedAmount.toFixed(2)}/${cleanFreq}). Click "Approve & Apply" to confirm.`,
      context,
    });
  }

  async proposeRecurringDeletion(userId, options = {}) {
    const { recurringId, title, type, context = {} } = options;

    const { doc, error } = await this._findRecurringRecord(userId, { recurringId, title, type });
    if (error) return { status: 'error', message: error };

    return this._createProposalRecord(userId, {
      actionType: 'DELETE_RECURRING',
      title: `Delete Recurring: "${doc.title}"`,
      description: `Remove recurring ${doc.frequency} ${doc.type} "${doc.title}" ($${doc.amount.toFixed(2)}).`,
      financialImpact: `Stops future auto-generated $${doc.amount.toFixed(2)}/${doc.frequency} entries`,
      parameters: {
        recurringId: doc._id.toString(),
        title: doc.title,
      },
      diff: {
        before: {
          exists: true,
          summary: `${doc.title} · $${doc.amount.toFixed(2)}/${doc.frequency}`,
        },
        after: {
          exists: false,
          summary: 'Deleted',
        },
      },
      message: `I have prepared a proposal to delete recurring ${doc.type} "${doc.title}". Click "Approve & Apply" to confirm.`,
      context,
    });
  }

  // ─── Financial Preferences Proposal ───────────────────────────────────────

  async proposePreferencesUpdate(userId, options = {}) {
    const {
      monthlySavingsGoal,
      primaryCurrency,
      riskTolerance,
      customFinancialNotes,
      context = {},
    } = options;

    const updates = {};
    const changes = [];
    const current = await preferenceService.getPreferences(userId);

    if (monthlySavingsGoal !== undefined && monthlySavingsGoal !== null) {
      const goal = Number(monthlySavingsGoal);
      if (Number.isNaN(goal) || goal < 0) {
        return { status: 'error', message: 'Monthly savings goal must be a non-negative number.' };
      }
      updates.monthlySavingsGoal = goal;
      changes.push(`savings goal $${Number(current.monthlySavingsGoal || 0).toFixed(0)} -> $${goal.toFixed(0)}`);
    }
    if (primaryCurrency && primaryCurrency.trim()) {
      updates.primaryCurrency = primaryCurrency.trim().toUpperCase().slice(0, 10);
      changes.push(`currency ${current.primaryCurrency || 'USD'} -> ${updates.primaryCurrency}`);
    }
    if (riskTolerance && riskTolerance.trim()) {
      const risk = riskTolerance.trim().toLowerCase();
      if (!['conservative', 'moderate', 'aggressive'].includes(risk)) {
        return { status: 'error', message: 'Risk tolerance must be conservative, moderate, or aggressive.' };
      }
      updates.riskTolerance = risk;
      changes.push(`risk ${current.riskTolerance || 'moderate'} -> ${risk}`);
    }
    if (customFinancialNotes !== undefined) {
      updates.customFinancialNotes = String(customFinancialNotes).trim().slice(0, 500);
      changes.push('updated financial notes');
    }

    if (changes.length === 0) {
      return { status: 'error', message: 'No preference updates were provided.' };
    }

    return this._createProposalRecord(userId, {
      actionType: 'UPDATE_PREFERENCES',
      title: 'Update Financial Memory & Preferences',
      description: `Update stored preferences: ${changes.join(', ')}.`,
      financialImpact: 'Updates personalized AI financial goals and guidance',
      parameters: { updates },
      diff: {
        before: {
          exists: true,
          summary: `${current.primaryCurrency || 'USD'} · Goal $${Number(current.monthlySavingsGoal || 0).toFixed(0)} · ${current.riskTolerance || 'moderate'}`,
        },
        after: {
          exists: true,
          summary: `${updates.primaryCurrency || current.primaryCurrency || 'USD'} · Goal $${Number(updates.monthlySavingsGoal ?? current.monthlySavingsGoal ?? 0).toFixed(0)} · ${updates.riskTolerance || current.riskTolerance || 'moderate'}`,
        },
      },
      message: `I have prepared a proposal to update your financial preferences (${changes.join(', ')}). Click "Approve & Apply" to save.`,
      context,
    });
  }

  /**
   * Executes an approved proposal after rigorous cryptographic token and state verification.
   */
  async executeProposal(userId, payload = {}) {
    const { proposalId, token, ipAddress = '127.0.0.1', userAgent = 'Web Client' } = payload;

    if (!proposalId || !token) {
      throw new AppError('Both proposalId and signed token are required for execution.', 400);
    }

    // 1. Cryptographic token verification (tamper detection & ownership)
    const verification = verifyProposalToken(token, proposalId, userId);
    if (!verification.valid) {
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
    const executors = {
      CREATE_BUDGET: (params) =>
        budgetService.createOrUpdateBudget(userId, {
          category: params.categoryId,
          amountLimit: params.amountLimit,
          month: params.month,
          year: params.year,
        }),
      UPDATE_BUDGET_LIMIT: (params) =>
        budgetService.createOrUpdateBudget(userId, {
          category: params.categoryId,
          amountLimit: params.amountLimit,
          month: params.month,
          year: params.year,
        }),
      DELETE_BUDGET: async (params) => {
        await budgetService.deleteBudget(userId, params.budgetId);
        return { deleted: true, budgetId: params.budgetId };
      },
      CREATE_CATEGORY: (params) =>
        categoryService.createCustomCategory(userId, {
          name: params.name,
          type: params.type,
          color: params.color,
          icon: params.icon,
        }),
      DELETE_CATEGORY: async (params) => {
        await categoryService.deleteCustomCategory(userId, params.categoryId);
        return { deleted: true, categoryId: params.categoryId };
      },
      CREATE_EXPENSE: (params) =>
        expenseService.createExpense(userId, {
          title: params.title,
          amount: params.amount,
          category: params.categoryId,
          date: params.date ? new Date(params.date) : new Date(),
          paymentMethod: params.paymentMethod,
          notes: params.notes,
        }),
      UPDATE_EXPENSE: (params) =>
        expenseService.updateExpense(userId, params.expenseId, params.updateData),
      DELETE_EXPENSE: async (params) => {
        await expenseService.deleteExpense(userId, params.expenseId);
        return { deleted: true, expenseId: params.expenseId };
      },
      CREATE_INCOME: (params) =>
        incomeService.createIncome(userId, {
          source: params.source,
          amount: params.amount,
          category: params.categoryId,
          date: params.date ? new Date(params.date) : new Date(),
          notes: params.notes,
        }),
      UPDATE_INCOME: (params) =>
        incomeService.updateIncome(userId, params.incomeId, params.updateData),
      DELETE_INCOME: async (params) => {
        await incomeService.deleteIncome(userId, params.incomeId);
        return { deleted: true, incomeId: params.incomeId };
      },
      CREATE_RECURRING: (params) =>
        recurringService.createRecurring(userId, {
          title: params.title,
          amount: params.amount,
          type: params.type,
          category: params.categoryId,
          frequency: params.frequency,
          nextDueDate: params.nextDueDate ? new Date(params.nextDueDate) : new Date(),
          description: params.description,
        }),
      DELETE_RECURRING: (params) =>
        recurringService.deleteRecurring(userId, params.recurringId),
      UPDATE_PREFERENCES: (params) =>
        preferenceService.updatePreferences(userId, params.updates),
    };

    const executor = executors[proposal.actionType];
    if (!executor) {
      throw new AppError(`Unsupported action type: ${proposal.actionType}`, 400);
    }

    let result = null;
    try {
      result = await executor(proposal.parameters || {});
    } catch (execError) {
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
