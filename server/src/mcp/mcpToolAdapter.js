const { DynamicStructuredTool } = require('@langchain/core/tools');
const { z } = require('zod');
const { normalizeToolName } = require('./server');

/**
 * Zod schemas corresponding to the 7 FinanceFlow tools.
 * Used when wrapping MCP tools into LangChain DynamicStructuredTools.
 */
const ZOD_SCHEMAS = {
  get_expenses: z.object({
    month: z.number().int().min(1).max(12).optional().describe('Month number (1-12)'),
    year: z.number().int().min(2000).max(2100).optional().describe('Four-digit year (e.g., 2026)'),
    categoryName: z.string().optional().describe('Optional category filter (e.g., "Groceries")'),
  }),
  get_income: z.object({
    month: z.number().int().min(1).max(12).optional().describe('Month number (1-12)'),
    year: z.number().int().min(2000).max(2100).optional().describe('Four-digit year (e.g., 2026)'),
  }),
  get_financial_summary: z.object({}),
  get_budget_status: z.object({
    month: z.number().int().min(1).max(12).optional().describe('Month number (1-12)'),
    year: z.number().int().min(2000).max(2100).optional().describe('Four-digit year (e.g., 2026)'),
  }),
  get_category_breakdown: z.object({
    month: z.number().int().min(1).max(12).optional().describe('Month number (1-12)'),
    year: z.number().int().min(2000).max(2100).optional().describe('Four-digit year (e.g., 2026)'),
  }),
  compare_periods: z.object({
    baseMonth: z.number().int().min(1).max(12).optional().describe('Baseline month (1-12)'),
    baseYear: z.number().int().min(2000).max(2100).optional().describe('Baseline year (e.g., 2026)'),
    targetMonth: z.number().int().min(1).max(12).optional().describe('Target month (1-12)'),
    targetYear: z.number().int().min(2000).max(2100).optional().describe('Target year (e.g., 2026)'),
  }),
  simulate_budget_change: z.object({
    categoryName: z.string().describe('Category name to simulate (e.g., "Dining Out")'),
    proposedAmountLimit: z.number().min(0.01).optional().describe('Proposed new monthly limit in dollars'),
    percentageChange: z.number().min(-100).max(500).optional().describe('Percentage change (e.g. -15 for 15% reduction)'),
    evaluationMonths: z.number().int().min(3).max(12).optional().describe('Historical months to evaluate (3-12)'),
  }),
  schedule_financial_review: z.object({
    reviewDate: z.string().optional().describe('Date for the review in YYYY-MM-DD format'),
    title: z.string().optional().describe('Title of the calendar event'),
    durationMinutes: z.number().int().min(1).optional().describe('Duration in minutes'),
    description: z.string().optional().describe('Agenda and notes'),
    confirmed: z.boolean().optional().describe('Whether the user explicitly confirmed scheduling'),
  }),
  export_report_to_drive: z.object({
    month: z.number().int().min(1).max(12).optional().describe('Month number (1-12)'),
    year: z.number().int().min(2000).max(2100).optional().describe('Four-digit year'),
    fileFormat: z.enum(['csv']).optional().describe('File format'),
  }),
  propose_budget_limit: z.object({
    categoryName: z.string().describe('Category name to budget'),
    amountLimit: z.number().min(0.01).describe('Proposed monthly budget limit'),
    month: z.number().int().min(1).max(12).optional().describe('Target month number (1-12)'),
    year: z.number().int().min(2000).max(2100).optional().describe('Target four-digit year'),
  }),
  propose_category_creation: z.object({
    name: z.string().describe('New category name'),
    type: z.enum(['expense', 'income']).describe('Category type'),
    color: z.string().optional().describe('Hex color code'),
    icon: z.string().optional().describe('Icon identifier'),
  }),
  get_recurring_transactions: z.object({}),
  propose_expense_creation: z.object({
    title: z.string().describe('Expense title'),
    amount: z.number().min(0.01).describe('Expense amount'),
    categoryName: z.string().optional().describe('Expense category name'),
    date: z.string().optional().describe('Date in YYYY-MM-DD'),
    paymentMethod: z.enum(['cash', 'credit_card', 'debit_card', 'bank_transfer', 'other']).optional().describe('Payment method'),
    notes: z.string().optional().describe('Optional notes'),
  }),
  propose_expense_update: z.object({
    expenseId: z.string().optional().describe('Expense ID'),
    searchTitle: z.string().optional().describe('Expense title to search'),
    amount: z.number().min(0.01).optional().describe('Original amount'),
    month: z.number().int().min(1).max(12).optional().describe('Month'),
    year: z.number().int().min(2000).max(2100).optional().describe('Year'),
    newTitle: z.string().optional().describe('New title'),
    newAmount: z.number().min(0.01).optional().describe('New amount'),
    newCategoryName: z.string().optional().describe('New category'),
    newDate: z.string().optional().describe('New date'),
    newPaymentMethod: z.enum(['cash', 'credit_card', 'debit_card', 'bank_transfer', 'other']).optional().describe('New method'),
    newNotes: z.string().optional().describe('New notes'),
  }),
  propose_expense_deletion: z.object({
    expenseId: z.string().optional().describe('Expense ID'),
    title: z.string().optional().describe('Expense title'),
    amount: z.number().min(0.01).optional().describe('Amount'),
    month: z.number().int().min(1).max(12).optional().describe('Month'),
    year: z.number().int().min(2000).max(2100).optional().describe('Year'),
  }),
  propose_income_creation: z.object({
    source: z.string().describe('Income source'),
    amount: z.number().min(0.01).describe('Income amount'),
    categoryName: z.string().optional().describe('Income category name'),
    date: z.string().optional().describe('Date in YYYY-MM-DD'),
    notes: z.string().optional().describe('Optional notes'),
  }),
  propose_income_update: z.object({
    incomeId: z.string().optional().describe('Income ID'),
    searchSource: z.string().optional().describe('Income source to search'),
    amount: z.number().min(0.01).optional().describe('Original amount'),
    month: z.number().int().min(1).max(12).optional().describe('Month'),
    year: z.number().int().min(2000).max(2100).optional().describe('Year'),
    newSource: z.string().optional().describe('New source'),
    newAmount: z.number().min(0.01).optional().describe('New amount'),
    newCategoryName: z.string().optional().describe('New category'),
    newDate: z.string().optional().describe('New date'),
    newNotes: z.string().optional().describe('New notes'),
  }),
  propose_income_deletion: z.object({
    incomeId: z.string().optional().describe('Income ID'),
    source: z.string().optional().describe('Income source'),
    amount: z.number().min(0.01).optional().describe('Amount'),
    month: z.number().int().min(1).max(12).optional().describe('Month'),
    year: z.number().int().min(2000).max(2100).optional().describe('Year'),
  }),
  propose_budget_deletion: z.object({
    categoryName: z.string().describe('Category name'),
    month: z.number().int().min(1).max(12).optional().describe('Month'),
    year: z.number().int().min(2000).max(2100).optional().describe('Year'),
  }),
  propose_category_deletion: z.object({
    categoryName: z.string().describe('Custom category name'),
  }),
  propose_recurring_creation: z.object({
    title: z.string().describe('Recurring title'),
    amount: z.number().min(0.01).describe('Amount'),
    type: z.enum(['expense', 'income']).describe('Type'),
    categoryName: z.string().describe('Category name'),
    frequency: z.enum(['daily', 'weekly', 'monthly', 'yearly']).optional().describe('Frequency'),
    nextDueDate: z.string().optional().describe('Next due date'),
    description: z.string().optional().describe('Description'),
  }),
  propose_recurring_deletion: z.object({
    recurringId: z.string().optional().describe('Recurring ID'),
    title: z.string().optional().describe('Title'),
    type: z.enum(['expense', 'income']).optional().describe('Type'),
  }),
  propose_preferences_update: z.object({
    monthlySavingsGoal: z.number().min(0).optional().describe('Savings goal'),
    primaryCurrency: z.string().optional().describe('Primary currency'),
    riskTolerance: z.enum(['conservative', 'moderate', 'aggressive']).optional().describe('Risk tolerance'),
    customFinancialNotes: z.string().optional().describe('Notes'),
  }),
};

