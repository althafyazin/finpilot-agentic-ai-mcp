# REST API Specification

Standard API Base URL: `http://localhost:5000/api/v1`

Standard JSON Response Structure:
```json
{
  "success": true,
  "message": "Operation successful",
  "data": { ... }
}
```
Standard Error Response Structure:
```json
{
  "success": false,
  "message": "Validation Error",
  "errors": [ "Email is already registered" ]
}
```

---

## 1. System & Health Check
- `GET /health` - Check backend server & database connectivity status.

## 2. Authentication (`/api/v1/auth`)
- `POST /auth/register` - Register new user account.
- `POST /auth/login` - Authenticate user & issue JWT token.
- `GET /auth/me` - Get current authenticated user profile (Protected).
- `POST /auth/logout` - Logout user.

## 3. Categories (`/api/v1/categories`)
- `GET /categories` - List user & default categories (Protected).
- `POST /categories` - Create custom category (Protected).
- `DELETE /categories/:id` - Delete custom category (Protected).

## 4. Expenses (`/api/v1/expenses`)
- `GET /expenses` - List user expenses with pagination & filters (Protected).
- `POST /expenses` - Create expense (Protected).
- `GET /expenses/:id` - Get expense details (Protected).
- `PUT /expenses/:id` - Update expense (Protected).
- `DELETE /expenses/:id` - Delete expense (Protected).

## 5. Incomes (`/api/v1/incomes`)
- `GET /incomes` - List user incomes with pagination & filters (Protected).
- `POST /incomes` - Create income record (Protected).
- `PUT /incomes/:id` - Update income record (Protected).
- `DELETE /incomes/:id` - Delete income record (Protected).

## 6. Budgets (`/api/v1/budgets`)
- `GET /budgets` - List budgets and budget vs spent progress (Protected).
- `POST /budgets` - Set/Create budget for category (Protected).
- `PUT /budgets/:id` - Update budget limit (Protected).

## 7. Analytics & Dashboard (`/api/v1/dashboard`)
- `GET /dashboard/summary` - Total income, total expenses, net balance, monthly breakdown (Protected).
- `GET /dashboard/charts` - Category-wise spending breakdown for charts (Protected).

## 8. AI Financial Assistant (`/api/v1/ai`)
- `POST /ai/chat` - Natural language financial assistant query (Protected).
  - **Headers**: `Authorization: Bearer <token>`
  - **Request Body**:
    ```json
    {
      "message": "Compare my spending between August and September 2026"
    }
    ```
  - **Success Response (200)**:
    ```json
    {
      "success": true,
      "message": "AI response generated successfully",
      "data": {
        "response": "Comparing August and September 2026: your total spending increased by $250.00 (+25.0%)...",
        "toolsUsed": ["compare_periods", "get_budget_status"],
        "stepsTaken": [
          "Compared financial performance across periods",
          "Retrieved category budget targets and utilization"
        ],
        "evidence": {
          "compare_periods": { ... },
          "get_budget_status": { ... }
        }
      }
    }
    ```
  - **Error Responses**:
    - `400 Bad Request`: Message missing, empty, or exceeds 2,000 characters.
    - `401 Unauthorized`: Invalid or missing JWT bearer token.
    - `503 Service Unavailable`: `GOOGLE_GEMINI_API_KEY` not configured in server environment.

### Supported Deterministic AI Tools (Read-Only)
1. `get_expenses`: Retrieves monthly expenses, totals, and top transactions with case-insensitive category resolution.
2. `get_income`: Retrieves monthly income records, sources, and total income.
3. `get_financial_summary`: Retrieves lifetime totals, net savings, and month-over-month growth metrics.
4. `get_budget_status`: Retrieves category budget limits, spent amounts, percentage used, and alert status.
5. `get_category_breakdown`: Retrieves percentage spending breakdowns by category and trend charts.
6. `compare_periods`: Compares income, expenses, net savings, and category spending shifts between two periods.
7. `simulate_budget_change`: Evaluates historical breach compliance (3–12 months) and projected annual savings/deficits for what-if budget limit adjustments.
8. `schedule_financial_review`: Proposes (confirmed: false) or schedules (confirmed: true) a monthly financial review reminder on Google Calendar with human confirmation guard.
9. `export_report_to_drive`: Generates a monthly financial summary CSV via exportService and uploads to user's Google Drive via multipart API v3.
10. `propose_budget_limit`: Proposes setting or adjusting a monthly category budget limit; generates a cryptographically signed proposal awaiting explicit user confirmation.
11. `propose_category_creation`: Proposes creating a new custom expense or income category; generates a signed proposal awaiting explicit user confirmation.

