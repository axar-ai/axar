# Running the examples

## Prerequisites
- Node.js (v18 or higher)
- npm (comes with Node.js)
- OpenAI API key

## Setup & Running
1. Install dependencies:
   ```bash
   npm install
   ```

2. Build the project:
   ```bash
   npm run build
   ```

3. Set your OpenAI API key:
   ```bash
   export OPENAI_API_KEY='your_api_key'
   ```

4. Run the examples with `npx ts-node <example-file>.ts`:
   ```bash
   npx ts-node examples/simple-agent.ts
   ```

## Floo agent

[`floo-agent.ts`](./floo-agent.ts) connects an AXAR agent to the remote
[Floo](https://getfloo.com/docs/guides/mcp) MCP server, so the agent can
build and run production web apps (hosting, Postgres, auth, scheduled jobs
and storage) by discovering and calling Floo's MCP tools. It also needs a
Floo API key:

```bash
export FLOO_KEY='your_floo_api_key'
npx ts-node examples/floo-agent.ts
```