require('dotenv').config();
const mongoose = require('mongoose');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { createFinanceflowMcpServer } = require('./server');

/**
 * CLI Entry point for running the FinanceFlow MCP Server over stdio.
 * Allows external MCP clients (such as Claude Desktop or the MCP Inspector)
 * to interact with FinanceFlow's financial tools over standard I/O.
 *
 * Usage:
 *   node src/mcp/stdioServer.js
 *
 * Environment variables:
 *   FINANCEFLOW_USER_ID - MongoDB ObjectId of the user whose financial data to scope.
 *   MONGODB_URI - MongoDB connection string (defaults to process.env.MONGODB_URI).
 */
async function runStdioServer() {
  const userId = process.env.FINANCEFLOW_USER_ID;
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://localhost:27017/financeflow';

  if (!userId) {
    console.error(
      '[FinanceFlow MCP Stdio] WARNING: FINANCEFLOW_USER_ID is not set in environment. Tool calls will require session authentication.'
    );
  }

  // Connect to MongoDB if not already connected
  if (mongoose.connection.readyState === 0) {
    try {
      await mongoose.connect(mongoUri);
      console.error('[FinanceFlow MCP Stdio] Connected to MongoDB.');
    } catch (err) {
      console.error('[FinanceFlow MCP Stdio] MongoDB connection error:', err.message);
    }
  }

  const server = createFinanceflowMcpServer({ userId });
  const transport = new StdioServerTransport();

  await server.connect(transport);
  console.error('[FinanceFlow MCP Stdio] Server running on stdio transport.');
}

if (require.main === module) {
  runStdioServer().catch((err) => {
    console.error('[FinanceFlow MCP Stdio] Fatal server error:', err);
    process.exit(1);
  });
}

module.exports = { runStdioServer };
