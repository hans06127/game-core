<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    label: string
    screen?: boolean
    size?: 'small' | 'medium' | 'large'
    footerOffset?: string
    fallbackFocusSelector?: string
    closeOnBackdrop?: boolean
  }>(),
  { screen: false, size: 'medium', footerOffset: '0px' },
)
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement | null>(null)
let opener: HTMLElement | null = null
/** 取得對話框內可見且可操作的焦點目標 */
function focusable() {
  return Array.from(
    dialog.value?.querySelectorAll<HTMLElement>(
      'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])',
    ) ?? [],
  ).filter(
    (element) => !element.hasAttribute('hidden') && element.getAttribute('aria-hidden') !== 'true',
  )
}
/** 阻止原生取消行為，改由父層接收 close 事件控制顯示狀態 */
function onCancel(event: Event) {
  event.preventDefault()
  emit('close')
}
/** 僅在啟用遮罩取消且點擊發生於視窗外時要求關閉 */
function onClick(event: MouseEvent) {
  if (!props.closeOnBackdrop || event.target !== dialog.value || !dialog.value) return
  if (props.screen) {
    emit('close')
    return
  }
  const rect = dialog.value.getBoundingClientRect()
  if (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  )
    emit('close')
}
/** 處理目前元件的鍵盤操作與焦點移動 */
function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Tab') return
  const nodes = focusable(),
    first = nodes[0],
    last = nodes.at(-1)
  if (!first || !last) {
    event.preventDefault()
    dialog.value?.focus()
    return
  }
  if (
    event.shiftKey &&
    (document.activeElement === first || !dialog.value?.contains(document.activeElement))
  ) {
    event.preventDefault()
    last.focus()
  } else if (
    !event.shiftKey &&
    (document.activeElement === last || !dialog.value?.contains(document.activeElement))
  ) {
    event.preventDefault()
    first.focus()
  }
}
onMounted(async () => {
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  await nextTick()
  if (!dialog.value) return
  if (!dialog.value.open) dialog.value.showModal()
  ;(focusable()[0] ?? dialog.value).focus()
})
onBeforeUnmount(() => {
  if (dialog.value?.open) dialog.value.close()
  requestAnimationFrame(() => {
    if (opener?.isConnected && !opener.matches(':disabled') && !opener.closest('[inert]')) {
      opener.focus()
      return
    }
    const top = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).at(-1)
    if (top)
      (
        top.querySelector<HTMLElement>(
          'button:not(:disabled),input:not(:disabled),[tabindex]:not([tabindex="-1"])',
        ) ?? top
      ).focus()
    else if (props.fallbackFocusSelector)
      document.querySelector<HTMLElement>(props.fallbackFocusSelector)?.focus()
  })
})
</script>
<template>
  <dialog
    ref="dialog"
    class="system-modal-window"
    :class="[`system-modal-window--${size}`, { 'system-modal-window--screen': screen }]"
    :style="{ '--system-modal-footer-offset': footerOffset }"
    :aria-label="label"
    aria-modal="true"
    tabindex="-1"
    @cancel="onCancel"
    @keydown="onKeydown"
    @click.stop="onClick"
    @pointerdown.stop
  >
    <div class="system-modal-window__content"><slot /></div>
  </dialog>
</template>
<style>
.system-modal-window {
  box-sizing: border-box;
  width: min(520px, calc(100vw - 24px));
  max-width: calc(100vw - 24px);
  max-height: min(80vh, 680px);
  margin: auto;
  padding: 0;
  overflow: auto;
  border: 1px solid var(--system-modal-border, #a9987d);
  border-radius: 7px;
  background: var(--system-modal-surface, #e7ddc5);
  color: var(--system-modal-text, #30291e);
  box-shadow: 0 8px 30px #0009;
}
.system-modal-window--small {
  --system-modal-content-width: min(320px, calc(100vw - 24px));
  --system-modal-content-height: min(56vh, 420px);
  width: var(--system-modal-content-width);
  max-height: var(--system-modal-content-height);
}
.system-modal-window--medium {
  --system-modal-content-width: min(520px, calc(100vw - 24px));
  --system-modal-content-height: min(72vh, 600px);
  width: var(--system-modal-content-width);
  max-height: var(--system-modal-content-height);
}
.system-modal-window--large {
  --system-modal-content-width: min(920px, calc(100vw - 24px));
  --system-modal-content-height: min(84vh, 760px);
  width: var(--system-modal-content-width);
  max-height: var(--system-modal-content-height);
}
.system-modal-window__content {
  box-sizing: border-box;
  width: 100%;
  max-height: 100%;
}
.system-modal-window::backdrop {
  background: #0009;
}
.system-modal-window--screen {
  position: fixed;
  inset: 0 0 var(--system-modal-footer-offset);
  display: grid;
  place-items: center;
  width: auto;
  max-width: none;
  height: auto;
  max-height: none;
  margin: 0;
  padding: 6px;
  overflow: hidden;
  border: 0;
  border-radius: 0;
  background: #100d0bc7;
  color: inherit;
  box-shadow: none;
}
.system-modal-window--screen .system-modal-window__content {
  display: flex;
  justify-content: center;
  box-sizing: border-box;
  min-width: 0;
  width: var(--system-modal-content-width, min(520px, calc(100vw - 24px)));
  max-height: var(--system-modal-content-height, min(80vh, 680px));
  overflow: auto;
}
.system-modal-window--screen::backdrop {
  background: transparent;
}
</style>
