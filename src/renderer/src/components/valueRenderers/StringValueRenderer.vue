<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'

const props = defineProps<{
  value: { value?: string; displayLabel: string }
  context?: 'tooltip' | 'detail' | 'inline'
}>()

const textareaRef = ref<HTMLTextAreaElement | null>(null)

function autoResize() {
  const el = textareaRef.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = Math.min(el.scrollHeight, 400) + 'px'
}

onMounted(autoResize)
watch(() => props.value.displayLabel, autoResize)
</script>

<template>
  <div class="v-string">
    <textarea ref="textareaRef" disabled>{{ value.displayLabel }}</textarea>
  </div>
</template>

<style scoped lang="less">
.v-string {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: #16a34a;
  font-size: 10px;

  textarea {
    width: 100%;
    box-sizing: border-box;
    resize: none;
    overflow: auto;
    border: none;
    background: transparent;
    color: inherit;
    font-family: inherit;
    font-size: inherit;
    padding: 0;
    line-height: 1.4;
  }
}
</style>
