import type { ApiReferenceConfigurationWithSource } from '@scalar/types/api-reference'
import { ref, shallowRef } from 'vue'

/** The bring-your-own AI provider configuration (see `SourceConfiguration.aiProvider`). */
export type AiProviderConfiguration = NonNullable<ApiReferenceConfigurationWithSource['aiProvider']>

export type ChatMessage = {
  role: 'user' | 'assistant'
  content: string
  /**
   * Reasoning / "thinking" tokens, when the model exposes them separately from the
   * answer (e.g. vLLM `delta.reasoning`/`reasoning_content`, Anthropic `thinking_delta`).
   * Shown as a collapsible section in the UI.
   */
  reasoning?: string
}

/** Cap how much of the OpenAPI document we inline into the system prompt. */
const MAX_SPEC_CHARS = 60_000

/**
 * Build the system prompt, seeding the model with the OpenAPI document so it can
 * answer questions about the API and draft example requests.
 */
export const buildSystemPrompt = (document: unknown, override?: string): string => {
  if (override) {
    return override
  }

  let spec = ''
  try {
    spec = typeof document === 'string' ? document : JSON.stringify(document ?? {}, null, 2)
  } catch {
    spec = ''
  }

  if (spec.length > MAX_SPEC_CHARS) {
    spec = `${spec.slice(0, MAX_SPEC_CHARS)}\n…(truncated)`
  }

  return [
    'You are an API assistant embedded in the Scalar API reference for the API described below.',
    'Answer questions about the API and help the user build requests.',
    'When asked for an example request, return a concrete, copy-pasteable example (method, path, headers, and a JSON body) that conforms to the OpenAPI schema.',
    'Be concise. If something is not covered by the document, say so.',
    '',
    'OpenAPI document:',
    '```json',
    spec,
    '```',
  ].join('\n')
}

/** Read a Server-Sent-Events stream line by line, invoking `onData` for each `data:` payload. */
async function readSse(response: Response, onData: (payload: string) => void, signal: AbortSignal): Promise<void> {
  const reader = response.body?.getReader()
  if (!reader) {
    return
  }

  const decoder = new TextDecoder()
  let buffer = ''

  while (!signal.aborted) {
    const { done, value } = await reader.read()
    if (done) {
      break
    }

    buffer += decoder.decode(value, { stream: true })

    // SSE events are separated by a blank line; data lines start with "data:".
    let newlineIndex = buffer.indexOf('\n')
    while (newlineIndex !== -1) {
      const line = buffer.slice(0, newlineIndex).trim()
      buffer = buffer.slice(newlineIndex + 1)

      if (line.startsWith('data:')) {
        onData(line.slice(5).trim())
      }

      newlineIndex = buffer.indexOf('\n')
    }
  }
}

/** Strip a trailing slash so we can safely append paths. */
const trimSlash = (url: string): string => url.replace(/\/+$/, '')

/**
 * Self-contained "Ask AI" engine that streams from any user-configured LLM endpoint.
 *
 * Two wire protocols are supported:
 * - `openai`    → POST `${baseUrl}/chat/completions` (OpenAI, vLLM, Ollama, LM Studio, Together, …)
 * - `anthropic` → POST `${baseUrl}/messages`
 *
 * Requests are sent directly from the browser to the configured `baseUrl`; nothing
 * is routed through Scalar.
 */
