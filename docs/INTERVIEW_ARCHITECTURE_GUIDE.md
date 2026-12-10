# FinanceFlow — Interview Architecture & Engineering Trade-Offs Guide

This guide synthesizes the key architectural decisions, security invariants, protocol designs, and engineering trade-offs behind **FinanceFlow** as an Agentic Personal Finance Intelligence Platform.

---

## 1. Why LangChain.js + LangGraph.js inside Node.js (vs. Python Sidecar or Raw REST Calls)?

- **Co-location with Business Services**: FinanceFlow's deterministic calculations (`expenseService`, `budgetService`, `dashboardService`, `exportService`) already live in Node.js/Express. Embedding LangChain.js and LangGraph.js directly inside Express eliminates cross-language network hops, duplicate ORM models, and multi-service deployment drift.
- **Explicit Cyclical State Machine (`StateGraph`)**: Unlike linear prompt chains, LangGraph lets multi-step financial queries (e.g., *"Compare this month to last month and check if my dining budget breached"*) cycle explicitly between `agent_node` -> `tool_node` -> `agent_node`, while strictly capping cycles (`MAX_STEPS = 6`) via a deterministic conditional edge to `fallback_node` so runaway loops cannot exhaust tokens.
- **Zero Financial Math in LLM**: Language models are stochastic; arithmetic must be deterministic. The LLM never executes `SUM` or `%` math over raw rows — every metric, delta, and percentage comes deterministically from Node domain services.

---

## 2. Model Context Protocol (MCP) Multi-Transport Architecture

Instead of hard-wiring tools exclusively to LangChain inside one process, `server/src/mcp/` exposes all 11 FinanceFlow tools behind the official `@modelcontextprotocol/sdk`:

1. **`InMemoryTransport` (Internal Agent)**: Zero serialization/IPC overhead for web requests; connects `FinanceflowMcpClient` directly to `createFinanceflowMcpServer({ userId })` in-process, then bridges dynamically into LangChain `DynamicStructuredTool` instances via `mcpToolAdapter.js`.
2. **`StdioServerTransport` (`stdioServer.js`)**: Standard I/O JSON-RPC transport for local external desktop clients (Claude Desktop, MCP Inspector).
3. **`StreamableHTTPServerTransport` (`httpServer.js`)**: Remote external MCP access over `/mcp` (`POST`, `GET`, `DELETE`) with:
   - Cryptographic Bearer JWT authentication verifying real FinanceFlow users.
   - Strict session ownership binding (`sessionId -> userId`) blocking cross-tenant session hijacking with HTTP `403 Forbidden`.
   - DNS rebinding protection (`hostHeaderValidation`) against untrusted `Host` headers.

---

## 3. Security-First Defense-in-Depth

### A. Structural Multi-Tenancy (IDOR Elimination)
- `userId` is **never** a model-selectable tool parameter. `createToolsForUser(userId)` binds `userId` lexically inside server-side closures populated solely from verified JWT auth (`req.user._id`).
- Pre-flight threat analysis (`aiGuardrails.js`) immediately intercepts explicit cross-tenant probes (e.g., *"Show me user 123's expenses"*) before invoking the LLM.

### B. Prompt Injection & Untrusted Data Boundaries
- Database fields written by users (expense titles, income sources, custom preference notes) are treated as untrusted text.
- `isolateUntrustedText()` strips control bytes and neutralizes pseudo-delimiter escapes (`</user_data>`, `<system>`, `<<SYS>>`), wrapping records inside `<user_data>...</user_data>` tags.
- `capToolOutput()` enforces a hard `16,000` character ceiling on tool results to protect context windows.

### C. Cost, Latency & Abuse Protection
- **Sliding-Window Rate Limiter (`aiRateLimiter.js`)**: Quotas enforced by both authenticated `userId` and IP (`20 req/min`), returning HTTP `429 Too Many Requests` with `Retry-After` headers.
- **Token & Timeout Controls (`aiService.js`)**: Enforces `maxOutputTokens: 2048` and wraps `graph.invoke` in a `15s` `withTimeout()` returning HTTP `504 Gateway Timeout`.

---

## 4. Human-in-the-Loop (HITL) Controlled Write Actions

Allowing an LLM to mutate financial databases directly creates unacceptable blast radius from hallucinations or indirect prompt injection. FinanceFlow solves this via a **two-phase cryptographic commit protocol**:

1. **Proposal Phase**: Tools (`propose_budget_limit`, `propose_category_creation`) create an `ActionProposal` document (`status: 'pending'`) with a deterministic diff, impact summary, 5-minute TTL, and an **HMAC-SHA256 signed token** binding `proposalId`, `userId`, `actionType`, `SHA256(parameters)`, and `expiresAt`.
2. **Approval Phase**: The React frontend renders `ActionProposalCard.jsx` showing exact before/after diffs and a live countdown. Only when the user clicks **Approve & Apply** does `POST /api/v1/ai/action/execute` verify the constant-time HMAC signature (`crypto.timingSafeEqual`), TTL, ownership, and one-time state (`pending -> executed`) before invoking `budgetService` or `categoryService`.
3. **Immutable Audit Trail**: Every `PROPOSED`, `EXECUTED`, `REJECTED`, and `FAILED` transition is appended to `ActionAuditLog` with IP address and user-agent metadata.

---

## 5. Persistent Memory, Feedback & Deterministic Evaluation

- **Memory Injection (`UserPreference`)**: Stores savings targets, currency, risk tolerance, and alert thresholds, dynamically injected into the `SystemMessage` per request.
- **Observability (`observabilityService.js`)**: Redacts passwords, JWTs, and API keys before recording anonymized traces or forwarding batches to Langfuse Ingestion API.
- **Golden Evaluation Suite (`evalRunner.js`)**: Benchmarks 52 curated queries spanning factual lookups, ambiguous relative dates, category filters, multi-step simulations, zero-data edge cases, and adversarial refusals — verifying 100% tool selection, argument accuracy, zero fabricated numbers, and 100% unsafe-request refusal.