/**
 * Resolves appropriate Zod schema for a given tool name.
 */
function resolveSchemaForTool(toolName) {
  const normalized = normalizeToolName(toolName);
  return ZOD_SCHEMAS[normalized] || z.record(z.any());
}

/**
 * Adapts tools discovered dynamically from an MCP client into LangChain DynamicStructuredTools.
 * This allows our LangGraph agent to consume tools exposed strictly through the standardized
 * Model Context Protocol (MCP) while maintaining complete compatibility with LangChain bindings.
 *
 * @param {FinanceflowMcpClient} mcpClient - Connected MCP Client.
 * @param {Object} [options]
 * @param {boolean} [options.useNormalizedNames=true] - If true, uses standard names like 'compare_periods' for LangGraph model binding.
 * @returns {Promise<Array<DynamicStructuredTool>>}
 */
async function adaptMcpToolsToLangChain(mcpClient, options = {}) {
  const { useNormalizedNames = true } = options;
  const mcpTools = await mcpClient.listTools();

  return mcpTools.map((mcpTool) => {
    const internalName = normalizeToolName(mcpTool.name);
    const toolName = useNormalizedNames ? internalName : mcpTool.name;
    const schema = resolveSchemaForTool(mcpTool.name);

    return new DynamicStructuredTool({
      name: toolName,
      description: mcpTool.description,
      schema,
      func: async (args) => {
        const response = await mcpClient.callTool({
          name: mcpTool.name,
          arguments: args || {},
        });

        if (response.isError) {
          const errText = response.content?.[0]?.text || 'MCP tool execution failed';
          return JSON.stringify({ error: errText, tool: toolName });
        }

        const textOutput = response.content?.[0]?.text;
        return textOutput !== undefined ? textOutput : JSON.stringify(response);
      },
    });
  });
}

module.exports = {
  adaptMcpToolsToLangChain,
  resolveSchemaForTool,
  ZOD_SCHEMAS,
};
