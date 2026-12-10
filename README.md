<div align="center">

# FinanceFlow

### Agentic AI-Powered Personal Finance Intelligence Platform with MCP Integration

A production-ready MERN-stack personal finance platform combining deterministic financial tracking, visual analytics, LangGraph multi-step agent orchestration, Model Context Protocol (MCP) interoperability, cryptographic Human-in-the-Loop (HITL) write controls, security guardrails, persistent financial memory, and automated evaluation benchmarking.

<br/>

![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-5-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-20-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-REST_API-000000?style=for-the-badge&logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248?style=for-the-badge&logo=mongodb&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white)

</div>

---

## Core Capabilities

- **Full-Stack Finance Management**: Expenses, Income, Categories, Monthly Category Budgets with real-time alerts, Recurring Transactions engine, RFC 4180 CSV export, and rule-based Financial Health Score.
- **LangGraph Agent Orchestration**: Stateful multi-step agent (`StateGraph`) with bounded cycle limits (`MAX_STEPS = 6`), step-by-step milestone reporting, deterministic period comparisons, and what-if budget simulations.
- **Genuine Model Context Protocol (MCP)**: Official `@modelcontextprotocol/sdk` server exposing 11 tools across **InMemoryTransport**, local **stdio** (Claude Desktop / MCP Inspector), and **Remote Streamable HTTP** (`/mcp`) with Bearer JWT authentication, session binding, and DNS rebinding protection.
- **Human-in-the-Loop (HITL) Write Approvals**: Signed HMAC-SHA256 proposal tokens (5-minute TTL) with visual before/after diff cards (`ActionProposalCard.jsx`), IDOR & replay protection, and immutable `ActionAuditLog` tracking.
- **External Integrations (Decoupled)**: AES-256-GCM encrypted Google OAuth 2.0 integration for scheduling financial review reminders (Google Calendar) and backing up CSV reports (Google Drive), with seamless offline fallback.
- **Security Guardrails & Persistent Memory**: `<user_data>` prompt-injection isolation, 16 kB tool output caps, 20 req/min rate limiting (HTTP 429), 15s invocation timeout (HTTP 504), persistent user savings/currency memory, and response feedback loop.
- **Observability & Evaluation**: Redacted telemetry + optional Langfuse ingestion, backed by a 52-query Golden Evaluation Benchmark scoring **100%** on tool selection, argument accuracy, numerical precision, and adversarial refusal.

---

## Architecture Overview

```mermaid
flowchart TD
    USER([User]) --> CLIENT[React 18 + Vite Client]
    CLIENT --> API[Express REST API + Rate Limiter]
    API --> AUTH[JWT Authentication]
    AUTH --> ROUTES[Controllers & Routes]
    ROUTES --> SERVICES[Deterministic Domain Services]
    SERVICES --> MODELS[Mongoose Models]
    MODELS --> DB[(MongoDB)]

    API --> AI[AIService + LangGraph StateGraph]
    AI --> MEM[UserPreference Memory + Guardrails]
    AI --> MCP[FinanceFlow MCP Server / Client]
    MCP --> SERVICES
    SERVICES --> HITL[HMAC Signed Proposal & Audit Engine]
    SERVICES --> EXT[Google Calendar & Drive Services]
```

---

## Quick Start

### Option 1: Docker Compose (Recommended Production Setup)

```bash
docker-compose up --build -d
```

- Frontend (Nginx + React bundle): `http://localhost`
- Backend API: `http://localhost:5000/api/v1`
- Healthcheck: `GET http://localhost:5000/api/v1/health`

### Option 2: Local Development

**1. Backend Setup**
```bash
cd server
npm install
cp .env.example .env
npm run dev
```

**2. Frontend Setup**
```bash
cd client
npm install
npm run dev
```

---

## Verification, Testing & Benchmarking

```bash
# Run complete automated test suite (120 unit, protocol, security, memory, eval & E2E tests)
npm test --prefix server

# Run 52-query Golden Evaluation Benchmark and regenerate report
npm run eval --prefix server

# Build optimized production frontend bundle
npm run build --prefix client
```

---

## Additional Documentation

- [Architecture Specification](docs/ARCHITECTURE.md)
- [REST & MCP API Documentation](docs/API_DOCUMENTATION.md)
- [Interview Architecture & Trade-Offs Guide](docs/INTERVIEW_ARCHITECTURE_GUIDE.md)
- [Complete Development Roadmap](docs/TODO.md)
- [Feature Changelog](docs/FEATURE_LOG.md)
