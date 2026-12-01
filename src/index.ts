#!/usr/bin/env node

/**
 * Threads MCP Server
 * Read-only access to the Meta Threads API. Tools are added in #6, #7 and #8.
 */

import { createRequire } from 'node:module';
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';

import { loadConfig, loadDotEnv } from './config.js';
import { safeErrorMessage } from './redact.js';
import { refreshTokenIfNeeded } from './token.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const { version } = createRequire(import.meta.url)('../package.json') as { version: string };

const server = new McpServer({
  name: 'threads-mcp-server',
  version,
});

// stdout carries the MCP protocol, so messages go to stderr
async function checkToken(): Promise<void> {
  try {
    const result = await refreshTokenIfNeeded();
    if (result === 'refreshed') {
      console.error('Access token refreshed');
    } else if (result === 'refreshed_not_stored') {
      console.error('Access token refreshed, but it could not be saved. Check THREADS_TOKEN_FILE.');
    }
  } catch (error) {
    console.error(`Token check failed: ${safeErrorMessage(error)}`);
  }
}

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Threads MCP server running on stdio');

  // Start even without valid config, so clients can list the tools. Calls then return the error.
  try {
    loadDotEnv();
  } catch (error) {
    console.error(safeErrorMessage(error));
  }
  try {
    loadConfig();
  } catch (error) {
    console.error(`Configuration problem: ${safeErrorMessage(error)}`);
    return;
  }
  void checkToken();
  setInterval(() => void checkToken(), DAY_MS).unref();
}

main().catch(error => {
  console.error(safeErrorMessage(error));
  process.exitCode = 1;
});
