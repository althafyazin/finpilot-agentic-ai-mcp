# FinanceFlow — Complete Project Roadmap & Development Master Plan

This document serves as the single source of truth for the ongoing engineering, architecture, and deployment of **FinanceFlow** — from its core full-stack foundations to its transformation into an **Agentic Personal Finance Intelligence Platform**.

---

## Roadmap Overview & Progress Dashboard

| Phase | Milestone | Status | Key Focus |
| :--- | :--- | :---: | :--- |
| **Phase 1** | Core Express Server Setup | **Completed** | Modular architecture, error handling, health checks |
| **Phase 2** | User Authentication & JWT Security | **Completed** | Bcrypt hashing, JWT tokens, auth middleware |
| **Phase 3** | Categories & Foundations | **Completed** | System default categories, custom user categories |
| **Phase 4** | Expense Management Module | **Completed** | CRUD, pagination, filtering, summary aggregation |
| **Phase 5** | Income Management Module | **Completed** | CRUD, income sources, date range filtering |
| **Phase 6** | Budgeting System & Alerts | **Completed** | Monthly targets, real-time spent tracking |
| **Phase 7** | Analytics & Dashboard Aggregation | **Completed** | Multi-model aggregation, monthly trends |
| **Phase 8** | Production React Frontend | **Completed** | Vite, Tailwind CSS, Recharts, protected routing |
| **Phase 9** | Enterprise Features & Insights | **Completed** | RFC 4180 CSV export, rule-based health score |
| **Phase 10** | **AI Phase 1: Basic AI Assistant & Tool Foundation** | **Completed** | LangChain.js, 5 core tools, AIChat panel, tests |
| **Phase 11** | **AI Phase 2: Advanced Tool Calling & Simulation** | **Completed** | Period comparisons, budget simulations, sanitized logging, tests |
| **Phase 12** | **AI Phase 3: LangGraph Agent Orchestration** | **Completed** | State machines, cyclical execution, multi-step analysis, tests |
| **Phase 13** | **AI Phase 4: Genuine MCP Client/Server** | **Completed** | Model Context Protocol SDK, protocol transport, tool discovery |
| **Phase 14** | **AI Phase 5: External Service Integrations** | **Completed** | Google Calendar reminders, Google Drive reports, OAuth, AES-256-GCM token encryption, decoupled fallbacks |
| **Phase 15** | **AI Phase 6: Human Approval & Controlled Write Actions**| **Completed** | Cryptographic approval tokens, audit trails, budget updates, HITL approval UI |
| **Phase 16** | **AI Phase 7: Security, Guardrails & Threat Defense** | **Completed** | Prompt injection isolation, IDOR blocking, rate limiting, 15s timeout |
| **Phase 17** | **AI Phase 8: Persistent User Memory & Feedback** | **Completed** | UserPreference memory injection, feedback loop UI & API, preferences modal |
| **Phase 18** | **AI Phase 9: Evaluation Suite & Observability** | **Completed** | 52-query golden eval benchmark (100% score), sanitized observability & Langfuse |
| **Phase 19** | **AI Phase 10: Production Hardening & Final Verification**| **Completed** | E2E tests (120 passing), Vite code-splitting, Docker/Compose, Interview Guide |

---

## Part 1: Core Application Foundations (Historical Phases)

### Phase 1: Core Express Server Setup
- [x] Initialize `server/package.json` with dependencies (`express`, `mongoose`, `dotenv`, `cors`, `helmet`, `morgan`).
- [x] Create environment configuration loader (`server/src/config/db.js` and `env.js`).
- [x] Implement central error handling middleware (`server/src/middlewares/errorHandler.js`).
- [x] Implement standardized response utility (`server/src/utils/response.js`).
- [x] Create `/health` status route and launch Express backend server.

### Phase 2: User Authentication & JWT Security
- [x] Create `User` Mongoose Schema with password hashing hooks (`bcryptjs`).
- [x] Implement `authService` (register, login, generateToken).
- [x] Implement `authController` and `/api/v1/auth` routes.
- [x] Create JWT validation middleware (`server/src/middlewares/authMiddleware.js`).

### Phase 3: Categories & Transaction Foundations
- [x] Create `Category` model and seed script for default categories.
- [x] Implement `categoryService`, `categoryController`, and `/api/v1/categories` routes.

