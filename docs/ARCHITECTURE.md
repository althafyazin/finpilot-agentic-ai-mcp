# Architectural Specification: Modular Layered Architecture

## Overview
This application enforces a strict **Modular Layered Architecture** (also known as N-Tier Architecture) on the backend and a **Component-Driven State-Managed Architecture** on the frontend.

## 1. Backend Architecture (Express.js + Node.js)

```
                       ┌─────────────────────────┐
                       │   Client Request (HTTP) │
                       └────────────┬────────────┘
                                    │
                                    ▼
                       ┌─────────────────────────┐
                       │      Router Layer       │
                       └────────────┬────────────┘
                                    │
                        (Middleware: Auth, Validation)
                                    │
                                    ▼
                       ┌─────────────────────────┐
                       │    Controller Layer     │ (Thin Controller)
                       └────────────┬────────────┘
                                    │
                                    ▼
                       ┌─────────────────────────┐
                       │      Service Layer      │ (Fat Service: Business Logic)
                       └────────────┬────────────┘
                                    │
                                    ▼
                       ┌─────────────────────────┐
                       │   Model Layer (Mongoose)│
                       └────────────┬────────────┘
                                    │
                                    ▼
                       ┌─────────────────────────┐
                       │     MongoDB Database    │
                       └─────────────────────────┘
```

### Layer Responsibilities
1. **Router Layer (`server/src/routes/`)**
   - Matches incoming URL path and HTTP verb (GET, POST, PUT, DELETE).
   - Applies route-specific middleware (Authentication, Role checks, Input Validation).
   - Delegates request handling to the Controller.

2. **Controller Layer (`server/src/controllers/`)**
   - **Thin Controllers**: No business logic or database queries here!
   - Extracts request data (`req.params`, `req.query`, `req.body`, `req.user`).
   - Invokes the appropriate Service function.
   - Formats the HTTP Response using standard API response helpers (`res.status(code).json(...)`).
   - Catches errors and passes them to `next(err)` for global error handling.

3. **Service Layer (`server/src/services/`)**
   - **Fat Services**: Contains all core business rules, math calculations, data transformations, and orchestration.
   - Interacts with Models to query/mutate the database.
   - Throws descriptive Custom Error objects (`AppError`, `BadRequestError`, `NotFoundError`, etc.) when rules fail.

4. **Model Layer (`server/src/models/`)**
   - Defines Mongoose Schemas, data validation, field types, indexes, and virtual fields.
   - Handles low-level database operations.

5. **Global Error Handling Middleware (`server/src/middlewares/errorHandler.js`)**
   - Catches all operational and syntax errors across the application.
   - Standardizes response structure (`{ success: false, message: "...", errors: [...] }`).
   - Logs errors cleanly in development/production.

---

## 2. Frontend Architecture (React + Vite)

```
[ Router (React Router v6) ]
          │
          ▼
[ Pages (Dashboard, Expenses, Incomes, Budgets, Auth) ]
          │
          ▼
[ Components (Forms, Tables, Charts, Modals, Navbar, Sidebar) ]
          │
          ▼
[ Global Context / State (AuthContext, ExpenseContext) ]
          │
          ▼
[ API Client (Axios Instance with Request/Response Interceptors) ]
```

### Key Architectural Concepts
- **Single Source of Truth**: Global authentication and UI themes are managed via React Context.
- **API Isolation**: All HTTP calls live inside `src/api/` services, never directly in UI components.
- **Interceptors**: Axios request interceptors automatically attach JWT bearer tokens; response interceptors catch 401 Unauthorized errors to handle session logout smoothly.

---

## 3. AI Agent Architecture (LangGraph Multi-Step State Machine)

```
[ User Request via AIChat.jsx ]
              │
              ▼ (POST /api/v1/ai/chat + JWT)
[ Auth Middleware (`protect`) ] ──> Validates Token, Extracts `req.user._id`
              │
              ▼
[ AI Controller (`aiController.js`) ]
              │
              ▼
[ AI Service (`aiService.js`) ] ──> Compiles & Invokes `financeGraph` (`userId`, `initialMessages`)
              │
              ▼
      ┌─────────────────────────┐
      │          START          │
      └────────────┬────────────┘
                   │
                   ▼
      ┌─────────────────────────┐
 ┌──► │   agent_node (Reason)   │ ◄─────────────────────────┐
 │    └────────────┬────────────┘                           │
 │                 │                                        │
 │                 ▼                                        │
 │       [ Conditional Edge ]                               │
 │       /                  \                               │
 │ (Has tool_calls &        (No tool_calls or               │
 │  stepCount < MAX)         final response ready)          │
 │      /                            \                      │
 │     ▼                              ▼                     │
 │ ┌───────────────┐        ┌───────────────────┐           │
 │ │   tool_node   │        │  synthesizer_node │           │
 │ │(Execute Tools)│        │ (Ground in Evid.) │           │
 │ └───────┬───────┘        └─────────┬─────────┘           │
 │         │                          │                     │
 │         └──────────────────────────┴─► (stepCount++) ────┘
 │                                    │
 │                                    ▼
 │                          ┌───────────────────┐
 └───────────────────────── │        END        │
 (If stepCount >= MAX)      └───────────────────┘
```

