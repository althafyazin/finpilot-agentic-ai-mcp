const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const config = require('../config/env');
const connectDB = require('../config/db');
const User = require('../models/User');
const { verifyToken } = require('../utils/jwt');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { isInitializeRequest } = require('@modelcontextprotocol/sdk/types.js');
const { hostHeaderValidation } = require('@modelcontextprotocol/sdk/server/middleware/hostHeaderValidation.js');
const { createFinanceflowMcpServer } = require('./server');

/**
 * Creates authentication middleware for MCP HTTP endpoints.
 * Cryptographically verifies the Bearer JWT token against JWT_SECRET and resolves the active user.
 *
 * @param {Object} [options]
 * @param {Function} [options.userResolver] - Optional custom user resolver for testing.
 * @returns {Function} Express middleware
 */
function createMcpAuthMiddleware(options = {}) {
  const { userResolver } = options;

  return async (req, res, next) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader) {
        res.set('WWW-Authenticate', 'Bearer error="missing_token", error_description="Authorization header with Bearer token is required"');
        return res.status(401).json({
          jsonrpc: '2.0',
          error: { code: -32001, message: 'Unauthorized: Missing Authorization header' },
          id: null,
        });
      }

      const [type, token] = authHeader.split(' ');
      if (!type || type.toLowerCase() !== 'bearer' || !token) {
        res.set('WWW-Authenticate', 'Bearer error="invalid_token", error_description="Expected Bearer TOKEN"');
        return res.status(401).json({
          jsonrpc: '2.0',
          error: { code: -32001, message: 'Unauthorized: Invalid Authorization header format' },
          id: null,
        });
      }

      let decoded;
      try {
        decoded = verifyToken(token);
      } catch (err) {
        res.set('WWW-Authenticate', `Bearer error="invalid_token", error_description="${err.message}"`);
        return res.status(401).json({
          jsonrpc: '2.0',
          error: { code: -32001, message: `Unauthorized: ${err.message}` },
          id: null,
        });
      }

      // Check token expiration explicitly
      if (decoded.exp && decoded.exp < Date.now() / 1000) {
        res.set('WWW-Authenticate', 'Bearer error="invalid_token", error_description="Token has expired"');
        return res.status(401).json({
          jsonrpc: '2.0',
          error: { code: -32001, message: 'Unauthorized: Token has expired' },
          id: null,
        });
      }

      // Resolve user from database or custom mock resolver
      let user;
      if (typeof userResolver === 'function') {
        user = await userResolver(decoded.id, decoded);
      } else {
        user = await User.findById(decoded.id);
      }

      if (!user) {
        res.set('WWW-Authenticate', 'Bearer error="invalid_token", error_description="User not found"');
        return res.status(401).json({
          jsonrpc: '2.0',
          error: { code: -32001, message: 'Unauthorized: User belonging to this token no longer exists' },
          id: null,
        });
      }

      req.user = user;
      req.userId = user._id ? user._id.toString() : user.id ? user.id.toString() : decoded.id;
      next();
    } catch (err) {
      return res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal authentication error' },
        id: null,
      });
    }
  };
}

/**
 * Creates and configures the Express application for the Streamable HTTP MCP server.
 *
 * @param {Object} [options]
 * @param {Array<string>} [options.allowedHostnames] - Hostnames permitted for DNS rebinding protection.
 * @param {Function} [options.userResolver] - Custom user resolver for testing.
 * @param {Array} [options.customTools] - Optional mock tools for testing.
 * @param {number} [options.idleTimeoutMs=1800000] - Session idle timeout in milliseconds (default 30 min).
 * @param {number} [options.maxSessions=1000] - Maximum concurrent MCP sessions.
 * @returns {Object} { app, sessions, closeAllSessions }
 */
