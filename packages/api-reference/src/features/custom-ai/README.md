# Custom AI assistant (bring-your-own LLM)

A self-contained "Ask AI" button + chat panel for the Scalar API reference that talks to
**any LLM endpoint you control** — a self-hosted/local model (vLLM, Ollama, LM Studio, …) or
a frontier API (OpenAI, Anthropic, Together, …).

Unlike Scalar's built-in `agent` (which routes through Scalar's hosted backend and uploads your
OpenAPI document to their servers), this feature sends requests **directly from the browser to the
`baseUrl` you configure**. Nothing goes to Scalar.

## Enabling it

Add an `aiProvider` block to your API reference configuration:

```ts
Scalar.createApiReference('#app', {
  url: '/openapi.json',
  aiProvider: {
    // OpenAI-compatible server (covers most local runtimes and OpenAI itself)
    baseUrl: 'http://localhost:8000/v1',
    model: 'llama-3.1-70b-instruct',
    apiKey: 'sk-...optional...', // sent as `Authorization: Bearer <key>`
  },
})
```

When `aiProvider.baseUrl` is set, a floating **Ask AI** button appears; clicking it opens a chat
panel. The active OpenAPI document is inlined into the system prompt so the model can answer
questions and draft example requests against your API.

## Configuration

| Field          | Required | Description                                                                                 |
| -------------- | -------- | ------------------------------------------------------------------------------------------- |
| `baseUrl`      | yes      | API base ending in `/v1`. The assistant appends `/chat/completions` (openai) or `/messages`. |
| `model`        | yes      | Model identifier, e.g. `gpt-4o`, `claude-opus-4-8`, `llama-3.1-70b-instruct`.                |
| `apiKey`       | no       | Bearer token (openai) or `x-api-key` (anthropic).                                            |
| `mode`         | no       | `'openai'` (default) or `'anthropic'`.                                                       |
| `label`        | no       | Button label. Defaults to `Ask AI`.                                                          |
| `systemPrompt` | no       | Override the default system prompt (which seeds the OpenAPI document).                       |

### Anthropic native

```ts
aiProvider: {
  mode: 'anthropic',
  baseUrl: 'https://api.anthropic.com/v1',
  model: 'claude-opus-4-8',
  apiKey: 'sk-ant-...',
}
```

## Notes & caveats

- **CORS**: the LLM endpoint must allow browser requests from the page hosting the reference.
  Local servers like vLLM/Ollama typically need a permissive CORS config.
- **API keys are exposed to the browser.** Only put a key in `aiProvider.apiKey` for trusted/internal
  deployments. For public docs, front the model with your own proxy that injects the key server-side
  and point `baseUrl` at that proxy.
- Streaming uses Server-Sent Events for both protocols (`stream: true`).
- This feature is independent of Scalar's hosted `agent`; you can use either, neither, or (technically)
  both.

## Implementation

- `use-custom-ai.ts` — streaming engine (OpenAI + Anthropic SSE), message state, system-prompt builder.
- `CustomAiAssistant.vue` — floating button + slide-over chat panel.
- Config type lives on `SourceConfiguration.aiProvider` (`@scalar/types`), validated in `@scalar/schemas`.
- Mounted in `ApiReference.vue` when `aiProvider.baseUrl` is set.
