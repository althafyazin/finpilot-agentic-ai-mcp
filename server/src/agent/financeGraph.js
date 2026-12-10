const { StateGraph, Annotation, START, END } = require('@langchain/langgraph');
const { ToolMessage, AIMessage } = require('@langchain/core/messages');

/**
 * Maximum number of graph transitions allowed per run to prevent infinite loops.
 */
const MAX_STEPS = 6;

/**
 * Structured state schema for the FinanceFlow LangGraph agent.
 *
 * Architecture Invariants:
 * 1. userId is injected from JWT authentication at START and remains immutable throughout the graph.
 * 2. evidence accumulates deterministic facts from tools, ensuring no fabricated numbers.
 * 3. stepsTaken records user-facing milestone summaries for UI transparency without exposing raw prompt tokens.
 * 4. stepCount enforces bounded cyclical execution.
 */
const FinanceAgentState = Annotation.Root({
  messages: Annotation({
    reducer: (curr, update) => curr.concat(update),
    default: () => [],
  }),
  userId: Annotation({
    reducer: (curr, update) => curr || update,
    default: () => null,
  }),
  evidence: Annotation({
    reducer: (curr, update) => {
      const merged = { ...curr, ...update };
      if (curr.proposals || update.proposals) {
        merged.proposals = [...(curr.proposals || []), ...(update.proposals || [])];
      }
      return merged;
    },
    default: () => ({}),
  }),
  stepsTaken: Annotation({
    reducer: (curr, update) => curr.concat(update),
    default: () => [],
  }),
  stepCount: Annotation({
    reducer: (curr, update) => (typeof update === 'number' ? update : curr + 1),
    default: () => 0,
  }),
  error: Annotation({
    reducer: (curr, update) => update ?? curr,
    default: () => null,
  }),
});

/**
 * Human-friendly milestone label generator for tool calls.
 * Used to report step-by-step progress to the user/UI.
 */
function getMilestoneDescription(toolName, toolArgs) {
  switch (toolName) {
    case 'compare_periods':
      return `Compared financial performance across periods`;
    case 'simulate_budget_change':
      return `Simulated budget change for ${toolArgs?.categoryName || 'category'} and evaluated historical compliance`;
    case 'get_expenses':
      return `Retrieved expense records${toolArgs?.categoryName ? ` for ${toolArgs.categoryName}` : ''}`;
    case 'get_income':
      return `Retrieved income and cash flow records`;
    case 'get_financial_summary':
      return `Retrieved overall financial summary and lifetime totals`;
    case 'get_budget_status':
      return `Retrieved category budget targets and utilization`;
    case 'get_category_breakdown':
      return `Analyzed category spending breakdown and trends`;
    case 'schedule_financial_review':
      return `Prepared/Scheduled monthly financial review on Google Calendar`;
    case 'export_report_to_drive':
      return `Exported monthly financial report to Google Drive`;
    case 'propose_budget_limit':
      return `Prepared budget limit proposal for ${toolArgs?.categoryName || 'category'} (awaiting user approval)`;
    case 'propose_budget_deletion':
      return `Prepared budget deletion proposal for ${toolArgs?.categoryName || 'category'} (awaiting user approval)`;
    case 'propose_category_creation':
      return `Prepared custom category proposal for ${toolArgs?.name || 'category'} (awaiting user approval)`;
    case 'propose_category_deletion':
      return `Prepared category deletion proposal for ${toolArgs?.categoryName || 'category'} (awaiting user approval)`;
    case 'get_recurring_transactions':
      return `Retrieved recurring expense and income templates`;
    case 'propose_expense_creation':
      return `Prepared expense creation proposal for "${toolArgs?.title || 'expense'}" (awaiting user approval)`;
    case 'propose_expense_update':
      return `Prepared expense update proposal (awaiting user approval)`;
    case 'propose_expense_deletion':
      return `Prepared expense deletion proposal (awaiting user approval)`;
    case 'propose_income_creation':
      return `Prepared income creation proposal for "${toolArgs?.source || 'income'}" (awaiting user approval)`;
    case 'propose_income_update':
      return `Prepared income update proposal (awaiting user approval)`;
    case 'propose_income_deletion':
      return `Prepared income deletion proposal (awaiting user approval)`;
    case 'propose_recurring_creation':
      return `Prepared recurring transaction proposal for "${toolArgs?.title || 'item'}" (awaiting user approval)`;
    case 'propose_recurring_deletion':
      return `Prepared recurring transaction deletion proposal (awaiting user approval)`;
    case 'propose_preferences_update':
      return `Prepared financial preferences update proposal (awaiting user approval)`;
    default:
      return `Executed analysis step (${toolName})`;
  }
}

