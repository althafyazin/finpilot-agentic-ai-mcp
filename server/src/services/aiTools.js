const { tool } = require('@langchain/core/tools');
const { z } = require('zod');
const Category = require('../models/Category');
const Budget = require('../models/Budget');
const expenseService = require('./expenseService');
const incomeService = require('./incomeService');
const budgetService = require('./budgetService');
const dashboardService = require('./dashboardService');
const calendarService = require('./calendarService');
const driveService = require('./driveService');
const proposalService = require('./proposalService');
const recurringService = require('./recurringService');
const { isolateUntrustedText, capToolOutput } = require('../utils/aiGuardrails');

/**
 * AI Tool Definitions for FinanceFlow.
 *
 * Architecture Decision: Each tool is a thin wrapper around an existing service method.
 * The userId is NOT a tool parameter — it is injected by the caller (aiService) from
 * the authenticated JWT session. This prevents the LLM from accessing other users' data.
 *
 * Why this pattern matters (for interviews):
 * - Zero business logic duplication: tools call existing services
 * - Security by construction: userId comes from auth middleware, not LLM output
 * - Testable: each tool can be tested independently with a mock userId
 * - LangChain compatible: uses the `tool()` factory with Zod schemas
 */

/**
 * Creates all AI tools bound to a specific authenticated user.
 * This factory function is called per-request so each tool is scoped to req.user._id.
 *
 * @param {String} userId - Authenticated user's MongoDB ObjectId (from JWT)
 * @returns {Array} Array of LangChain tool instances
 */