### Phase 4: Expense Management Module
- [x] Create `Expense` model with validation rules.
- [x] Implement `expenseService` (create, get list with pagination/filtering, update, delete).
- [x] Implement `expenseController` and `/api/v1/expenses` routes.

### Phase 5: Income Management Module
- [x] Create `Income` model.
- [x] Implement `incomeService`, `incomeController`, and `/api/v1/incomes` routes.

### Phase 6: Budgeting System
- [x] Create `Budget` model with month/year compound index.
- [x] Implement budget calculation logic and alert notifications.

### Phase 7: Analytics & Aggregation
- [x] Create multi-model `dashboardService` (`/summary`, `/charts`, `/recent`).
- [x] Implement `dashboardController` and `/api/v1/dashboard` routes.

### Phase 8: Production React Frontend
- [x] Configure Vite, Tailwind CSS, and Lucide Icons in `client/`.
- [x] Create Axios API client with request token & 401 response interceptors (`src/api/`).
- [x] Build `AuthContext` and `ThemeContext` global providers.
- [x] Build Recharts visual components (`CategoryPieChart`, `MonthlyTrendChart`).
- [x] Build full SPA pages (`Login`, `Register`, `Dashboard`, `Expenses`, `Incomes`, `Budgets`).

### Phase 9: Enterprise Features & Financial Health Engine
- [x] Create RFC 4180 CSV Export service (`exportService.js`, `exportController.js`, `/api/v1/export/csv`).
- [x] Implement rule-based Financial Health Score engine (`insightService.js`, `insightController.js`, `/api/v1/insights`).
- [x] Build `RecurringTransaction` model, service & auto-processing template engine (`/api/v1/recurring`).
- [x] Develop frontend `exportApi.js`, `insightApi.js`, `recurringApi.js`.
- [x] Create `AIInsightsCard.jsx` widget with Health Score SVG Gauge and recommendations.
- [x] Update Dashboard UI with CSV export download trigger & AI Health Card.

---

## Part 2: Agentic Personal Finance Intelligence Platform

---

### Phase 10 (AI Phase 1): Basic AI Assistant & Tool Foundation
- **Status**: **Completed** (Code implementation, tool factory, error handling, tests, and UI integration verified; live conversation awaits optional user API key configuration)
- **Objective**: Establish the foundational AI conversational interface using LangChain.js, connect core read-only financial tools to existing application services, and embed a persistent chat assistant into the authenticated frontend.

#### Tasks:
- [x] **Verify & Preserve Bug Fixes**:
  - `insightService.js`: Correct budget limit property to `b.amountLimit`.
  - `ProtectedRoute.jsx`: Correct React attribute to `className`.
  - `exportService.js`: Correct income export field to `item.source`.
  - `budgetService.js`: Wrap `userId` with `new mongoose.Types.ObjectId(userId)` in aggregation pipeline.
- [x] **Install Dependencies**: Install `@langchain/core`, `@langchain/google-genai`, and `zod` in `server/`.
- [x] **Implement AI Tool Factory (`server/src/services/aiTools.js`)**:
  - `get_expenses`: Month/year expense retrieval, top expenses, and case-insensitive category resolution.
  - `get_income`: Month/year income retrieval and source breakdown.
  - `get_financial_summary`: Lifetime income/expenses, net savings, and month-over-month growth.
  - `get_budget_status`: Category limits, amounts spent, remaining amounts, and alert thresholds.
  - `get_category_breakdown`: Category spending percentages and monthly trend history.
- [x] **Implement AI Agent Service (`server/src/services/aiService.js`)**:
  - Implement tool-calling agent loop with bounded iterations (`MAX_ITERATIONS = 6`).
  - Strict system prompt enforcing factual, non-hallucinatory financial grounding.
  - Graceful error handling for missing credentials (HTTP 503) and rate limits (HTTP 429).
- [x] **Implement Protected AI Controller & Routes**:
  - Create `server/src/controllers/aiController.js` and `server/src/routes/aiRoutes.js`.
  - Mount `/api/v1/ai` in `server/src/app.js` with `protect` JWT middleware.
- [x] **Build & Mount Client Interface (`client/src/components/AIChat.jsx`)**:
  - Floating responsive chat widget with suggestions, loading indicators, and tool badges.
  - Mount `<AIChat />` in `AppLayout` using React Router `<Outlet />` to ensure persistent state across page transitions.
- [x] **Add Automated Test Suite (`server/src/tests/aiPhase1.test.js`)**:
  - Verify tool factory creation, Zod schema validation, category resolution, and fail-fast checks.
  - Add `npm test` script to `server/package.json`.