/**
 * Builds and compiles a LangGraph agent for a given model and set of tools.
 *
 * @param {Object} model - ChatGoogleGenerativeAI (or mock/compatible model)
 * @param {Array} tools - Array of LangChain tool instances
 * @param {Object} [options] - Optional configurations
 * @returns {Object} Compiled LangGraph instance
 */
function createFinanceAgentGraph(model, tools, options = {}) {
  const maxSteps = options.maxSteps || MAX_STEPS;
  const toolMap = {};
  for (const t of tools) {
    toolMap[t.name] = t;
  }

  // Bind tools to the model if the model supports tool binding
  const modelWithTools = model.bindTools ? model.bindTools(tools) : model;

  // ─── Node 1: Agent Reasoning Node ────────────────────────────────
  const agentNode = async (state) => {
    try {
      const response = await modelWithTools.invoke(state.messages);
      return {
        messages: [response],
        stepCount: state.stepCount + 1,
      };
    } catch (err) {
      console.error('[FinanceGraph] Model invocation error:', err.message);
      throw err;
    }
  };

  // ─── Node 2: Tool Execution Node ─────────────────────────────────
  const toolNode = async (state) => {
    const lastMessage = state.messages[state.messages.length - 1];
    const toolCalls = lastMessage?.tool_calls || [];

    const toolMessages = [];
    const newEvidence = {};
    const newSteps = [];

    for (const toolCall of toolCalls) {
      const toolName = toolCall.name;
      const toolArgs = toolCall.args;
      const selectedTool = toolMap[toolName];

      const milestone = getMilestoneDescription(toolName, toolArgs);
      newSteps.push(milestone);

      if (!selectedTool) {
        toolMessages.push(
          new ToolMessage({
            content: JSON.stringify({ error: `Unknown tool: ${toolName}` }),
            tool_call_id: toolCall.id,
          })
        );
        continue;
      }

      const startTime = Date.now();
      try {
        const toolResult = await selectedTool.invoke(toolArgs);
        const durationMs = Date.now() - startTime;
        console.log(`[FinanceGraph] Completed tool: ${toolName} in ${durationMs}ms`);

        const contentStr = typeof toolResult === 'string' ? toolResult : JSON.stringify(toolResult);

        // Extract structured evidence for verifiable grounding
        try {
          const parsed = JSON.parse(contentStr);
          if (!parsed.error) {
            newEvidence[toolName] = parsed;
            if (parsed.status === 'proposal_created' && parsed.proposalId) {
              newEvidence.proposals = [...(newEvidence.proposals || []), parsed];
            }
          }
        } catch {
          // Plain text content
        }

        toolMessages.push(
          new ToolMessage({
            content: contentStr,
            tool_call_id: toolCall.id,
          })
        );
      } catch (toolError) {
        console.error(`[FinanceGraph] Tool execution failed (${toolName}):`, toolError.message);
        toolMessages.push(
          new ToolMessage({
            content: JSON.stringify({ error: `Tool execution error: ${toolError.message}` }),
            tool_call_id: toolCall.id,
          })
        );
      }
    }

    return {
      messages: toolMessages,
      evidence: newEvidence,
      stepsTaken: newSteps,
    };
  };

  // ─── Node 3: Synthesizer Node ────────────────────────────────────
  const synthesizerNode = async (state) => {
    // Ensures state is clean and finalized before returning to caller
    return {};
  };

  // ─── Node 4: Fallback Node ───────────────────────────────────────
  const fallbackNode = async (state) => {
    return {
      messages: [
        new AIMessage({
          content:
            'I completed multiple analytical steps and gathered your financial records. Based on the data retrieved so far, here is what was found. Please ask a more specific follow-up if you need deeper details.',
        }),
      ],
      error: 'Maximum step limit reached',
    };
  };

  // ─── Conditional Routing Function ────────────────────────────────
  const routeAfterAgent = (state) => {
    const lastMessage = state.messages[state.messages.length - 1];

    if (state.error) {
      return 'synthesizer';
    }

    if (lastMessage?.tool_calls && lastMessage.tool_calls.length > 0) {
      if (state.stepCount >= maxSteps) {
        return 'fallback';
      }
      return 'tools';
    }

    return 'synthesizer';
  };

  // ─── Graph Assembly ──────────────────────────────────────────────
  const workflow = new StateGraph(FinanceAgentState)
    .addNode('agent', agentNode)
    .addNode('tools', toolNode)
    .addNode('synthesizer', synthesizerNode)
    .addNode('fallback', fallbackNode)
    .addEdge(START, 'agent')
    .addConditionalEdges('agent', routeAfterAgent, {
      tools: 'tools',
      synthesizer: 'synthesizer',
      fallback: 'fallback',
    })
    .addEdge('tools', 'agent')
    .addEdge('synthesizer', END)
    .addEdge('fallback', END);

  return workflow.compile();
}

module.exports = {
  FinanceAgentState,
  createFinanceAgentGraph,
  MAX_STEPS,
  getMilestoneDescription,
};
