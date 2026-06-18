<script setup lang="ts">
import { ScalarIconButton } from '@scalar/components/icon-button'
import {
  ScalarIconPaperPlaneRight,
  ScalarIconSparkle,
  ScalarIconStop,
  ScalarIconX,
} from '@scalar/icons'
import { computed, nextTick, ref, watch } from 'vue'

import {
  buildSystemPrompt,
  useCustomAi,
  type AiProviderConfiguration,
} from './use-custom-ai'

const props = defineProps<{
  /** The bring-your-own AI provider configuration. */
  aiProvider: AiProviderConfiguration
  /** The active OpenAPI document, inlined into the system prompt for context. */
  document?: unknown
}>()

const isOpen = ref(false)

const systemPrompt = computed(() =>
  buildSystemPrompt(props.document, props.aiProvider.systemPrompt),
)

const { messages, input, isStreaming, error, send, stop } = useCustomAi(
  props.aiProvider,
  () => systemPrompt.value,
)

const label = computed(() => props.aiProvider.label || 'Ask AI')
const messageList = ref<HTMLElement | null>(null)

const scrollToBottom = () => {
  nextTick(() => {
    if (messageList.value) {
      messageList.value.scrollTop = messageList.value.scrollHeight
    }
  })
}

// Keep the latest tokens in view as the response streams in.
watch(
  () => messages.value.map((m) => m.content + (m.reasoning ?? '')).join(''),
  scrollToBottom,
)
watch(isOpen, (open) => open && scrollToBottom())

const onSubmit = () => send()

const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    onSubmit()
  }
}
</script>

<template>
  <!-- Floating trigger -->
  <button
    class="custom-ai-trigger bg-b-1 text-c-1 hover:bg-b-2 fixed right-4 bottom-4 z-10 flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium shadow-lg"
    type="button"
    @click="isOpen = true">
    <ScalarIconSparkle />
    {{ label }}
  </button>

  <!-- Backdrop -->
  <Transition
    enterActiveClass="transition-opacity duration-300"
    enterFromClass="opacity-0"
    enterToClass="opacity-100"
    leaveActiveClass="transition-opacity duration-200"
    leaveFromClass="opacity-100"
    leaveToClass="opacity-0">
    <div
      v-show="isOpen"
      class="custom-ai-overlay bg-backdrop fixed inset-0 z-10"
      @click="isOpen = false" />
  </Transition>

  <!-- Slide-over panel -->
  <Transition
    enterActiveClass="transition-transform duration-300"
    enterFromClass="translate-x-full"
    enterToClass="translate-x-0"
    leaveActiveClass="transition-transform duration-200"
    leaveFromClass="translate-x-0"
    leaveToClass="translate-x-full">
    <aside
      v-show="isOpen"
      class="custom-ai-panel bg-b-1 fixed inset-y-0 right-0 z-10 flex w-full max-w-md flex-col border-l shadow-lg"
      @keydown.escape="isOpen = false">
      <header class="flex items-center justify-between border-b px-4 py-3">
        <span class="text-c-1 flex items-center gap-1.5 text-sm font-medium">
          <ScalarIconSparkle />
          {{ label }}
        </span>
        <ScalarIconButton
          :icon="ScalarIconX"
          label="Close"
          weight="bold"
          @click="isOpen = false" />
      </header>

      <div
        ref="messageList"
        class="custom-scroll flex-1 space-y-3 overflow-auto px-4 py-4">
        <p
          v-if="!messages.length"
          class="text-c-3 text-sm">
          Ask anything about this API — for example, "show me an example request
          to create an order".
        </p>

        <div
          v-for="(message, index) in messages"
          :key="index"
          class="flex"
          :class="message.role === 'user' ? 'justify-end' : 'justify-start'">
          <div
            class="flex max-w-[85%] flex-col gap-1.5"
            :class="message.role === 'user' ? 'items-end' : 'items-start'">
            <!-- Reasoning / thinking (collapsible), when the model exposes it separately -->
            <details
              v-if="message.reasoning"
              class="text-c-3 w-full rounded-lg border px-3 py-2 text-xs">
              <summary class="cursor-pointer select-none">Thinking</summary>
              <div class="mt-1.5 whitespace-pre-wrap">
                {{ message.reasoning }}
              </div>
            </details>
            <div
              v-if="message.content || !message.reasoning"
              class="rounded-lg px-3 py-2 text-sm whitespace-pre-wrap"
              :class="
                message.role === 'user'
                  ? 'bg-b-2 text-c-1'
                  : 'bg-b-1 text-c-1 border'
              ">
              {{ message.content || '…' }}
            </div>
          </div>
        </div>

        <p
          v-if="error"
          class="text-red rounded-lg border px-3 py-2 text-sm">
          {{ error }}
        </p>
      </div>

      <form
        class="flex items-end gap-2 border-t px-4 py-3"
        @submit.prevent="onSubmit">
        <textarea
          v-model="input"
          class="bg-b-2 text-c-1 max-h-32 min-h-9 flex-1 resize-none rounded border px-3 py-2 text-sm outline-none"
          placeholder="Ask about this API…"
          rows="1"
          @keydown="onKeydown" />
        <ScalarIconButton
          v-if="isStreaming"
          :icon="ScalarIconStop"
          label="Stop"
          @click="stop()" />
        <ScalarIconButton
          v-else
          :disabled="!input.trim()"
          :icon="ScalarIconPaperPlaneRight"
          label="Send"
          type="submit" />
      </form>
    </aside>
  </Transition>
</template>

<style scoped>
@reference "../../style.css";
</style>