### Critical Security & Architectural Invariants
1. **User Identity Invariant**: The LLM is **never** asked for a `userId` and cannot pass one as a tool argument. `userId` is injected strictly by server-side authentication (`req.user._id`) into `financeGraph.invoke` and tool closures.
2. **Zero Financial Math in LLM**: The LLM does not perform raw additions, subtractions, or database queries. All calculations are deterministically executed by existing services (`expenseService`, `budgetService`, `dashboardService`). The LLM only explains and structures the returned facts.
3. **Bounded Agent Iterations**: The graph transition loop is hard-capped at 6 steps (`MAX_STEPS = 6`). If exceeded, the graph routes cleanly to `fallback_node` to return gathered findings rather than hanging in an infinite loop.
4. **Resilient Category Matching**: The `get_expenses` tool resolves user-provided category names against accessible categories (`$or: [{ user: null }, { user: userId }]`), and safely informs the user/LLM if an unknown category is requested without returning misleading unfiltered totals.
5. **Fail-Fast Configuration**: If `GOOGLE_GEMINI_API_KEY` is omitted, the service returns a graceful `503 Service Unavailable` with setup guidance without crashing the application.
6. **Deterministic Financial Simulation Engine**: The `simulate_budget_change` tool calculates historical breach compliance over past months and projects annual impact using deterministic arithmetic. The `compare_periods` tool computes exact income, expense, and savings deltas alongside sorted category shifts. All date queries are anchored in UTC to prevent timezone month-shifting bugs.
7. **Sanitized Observability & Call Memoization**: Tool execution logs record execution duration and parameter keys while omitting sensitive financial amounts or notes. In-turn tool call memoization prevents redundant executions of identical requests within the same agent loop.
8. **Trajectory Transparency**: The state graph records human-friendly milestone descriptions in `stepsTaken` and structured facts in `evidence`. The frontend renders this analysis chain so users can inspect multi-step analytical reasoning without exposing internal raw tokens.
9. **MCP Protocol Isolation**: The FinanceFlow MCP Server encapsulates business services behind official `@modelcontextprotocol/sdk` boundaries. Tools are dynamically discoverable via `tools/list` and executable via `tools/call`. Cross-tenant data leaks over generic JSON-RPC are physically prevented by lexically binding the authenticated `userId` to the server factory instance and rejecting unauthenticated calls with standard protocol errors.

---

## 4. Model Context Protocol (MCP) Decoupling Layer

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                       FinanceFlow Multi-Agent System                        │
│                                                                             │
│   ┌──────────────────────────┐               ┌──────────────────────────┐   │
│   │  LangGraph State Machine │               │   External MCP Client    │   │
│   │   (Agent / Synthesizer)  │               │ (e.g., Claude Desktop,   │   │
│   └────────────┬─────────────┘               │  External Microservice)  │   │
│                │                             └────────────┬─────────────┘   │
│                ▼                                          │                 │
│   ┌──────────────────────────┐                            │                 │
│   │    Internal MCP Client   │                            │                 │
│   │ (`src/mcp/client.js`)    │                            │                 │
│   └────────────┬─────────────┘                            │                 │
│                │                                          │                 │
│                ▼ (JSON-RPC 2.0 / MCP Protocol)           ▼                 │
│         [ InMemoryTransport ]                   [ Stdio / SSE Transport ]  │
│                │                                          │                 │
│                └───────────────────┬──────────────────────┘                 │
│                                    ▼                                        │
│                      ┌───────────────────────────┐                          │
│                      │   FinanceFlow MCP Server  │                          │
│                      │    (`src/mcp/server.js`)  │                          │
│                      └─────────────┬─────────────┘                          │
│                                    │ (Lexical User Scoping & Invariants)    │
│                                    ▼                                        │
│             ┌──────────────────────────────────────────────┐                │
│             │   Core Deterministic Business Services       │                │
│             │  (expenseService, budgetService, income...)  │                │
│             └──────────────────────────────────────────────┘                │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Architectural Responsibilities
- **Server Factory (`server/src/mcp/server.js`)**: Configures standard MCP tool definitions (`MCP_TOOL_DEFINITIONS`) and handles `tools/list` and `tools/call`. Lexically captures authenticated user context to enforce strict multi-tenant boundaries.
- **Client Wrapper (`server/src/mcp/client.js`)**: Encapsulates official MCP `Client`, managing protocol handshakes, capability negotiation, and tool execution.
- **Tool Adapter (`server/src/mcp/mcpToolAdapter.js`)**: Bridges dynamically discovered MCP tools into LangChain `DynamicStructuredTool` instances with Zod schema validation for consumption by LangGraph.
- **Transports**:
  - `InMemoryTransport`: Zero-overhead in-process agent execution for high-performance web traffic.
  - `StdioServerTransport` (`server/src/mcp/stdioServer.js`): Standard I/O interface for developer inspection and external desktop clients.
  - `StreamableHTTPServerTransport` (`server/src/mcp/httpServer.js`): Remote HTTP transport implementing the MCP Streamable HTTP specification over `POST /mcp` (SSE-streamed responses), `GET /mcp` (SSE event streaming), and `DELETE /mcp` (session termination). Enforces cryptographic Bearer JWT authentication, user-to-session ownership binding, and DNS rebinding protection via `hostHeaderValidation`.

