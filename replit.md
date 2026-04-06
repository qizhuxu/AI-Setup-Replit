# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

This project is an **AI Proxy Server** — an OpenAI-compatible and Anthropic-compatible reverse proxy that routes requests to both providers via Replit AI Integrations (no user API keys required). Access is gated by a `PROXY_API_KEY` Bearer token.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.

## AI Proxy Endpoints

All endpoints are mounted under `/api` (served by the API Server artifact).

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/v1/models` | List available models |
| `POST` | `/api/v1/chat/completions` | OpenAI-compatible chat completions (routes to OpenAI or Anthropic based on model prefix) |
| `POST` | `/api/v1/messages` | Anthropic Messages-compatible endpoint (routes to Anthropic or OpenAI based on model prefix) |

All endpoints require `Authorization: Bearer <PROXY_API_KEY>`.

### Supported Models

**OpenAI:** `gpt-5.2`, `gpt-5-mini`, `gpt-5-nano`, `o4-mini`, `o3`

**Anthropic:** `claude-opus-4-6`, `claude-sonnet-4-6`, `claude-haiku-4-5`

### Features

- Full tool call (function calling) support with bidirectional format conversion between OpenAI and Anthropic schemas
- Streaming (SSE) and non-streaming modes for both endpoints
- Keepalive pings every 5 seconds for long-running streams
- Anthropic internally uses `messages.stream().finalMessage()` to avoid 10-minute timeout errors
- Express body limit set to 50 MB

## Key Files

- `artifacts/api-server/src/routes/proxy.ts` — main proxy implementation
- `lib/integrations-openai-ai-server/` — OpenAI SDK client wrapper
- `lib/integrations-anthropic-ai/` — Anthropic SDK client wrapper