function createToolsForUser(userId) {
  // ─── Tool 1: Get Monthly Expenses ───────────────────────────────────
  const getExpensesTool = tool(
    async ({ month, year, categoryName }) => {
      try {
        const now = new Date();
        const targetMonth = month || now.getMonth() + 1;
        const targetYear = year || now.getFullYear();

        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const periodStr = `${monthNames[targetMonth - 1]} ${targetYear}`;

        // Build date range for the target month (anchored to UTC)
        const startDate = new Date(Date.UTC(targetYear, targetMonth - 1, 1, 0, 0, 0, 0));
        const endDate = new Date(Date.UTC(targetYear, targetMonth, 0, 23, 59, 59, 999));

        let categoryId = undefined;
        let matchedCategoryName = undefined;

        if (categoryName && typeof categoryName === 'string' && categoryName.trim()) {
          const trimmed = categoryName.trim();
          const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const categoryDoc = await Category.findOne({
            name: { $regex: new RegExp(`^${escaped}$`, 'i') },
            $or: [{ user: null }, { user: userId }],
            type: 'expense',
          });

          if (!categoryDoc) {
            const availableCategories = await Category.find({
              $or: [{ user: null }, { user: userId }],
              type: 'expense',
            }).select('name');
            const availableNames = availableCategories.map((c) => c.name);

            return JSON.stringify({
              period: periodStr,
              filterCategory: trimmed,
              matched: false,
              message: `No expense category named "${trimmed}" was found. Available expense categories: ${availableNames.join(', ')}`,
              totalExpenseAmount: 0,
              expenseCount: 0,
              topExpenses: [],
            });
          }

          categoryId = categoryDoc._id;
          matchedCategoryName = categoryDoc.name;
        }

        const result = await expenseService.getExpenses(userId, {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
          categoryId,
          limit: 100, // Retrieve all for the month (reasonable upper bound)
          sortBy: 'amount',
          sortOrder: 'desc',
        });

        return capToolOutput(JSON.stringify({
          period: periodStr,
          category: matchedCategoryName || 'All',
          totalExpenseAmount: result.summary.totalExpenseAmount,
          expenseCount: result.pagination.totalRecords,
          topExpenses: result.expenses.slice(0, 10).map(e => ({
            id: e._id?.toString(),
            title: isolateUntrustedText(e.title),
            amount: e.amount,
            category: e.category?.name || 'Uncategorized',
            date: e.date,
          })),
        }));
      } catch (error) {
        return JSON.stringify({ error: error.message });
      }
    },
    {
      name: 'get_expenses',
      description: 'Retrieves the user\'s expense transactions for a specific month and year, including total amount and top expenses by amount. Can be filtered by category name. Defaults to the current month if month/year not specified.',
      schema: z.object({
        month: z.number().min(1).max(12).optional().describe('Month number (1-12). Defaults to current month.'),
        year: z.number().min(2020).max(2030).optional().describe('Year (e.g., 2026). Defaults to current year.'),
        categoryName: z.string().optional().describe('Optional category name to filter by (e.g., "Food", "Entertainment", "Housing")'),
      }),
    }
  );

  // ─── Tool 2: Get Monthly Income ─────────────────────────────────────
  const getIncomeTool = tool(
    async ({ month, year }) => {
      try {
        const now = new Date();
        const targetMonth = month || now.getMonth() + 1;
        const targetYear = year || now.getFullYear();

        const startDate = new Date(Date.UTC(targetYear, targetMonth - 1, 1, 0, 0, 0, 0));
        const endDate = new Date(Date.UTC(targetYear, targetMonth, 0, 23, 59, 59, 999));

        const result = await incomeService.getIncomes(userId, {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
          limit: 100,
          sortBy: 'amount',
          sortOrder: 'desc',
        });

        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

        return capToolOutput(JSON.stringify({
          period: `${monthNames[targetMonth - 1]} ${targetYear}`,
          totalIncomeAmount: result.summary.totalIncomeAmount,
          incomeCount: result.pagination.totalRecords,
          incomeSources: result.incomes.slice(0, 10).map(i => ({
            id: i._id?.toString(),
            source: isolateUntrustedText(i.source),
            amount: i.amount,
            category: i.category?.name || 'Uncategorized',
            date: i.date,
          })),
        }));
      } catch (error) {
        return JSON.stringify({ error: error.message });
      }
    },
    {
      name: 'get_income',
      description: 'Retrieves the user\'s income records for a specific month and year, including total amount and income sources. Defaults to the current month.',
      schema: z.object({
        month: z.number().min(1).max(12).optional().describe('Month number (1-12). Defaults to current month.'),
        year: z.number().min(2020).max(2030).optional().describe('Year (e.g., 2026). Defaults to current year.'),
      }),
    }
  );

  // ─── Tool 3: Get Financial Summary ──────────────────────────────────
  const getFinancialSummaryTool = tool(
    async () => {
      try {
        const summary = await dashboardService.getFinancialSummary(userId);
        return JSON.stringify(summary);
      } catch (error) {
        return JSON.stringify({ error: error.message });
      }
    },
    {
      name: 'get_financial_summary',
      description: 'Retrieves the user\'s overall financial summary including lifetime totals (income, expense, net savings, savings rate), current month figures, and month-over-month growth percentages. Use this for broad financial overview questions.',
      schema: z.object({}),
    }
  );

  // ─── Tool 4: Get Budget Status ──────────────────────────────────────
  const getBudgetStatusTool = tool(
    async ({ month, year }) => {
      try {
        const result = await budgetService.getBudgetsWithProgress(userId, month, year);

        return JSON.stringify({
          period: `${month || new Date().getMonth() + 1}/${year || new Date().getFullYear()}`,
          budgets: result.budgets.map(b => ({
            category: b.category?.name || 'Unknown',
            amountLimit: b.amountLimit,
            spentAmount: b.spentAmount,
            remainingAmount: b.remainingAmount,
            percentageUsed: b.percentageUsed,
            status: b.status,
          })),
          summary: result.summary,
        });
      } catch (error) {
        return JSON.stringify({ error: error.message });
      }
    },
    {
      name: 'get_budget_status',
      description: 'Retrieves the user\'s budget targets and real-time spending progress for a specific month/year. Shows each budget category\'s limit, amount spent, remaining amount, percentage used, and status (normal/warning/exceeded). Defaults to current month.',
      schema: z.object({
        month: z.number().min(1).max(12).optional().describe('Month number (1-12). Defaults to current month.'),
        year: z.number().min(2020).max(2030).optional().describe('Year (e.g., 2026). Defaults to current year.'),
      }),
    }
  );

  // ─── Tool 5: Get Category Breakdown ─────────────────────────────────
  const getCategoryBreakdownTool = tool(
    async ({ monthsBack }) => {
      try {
        const chartData = await dashboardService.getChartData(userId, monthsBack || 1);

        return JSON.stringify({
          categoryBreakdown: chartData.categoryBreakdown.map(c => ({
            name: c.name,
            totalAmount: c.totalAmount,
            percentage: c.percentage,
          })),
          monthlyTrends: chartData.monthlyTrends,
        });
      } catch (error) {
        return JSON.stringify({ error: error.message });
      }
    },
    {
      name: 'get_category_breakdown',
      description: 'Retrieves expense breakdown by category (showing each category\'s total amount and percentage of total spending) and monthly income vs expense trends. Use this to understand WHERE money is being spent.',
      schema: z.object({
        monthsBack: z.number().min(1).max(12).optional().describe('Number of months to include in the trend data (default: 1, max: 12).'),
      }),
    }
  );

  // ─── Tool 6: Compare Financial Periods ─────────────────────────────
  const comparePeriodsTool = tool(
    async ({ baseMonth, baseYear, targetMonth, targetYear }) => {
      try {
        const now = new Date();
        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

        // Target period defaults to current month
        const tMonth = targetMonth || now.getMonth() + 1;
        const tYear = targetYear || now.getFullYear();

        // Base period defaults to previous month relative to target
        let bMonth = baseMonth;
        let bYear = baseYear;
        if (!bMonth || !bYear) {
          if (tMonth === 1) {
            bMonth = 12;
            bYear = tYear - 1;
          } else {
            bMonth = tMonth - 1;
            bYear = tYear;
          }
        }

        const baseStart = new Date(Date.UTC(bYear, bMonth - 1, 1, 0, 0, 0, 0));
        const baseEnd = new Date(Date.UTC(bYear, bMonth, 0, 23, 59, 59, 999));

        const targetStart = new Date(Date.UTC(tYear, tMonth - 1, 1, 0, 0, 0, 0));
        const targetEnd = new Date(Date.UTC(tYear, tMonth, 0, 23, 59, 59, 999));

        // Fetch Base & Target data in parallel
        const [baseExpenses, baseIncomes, targetExpenses, targetIncomes] = await Promise.all([
          expenseService.getExpenses(userId, {
            startDate: baseStart.toISOString(),
            endDate: baseEnd.toISOString(),
            limit: 500,
          }),
          incomeService.getIncomes(userId, {
            startDate: baseStart.toISOString(),
            endDate: baseEnd.toISOString(),
            limit: 500,
          }),
          expenseService.getExpenses(userId, {
            startDate: targetStart.toISOString(),
            endDate: targetEnd.toISOString(),
            limit: 500,
          }),
          incomeService.getIncomes(userId, {
            startDate: targetStart.toISOString(),
            endDate: targetEnd.toISOString(),
            limit: 500,
          }),
        ]);

        const baseTotalExp = baseExpenses.summary.totalExpenseAmount || 0;
        const targetTotalExp = targetExpenses.summary.totalExpenseAmount || 0;
        const expDiff = Number((targetTotalExp - baseTotalExp).toFixed(2));
        const expPctChange = baseTotalExp > 0
          ? Number((((targetTotalExp - baseTotalExp) / baseTotalExp) * 100).toFixed(1))
          : (targetTotalExp > 0 ? 100 : 0);

        const baseTotalInc = baseIncomes.summary.totalIncomeAmount || 0;
        const targetTotalInc = targetIncomes.summary.totalIncomeAmount || 0;
        const incDiff = Number((targetTotalInc - baseTotalInc).toFixed(2));
        const incPctChange = baseTotalInc > 0
          ? Number((((targetTotalInc - baseTotalInc) / baseTotalInc) * 100).toFixed(1))
          : (targetTotalInc > 0 ? 100 : 0);

        const baseSavings = Number((baseTotalInc - baseTotalExp).toFixed(2));
        const targetSavings = Number((targetTotalInc - targetTotalExp).toFixed(2));
        const savingsDiff = Number((targetSavings - baseSavings).toFixed(2));

        // Group expenses by category
        const baseCatMap = {};
        for (const exp of (baseExpenses.expenses || [])) {
          const catName = exp.category?.name || 'Uncategorized';
          baseCatMap[catName] = (baseCatMap[catName] || 0) + exp.amount;
        }

        const targetCatMap = {};
        for (const exp of (targetExpenses.expenses || [])) {
          const catName = exp.category?.name || 'Uncategorized';
          targetCatMap[catName] = (targetCatMap[catName] || 0) + exp.amount;
        }

        const allCategories = new Set([...Object.keys(baseCatMap), ...Object.keys(targetCatMap)]);
        const categoryShifts = [];

        for (const catName of allCategories) {
          const bAmount = Number((baseCatMap[catName] || 0).toFixed(2));
          const tAmount = Number((targetCatMap[catName] || 0).toFixed(2));
          const diff = Number((tAmount - bAmount).toFixed(2));
          const pct = bAmount > 0
            ? Number((((tAmount - bAmount) / bAmount) * 100).toFixed(1))
            : (tAmount > 0 ? 100 : 0);

          categoryShifts.push({
            category: catName,
            baseAmount: bAmount,
            targetAmount: tAmount,
            difference: diff,
            percentageChange: pct,
          });
        }

        // Sort by largest absolute spending shift
        categoryShifts.sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference));

        return JSON.stringify({
          basePeriod: `${monthNames[bMonth - 1]} ${bYear}`,
          targetPeriod: `${monthNames[tMonth - 1]} ${tYear}`,
          comparison: {
            expense: {
              baseAmount: baseTotalExp,
              targetAmount: targetTotalExp,
              difference: expDiff,
              percentageChange: expPctChange,
              direction: expDiff > 0 ? 'increased' : (expDiff < 0 ? 'decreased' : 'unchanged'),
            },
            income: {
              baseAmount: baseTotalInc,
              targetAmount: targetTotalInc,
              difference: incDiff,
              percentageChange: incPctChange,
              direction: incDiff > 0 ? 'increased' : (incDiff < 0 ? 'decreased' : 'unchanged'),
            },
            netSavings: {
              baseSavings,
              targetSavings,
              difference: savingsDiff,
              direction: savingsDiff > 0 ? 'improved' : (savingsDiff < 0 ? 'declined' : 'unchanged'),
            },
          },
          topCategoryShifts: categoryShifts.slice(0, 5),
        });
      } catch (error) {
        return JSON.stringify({ error: error.message });
      }
    },
    {
      name: 'compare_periods',
      description: 'Compares income, expenses, net savings, and category spending shifts between two distinct periods (months/years). Defaults to comparing the current month against the previous month if arguments are omitted.',
      schema: z.object({
        baseMonth: z.number().min(1).max(12).optional().describe('Base period month number (1-12). Defaults to previous month.'),
        baseYear: z.number().min(2020).max(2030).optional().describe('Base period year (e.g., 2026).'),
        targetMonth: z.number().min(1).max(12).optional().describe('Target period month number (1-12). Defaults to current month.'),
        targetYear: z.number().min(2020).max(2030).optional().describe('Target period year (e.g., 2026).'),
      }),
    }
  );

  // ─── Tool 7: Simulate Budget Change ────────────────────────────────
  const simulateBudgetChangeTool = tool(
    async ({ categoryName, proposedAmountLimit, percentageChange, monthsToAnalyze }) => {
      try {
        if (!categoryName || typeof categoryName !== 'string' || !categoryName.trim()) {
          return JSON.stringify({ error: 'A valid categoryName is required for budget simulation.' });
        }

        const trimmed = categoryName.trim();
        const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const categoryDoc = await Category.findOne({
          name: { $regex: new RegExp(`^${escaped}$`, 'i') },
          $or: [{ user: null }, { user: userId }],
          type: 'expense',
        });

        if (!categoryDoc) {
          const availableCategories = await Category.find({
            $or: [{ user: null }, { user: userId }],
            type: 'expense',
          }).select('name');
          const availableNames = availableCategories.map((c) => c.name);

          return JSON.stringify({
            matched: false,
            message: `No expense category named "${trimmed}" was found. Available categories: ${availableNames.join(', ')}`,
          });
        }

        const categoryId = categoryDoc._id;
        const now = new Date();
        const currentMonth = now.getMonth() + 1;
        const currentYear = now.getFullYear();

        // 1. Check existing budget for this category
        const existingBudget = await Budget.findOne({
          user: userId,
          category: categoryId,
        }).sort({ year: -1, month: -1 });

        const currentLimit = existingBudget ? existingBudget.amountLimit : null;

        // 2. Calculate proposed limit
        let targetLimit;
        if (proposedAmountLimit !== undefined && proposedAmountLimit !== null) {
          targetLimit = Number(Number(proposedAmountLimit).toFixed(2));
        } else if (percentageChange !== undefined && percentageChange !== null && currentLimit !== null) {
          targetLimit = Number((currentLimit * (1 + percentageChange / 100)).toFixed(2));
        } else {
          return JSON.stringify({
            error: 'You must specify either proposedAmountLimit (e.g. 300) or percentageChange (e.g. -15 for 15% reduction).',
          });
        }

        if (targetLimit <= 0) {
          return JSON.stringify({ error: 'Proposed budget limit must be greater than 0.' });
        }

        // 3. Analyze historical actual spending across past N months (default 3, min 1, max 12)
        const monthsCount = Math.min(Math.max(monthsToAnalyze || 3, 1), 12);
        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const historicalRecords = [];
        let totalHistoricalSpent = 0;
        let monthsExceededCount = 0;

        for (let i = 0; i < monthsCount; i++) {
          const d = new Date(currentYear, currentMonth - 1 - i, 1);
          const m = d.getMonth() + 1;
          const y = d.getFullYear();
          const start = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0));
          const end = new Date(Date.UTC(y, m, 0, 23, 59, 59, 999));

          const result = await expenseService.getExpenses(userId, {
            startDate: start.toISOString(),
            endDate: end.toISOString(),
            categoryId,
            limit: 500,
          });

          const spent = result.summary.totalExpenseAmount || 0;
          totalHistoricalSpent += spent;
          const exceeded = spent > targetLimit;
          if (exceeded) monthsExceededCount++;

          historicalRecords.push({
            period: `${monthNames[m - 1]} ${y}`,
            actualSpent: spent,
            exceededProposedLimit: exceeded,
            variance: Number((targetLimit - spent).toFixed(2)),
          });
        }

        const avgMonthlySpent = Number((totalHistoricalSpent / monthsCount).toFixed(2));
        const breachRate = Number(((monthsExceededCount / monthsCount) * 100).toFixed(1));

        // Projected monthly and annual financial impact
        const monthlyDiff = currentLimit !== null
          ? Number((currentLimit - targetLimit).toFixed(2)) // Positive = savings relative to current budget
          : Number((avgMonthlySpent - targetLimit).toFixed(2)); // Positive = savings relative to past spending

        const projectedAnnualSavings = Number((monthlyDiff * 12).toFixed(2));

        let feasibility = 'comfortable';
        if (breachRate >= 60) {
          feasibility = 'challenging (spending frequently exceeded this target in past months)';
        } else if (breachRate >= 30) {
          feasibility = 'moderate (requires noticeable spending adjustments)';
        } else {
          feasibility = 'comfortable (historical spending rarely or never exceeded this target)';
        }

        return JSON.stringify({
          category: categoryDoc.name,
          currentBudgetLimit: currentLimit,
          proposedBudgetLimit: targetLimit,
          changeAmount: currentLimit !== null ? Number((targetLimit - currentLimit).toFixed(2)) : null,
          percentageChange: currentLimit !== null ? Number((((targetLimit - currentLimit) / currentLimit) * 100).toFixed(1)) : null,
          historicalAnalysis: {
            monthsAnalyzed: monthsCount,
            averageMonthlySpent: avgMonthlySpent,
            monthsExceededCount,
            breachRate: `${breachRate}%`,
            monthlyHistory: historicalRecords,
          },
          projection: {
            monthlyDifference: monthlyDiff,
            projectedAnnualImpact: projectedAnnualSavings,
            impactType: projectedAnnualSavings >= 0 ? 'annual savings' : 'annual increased spending',
            feasibilityAssessment: feasibility,
          },
        });
      } catch (error) {
        return JSON.stringify({ error: error.message });
      }
    },
    {
      name: 'simulate_budget_change',
      description: 'Simulates the historical impact and projected annual savings/deficit of modifying a category budget limit (by specifying a new amount or a percentage change). Evaluates past compliance and feasibility without altering any database records.',
      schema: z.object({
        categoryName: z.string().describe('The expense category to simulate (e.g., "Food", "Entertainment", "Dining Out")'),
        proposedAmountLimit: z.number().min(0.01).optional().describe('Proposed new monthly limit amount in dollars/currency (e.g. 250).'),
        percentageChange: z.number().optional().describe('Percentage change relative to current budget (e.g., -15 for a 15% reduction, +10 for a 10% increase).'),
        monthsToAnalyze: z.number().min(1).max(12).optional().describe('Number of past months of actual spending history to evaluate against (default: 3).'),
      }),
    }
  );

  // ─── Tool 8: Schedule Monthly Financial Review (Google Calendar) ───
  const scheduleFinancialReviewTool = tool(
    async ({ reviewDate, title, durationMinutes, description, confirmed }) => {
      try {
        const result = await calendarService.scheduleFinancialReview(userId, {
          reviewDate,
          title,
          durationMinutes,
          description,
          confirmed,
        });
        return JSON.stringify(result);
      } catch (error) {
        return JSON.stringify({ error: error.message });
      }
    },
    {
      name: 'schedule_financial_review',
      description: 'Proposes or schedules a monthly financial review reminder on the user\'s Google Calendar. Set confirmed to true ONLY when the user explicitly agrees or asks to schedule the event; otherwise omit or leave false to return a draft proposal for confirmation.',
      schema: z.object({
        reviewDate: z.string().optional().describe('Date for the review in YYYY-MM-DD or ISO format (e.g., "2026-11-05"). Defaults to the 1st of next month.'),
        title: z.string().optional().describe('Title of the calendar event (e.g., "Monthly Financial Review - FinanceFlow").'),
        durationMinutes: z.number().int().min(1).optional().describe('Length of the review meeting in minutes (default: 30).'),
        description: z.string().optional().describe('Agenda notes or specific financial metrics to review during the session.'),
        confirmed: z.boolean().optional().describe('True if the user has confirmed scheduling the event on their calendar; false or omitted creates a proposal.'),
      }),
    }
  );

  // ─── Tool 9: Export Financial Report to Google Drive ──────────────
  const exportReportToDriveTool = tool(
    async ({ month, year, fileFormat }) => {
      try {
        const result = await driveService.exportReportToDrive(userId, {
          month,
          year,
          fileFormat,
        });
        return JSON.stringify(result);
      } catch (error) {
        return JSON.stringify({ error: error.message });
      }
    },
    {
      name: 'export_report_to_drive',
      description: 'Generates a monthly financial summary report (CSV format) and uploads it directly to the user\'s Google Drive account.',
      schema: z.object({
        month: z.number().int().min(1).max(12).optional().describe('Month number (1-12) for the export. Defaults to current month.'),
        year: z.number().int().min(2000).max(2100).optional().describe('Four-digit calendar year (e.g., 2026). Defaults to current year.'),
        fileFormat: z.enum(['csv']).optional().describe('Export format. Currently supports "csv" (default).'),
      }),
    }
  );

  // Helper to build guarded HITL proposal tools without duplicating try/catch wrappers
  const makeProposalTool = (name, description, schema, serviceMethod) =>
    tool(
      async (args) => {
        try {
          const result = await serviceMethod(userId, args);
          return JSON.stringify(result);
        } catch (error) {
          return JSON.stringify({ error: error.message });
        }
      },
      { name, description, schema }
    );

  // ─── Tool 10: Propose Budget Limit Adjustment (Human-in-the-Loop) ───
  const proposeBudgetLimitTool = makeProposalTool(
    'propose_budget_limit',
    'Proposes setting or adjusting a monthly budget limit for an expense category. Creates a signed proposal awaiting explicit user approval.',
    z.object({
      categoryName: z.string().describe('The expense category to budget (e.g., "Dining Out", "Groceries", "Entertainment").'),
      amountLimit: z.number().min(0.01).describe('The proposed budget limit in dollars/currency (must be positive).'),
      month: z.number().int().min(1).max(12).optional().describe('Target month number (1-12). Defaults to current month.'),
      year: z.number().int().min(2000).max(2100).optional().describe('Target four-digit year (e.g., 2026). Defaults to current year.'),
    }),
    (uid, args) => proposalService.proposeBudgetLimit(uid, args)
  );

  // ─── Tool 11: Propose Category Creation (Human-in-the-Loop) ─────────
  const proposeCategoryCreationTool = makeProposalTool(
    'propose_category_creation',
    'Proposes creating a new custom expense or income category. Creates a signed proposal awaiting explicit user approval.',
    z.object({
      name: z.string().describe('The name of the new category to create (e.g., "Freelance Design", "Pet Care").'),
      type: z.enum(['expense', 'income']).describe('The category type: "expense" or "income".'),
      color: z.string().optional().describe('Optional hex color code for the category badge (e.g., "#10B981").'),
      icon: z.string().optional().describe('Optional icon identifier for the category (e.g., "shopping-bag", "dollar-sign", "tag").'),
    }),
    (uid, args) => proposalService.proposeCategoryCreation(uid, args)
  );

  // ─── Tool 12: Get Recurring Transactions ────────────────────────────
  const getRecurringTransactionsTool = tool(
    async () => {
      try {
        const items = await recurringService.getUserRecurring(userId);
        return capToolOutput(
          JSON.stringify({
            count: items.length,
            recurringTransactions: items.map((item) => ({
              id: item._id?.toString(),
              title: isolateUntrustedText(item.title),
              amount: item.amount,
              type: item.type,
              category: item.category?.name || 'Uncategorized',
              frequency: item.frequency,
              nextDueDate: item.nextDueDate,
              isActive: item.isActive,
            })),
          })
        );
      } catch (error) {
        return JSON.stringify({ error: error.message });
      }
    },
    {
      name: 'get_recurring_transactions',
      description: 'Retrieves all recurring expense and income templates scheduled by the user.',
      schema: z.object({}),
    }
  );

  // ─── Tools 13-15: Expense HITL Proposals (Create / Update / Delete) ─
  const proposeExpenseCreationTool = makeProposalTool(
    'propose_expense_creation',
    'Proposes logging a new expense transaction. Creates a signed proposal awaiting explicit user approval.',
    z.object({
      title: z.string().describe('Short title/description of the expense (e.g., "Eggs", "Uber ride", "Groceries").'),
      amount: z.number().min(0.01).describe('Expense amount (must be positive).'),
      categoryName: z.string().optional().describe('Expense category name (e.g., "Food & Dining", "Transport", "Other").'),
      date: z.string().optional().describe('Optional expense date in YYYY-MM-DD format. Defaults to today.'),
      paymentMethod: z.enum(['cash', 'credit_card', 'debit_card', 'bank_transfer', 'other']).optional().describe('Payment method (default: debit_card).'),
      notes: z.string().optional().describe('Optional notes for the expense.'),
    }),
    (uid, args) => proposalService.proposeExpenseCreation(uid, args)
  );

  const proposeExpenseUpdateTool = makeProposalTool(
    'propose_expense_update',
    'Proposes updating an existing expense transaction (title, amount, category, date, paymentMethod, or notes). Creates a signed proposal awaiting user approval.',
    z.object({
      expenseId: z.string().optional().describe('Expense record ID if known from get_expenses.'),
      searchTitle: z.string().optional().describe('Title text to locate the expense if expenseId is not provided.'),
      amount: z.number().min(0.01).optional().describe('Original amount to help disambiguate matching expenses.'),
      month: z.number().int().min(1).max(12).optional().describe('Month filter (1-12) to locate the expense.'),
      year: z.number().int().min(2000).max(2100).optional().describe('Year filter to locate the expense.'),
      newTitle: z.string().optional().describe('Updated expense title.'),
      newAmount: z.number().min(0.01).optional().describe('Updated expense amount.'),
      newCategoryName: z.string().optional().describe('Updated expense category name.'),
      newDate: z.string().optional().describe('Updated date in YYYY-MM-DD format.'),
      newPaymentMethod: z.enum(['cash', 'credit_card', 'debit_card', 'bank_transfer', 'other']).optional().describe('Updated payment method.'),
      newNotes: z.string().optional().describe('Updated notes.'),
    }),
    (uid, args) => proposalService.proposeExpenseUpdate(uid, args)
  );

  const proposeExpenseDeletionTool = makeProposalTool(
    'propose_expense_deletion',
    'Proposes deleting an existing expense transaction. Creates a signed proposal awaiting explicit user approval.',
    z.object({
      expenseId: z.string().optional().describe('Expense record ID if known from get_expenses.'),
      title: z.string().optional().describe('Expense title to match if expenseId is unknown.'),
      amount: z.number().min(0.01).optional().describe('Optional amount to narrow down matching expenses.'),
      month: z.number().int().min(1).max(12).optional().describe('Optional month filter (1-12).'),
      year: z.number().int().min(2000).max(2100).optional().describe('Optional year filter.'),
    }),
    (uid, args) => proposalService.proposeExpenseDeletion(uid, args)
  );

  // ─── Tools 16-18: Income HITL Proposals (Create / Update / Delete) ──
  const proposeIncomeCreationTool = makeProposalTool(
    'propose_income_creation',
    'Proposes logging a new income record. Creates a signed proposal awaiting explicit user approval.',
    z.object({
      source: z.string().describe('Income source name (e.g., "Salary", "Freelance Project", "Dividend").'),
      amount: z.number().min(0.01).describe('Income amount (must be positive).'),
      categoryName: z.string().optional().describe('Income category name (e.g., "Salary", "Freelance", "Investments").'),
      date: z.string().optional().describe('Optional income date in YYYY-MM-DD format. Defaults to today.'),
      notes: z.string().optional().describe('Optional notes.'),
    }),
    (uid, args) => proposalService.proposeIncomeCreation(uid, args)
  );

  const proposeIncomeUpdateTool = makeProposalTool(
    'propose_income_update',
    'Proposes updating an existing income record. Creates a signed proposal awaiting explicit user approval.',
    z.object({
      incomeId: z.string().optional().describe('Income record ID if known from get_income.'),
      searchSource: z.string().optional().describe('Source text to locate the income if incomeId is not provided.'),
      amount: z.number().min(0.01).optional().describe('Original amount to help disambiguate matching incomes.'),
      month: z.number().int().min(1).max(12).optional().describe('Month filter (1-12).'),
      year: z.number().int().min(2000).max(2100).optional().describe('Year filter.'),
      newSource: z.string().optional().describe('Updated income source name.'),
      newAmount: z.number().min(0.01).optional().describe('Updated income amount.'),
      newCategoryName: z.string().optional().describe('Updated income category name.'),
      newDate: z.string().optional().describe('Updated date in YYYY-MM-DD format.'),
      newNotes: z.string().optional().describe('Updated notes.'),
    }),
    (uid, args) => proposalService.proposeIncomeUpdate(uid, args)
  );

  const proposeIncomeDeletionTool = makeProposalTool(
    'propose_income_deletion',
    'Proposes deleting an existing income record. Creates a signed proposal awaiting explicit user approval.',
    z.object({
      incomeId: z.string().optional().describe('Income record ID if known from get_income.'),
      source: z.string().optional().describe('Income source name to match if incomeId is unknown.'),
      amount: z.number().min(0.01).optional().describe('Optional amount to narrow down matching incomes.'),
      month: z.number().int().min(1).max(12).optional().describe('Optional month filter (1-12).'),
      year: z.number().int().min(2000).max(2100).optional().describe('Optional year filter.'),
    }),
    (uid, args) => proposalService.proposeIncomeDeletion(uid, args)
  );

  // ─── Tools 19-20: Budget & Category Deletion Proposals ──────────────
  const proposeBudgetDeletionTool = makeProposalTool(
    'propose_budget_deletion',
    'Proposes deleting an existing monthly budget target for a category. Creates a signed proposal awaiting explicit user approval.',
    z.object({
      categoryName: z.string().describe('Category name of the budget to delete.'),
      month: z.number().int().min(1).max(12).optional().describe('Target month (1-12). Defaults to current month.'),
      year: z.number().int().min(2000).max(2100).optional().describe('Target year. Defaults to current year.'),
    }),
    (uid, args) => proposalService.proposeBudgetDeletion(uid, args)
  );

  const proposeCategoryDeletionTool = makeProposalTool(
    'propose_category_deletion',
    'Proposes deleting a user-created custom category (system defaults cannot be deleted). Creates a signed proposal awaiting user approval.',
    z.object({
      categoryName: z.string().describe('Name of the custom category to delete.'),
    }),
    (uid, args) => proposalService.proposeCategoryDeletion(uid, args)
  );

  // ─── Tools 21-22: Recurring Transaction Proposals ───────────────────
  const proposeRecurringCreationTool = makeProposalTool(
    'propose_recurring_creation',
    'Proposes scheduling a new recurring expense or income template (daily/weekly/monthly/yearly). Creates a signed proposal awaiting user approval.',
    z.object({
      title: z.string().describe('Title of the recurring transaction (e.g., "Netflix", "Monthly Salary").'),
      amount: z.number().min(0.01).describe('Recurring amount (must be positive).'),
      type: z.enum(['expense', 'income']).describe('Transaction type: "expense" or "income".'),
      categoryName: z.string().describe('Category name matching the type.'),
      frequency: z.enum(['daily', 'weekly', 'monthly', 'yearly']).optional().describe('Recurrence frequency (default: monthly).'),
      nextDueDate: z.string().optional().describe('First/next due date in YYYY-MM-DD format. Defaults to today.'),
      description: z.string().optional().describe('Optional description.'),
    }),
    (uid, args) => proposalService.proposeRecurringCreation(uid, args)
  );

  const proposeRecurringDeletionTool = makeProposalTool(
    'propose_recurring_deletion',
    'Proposes deleting a recurring transaction template. Creates a signed proposal awaiting explicit user approval.',
    z.object({
      recurringId: z.string().optional().describe('Recurring template ID if known from get_recurring_transactions.'),
      title: z.string().optional().describe('Title of the recurring transaction to delete.'),
      type: z.enum(['expense', 'income']).optional().describe('Optional type filter to disambiguate.'),
    }),
    (uid, args) => proposalService.proposeRecurringDeletion(uid, args)
  );

  // ─── Tool 23: Financial Preferences Update Proposal ─────────────────
  const proposePreferencesUpdateTool = makeProposalTool(
    'propose_preferences_update',
    'Proposes updating the user\'s saved financial preferences (monthly savings goal, primary currency, risk tolerance, or financial notes). Creates a signed proposal awaiting user approval.',
    z.object({
      monthlySavingsGoal: z.number().min(0).optional().describe('Target monthly savings goal amount.'),
      primaryCurrency: z.string().optional().describe('Preferred currency code (e.g., "INR", "USD", "EUR").'),
      riskTolerance: z.enum(['conservative', 'moderate', 'aggressive']).optional().describe('Risk tolerance level.'),
      customFinancialNotes: z.string().optional().describe('Custom financial goals or notes for AI memory.'),
    }),
    (uid, args) => proposalService.proposePreferencesUpdate(uid, args)
  );

  return [
    getExpensesTool,
    getIncomeTool,
    getFinancialSummaryTool,
    getBudgetStatusTool,
    getCategoryBreakdownTool,
    comparePeriodsTool,
    simulateBudgetChangeTool,
    scheduleFinancialReviewTool,
    exportReportToDriveTool,
    proposeBudgetLimitTool,
    proposeCategoryCreationTool,
    getRecurringTransactionsTool,
    proposeExpenseCreationTool,
    proposeExpenseUpdateTool,
    proposeExpenseDeletionTool,
    proposeIncomeCreationTool,
    proposeIncomeUpdateTool,
    proposeIncomeDeletionTool,
    proposeBudgetDeletionTool,
    proposeCategoryDeletionTool,
    proposeRecurringCreationTool,
    proposeRecurringDeletionTool,
    proposePreferencesUpdateTool,
  ];
}

module.exports = { createToolsForUser };