---

## 5. External Productivity Services & Token Encryption Layer

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                     External Service Integrations Architecture              │
│                                                                             │
│   ┌──────────────────────────┐               ┌──────────────────────────┐   │
│   │  LangGraph Agent Tools   │               │     MCP Protocol Tools   │   │
│   │(schedule_financial_review│               │ (financeflow_schedule_   │   │
│   │ export_report_to_drive)  │               │  financeflow_export_...) │   │
│   └────────────┬─────────────┘               └────────────┬─────────────┘   │
│                │                                          │                 │
│                └───────────────────┬──────────────────────┘                 │
│                                    ▼                                        │
│                   ┌──────────────────────────────────┐                      │
│                   │    Domain Services Integration   │                      │
│                   │ (calendarService / driveService) │                      │
│                   └────────────────┬─────────────────┘                      │
│                                    │                                        │
│           ┌────────────────────────┴────────────────────────┐               │
│           ▼                                                 ▼               │
│ ┌───────────────────────────┐                     ┌───────────────────┐     │
│ │ Human Confirmation Gate   │                     │ exportService.js  │     │
│ │ (Draft Proposal Fallback) │                     │ (RFC 4180 CSV)    │     │
│ └─────────┬─────────────────┘                     └─────────┬─────────┘     │
│           │                                                 │               │
│           └────────────────────────┬────────────────────────┘               │
│                                    ▼                                        │
│                   ┌──────────────────────────────────┐                      │
│                   │     googleOAuthService.js        │                      │
│                   │ (auto-refresh, token management) │                      │
│                   └────────────────┬─────────────────┘                      │
│                                    │ (Encrypted at Rest)                    │
│                                    ▼                                        │
│                   ┌──────────────────────────────────┐                      │
│                   │   OAuthIntegration Model         │                      │
│                   │ (AES-256-GCM + Scrypt 32-byte)   │                      │
│                   └────────────────┬─────────────────┘                      │
│                                    │                                        │
│                                    ▼                                        │
│                   ┌──────────────────────────────────┐                      │
│                   │    Google APIs (Calendar / Drive)│                      │
│                   └──────────────────────────────────┘                      │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Architectural Invariants for External Integrations
1. **Decoupled Fallback Guarantee**: Core FinanceFlow features, analytics, and AI agent reasoning remain 100% operational when third-party OAuth credentials are missing, unconfigured, or revoked. The agent returns clear instructions rather than throwing unhandled exceptions.
2. **Zero Mathematical Duplication**: The Google Drive export workflow never writes ad-hoc database queries or formatting. It delegates directly to `exportService.generateFinancialCsv` to ensure strict single-source-of-truth calculations across the platform.
3. **Human-in-the-Loop (HITL) Confirmation**: External write mutations (such as adding events to Google Calendar) never execute blindly. When `confirmed: false` (the default), `calendarService` generates a structured draft proposal asking for user agreement. Only when `confirmed: true` is provided will the external Google Calendar API be invoked.
4. **AES-256-GCM Cryptographic Storage**: Third-party OAuth access and refresh tokens are encrypted at rest using AES-256-GCM authenticated cipher with 32-byte keys derived from `JWT_SECRET` via `crypto.scryptSync`. Each stored token incorporates an independent 16-byte random IV and 16-byte authentication tag, ensuring confidentiality and detecting tampering.
5. **Automatic Token Refresh**: The `googleOAuthService` verifies token expiration on every access, automatically exchanging the refresh token for a new access token when expired and updating the encrypted record in MongoDB transparently.