---

## 9. Model Context Protocol (MCP) Integration

FinanceFlow implements the official **Model Context Protocol (MCP)** specification via `@modelcontextprotocol/sdk`, enabling standardized JSON-RPC 2.0 tool discovery and execution for external clients and internal decoupled agent workflows.

### MCP Server Endpoints (JSON-RPC 2.0)
- **Tool Listing Protocol (`tools/list`)**:
  - **Request**: `{ "method": "tools/list", "params": {} }`
  - **Response**: Returns JSON Schema definitions for all 7 tools registered under the `financeflow_` namespace.
- **Tool Invocation Protocol (`tools/call`)**:
  - **Request**: `{ "method": "tools/call", "params": { "name": "financeflow_compare_periods", "arguments": { "baseMonth": 7, "targetMonth": 8 } } }`
  - **Response**: Standard MCP content envelope:
    ```json
    {
      "content": [
        {
          "type": "text",
          "text": "{\"basePeriod\":\"Jul 2026\",\"targetPeriod\":\"Aug 2026\",\"deltaExpense\":-350,...}"
        }
      ]
    }
    ```

### Registered Standardized MCP Tools
| MCP Tool Name | Description | Required Parameters |
| :--- | :--- | :--- |
| `financeflow_get_expenses` | Monthly expenses with category filtering | None (`month`, `year`, `categoryName` optional) |
| `financeflow_get_income` | Monthly income records and streams | None (`month`, `year` optional) |
| `financeflow_get_financial_summary` | High-level lifetime balances and savings | None |
| `financeflow_get_budget_status` | Budget limits, utilization, and alerts | None (`month`, `year` optional) |
| `financeflow_get_category_breakdown` | Percentage distributions and top category | None (`month`, `year` optional) |
| `financeflow_compare_periods` | Cross-period mathematical deltas and shifts | None (`baseMonth`, `baseYear`, `targetMonth`, `targetYear` optional) |
| `financeflow_simulate_budget` | Historical compliance & projected annual savings | `categoryName` (plus `proposedAmountLimit` or `percentageChange`) |
| `financeflow_schedule_financial_review` | Proposes or schedules budget review on Google Calendar | None (`reviewDate`, `title`, `durationMinutes`, `confirmed` optional) |
| `financeflow_export_report_to_drive` | Exports financial CSV to Google Drive | None (`month`, `year`, `fileFormat` optional) |
| `financeflow_propose_budget_limit` | Proposes setting or adjusting a category budget limit | `categoryName`, `amountLimit` (`month`, `year` optional) |
| `financeflow_propose_category_creation` | Proposes creating a new custom category | `name`, `type` (`color`, `icon` optional) |

### Supported Transports & Authentication Scoping
1. **InMemoryTransport**: Used for internal LangGraph execution. Eliminates network/IPC serialization overhead while maintaining 100% MCP protocol compliance.
2. **Stdio Transport (`server/src/mcp/stdioServer.js`)**: Allows external MCP clients (Claude Desktop, MCP Inspector) to interact via standard I/O:
   ```bash
   FINANCEFLOW_USER_ID=<userId> node src/mcp/stdioServer.js
   ```
3. **Remote Streamable HTTP Transport (`server/src/mcp/httpServer.js`)**:
   - **Endpoint**: `/mcp` (default port 3001, configurable via `MCP_PORT`).
   - **Supported Methods**:
     - `POST /mcp`: Handles initialization (`isInitializeRequest`), tool listing (`tools/list`), and execution (`tools/call`). Returns SSE-streamed JSON-RPC messages.
     - `GET /mcp`: Establishes SSE notification stream for active sessions. Requires `mcp-session-id`.
     - `DELETE /mcp`: Terminates active sessions and frees server resources. Requires `mcp-session-id`.
   - **Required Headers**:
     - `Authorization: Bearer <FinanceFlow_JWT>` (validates cryptographic signature and user existence).
     - `Accept: application/json, text/event-stream` (required by MCP Streamable HTTP spec).
     - `mcp-session-id: <sessionId>` (returned in `mcp-session-id` response header during initialization).
   - **DNS Rebinding Guard**: Enforces `hostHeaderValidation` allowing only whitelisted hostnames (`localhost`, `127.0.0.1`, `[::1]`, or `MCP_ALLOWED_HOSTS`).