function createMcpHttpApp(options = {}) {
  const app = express();
  const sessions = new Map();
  const idleTimeoutMs = options.idleTimeoutMs || 30 * 60 * 1000;
  const maxSessions = options.maxSessions || 1000;

  // 1. Security Headers
  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );

  // 2. CORS configuration
  app.use(
    cors({
      origin: '*', // Allows external MCP clients
      methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'mcp-session-id', 'last-event-id'],
      exposedHeaders: ['mcp-session-id', 'WWW-Authenticate'],
    })
  );

  // 3. DNS Rebinding Protection via Host Header Validation
  const allowedHosts = options.allowedHostnames || [
    'localhost',
    '127.0.0.1',
    '[::1]',
    '0.0.0.0',
  ];
  if (process.env.MCP_ALLOWED_HOSTS) {
    const extraHosts = process.env.MCP_ALLOWED_HOSTS.split(',').map((h) => h.trim());
    allowedHosts.push(...extraHosts);
  }
  app.use(hostHeaderValidation(allowedHosts));

  // 4. Body Parser
  app.use(express.json({ limit: '1mb' }));

  // 5. Authentication Middleware
  const authMiddleware = createMcpAuthMiddleware({ userResolver: options.userResolver });

  // 6. Response connection tracker to avoid terminating active SSE streams
  const trackResponse = (session, res) => {
    if (!res.socket || res.destroyed) return;
    session.open++;
    res.on('close', () => {
      session.open--;
      session.lastActive = Date.now();
    });
  };

  // 7. Background Idle Session Reaper
  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - idleTimeoutMs;
    for (const [sid, session] of sessions.entries()) {
      if (session.open === 0 && session.lastActive < cutoff) {
        console.log(`[FinanceFlow MCP HTTP] Reaping idle session: ${sid}`);
        session.transport.close().catch(() => {});
        sessions.delete(sid);
      }
    }
  }, 60000);
  if (cleanupTimer.unref) cleanupTimer.unref();

  // ─── POST /mcp: JSON-RPC Message Handling ────────────────────────────
  app.post('/mcp', authMiddleware, async (req, res) => {
    const sessionId = req.headers['mcp-session-id'];
    const authUserId = req.userId;

    try {
      // Branch A: Existing Session Request
      if (sessionId) {
        const session = sessions.get(sessionId);
        if (!session) {
          return res.status(404).json({
            jsonrpc: '2.0',
            error: { code: -32001, message: 'Session not found' },
            id: null,
          });
        }

        // Security Invariant: Verify session ownership (cross-tenant hijacking prevention)
        if (session.userId !== authUserId) {
          return res.status(403).json({
            jsonrpc: '2.0',
            error: { code: -32001, message: 'Forbidden: Session does not belong to authenticated user' },
            id: null,
          });
        }

        trackResponse(session, res);
        await session.transport.handleRequest(req, res, req.body);
        return;
      }

      // Branch B: New Initialization Request
      if (isInitializeRequest(req.body)) {
        if (sessions.size >= maxSessions) {
          return res.status(503).json({
            jsonrpc: '2.0',
            error: { code: -32000, message: 'Too many active MCP sessions' },
            id: null,
          });
        }

        // Create user-scoped MCP Server instance
        const server = createFinanceflowMcpServer({
          userId: authUserId,
          customTools: options.customTools,
        });

        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => crypto.randomUUID(),
          onsessioninitialized: (sid) => {
            sessions.set(sid, {
              transport,
              server,
              userId: authUserId,
              open: 0,
              lastActive: Date.now(),
            });
          },
        });

        transport.onclose = () => {
          const sid = transport.sessionId;
          if (sid && sessions.has(sid)) {
            sessions.delete(sid);
          }
        };

        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
        return;
      }

      // Branch C: Invalid Request (Missing session ID on non-init request)
      return res.status(400).json({
        jsonrpc: '2.0',
        error: {
          code: -32600,
          message: 'Bad Request: No valid session ID provided and request is not an initialization request',
        },
        id: null,
      });
    } catch (err) {
      console.error('[FinanceFlow MCP HTTP] POST error:', err.message);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal server error' },
          id: null,
        });
      }
    }
  });

  // ─── GET /mcp: Server-Sent Events (SSE) Stream ───────────────────────
  app.get('/mcp', authMiddleware, async (req, res) => {
    const sessionId = req.headers['mcp-session-id'];
    const authUserId = req.userId;

    if (!sessionId) {
      return res.status(400).json({
        jsonrpc: '2.0',
        error: { code: -32600, message: 'Missing mcp-session-id header' },
        id: null,
      });
    }

    const session = sessions.get(sessionId);
    if (!session) {
      return res.status(404).json({
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Session not found' },
        id: null,
      });
    }

    if (session.userId !== authUserId) {
      return res.status(403).json({
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Forbidden: Session does not belong to authenticated user' },
        id: null,
      });
    }

    trackResponse(session, res);
    await session.transport.handleRequest(req, res);
  });

  // ─── DELETE /mcp: Session Termination ────────────────────────────────
  app.delete('/mcp', authMiddleware, async (req, res) => {
    const sessionId = req.headers['mcp-session-id'];
    const authUserId = req.userId;

    if (!sessionId) {
      return res.status(400).json({
        jsonrpc: '2.0',
        error: { code: -32600, message: 'Missing mcp-session-id header' },
        id: null,
      });
    }

    const session = sessions.get(sessionId);
    if (!session) {
      return res.status(404).json({
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Session not found' },
        id: null,
      });
    }

    if (session.userId !== authUserId) {
      return res.status(403).json({
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Forbidden: Session does not belong to authenticated user' },
        id: null,
      });
    }

    try {
      trackResponse(session, res);
      await session.transport.handleRequest(req, res);
    } finally {
      sessions.delete(sessionId);
      await session.transport.close().catch(() => {});
    }
  });

  const closeAllSessions = async () => {
    clearInterval(cleanupTimer);
    for (const session of sessions.values()) {
      await session.transport.close().catch(() => {});
    }
    sessions.clear();
  };

  return {
    app,
    sessions,
    closeAllSessions,
  };
}

/**
 * Starts the standalone Streamable HTTP MCP server listening on a specified port.
 *
 * @param {Object} [options]
 * @param {number} [options.port] - Port to listen on (defaults to process.env.MCP_PORT or 3001).
 * @returns {Promise<Object>} { server, app, port, close }
 */
async function startMcpHttpServer(options = {}) {
  const port = typeof options.port === 'number'
    ? options.port
    : (process.env.MCP_PORT ? parseInt(process.env.MCP_PORT, 10) : 3001);
  const { app, sessions, closeAllSessions } = createMcpHttpApp(options);

  // Connect to MongoDB if not connected
  if (mongoose.connection.readyState === 0 && !options.skipDb) {
    await connectDB();
  }

  return new Promise((resolve) => {
    const server = app.listen(port, () => {
      const assignedPort = server.address().port;
      console.log(`[FinanceFlow MCP HTTP] Server listening on port ${assignedPort} at /mcp`);
      resolve({
        server,
        app,
        port: assignedPort,
        sessions,
        close: async () => {
          await closeAllSessions();
          if (typeof server.closeAllConnections === 'function') {
            server.closeAllConnections();
          }
          await new Promise((r) => server.close(r));
        },
      });
    });
  });
}

// Standalone execution entrypoint
if (require.main === module) {
  startMcpHttpServer().catch((err) => {
    console.error('[FinanceFlow MCP HTTP] Fatal server error:', err);
    process.exit(1);
  });
}

module.exports = {
  createMcpHttpApp,
  createMcpAuthMiddleware,
  startMcpHttpServer,
};