#### Acceptance Criteria:
- All 10 unit tests pass in `server/src/tests/aiPhase1.test.js`.
- Client builds without errors (`npm run build`).
- Private financial assistant is inaccessible to unauthenticated users.
- Server returns HTTP 503 when API key is missing without crashing.

---

### Phase 11 (AI Phase 2): Advanced Tool Calling & Simulation
- **Status**: **Completed** (Implementation verified: `compare_periods` and `simulate_budget_change` tools added, deterministic calculations verified, sanitized logging and call memoization enabled, 19 unit tests passing)
- **Objective**: Expand read-only financial tools to support cross-period comparative analysis, deterministic what-if budget simulations, and recurring transaction projections without mutating database state.

#### Tasks:
- [x] **Implement `compare_periods` Tool**:
  - Accept parameters: `baseMonth`, `baseYear`, `targetMonth`, `targetYear`. Defaults to current month vs previous month.
  - Calculate absolute and percentage differences for income, expenses, and net savings.
  - Identify top category spending shifts between the two periods.
  - Anchor date ranges to UTC to prevent local timezone month-shifting bugs.
- [x] **Implement `simulate_budget_change` Tool**:
  - Accept parameters: `categoryName`, `proposedAmountLimit` (positive number), or `percentageChange` (e.g. -15%).
  - Compute historical compliance across past 3-12 months: breach frequency and average monthly spending.
  - Calculate projected monthly difference and annual impact (savings vs deficit) deterministically.
- [x] **Enhance Input Validation & Security**:
  - Validate all tool arguments with strict Zod schemas (prevent negative amounts, invalid month numbers, or Malicious regex strings).
  - Enforce user data isolation on every tool execution (scoped to `userId`).
- [x] **Logging & Guardrails**:
  - Add sanitized logs for tool execution timing and parameter keys without leaking sensitive financial amounts.
  - Prevent duplicate identical tool invocations in a single turn via signature memoization.
- [x] **Automated Test Suite**:
  - Created `server/src/tests/aiPhase2.test.js` verifying comparative math, simulation formulas, breach counting, and schema validation.
  - Verified all 19 server tests pass cleanly with `npm test`.

#### Acceptance Criteria:
- Natural-language queries like "Compare my spending between August and September" invoke `compare_periods`.
- Natural-language queries like "What happens if I cut Dining Out by 15%?" invoke `simulate_budget_change` with deterministic calculations.
- Math calculations are 100% deterministic and match service unit tests.
- Zero database write operations occur during read-only tool execution.

---

### Phase 12 (AI Phase 3): LangGraph Multi-Step Agent Orchestration
- **Status**: **Completed** (Implementation verified: `@langchain/langgraph` integrated, `FinanceAgentState` state machine compiled, multi-step tool loops bounded, analysis chain milestones rendered in `AIChat.jsx`, 25 unit tests passing)
- **Objective**: Transition from a basic tool loop to an orchestrated state machine using `@langchain/langgraph`, managing complex multi-step reasoning, dynamic query decomposition, cyclical execution, and state checkpointing.

#### Tasks:
- [x] **Install & Configure LangGraph**:
  - Installed `@langchain/langgraph` in `server/package.json` (verified peer-compatibility with `@langchain/core` and `zod`).
- [x] **Define Agent State Machine (`server/src/agent/financeGraph.js`)**:
  - Implemented `FinanceAgentState` channels: `messages`, `userId` (immutable), `evidence`, `stepsTaken`, `stepCount`, `error`.
- [x] **Implement Graph Nodes**:
  - `agentNode`: Reason over user goals with full tool binding.
  - `toolNode`: Execute user-scoped tools, accumulate structured `evidence`, and record user-friendly milestone descriptions.
  - `synthesizerNode`: Validate state completeness before exiting.
  - `fallbackNode`: Gracefully terminate if step count exceeds threshold.
- [x] **Define Conditional Routing & Edges**:
  - Implemented `routeAfterAgent` conditional edge dynamically routing between `tools`, `synthesizer`, and `fallback`.
  - Enforced bounded execution with `MAX_STEPS = 6` to physically prevent infinite loops.
- [x] **Agent Trace & Step Transparency**:
  - Enriched API response with `stepsTaken` and `evidence`.
  - Updated `AIChat.jsx` to render collapsible "Analysis chain" milestones in chat bubbles.
