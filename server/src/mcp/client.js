const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');

/**
 * FinanceFlow MCP Client wrapper.
 * Connects to an MCP Server over any transport (InMemory, Stdio, Stream)
 * and exposes convenient helper methods for tool discovery and execution.
 */
class FinanceflowMcpClient {
  constructor(clientInfo = {}) {
    this.client = new Client(
      {
        name: clientInfo.name || 'financeflow-mcp-client',
        version: clientInfo.version || '1.0.0',
      },
      {
        capabilities: clientInfo.capabilities || {},
      }
    );
    this.isConnected = false;
    this.transport = null;
  }

  /**
   * Connects the MCP Client to a transport and initializes handshake.
   *
   * @param {Object} transport - MCP Transport instance (InMemory, Stdio, etc.)
   */
  async connect(transport) {
    this.transport = transport;
    await this.client.connect(transport);
    this.isConnected = true;
  }

  /**
   * Discovers all available tools published by the connected MCP Server.
   *
   * @returns {Promise<Array>} List of MCP tool objects with names, descriptions, and inputSchemas.
   */
  async listTools() {
    if (!this.isConnected) {
      throw new Error('FinanceflowMcpClient: Cannot list tools when client is disconnected.');
    }
    const response = await this.client.listTools();
    return response.tools || [];
  }

  /**
   * Executes a tool via the MCP protocol.
   *
   * @param {Object} params
   * @param {string} params.name - Tool name (e.g. 'financeflow_compare_periods').
   * @param {Object} [params.arguments] - Tool argument dictionary.
   * @returns {Promise<Object>} Standard MCP CallToolResult.
   */
  async callTool({ name, arguments: toolArgs = {} }) {
    if (!this.isConnected) {
      throw new Error(`FinanceflowMcpClient: Cannot call tool "${name}" when client is disconnected.`);
    }
    return await this.client.callTool({
      name,
      arguments: toolArgs,
    });
  }

  /**
   * Closes client connection.
   */
  async close() {
    if (this.isConnected) {
      await this.client.close();
      this.isConnected = false;
    }
  }

  /**
   * Factory method to create and connect a client directly to an in-memory MCP Server.
   * Eliminates IPC/network serialization overhead for in-process agent execution.
   *
   * @param {Server} mcpServer - Initialized FinanceFlow MCP Server instance.
   * @returns {Promise<FinanceflowMcpClient>} Fully connected and initialized client.
   */
  static async createConnectedClient(mcpServer) {
    const client = new FinanceflowMcpClient();
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await mcpServer.connect(serverTransport);
    await client.connect(clientTransport);

    return client;
  }
}

module.exports = {
  FinanceflowMcpClient,
};