export function useCustomAi(provider: AiProviderConfiguration, getSystemPrompt: () => string) {
  const messages = ref<ChatMessage[]>([])
  const input = ref('')
  const isStreaming = ref(false)
  const error = ref<string | null>(null)
  const controller = shallowRef<AbortController | null>(null)

  const mode = provider.mode ?? 'openai'

  const stop = () => {
    controller.value?.abort()
    controller.value = null
    isStreaming.value = false
  }

  const reset = () => {
    stop()
    messages.value = []
    error.value = null
  }

  async function send() {
    const text = input.value.trim()
    if (!text || isStreaming.value) {
      return
    }

    error.value = null
    input.value = ''
    messages.value.push({ role: 'user', content: text })

    // The assistant message we stream tokens into.
    const assistant: ChatMessage = { role: 'assistant', content: '' }
    messages.value.push(assistant)

    const abort = new AbortController()
    controller.value = abort
    isStreaming.value = true

    try {
      const response =
        mode === 'anthropic'
          ? await requestAnthropic(provider, getSystemPrompt(), messages.value, abort.signal)
          : await requestOpenai(provider, getSystemPrompt(), messages.value, abort.signal)

      if (!response.ok) {
        throw new Error(`Request failed (${response.status} ${response.statusText})`)
      }

      const appendContent = (delta: string) => {
        assistant.content += delta
      }
      const appendReasoning = (delta: string) => {
        assistant.reasoning = (assistant.reasoning ?? '') + delta
      }

      if (mode === 'anthropic') {
        await readSse(
          response,
          (payload) => {
            try {
              const json = JSON.parse(payload)
              if (json.type === 'content_block_delta') {
                if (json.delta?.type === 'text_delta') {
                  appendContent(json.delta.text ?? '')
                } else if (json.delta?.type === 'thinking_delta') {
                  appendReasoning(json.delta.thinking ?? '')
                }
              }
            } catch {
              /* ignore keep-alive / non-JSON lines */
            }
          },
          abort.signal,
        )
      } else {
        await readSse(
          response,
          (payload) => {
            if (payload === '[DONE]') {
              return
            }
            try {
              const json = JSON.parse(payload)
              const delta = json.choices?.[0]?.delta
              appendContent(delta?.content ?? '')
              // Reasoning models (e.g. Qwen, DeepSeek via vLLM) stream their thinking
              // in a separate field rather than `content`.
              appendReasoning(delta?.reasoning ?? delta?.reasoning_content ?? '')
            } catch {
              /* ignore keep-alive / non-JSON lines */
            }
          },
          abort.signal,
        )
      }

      // Only flag truly empty responses — a reasoning-only response is still useful.
      if (!assistant.content && !assistant.reasoning) {
        assistant.content = '(no content returned)'
      }
    } catch (caught) {
      if ((caught as Error)?.name === 'AbortError') {
        // User stopped the stream; keep whatever was produced.
      } else {
        error.value = (caught as Error)?.message ?? 'Something went wrong.'
        // Drop the empty assistant placeholder on hard failure.
        if (!assistant.content && !assistant.reasoning) {
          messages.value.pop()
        }
      }
    } finally {
      isStreaming.value = false
      controller.value = null
    }
  }

  return { messages, input, isStreaming, error, send, stop, reset }
}

function toOpenaiMessages(systemPrompt: string, history: ChatMessage[]) {
  return [{ role: 'system', content: systemPrompt }, ...history.filter((m) => m.content || m.role === 'user')]
}

function requestOpenai(
  provider: AiProviderConfiguration,
  systemPrompt: string,
  history: ChatMessage[],
  signal: AbortSignal,
): Promise<Response> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (provider.apiKey) {
    headers['Authorization'] = `Bearer ${provider.apiKey}`
  }

  return fetch(`${trimSlash(provider.baseUrl)}/chat/completions`, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      model: provider.model,
      stream: true,
      messages: toOpenaiMessages(systemPrompt, history),
    }),
  })
}

function requestAnthropic(
  provider: AiProviderConfiguration,
  systemPrompt: string,
  history: ChatMessage[],
  signal: AbortSignal,
): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'anthropic-version': '2023-06-01',
    // Required for browser-originated calls to the Anthropic API.
    'anthropic-dangerous-direct-browser-access': 'true',
  }
  if (provider.apiKey) {
    headers['x-api-key'] = provider.apiKey
  }

  return fetch(`${trimSlash(provider.baseUrl)}/messages`, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      model: provider.model,
      stream: true,
      max_tokens: 1024,
      system: systemPrompt,
      messages: history
        .filter((m) => m.content || m.role === 'user')
        .map((m) => ({ role: m.role, content: m.content })),
    }),
  })
}