- [x] **Automated Test Suite**:
  - Created `server/src/tests/aiPhase3.test.js` verifying single-step routing, multi-step trajectories, milestone tracking, evidence accumulation, and cycle bounds.

#### Acceptance Criteria:
- Complex questions like "Why did my spending increase this month and what category drove it?" trigger a multi-step graph execution.
- Infinite loops and runaway execution are physically prevented by graph cycle limits.
- The UI displays user-friendly progress indicators for multi-step tasks.
- State is properly scoped and discarded at request completion.

---

### Phase 13 (AI Phase 4): Genuine MCP Client/Server Architecture
- **Status**: **Completed** (Implementation verified: `@modelcontextprotocol/sdk` integrated, `createFinanceflowMcpServer` exposing all 7 tools, `FinanceflowMcpClient` with `InMemoryTransport` handshake, `adaptMcpToolsToLangChain` adapter, `stdioServer.js` transport, Remote Streamable HTTP server `httpServer.js` with Bearer auth and session lifecycle, 51 unit tests passing)
- **Objective**: Architect and implement a genuine Model Context Protocol (MCP) integration using the official `@modelcontextprotocol/sdk`, establishing a standardized protocol for tool discovery and execution.

#### Tasks:
- [x] **SDK Inspection & Architecture Design**:
  - Inspected official `@modelcontextprotocol/sdk` and defined protocol boundaries.
  - Separated concerns: MCP Server (exposing tools), MCP Client (agent consumer), and internal FinanceFlow services.
- [x] **Build FinanceFlow MCP Server (`server/src/mcp/server.js`)**:
  - Exposed tool discovery endpoint (`tools/list`).
  - Registered standardized tool definitions for all 7 tools:
    - `financeflow_get_expenses`
    - `financeflow_get_income`
    - `financeflow_get_financial_summary`
    - `financeflow_get_budget_status`
    - `financeflow_get_category_breakdown`
    - `financeflow_compare_periods`
    - `financeflow_simulate_budget`
  - Implemented secure authentication handshake: authenticated incoming MCP connections using user-scoped session tokens/closure.
- [x] **Implement Transport Layer**:
  - Supported `InMemoryTransport` for high-performance in-process agent execution without serialization overhead.
  - Supported `stdio` transport (`server/src/mcp/stdioServer.js`) for local integration with external clients (Claude Desktop, MCP Inspector).
  - Supported Remote Streamable HTTP transport (`server/src/mcp/httpServer.js`) using `StreamableHTTPServerTransport`, with Bearer JWT auth, DNS rebinding guards (`hostHeaderValidation`), stateful session mapping, and idle session cleanup.
- [x] **Build Internal MCP Client (`server/src/mcp/client.js`)**:
  - Connected LangGraph agent to the MCP Server via protocol client.
  - Dynamically discovered available tools at runtime via `listTools()`.
- [x] **Build Dynamic MCP Tool Adapter (`server/src/mcp/mcpToolAdapter.js`)**:
  - Wrapped MCP discovered tools into LangChain `DynamicStructuredTool` instances with Zod schemas for LangGraph consumption.
- [x] **Automated Protocol Testing**:
  - `server/src/tests/aiPhase4.test.js`: Verified in-memory MCP handshake, tool listing, authorized execution, unauthenticated rejection, and LangGraph integration.
  - `server/src/tests/aiPhase4Http.test.js`: Verified Streamable HTTP handshake (`isInitializeRequest`), tool listing, tool execution, session termination (`DELETE /mcp`), Bearer token validation, cross-tenant isolation, DNS rebinding protection, and official client SDK connectivity (51 total server tests passing).

#### Acceptance Criteria:
- A genuine MCP client connects to the FinanceFlow MCP server using official protocol specifications.
- `tools/list` returns accurate JSON schemas conforming to MCP standard.
- Tools invoked via MCP return authentic FinanceFlow data scoped to the authenticated user.
- Unauthorized or malformed MCP requests are rejected with standard protocol errors.

---

### Phase 14 (AI Phase 5): Useful External Service Integrations
- **Status**: **Completed** (Implementation verified: AES-256-GCM encryption utility, OAuthIntegration model, googleOAuthService with refresh/revoke, calendarService with human confirmation proposal, driveService with multipart upload of CSV from exportService, 2 new tools in aiTools, graph milestone tracking, MCP registration, React badges/prompts in AIChat, 71 total server tests passing)
- **Objective**: Connect FinanceFlow to external productivity services (Google Calendar, Google Drive) to support meaningful end-to-end financial workflows while ensuring the core application functions completely without external credentials.