4. **Multi-Tenant Security Invariant**: Unauthenticated tool calls without a valid user ID or session token are strictly rejected with standard MCP JSON-RPC protocol error codes (`ErrorCode.InvalidRequest` / `-32001 Unauthorized`). Sessions are bound to the authenticated user ID; attempting cross-tenant session hijacking returns HTTP 403 Forbidden.

### External Remote Claude Connector Setup
To connect Claude or remote agent systems to FinanceFlow over HTTPS:
1. Deploy with a valid TLS certificate or expose locally via secure tunnel:
   ```bash
   cloudflared tunnel --url http://localhost:3001
   ```
2. Configure client connection:
   - **Endpoint URL**: `https://<your-domain>/mcp`
   - **Transport**: `streamable-http`
   - **Headers**:
     - `Authorization`: `Bearer <token>`

---

## 10. External Service Integrations (OAuth 2.0)

Base URL: `/api/v1/integrations/google` (All endpoints require `Authorization: Bearer <token>`).

### Endpoints
- `GET /status`: Retrieves current Google integration status, connected email, scopes, and expiration.
  - **Response (200)**: `{ "success": true, "data": { "connected": true, "provider": "google", "accountEmail": "user@gmail.com", "scopes": [...], "expiresAt": "..." } }`
- `GET /auth-url`: Generates Google OAuth 2.0 consent URL requesting `calendar.events` and `drive.file` scopes with offline access (`access_type=offline`).
  - **Response (200)**: `{ "success": true, "data": { "url": "https://accounts.google.com/o/oauth2/v2/auth?..." } }`
- `POST /callback`: Exchanges authorization code from Google OAuth redirect for tokens and persists encrypted credentials via AES-256-GCM.
  - **Request**: `{ "code": "4/0A..." }`
  - **Response (200)**: `{ "success": true, "message": "Google integration successfully connected", "data": { "accountEmail": "user@gmail.com" } }`
- `POST /disconnect`: Revokes Google access/refresh tokens and deletes OAuth integration record from database.
  - **Response (200)**: `{ "success": true, "message": "Google integration disconnected and tokens revoked" }`

---

## 11. Human-in-the-Loop (HITL) Action Proposals & Audit Endpoints

Base URL: `/api/v1/ai/action` (All endpoints require `Authorization: Bearer <token>`).

### Endpoints
- `POST /execute`: Executes an approved action proposal using a cryptographically signed proposal token.
  - **Request**: `{ "proposalId": "60d5ec...", "token": "payload.signature" }`
  - **Response (200)**: `{ "success": true, "message": "Proposal successfully approved and executed.", "data": { "proposalId": "...", "actionType": "UPDATE_BUDGET_LIMIT", "result": { ... }, "auditLogId": "..." } }`
- `POST /reject`: Explicitly rejects an active pending proposal.
  - **Request**: `{ "proposalId": "60d5ec...", "token": "payload.signature", "reason": "User rejected" }`
  - **Response (200)**: `{ "success": true, "message": "Proposal was rejected.", "data": { "proposalId": "...", "status": "rejected" } }`
- `GET /pending`: Retrieves active, unexpired pending proposals for the authenticated user.
  - **Response (200)**: `{ "success": true, "data": [ ... ] }`
- `GET /audit`: Retrieves paginated action audit log history for the authenticated user.
  - **Query Params**: `?page=1&limit=20`
  - **Response (200)**: `{ "success": true, "data": { "logs": [ ... ], "pagination": { "page": 1, "limit": 20, "total": 5, "totalPages": 1 } } }`
---

## 12. User Financial Preferences & AI Feedback / Metrics

### User Preferences (`/api/v1/user/preferences`, Protected)
- `GET /`: Retrieves authenticated user's persistent financial profile (`monthlySavingsGoal`, `primaryCurrency`, `riskTolerance`, `customFinancialNotes`, `alertPreferences`).
- `PUT /`: Creates or updates preferences and validates currency, threshold, and risk tolerance enums.
- `DELETE /`: Resets stored preferences back to system defaults.

### AI Feedback, Guardrails & Observability (`/api/v1/ai/*`, Protected + Rate Limited 20 req/min)
- `POST /feedback`: Stores user thumbs-up/down rating (`{ messageId, rating: "up" | "down", userPrompt, aiResponse, toolsUsed, comment }`).
- `GET /feedback`: Returns recent feedback entries and computed satisfaction rate.
- `GET /metrics`: Returns sanitized AI trace summary (`totalTraces`, `avgDurationMs`, `totalTokens`, `langfuseConfigured`, anonymized `recentTraces`).