---

## 6. Human-in-the-Loop (HITL) & Controlled Write Actions Layer

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                     Human-in-the-Loop (HITL) Architecture                   │
│                                                                             │
│   [ User in Chat UI ]                                                       │
│            │                                                                │
│            ▼ (Natural language: "Increase dining budget to $400")           │
│   [ LangGraph Agent Node ]                                                  │
│            │                                                                │
│            ▼ (Calls propose_budget_limit tool)                              │
│   [ proposalService.proposeBudgetLimit ]                                    │
│            │                                                                │
│            ├─► 1. Resolves category & existing budget                       │
│            ├─► 2. Generates Diff & Financial Impact                         │
│            ├─► 3. Signs HMAC-SHA256 Token (5-minute TTL)                    │
│            ├─► 4. Persists ActionProposal (status: "pending")               │
│            └─► 5. Writes ActionAuditLog (status: "PROPOSED")                │
│            │                                                                │
│            ▼ (Returns structured proposal card payload)                     │
│   [ ActionProposalCard in AIChat.jsx ]                                      │
│            │                                                                │
│            ├──► User clicks "Approve & Apply"                               │
│            │         │                                                      │
│            │         ▼ (POST /api/v1/ai/action/execute)                     │
│            │   [ actionController.executeAction ]                           │
│            │         ├─► Validates token signature & expiration             │
│            │         ├─► Validates user ownership (IDOR defense)            │
│            │         ├─► Enforces one-time execution (Replay prevention)    │
│            │         ├─► Calls verified domain service (budgetService)      │
│            │         ├─► Updates ActionProposal (status: "executed")        │
│            │         └─► Writes ActionAuditLog (status: "EXECUTED")         │
│            │                                                                │
│            └──► User clicks "Reject"                                        │
│                      │                                                      │
│                      ▼ (POST /api/v1/ai/action/reject)                      │
│                [ actionController.rejectAction ]                            │
│                      ├─► Updates ActionProposal (status: "rejected")        │
│                      └─► Writes ActionAuditLog (status: "REJECTED")         │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Core Security Invariants for Controlled Actions
1. **Zero Autonomous Database Mutations**: The LLM possesses zero autonomous write privileges. All database writes for budgets and categories must transition through a signed proposal awaiting explicit human approval.
2. **Cryptographic Token Integrity**: Proposals are bound to HMAC-SHA256 tokens derived from `JWT_SECRET`. Tampering with any payload parameter, user ID, or proposal ID invalidates the signature via constant-time verification (`crypto.timingSafeEqual`).
3. **Strict 5-Minute TTL Lifespan**: Proposals automatically expire after 300 seconds. Expired tokens cannot be executed and will transition to status `expired`.
4. **Multi-Tenant Ownership Invariant**: Proposals can only be approved by the user who owns them (`req.user._id === proposal.user`). Cross-user approvals (IDOR) are strictly rejected with HTTP 403 Forbidden.
5. **Replay & Concurrency Prevention**: Once executed or rejected, a proposal cannot be re-executed. Status checks prevent duplicate executions.
6. **Immutable Audit Trail**: Every proposed, executed, rejected, or failed action generates an immutable `ActionAuditLog` record containing before/after diffs, timestamp, IP address, and client user-agent.
---

## 7. Security Guardrails, Memory & Observability Layer

- **Untrusted Content Isolation (`server/src/utils/aiGuardrails.js`)**: Transaction descriptions, income sources, and custom notes are wrapped inside `<user_data>...</user_data>` tags with control bytes and pseudo-system delimiters stripped. Tool outputs are capped at 16,000 characters.
- **Pre-Flight IDOR & Injection Blocking**: Explicit cross-tenant queries are intercepted via `analyzeThreatSignals()` prior to LLM invocation. `userId` remains bound strictly inside JWT-derived tool closures.
- **Abuse & Cost Controls**: `aiRateLimiter.js` caps AI requests at 20 req/min per user ID and IP (HTTP 429). LLM calls enforce `maxOutputTokens: 2048` and a 15-second `withTimeout()` guard (HTTP 504).
- **Persistent Financial Memory (`UserPreference.js`)**: User goals, currency, risk tolerance, and sanitized notes are dynamically injected into `SystemMessage` context per request.
- **Observability & Benchmarking (`observabilityService.js`, `evalRunner.js`)**: Telemetry strips secrets/JWTs via `redactSensitiveData()`, anonymizes user IDs with SHA-256, supports Langfuse HTTP batch ingestion, and is verified continuously by a 52-query golden benchmark suite.