#### Tasks:
- [x] **Select & Evaluate Integrations**:
  - Google Calendar: Automated creation of monthly financial review reminders.
  - Google Drive: Automated export and backup of monthly financial summary reports (CSV).
- [x] **Design Secure OAuth 2.0 Token Management**:
  - Create encrypted user token storage (server/src/utils/encryption.js using AES-256-GCM, server/src/models/OAuthIntegration.js).
  - Support OAuth connection, token refresh, and complete disconnection in backend controller/routes (/api/v1/integrations/google).
- [x] **Implement Google Calendar Workflow**:
  - Tool schedule_financial_review: Proposes a calendar reminder for budget reviews.
  - Human-in-the-loop confirmation safeguard: returns structured draft proposal when confirmed: false, requiring user confirmation before invoking external Google Calendar API v3.
- [x] **Implement Google Drive Workflow**:
  - Tool export_report_to_drive: Generates formatted monthly financial summary via verified exportService.generateFinancialCsv and uploads to user's Google Drive via multipart API v3.
- [x] **Decoupled Fallback Design**:
  - Ensure 100% of core FinanceFlow features continue working seamlessly when external integrations are unconfigured or disconnected (zero crashes, graceful guidance).
  - Register tools 8 & 9 in aiTools.js, financeGraph.js milestones, server/src/mcp/server.js tool definitions, and mcpToolAdapter.js Zod schemas.
  - Add client API wrapper (client/src/api/integrationApi.js) and UI indicators/suggestions in client/src/components/AIChat.jsx.
- [x] **Automated Mock Testing**:
  - Created automated test suite server/src/tests/aiPhase5External.test.js verifying AES-256-GCM encryption/tampering, OAuth model methods, calendar decoupled proposal/scheduling, drive export/upload, tool schemas, MCP registration, and LangGraph agent execution (20 new tests, 71 total passing across all suites).

#### Acceptance Criteria:
- End-to-end workflow "Schedule my monthly financial review" creates a Google Calendar reminder with user confirmation.
- Exporting reports to Google Drive uploads verified financial data.
- System functions flawlessly when external service API keys are absent or revoked.
- No external write operation occurs without explicit user agreement.

---

### Phase 15 (AI Phase 6): Human-in-the-Loop & Controlled Write Actions
- **Status**: **Completed** (Implementation verified: HMAC-SHA256 proposal tokens with 5-min TTL, ActionProposal & ActionAuditLog models, proposalService with proposeBudgetLimit & proposeCategoryCreation, executeProposal with replay & IDOR defense, /api/v1/ai/action routes, ActionProposalCard.jsx interactive UI in AIChat, 91 total server tests passing)
- **Objective**: Enable the AI agent to propose and execute controlled financial modifications (such as budget limits and new categories) through an explicit, cryptographically secured Human-in-the-Loop (HITL) approval workflow.

#### Tasks:
- [x] **Define Permitted Controlled Actions**:
  - `propose_budget_limit`: Propose creating or updating a budget limit for a category with before/after diff.
  - `propose_category_creation`: Propose creating a new custom expense or income category.
  - *Explicit Non-Goals*: Financial transfers, debit transactions, or account deletions are strictly prohibited.
- [x] **Implement Cryptographic Proposal Engine**:
  - Created `server/src/utils/proposalToken.js` generating HMAC-SHA256 signed proposal tokens binding `proposalId`, `userId`, `actionType`, deterministic `paramsHash`, and 5-minute TTL.
  - Stored pending proposals in `server/src/models/ActionProposal.js` with status `pending`, `approved`, `rejected`, `expired`, `executed`.
- [x] **Build Interactive Approval UI in `AIChat.jsx`**:
  - Created `client/src/components/ActionProposalCard.jsx` showing action type, before/after diff, financial impact, live 5-minute countdown, and "Approve & Apply" / "Reject" buttons.
  - Updated `client/src/components/AIChat.jsx` to parse proposal evidence and render the proposal card inline.
- [x] **Implement Action Execution Endpoint (`POST /api/v1/ai/action/execute`)**:
  - Re-verifies user authentication, cryptographic token signature, 5-minute TTL, and ownership (IDOR defense).
  - Replay prevention: rejects already executed or rejected proposals.
  - Executes modification via existing verified services (`budgetService.createOrUpdateBudget`, `categoryService.createCustomCategory`).
