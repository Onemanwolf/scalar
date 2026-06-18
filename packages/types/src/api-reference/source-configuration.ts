import z from 'zod'

/**
 * A source is any potential document input used for API Reference
 * and API Client integrations. Sources may be specified in the configuration
 * or used independently. Some configurations may have multiple sources.
 */
export const sourceConfigurationSchema = z.object({
  default: z.boolean().default(false).optional().catch(false),
  /**
   * URL to an OpenAPI/Swagger document
   * @example
   * ```ts
   * const oldConfiguration = {
   *   spec: {
   *     url: 'https://example.com/openapi.json',
   *   },
   * }
   *
   * const newConfiguration = {
   *   url: 'https://example.com/openapi.json',
   * }
   * ```
   **/
  url: z.string().optional(),
  /**
   * Directly embed the OpenAPI document.
   * Can be a string, object, function returning an object, or null.
   *
   * @remarks It's recommended to pass a URL instead of content.
   * @example
   * ```ts
   * const oldConfiguration = {
   *   spec: {
   *     content: '…',
   *   },
   * }
   *
   * const newConfiguration = {
   *   content: '…',
   * }
   * ```
   **/
  content: z
    .union([
      z.string(),
      z.null(),
      z.record(z.string(), z.any()),
      z.function({
        input: [],
        output: z.record(z.string(), z.any()),
      }),
    ])
    .optional(),
  /**
   * The title of the OpenAPI document.
   *
   * @example 'Scalar Galaxy'
   *
   * @deprecated Please move `title` to the top level and remove the `spec` prefix.
   */
  title: z.string().optional(),
  /**
   * The slug of the OpenAPI document used in the URL.
   *
   * If none is passed, the title will be used.
   *
   * If no title is used, it'll just use the index.
   *
   * @example 'scalar-galaxy'
   *
   * @deprecated Please move `slug` to the top level and remove the `spec` prefix.
   */
  slug: z.string().optional(),
  /**
   * The OpenAPI/Swagger document to render
   *
   * @deprecated Use `url` and `content` on the top level instead.
   **/
  spec: z
    .object({
      url: z.string().optional(),
      content: z
        .union([
          z.string(),
          z.null(),
          z.record(z.string(), z.any()),
          z.function({
            input: [],
            output: z.record(z.string(), z.any()),
          }),
        ])
        .optional(),
    })
    .optional(),
  /**
   * Agent Scalar configuration
   **/
  agent: z
    .object({
      key: z.string().optional(),
      disabled: z.boolean().optional(),
      /**
       * When true, hide the control to add more APIs in the agent chat.
       * Only preloaded/registry documents are shown; the public API list is not offered.
       */
      hideAddApi: z.boolean().optional(),
    })
    .optional(),
  /**
   * Bring-your-own AI provider for the "Ask AI" assistant.
   *
   * Unlike `agent` (which talks to Scalar's hosted backend), `aiProvider` points the
   * in-page assistant at any LLM endpoint you control: a self-hosted/local model
   * (vLLM, Ollama, LM Studio, …) or a frontier API (OpenAI, Anthropic, Together, …).
   * Requests go straight from the browser to `baseUrl`; nothing is sent to Scalar.
   *
   * @example OpenAI-compatible (covers most local servers and OpenAI itself)
   * ```ts
   * aiProvider: {
   *   baseUrl: 'http://localhost:8000/v1',
   *   model: 'llama-3.1-70b-instruct',
   *   apiKey: 'sk-...optional...',
   * }
   * ```
   *
   * @example Anthropic native
   * ```ts
   * aiProvider: {
   *   mode: 'anthropic',
   *   baseUrl: 'https://api.anthropic.com/v1',
   *   model: 'claude-opus-4-8',
   *   apiKey: 'sk-ant-...',
   * }
   * ```
   */
  aiProvider: z
    .object({
      /**
       * Base URL of the LLM API, without the trailing path.
       * For OpenAI-compatible servers this is the value ending in `/v1`
       * (the assistant appends `/chat/completions`). For Anthropic, the value
       * ending in `/v1` (the assistant appends `/messages`).
       */
      baseUrl: z.string(),
      /** Model identifier to request, e.g. `gpt-4o`, `claude-opus-4-8`, `llama-3.1-70b-instruct`. */
      model: z.string(),
      /** Optional API key. Sent as a Bearer token (OpenAI) or `x-api-key` (Anthropic). */
      apiKey: z.string().optional(),
      /**
       * Wire protocol to use.
       * - `openai` (default): POST `${baseUrl}/chat/completions`, SSE streaming.
       * - `anthropic`: POST `${baseUrl}/messages`, SSE streaming.
       */
      mode: z.enum(['openai', 'anthropic']).optional(),
      /** Optional label for the button. Defaults to `Ask AI`. */
      label: z.string().optional(),
      /** Optional override for the system prompt seeded with the OpenAPI document. */
      systemPrompt: z.string().optional(),
    })
    .optional(),
})

export type SourceConfiguration = z.infer<typeof sourceConfigurationSchema>
