<script setup lang="ts">
import type { SystemUiOption } from '../system-contract'
import { systemText, type SystemLanguage } from '../system-i18n'
const props = withDefaults(
  defineProps<{
    title: string
    loading?: boolean
    error?: string
    disabled?: boolean
    disabledReason?: string
    windowClass?: string
    layoutClass?: string
    sidebarClass?: string
    contentClass?: string
    sidebarToggle?: boolean
    sidebarToggleLabel?: string
    tabs?: readonly SystemUiOption[]
    selectedKey?: string | number
    draggable?: boolean
    language?: SystemLanguage
  }>(),
  {
    loading: false,
    disabled: false,
    windowClass: '',
    layoutClass: '',
    sidebarClass: '',
    contentClass: '',
    sidebarToggle: false,
    draggable: false,
    language: 'zh-TW',
  },
)
/** 取得收合側欄的無障礙名稱 */
const collapseLabel = computed(
  () => props.sidebarToggleLabel ?? systemText(props.language, 'system.status.collapseSidebar'),
)
/** 取得展開側欄的無障礙名稱 */
const showSidebarLabel = computed(() => systemText(props.language, 'system.status.showSidebar'))
const emit = defineEmits<{ close: []; select: [key: string | number] }>()
const sidebarOpen = ref(true)
const offset = ref({ x: 0, y: 0 })
let drag: {
  id: number
  x: number
  y: number
  originX: number
  originY: number
  minX: number
  maxX: number
  minY: number
  maxY: number
} | null = null
/** 僅在可拖曳標題列開始操作，並記錄指標位置及面板移動邊界 */
function startDrag(event: PointerEvent) {
  if (
    !props.draggable ||
    !(event.target as HTMLElement).closest('.system-game-window__header') ||
    (event.target as HTMLElement).closest('button')
  )
    return
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  drag = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    originX: offset.value.x,
    originY: offset.value.y,
    minX: 20 - rect.left,
    maxX: window.innerWidth - 20 - rect.right,
    minY: 20 - rect.top,
    maxY: window.innerHeight - 20 - rect.bottom,
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', end)
  window.addEventListener('pointercancel', end)
}
/** 依同一指標的移動距離更新面板位置，並限制在視窗範圍內 */
function move(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return
  offset.value = {
    x: Math.max(drag.minX, Math.min(drag.maxX, drag.originX + event.clientX - drag.x)),
    y: Math.max(drag.minY, Math.min(drag.maxY, drag.originY + event.clientY - drag.y)),
  }
}
/** 結束拖曳並移除暫時註冊的指標事件監聽 */
function end() {
  drag = null
  window.removeEventListener('pointermove', move)
  window.removeEventListener('pointerup', end)
  window.removeEventListener('pointercancel', end)
}
onBeforeUnmount(end)
</script>
<template>
  <section
    class="system-officer-info-panel"
    @pointerdown="startDrag"
  >
    <SystemGameWindow
      :class="['system-officer-info-panel__window', props.windowClass]"
      :style="{ transform: `translate(${offset.x}px,${offset.y}px)` }"
      :title="props.title"
      :language="props.language"
      :loading="props.loading"
      :error="props.error"
      :disabled="props.disabled"
      :disabled-reason="props.disabledReason"
      @close="emit('close')"
      ><button
        v-if="props.sidebarToggle"
        type="button"
        class="system-officer-info-panel__toggle"
        :aria-expanded="sidebarOpen"
        @click="sidebarOpen = !sidebarOpen"
      >
        {{ sidebarOpen ? collapseLabel : showSidebarLabel }}
      </button>
      <div
        class="system-officer-info-panel__layout"
        :class="props.layoutClass"
      >
        <aside
          v-if="sidebarOpen"
          class="system-officer-info-panel__sidebar"
          :class="props.sidebarClass"
        >
          <slot name="sidebar" />
        </aside>
        <main
          class="system-officer-info-panel__content"
          :class="props.contentClass"
        >
          <SystemTabs
            v-if="props.tabs"
            :tabs="props.tabs"
            :selected-key="props.selectedKey == null ? undefined : String(props.selectedKey)"
            :language="props.language"
            @select="emit('select', $event)"
            ><slot /></SystemTabs
          ><slot v-else />
        </main></div
    ></SystemGameWindow>
  </section>
</template>
<style>
.system-officer-info-panel {
  min-width: 0;
}
.system-officer-info-panel__window {
  width: min(100%, 900px);
  max-height: min(90dvh, 760px);
  overflow: auto;
}
.system-officer-info-panel__layout {
  display: grid;
  grid-template-columns: minmax(190px, 0.72fr) minmax(0, 1.5fr);
  gap: 10px;
  min-width: 0;
}
.system-officer-info-panel__sidebar,
.system-officer-info-panel__content {
  min-width: 0;
}
.system-officer-info-panel__toggle {
  min-height: 38px;
}
.system-officer-info-panel__content {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
@media (max-width: 680px) {
  .system-officer-info-panel__layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
