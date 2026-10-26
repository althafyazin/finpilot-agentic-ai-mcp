const { createFinanceflowMcpServer, MCP_TOOL_DEFINITIONS, normalizeToolName } = require('./server');
const { FinanceflowMcpClient } = require('./client');
const { adaptMcpToolsToLangChain, resolveSchemaForTool, ZOD_SCHEMAS } = require('./mcpToolAdapter');
const { createMcpHttpApp, startMcpHttpServer, createMcpAuthMiddleware } = require('./httpServer');
const { runStdioServer } = require('./stdioServer');

module.exports = {
  createFinanceflowMcpServer,
  MCP_TOOL_DEFINITIONS,
  normalizeToolName,
  FinanceflowMcpClient,
  adaptMcpToolsToLangChain,
  resolveSchemaForTool,
  ZOD_SCHEMAS,
  createMcpHttpApp,
  startMcpHttpServer,
  createMcpAuthMiddleware,
  runStdioServer,
};