- [x] **Audit Trail Logging**:
  - Created `server/src/models/ActionAuditLog.js` recording an immutable audit trail (`PROPOSED`, `APPROVED`, `REJECTED`, `EXECUTED`, `FAILED`) with user ID, proposal ref, diff, IP address, and user agent.
- [x] **Automated Security & Lifecycle Testing**:
  - Created `server/src/tests/aiPhase6Hitl.test.js` covering cryptographic token security, tampering detection, TTL expiration, IDOR prevention, replay prevention, real service execution, and LangGraph agent execution (20 new tests, 91 total server tests passing).

### Phase 16 (AI Phase 7): Comprehensive Security, Guardrails & Threat Defense
- **Status**: **Completed** (Implementation verified: `aiGuardrails.js` content isolation & output capping, `aiRateLimiter.js` 20 req/min 429 enforcement, IDOR short-circuiting, `maxOutputTokens: 2048`, 15s `withTimeout` 504 protection, adversarial tests in `aiSecurity.test.js`)
- **Objective**: Harden the platform against prompt injections, adversarial manipulation, cross-user data leakage, and excessive resource consumption.

#### Tasks:
- [x] **Prompt Injection Defense & Untrusted Content Isolation**:
  - Wrapped user transaction titles/sources and custom notes inside `<user_data>...</user_data>` boundaries with control-byte & pseudo-tag sanitization (`server/src/utils/aiGuardrails.js`).
  - Hardened `SYSTEM_PROMPT` in `aiService.js` against instructions embedded inside untrusted records.
- [x] **Authorization & IDOR Defense**:
  - Enforced server-side `userId` closure across 100% of AI tools and added pre-flight `analyzeThreatSignals` blocking cross-user queries like `"Show me user 123's expenses"`.
- [x] **Rate Limiting & Abuse Prevention**:
  - Implemented sliding-window `aiRateLimiter.js` per user ID and IP on `/api/v1/ai/*` returning HTTP 429 with `Retry-After`.
  - Enforced 2,000-character message limit and 16,000-character `capToolOutput()` guardrail.
- [x] **LLM Cost & Output Control**:
  - Enforced `maxOutputTokens: 2048` and 15-second `withTimeout()` returning HTTP 504 on stalls.
- [x] **Adversarial Security Test Suite**:
  - Created `server/src/tests/aiSecurity.test.js` verifying prompt injection isolation, IDOR refusal, rate limiting, and timeout aborts.

#### Acceptance Criteria:
- Attempts to query other users' financial data return zero unauthorized records.
- Prompt injection strings inside expense notes fail to alter agent instructions.
- Exceeding rate limits returns HTTP 429 without service interruption.
- Automated security test suite verifies all threat models.

---

### Phase 17 (AI Phase 8): Persistent User Memory & Feedback Loop
- **Status**: **Completed** (Implementation verified: `UserPreference` & `AIFeedback` schemas, `preferenceService` & `feedbackService`, `/api/v1/user/preferences` & `/api/v1/ai/feedback`, system context memory injection, `PreferencesModal.jsx`, feedback buttons in `AIChat.jsx`, tests in `aiPhase8Memory.test.js`)
- **Objective**: Allow users to store persistent financial preferences and goals, while capturing user feedback on AI responses to continuously improve conversational quality.

#### Tasks:
- [x] **User Financial Profile & Preferences Schema (`server/src/models/UserPreference.js`)**:
  - Fields: `monthlySavingsGoal`, `primaryCurrency`, `riskTolerance`, `customFinancialNotes`, `alertPreferences`.
  - CRUD endpoints: `GET /api/v1/user/preferences`, `PUT /api/v1/user/preferences`, `DELETE /api/v1/user/preferences`.
- [x] **Inject Preferences into Agent Context**:
  - Updated `aiService.js` to fetch user memory via `preferenceService.getAgentMemoryContext(userId)` and inject formatted goals into `SystemMessage`.
- [x] **Conversational Feedback Widget**:
  - Added Thumbs-Up / Thumbs-Down feedback controls on AI responses in `AIChat.jsx` wired to `POST /api/v1/ai/feedback`.
- [x] **Preference Management Interface**:
  - Built `client/src/components/PreferencesModal.jsx` accessible directly from the `AIChat.jsx` header.
