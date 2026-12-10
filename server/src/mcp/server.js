const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
const {
  ListToolsRequestSchema,
  CallToolRequestSchema,
  McpError,
  ErrorCode,
} = require('@modelcontextprotocol/sdk/types.js');
const { createToolsForUser } = require('../services/aiTools');

/**
 * Standardized MCP Tool Definitions for FinanceFlow.
 * Conforms to the Model Context Protocol (MCP) tool schema standard.
 *
 * Architecture Invariants:
 * 1. Zero financial math in LLM: All math is computed deterministically by backend services.
 * 2. Multi-tenant isolation: userId is NOT a tool parameter; it is bound to the server instance.
 * 3. Exact schemas: All parameter types, constraints, and descriptions match JSON Schema specifications.
 */
const MCP_TOOL_DEFINITIONS = [
  {
    name: 'financeflow_get_expenses',
    description:
      'Retrieve monthly expense records, total amount, count, and top expense items for the authenticated user with optional category filtering.',
    inputSchema: {
      type: 'object',
      properties: {
        month: {
          type: 'number',
          description: 'Month number (1-12). Defaults to current month.',
        },
        year: {
          type: 'number',
          description: 'Four-digit calendar year (e.g., 2026). Defaults to current year.',
        },
        categoryName: {
          type: 'string',
          description: 'Optional category name filter (e.g., "Groceries", "Dining Out", "Rent").',
        },
      },
    },
  },
  {
    name: 'financeflow_get_income',
    description:
      'Retrieve monthly income records, total earned, count, and top income streams for the authenticated user.',
    inputSchema: {
      type: 'object',
      properties: {
        month: {
          type: 'number',
          description: 'Month number (1-12). Defaults to current month.',
        },
        year: {
          type: 'number',
          description: 'Four-digit calendar year (e.g., 2026). Defaults to current year.',
        },
      },
    },
  },
  {
    name: 'financeflow_get_financial_summary',
    description:
      'Retrieve high-level financial overview: lifetime net balance, total income, total expenses, net savings rate, and recurring transaction summary.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'financeflow_get_budget_status',
    description:
      'Retrieve all active category budgets, amount spent, percentage used, over-budget warnings, and overall budget health for a given month.',
    inputSchema: {
      type: 'object',
      properties: {
        month: {
          type: 'number',
          description: 'Month number (1-12). Defaults to current month.',
        },
        year: {
          type: 'number',
          description: 'Four-digit calendar year (e.g., 2026). Defaults to current year.',
        },
      },
    },
  },
  {
    name: 'financeflow_get_category_breakdown',
    description:
      'Retrieve category-by-category expense distribution with percentage shares and top spending category for a given month.',
    inputSchema: {
      type: 'object',
      properties: {
        month: {
          type: 'number',
          description: 'Month number (1-12). Defaults to current month.',
        },
        year: {
          type: 'number',
          description: 'Four-digit calendar year (e.g., 2026). Defaults to current year.',
        },
      },
    },
  },
  {
    name: 'financeflow_compare_periods',
    description:
      'Compare financial metrics (income, expenses, net savings, and category shifts) between two periods. Returns exact mathematical deltas and percentage changes.',
    inputSchema: {
      type: 'object',
      properties: {
        baseMonth: {
          type: 'number',
          description: 'Baseline comparison month (1-12). Defaults to previous month.',
        },
        baseYear: {
          type: 'number',
          description: 'Baseline comparison year (e.g. 2026). Defaults to year of baseline month.',
        },
        targetMonth: {
          type: 'number',
          description: 'Target comparison month (1-12). Defaults to current month.',
        },
        targetYear: {
          type: 'number',
          description: 'Target comparison year (e.g. 2026). Defaults to current year.',
        },
      },
    },
  },
  {
    name: 'financeflow_simulate_budget',
    description:
      'Simulate a what-if budget change (absolute limit or percentage adjustment) against 3 to 12 months of historical expenses. Computes historical compliance rates and projected annual impact without mutating database records.',
    inputSchema: {
      type: 'object',
      properties: {
        categoryName: {
          type: 'string',
          description: 'Category name to simulate (e.g. "Dining Out", "Groceries").',
        },
        proposedAmountLimit: {
          type: 'number',
          description: 'Proposed new monthly budget limit in dollars. Mutually exclusive with percentageChange.',
        },
        percentageChange: {
          type: 'number',
          description: 'Percentage change to apply to current budget limit (e.g. -15 for 15% reduction, +10 for 10% increase).',
        },
        evaluationMonths: {
          type: 'number',
          description: 'Number of historical months to evaluate (3 to 12). Defaults to 6.',
        },
      },
      required: ['categoryName'],
    },
  },
  {
    name: 'financeflow_schedule_financial_review',
    description:
      'Proposes or schedules a monthly financial review reminder on the user\'s Google Calendar. Set confirmed to true only when the user explicitly agrees to schedule the event.',
    inputSchema: {
      type: 'object',
      properties: {
        reviewDate: {
          type: 'string',
          description: 'Date for the review in YYYY-MM-DD format (e.g., "2026-11-05"). Defaults to the 1st of next month.',
        },
        title: {
          type: 'string',
          description: 'Title of the calendar event.',
        },
        durationMinutes: {
          type: 'number',
          description: 'Length of the review meeting in minutes (default: 30).',
        },
        description: {
          type: 'string',
          description: 'Agenda notes or financial metrics to review during the session.',
        },
        confirmed: {
          type: 'boolean',
          description: 'True if user has explicitly confirmed scheduling the event; false or omitted generates a proposal.',
        },
      },
    },
  },
  {
    name: 'financeflow_export_report_to_drive',
    description:
      'Generates a monthly financial summary report (CSV format) and uploads it directly to the user\'s Google Drive account.',
    inputSchema: {
      type: 'object',
      properties: {
        month: {
          type: 'number',
          description: 'Month number (1-12) for the export. Defaults to current month.',
        },
        year: {
          type: 'number',
          description: 'Four-digit calendar year (e.g., 2026). Defaults to current year.',
        },
        fileFormat: {
          type: 'string',
          enum: ['csv'],
          description: 'Export format. Currently supports "csv" (default).',
        },
      },
    },
  },
  {
    name: 'financeflow_propose_budget_limit',
    description:
      'Proposes setting or adjusting a monthly category budget limit. Creates a cryptographically signed proposal awaiting explicit user confirmation before applying changes.',
    inputSchema: {
      type: 'object',
      properties: {
        categoryName: {
          type: 'string',
          description: 'Category name to budget (e.g., "Dining Out", "Groceries").',
        },
        amountLimit: {
          type: 'number',
          description: 'Proposed monthly budget limit amount in dollars.',
        },
        month: {
          type: 'number',
          description: 'Target month (1-12). Defaults to current month.',
        },
        year: {
          type: 'number',
          description: 'Target four-digit year (e.g., 2026). Defaults to current year.',
        },
      },
      required: ['categoryName', 'amountLimit'],
    },
  },
  {
    name: 'financeflow_propose_category_creation',
    description:
      'Proposes creating a new custom expense or income category. Creates a cryptographically signed proposal awaiting explicit user confirmation before applying changes.',
    inputSchema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'New category name (e.g., "Freelance Design", "Pet Care").',
        },
        type: {
          type: 'string',
          enum: ['expense', 'income'],
          description: 'Category type.',
        },
        color: {
          type: 'string',
          description: 'Hex color code for category badge (e.g., "#10B981").',
        },
        icon: {
          type: 'string',
          description: 'Icon identifier name (e.g., "tag", "shopping-bag").',
        },
      },
      required: ['name', 'type'],
    },
  },
];

