<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { Node as EngineNode } from '../../../main/engine/node/Node'
import { manifestFor } from '../../../main/nodePlugin'
import { resolveNodeTitle } from '../../../main/nodePlugin/manifest'
import { useLanguageSettings } from '@renderer/composables/useLanguageSettings'

/**
 * 画布右上角「节点列表」按钮：下拉展示画布上所有顶级节点实例，
 * 点击任一项 → emit('focus-node', id) 让父组件把视口滚到该节点。
 *
 * 和左上角 NodePalette（选类型加新节点）呼应：NodePalette 是「选类型」，
 * 这里是「选实例」。
 */

interface Props {
  nodes: EngineNode[]
}
const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'focus-node', nodeId: string): void
}>()

const { language } = useLanguageSettings()

const expanded = ref(false)
const rootEl = ref<HTMLElement | null>(null)

function toggle(): void {
  expanded.value = !expanded.value
}

function closeMenu(): void {
  expanded.value = false
}

function onDocumentPointerDown(e: PointerEvent): void {
  if (rootEl.value?.contains(e.target as unknown as Node)) return
  closeMenu()
}

watch(expanded, (isOpen) => {
  if (isOpen) {
    document.addEventListener('pointerdown', onDocumentPointerDown)
  } else {
    document.removeEventListener('pointerdown', onDocumentPointerDown)
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
})

/** 显示顺序：画布从左上到右下（position y 优先，再按 x），方便用户按视觉位置找 */
const orderedNodes = computed(() => {
  return [...props.nodes].sort((a, b) => {
    const dy = a.position[1] - b.position[1]
    if (Math.abs(dy) > 20) return dy
    return a.position[0] - b.position[0]
  })
})

/** 同一 type 下第 N 个节点（从 1 起），用来给没起 displayName 的同类节点加后缀 */
const typeCounter = computed(() => {
  const map = new Map<string, number>()
  const result = new Map<string, number>()
  for (const n of orderedNodes.value) {
    const key = `${n.type}::${n.id}`
    const cur = (map.get(n.type) ?? 0) + 1
    map.set(n.type, cur)
    result.set(key, cur)
  }
  return result
})

interface NodeRow {
  node: EngineNode
  /** 用来显示的标签：displayName || manifest title */
  label: string
  /** manifest title（多语言），用来在 displayName 旁边做小字副标 */
  baseTitle: string
  iconImage?: string
}

const rows = computed<NodeRow[]>(() => {
  return orderedNodes.value.map((node) => {
    const manifest = manifestFor(node)
    const baseTitle = manifest ? resolveNodeTitle(manifest, language.value) : node.type
    const counter = typeCounter.value.get(`${node.type}::${node.id}`) ?? 1
    // 有 displayName 就用 displayName，没起就用 "类型名 #N" 格式
    const label = node.displayName
      ? node.displayName
      : `${baseTitle} #${counter}`
    return {
      node,
      label,
      baseTitle,
      iconImage: manifest?.iconImage
    }
  })
})

function onRowClick(nodeId: string): void {
  emit('focus-node', nodeId)
  closeMenu()
}
</script>

<template>
  <div
    ref="rootEl"
    class="node-list"
  >
    <button
      class="node-list__trigger"
      type="button"
      :title="`节点列表（${nodes.length}）`"
      aria-haspopup="listbox"
      :aria-expanded="expanded"
      @click.stop="toggle"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
        stroke-linecap="round" aria-hidden="true">
        <line x1="8" y1="6" x2="21" y2="6" />
        <line x1="8" y1="12" x2="21" y2="12" />
        <line x1="8" y1="18" x2="21" y2="18" />
        <circle cx="4" cy="6" r="1" />
        <circle cx="4" cy="12" r="1" />
        <circle cx="4" cy="18" r="1" />
      </svg>
      <span v-if="nodes.length" class="node-list__count">{{ nodes.length }}</span>
    </button>

    <transition name="node-list-fade">
      <div v-if="expanded" ref="menuEl" class="node-list__menu" @wheel.stop>
        <div class="node-list__header">
          <span>节点</span>
          <span class="node-list__header-count">{{ nodes.length }}</span>
        </div>
        <div class="node-list__list" role="listbox">
          <div v-if="!rows.length" class="node-list__empty">画布上还没有节点</div>
          <button
            v-for="row in rows"
            :key="row.node.id"
            class="node-list__item"
            type="button"
            :title="row.label"
            @click.stop="onRowClick(row.node.id)"
          >
            <img
              v-if="row.iconImage"
              class="node-list__item-icon"
              :src="row.iconImage"
              width="16"
              height="16"
              alt=""
              aria-hidden="true"
            />
            <span v-else class="node-list__item-icon node-list__item-icon--fallback">
              {{ row.baseTitle.slice(0, 1) }}
            </span>
            <div class="node-list__item-text">
              <span class="node-list__item-label">{{ row.label }}</span>
              <span v-if="row.node.displayName" class="node-list__item-sub">{{ row.baseTitle }}</span>
            </div>
            <svg class="node-list__item-goto" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M15 3h6v6" />
              <path d="M10 14 21 3" />
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
            </svg>
          </button>
        </div>
      </div>
    </transition>
  </div>
</template>

<style scoped lang="less">
.node-list {
  // 画布右上角浮层：屏幕层，不吃世界缩放
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 20;
  user-select: none;

  &__trigger {
    position: relative;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 1px solid var(--theme-node-border);
    border-radius: 8px;
    background: @color-surface;
    color: @color-text;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
    transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;

    &:hover {
      background: #eef1f5;
      border-color: @color-primary;
      color: @color-primary;
    }
  }

  &__count {
    // 角标：画布上有节点时显示数量，0 个时不显示
    position: absolute;
    top: -4px;
    right: -4px;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    border-radius: 8px;
    background: @color-primary;
    color: #fff;
    font-size: 10px;
    font-weight: 600;
    line-height: 16px;
    text-align: center;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15);
  }

  &__menu {
    position: absolute;
    top: 40px;
    right: 0;
    width: 280px;
    max-height: 70vh;
    display: flex;
    flex-direction: column;
    border: 1px solid #c0c6d0;
    border-radius: 8px;
    background: @color-surface;
    box-shadow:
      0 2px 8px rgba(0, 0, 0, 0.1),
      0 12px 40px rgba(0, 0, 0, 0.18);
    overflow: hidden;
  }

  &__header {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    border-bottom: 1px solid #eef1f5;
    font-size: 12px;
    font-weight: 600;
    color: #8a919c;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  &__header-count {
    font-weight: 500;
    color: #a8afb9;
    text-transform: none;
    letter-spacing: 0;
  }

  &__list {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 6px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  &__empty {
    padding: 16px 12px;
    font-size: 13px;
    color: #8a919c;
    text-align: center;
  }

  &__item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: #1f2329;
    text-align: left;
    cursor: pointer;
    transition: background 0.1s ease, color 0.1s ease;

    &:hover {
      background: #eef1f5;
      color: @color-primary;

      .node-list__item-goto {
        opacity: 1;
        color: @color-primary;
      }
    }

    &:active {
      background: #dde3ec;
    }
  }

  &__item-icon {
    flex: 0 0 auto;
    width: 18px;
    height: 18px;
    object-fit: contain;
    color: #8a919c;
  }

  &__item-icon--fallback {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    border-radius: 4px;
    background: #eef1f5;
    color: #8a919c;
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
  }

  &__item-text {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  &__item-label {
    font-size: 13px;
    line-height: 1.2;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  &__item-sub {
    font-size: 11px;
    color: #8a919c;
    line-height: 1.2;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  &__item-goto {
    flex: 0 0 auto;
    opacity: 0.3;
    color: #8a919c;
    transition: opacity 0.1s ease, color 0.1s ease;
  }
}

.node-list-fade-enter-active,
.node-list-fade-leave-active {
  transition: opacity 0.12s ease, transform 0.12s ease;
}

.node-list-fade-enter-from,
.node-list-fade-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
</style>
