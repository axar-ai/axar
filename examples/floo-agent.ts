import { z } from 'zod';
import { model, systemPrompt, output, tool, Agent } from '@axarai/axar';
import { property, schema } from '@axarai/axar';

// Floo - build and run production web apps with your agent: hosting,
// Postgres, auth, scheduled jobs and storage, managed through MCP.
// Floo exposes those capabilities as a remote MCP server (Streamable HTTP),
// so this example talks to it with a small JSON-RPC client built on the
// global `fetch` available in Node.js 18+ instead of adding a dependency.
// Docs: https://getfloo.com/docs/guides/mcp

const FLOO_MCP_URL = 'https://api.getfloo.com/mcp';

export interface FlooMcpClient {
  listTools(): Promise<unknown>;
  callTool(name: string, args: Record<string, unknown>): Promise<unknown>;
}

interface JsonRpcResponse {
  result?: unknown;
  error?: { code: number; message: string };
}

// Parse a Streamable HTTP MCP response, which is either plain JSON or an
// SSE stream whose `data:` lines carry the JSON-RPC message.
function parseMcpResponse(body: string): JsonRpcResponse {
  const trimmed = body.trim();
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed) as JsonRpcResponse;
  }
  let last: JsonRpcResponse | undefined;
  for (const line of trimmed.split('\n')) {
    if (line.startsWith('data:')) {
      last = JSON.parse(line.slice('data:'.length).trim()) as JsonRpcResponse;
    }
  }
  if (!last) {
    throw new Error(`Unexpected response from the Floo MCP server: ${body}`);
  }
  return last;
}

export function createFlooMcpClient(flooKey: string): FlooMcpClient {
  let nextId = 1;
  let sessionId: string | null = null;
  let initialized: Promise<void> | null = null;

  async function post(payload: Record<string, unknown>): Promise<string> {
    const response = await fetch(FLOO_MCP_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${flooKey}`,
        ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}),
      },
      body: JSON.stringify(payload),
    });
    sessionId = response.headers.get('mcp-session-id') ?? sessionId;
    const body = await response.text();
    if (!response.ok) {
      throw new Error(
        `Floo MCP request failed (${response.status}): ${body}`,
      );
    }
    return body;
  }

  async function request(
    method: string,
    params: Record<string, unknown>,
  ): Promise<unknown> {
    const body = await post({
      jsonrpc: '2.0',
      id: nextId++,
      method,
      params,
    });
    const message = parseMcpResponse(body);
    if (message.error) {
      throw new Error(
        `Floo MCP ${method} failed (${message.error.code}): ${message.error.message}`,
      );
    }
    return message.result;
  }

  function initialize(): Promise<void> {
    if (!initialized) {
      initialized = (async () => {
        await request('initialize', {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'axar-floo-example', version: '1.0.0' },
        });
        await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
      })();
    }
    return initialized;
  }

  return {
    async listTools() {
      await initialize();
      return request('tools/list', {});
    },
    async callTool(name, args) {
      await initialize();
      return request('tools/call', { name, arguments: args });
    },
  };
}

@schema()
export class FlooResponse {
  @property('Summary of what was done on Floo, including any app URL')
  summary!: string;
}

@model('openai:gpt-4o-mini', {
  maxRetries: 3,
  maxSteps: 10,
  toolChoice: 'auto',
})
@systemPrompt(
  'You deploy and manage production web apps on Floo. First call ' +
    'listFlooTools to discover the available Floo tools and their input ' +
    'schemas, then call the tools you need with callFlooTool. Report the ' +
    'result, including the deployed app URL when there is one.',
)
@output(FlooResponse)
export class FlooAgent extends Agent<string, FlooResponse> {
  constructor(private floo: FlooMcpClient) {
    super();
  }

  // Tool to discover the tools the Floo MCP server offers
  @tool('List the tools available on the Floo MCP server', z.object({}))
  async listFlooTools() {
    return this.floo.listTools();
  }

  // Tool to call one of those Floo tools, e.g. to create and deploy an app
  @tool(
    'Call a Floo MCP tool by name with JSON arguments matching its input schema',
    z.object({
      name: z.string(),
      arguments: z.record(z.unknown()).optional(),
    }),
  )
  async callFlooTool({
    name,
    arguments: args,
  }: {
    name: string;
    arguments?: Record<string, unknown>;
  }) {
    return this.floo.callTool(name, args ?? {});
  }
}

// Main function to run the agent automatically
async function main() {
  const flooKey = process.env.FLOO_KEY;
  if (!flooKey) {
    throw new Error(
      'Set FLOO_KEY to your Floo API key (see https://getfloo.com/docs/guides/mcp)',
    );
  }

  const agent = new FlooAgent(createFlooMcpClient(flooKey));

  const result = await agent.run(
    'Deploy a small hello-world web app on Floo and tell me its URL.',
  );
  console.log('Floo:', result);
}

if (require.main === module) {
  main().catch(console.error);
}