/**
 * Normalizes tool name to match internal tool implementation.
 * Maps both 'financeflow_compare_periods' and 'compare_periods' to the internal tool.
 */
function normalizeToolName(toolName) {
  if (!toolName) return '';
  const unprefixed = toolName.startsWith('financeflow_')
    ? toolName.replace('financeflow_', '')
    : toolName;

  // Map aliases to internal tool names
  if (unprefixed === 'simulate_budget') return 'simulate_budget_change';
  if (unprefixed === 'schedule_review') return 'schedule_financial_review';
  if (unprefixed === 'export_to_drive') return 'export_report_to_drive';
  if (unprefixed === 'propose_budget') return 'propose_budget_limit';
  if (unprefixed === 'propose_category') return 'propose_category_creation';
  return unprefixed;
}

/**
 * Creates and configures a FinanceFlow MCP Server instance.
 *
 * @param {Object} options
 * @param {string} [options.userId] - Authenticated user ID (MongoDB ObjectId string).
 * @param {string} [options.sessionToken] - Optional session token for authentication handshake.
 * @param {Array} [options.customTools] - Optional mock/custom tools for isolated testing.
 * @returns {Server} Configured MCP Server instance.
 */
function createFinanceflowMcpServer(options = {}) {
  const { userId, sessionToken, customTools } = options;

  const server = new Server(
    {
      name: 'financeflow-mcp-server',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  // ─── 1. Protocol Handler: tools/list ────────────────────────────────
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: MCP_TOOL_DEFINITIONS,
    };
  });

  // ─── 2. Protocol Handler: tools/call ────────────────────────────────
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: toolArgs } = request.params;

    // Security Invariant: Enforce verified authentication on tool execution.
    // userId must be a verified user identity string resolved from server-side authentication.
    if (!userId || typeof userId !== 'string' || !userId.trim()) {
      throw new McpError(
        ErrorCode.InvalidRequest,
        'Unauthorized: Valid userId is required to execute FinanceFlow tools.'
      );
    }

    const internalName = normalizeToolName(name);

    // Resolve tools: either from customTools (for testing) or createToolsForUser
    let internalTools;
    if (customTools && Array.isArray(customTools)) {
      internalTools = customTools;
    } else {
      internalTools = createToolsForUser(userId);
    }

    const selectedTool = internalTools.find((t) => t.name === internalName);

    if (!selectedTool) {
      throw new McpError(
        ErrorCode.MethodNotFound,
        `Unknown tool: "${name}". Use tools/list to inspect available FinanceFlow tools.`
      );
    }

    try {
      const result = await selectedTool.invoke(toolArgs || {});
      const textOutput = typeof result === 'string' ? result : JSON.stringify(result);

      return {
        content: [
          {
            type: 'text',
            text: textOutput,
          },
        ],
      };
    } catch (err) {
      console.error(`[Financeflow MCP Server] Error executing tool ${name}:`, err.message);
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: err.message || 'Tool execution failed',
              tool: name,
            }),
          },
        ],
      };
    }
  });

  return server;
}

module.exports = {
  createFinanceflowMcpServer,
  MCP_TOOL_DEFINITIONS,
  normalizeToolName,
};