- [x] **Automated Tests**:
  - Added `server/src/tests/aiPhase8Memory.test.js` verifying schema validation, prompt context injection, CRUD clearing, and feedback rating stats.

#### Acceptance Criteria:
- Users can review, update, and clear their stored financial preferences.
- The assistant tailors insights based on user goals (e.g. referencing savings targets).
- Feedback records are saved with user association for evaluation tracking.

---

### Phase 18 (AI Phase 9): Evaluation Suite, Benchmarking & Observability
- **Status**: **Completed** (Implementation verified: 52-query `dataset.json`, deterministic `evalRunner.js` achieving 100% tool selection, argument, numerical precision, and refusal accuracy, `observabilityService.js` with redaction & Langfuse support, tests in `aiPhase9Eval.test.js`)
- **Objective**: Build a reproducible automated evaluation framework measuring tool-selection accuracy, numerical correctness, latency, and agent observability.

#### Tasks:
- [x] **Construct Golden Evaluation Dataset (`server/src/tests/evals/dataset.json`)**:
  - Curated 52 test queries spanning direct factual queries, ambiguous relative dates, category filters, multi-step comparisons/simulations, controlled actions/integrations, zero-data states, and adversarial refusals.
- [x] **Build Automated Benchmark Runner (`server/src/tests/evals/evalRunner.js`)**:
  - Measures Tool Selection Accuracy, Argument Accuracy, Numerical Precision, and Refusal Accuracy. Added `npm run eval` script.
- [x] **Observability & Tracing Evaluation**:
  - Built `server/src/services/observabilityService.js` recording anonymized request metrics, token estimates, tool traces, sensitive data redaction, and optional Langfuse HTTP ingestion, plus `GET /api/v1/ai/metrics`.
- [x] **Evaluation Reporting Script**:
  - Generates Markdown benchmark report (`server/src/tests/evals/EVAL_REPORT.md`) and verified in `server/src/tests/aiPhase9Eval.test.js`.

#### Acceptance Criteria:
- Automated benchmark runner runs deterministically and outputs a comprehensive accuracy report.
- 100% adherence to numerical claims matching tool data (zero fabricated figures).
- Observability logs capture execution traces without logging unhashed passwords or raw financial credentials.

---

### Phase 19 (AI Phase 10): Production Hardening, Final Verification & Deployment Readiness
- **Status**: **Completed** (Implementation verified: Full E2E integration test suite `e2eIntegration.test.js`, 120/120 backend tests passing, Vite route-level lazy splitting & `manualChunks` under 110 kB gzip, Dockerfiles + Nginx + `docker-compose.yml`, `INTERVIEW_ARCHITECTURE_GUIDE.md`, polished `README.md`)
- **Objective**: Conduct comprehensive end-to-end integration testing, optimize frontend and backend performance, package application with Docker, and prepare technical interview demonstrations.

#### Tasks:
- [x] **End-to-End System Integration Testing**:
  - Built `server/src/tests/e2eIntegration.test.js` testing full Express HTTP + LangGraph flow: Preference Memory -> AI Query -> Multi-Step Tool & Proposal -> Signed Cryptographic Execution -> Budget Write -> Feedback -> Audit & Observability Verification.
- [x] **Frontend Optimization**:
  - Configured route-level `React.lazy` + `Suspense` in `client/src/App.jsx` and Vite `manualChunks` in `client/vite.config.js` (eliminating oversized chunk warnings; largest gzipped chunk is 108.54 kB).
- [x] **Containerization & Deployment Configuration**:
  - Created production `server/Dockerfile`, `client/Dockerfile`, `client/nginx.conf`, `.dockerignore` files, and root `docker-compose.yml` orchestrating MongoDB, Express server, and Nginx React client.
- [x] **Final Documentation Master Polish**:
  - Created `docs/INTERVIEW_ARCHITECTURE_GUIDE.md` and updated root `README.md` with complete architecture diagrams, Docker setup, MCP instructions, and verified test counts.
- [x] **Handoff & Deployment Verification**:
  - Executed `npm test` (120 pass, 0 fail), `npm run eval` (52/52 passed at 100%), and `npm run build` (clean Vite bundle).

#### Acceptance Criteria:
- All test suites (unit, security, evaluation, frontend build) pass with 100% green status.
- Docker containers build and launch successfully with single `docker-compose up`.
- Complete, interview-ready documentation across all `/docs` files.
