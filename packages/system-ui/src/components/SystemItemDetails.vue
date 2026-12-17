<script setup lang="ts">
import { computed } from 'vue'
import { systemText, type SystemLanguage } from '../system-i18n'
/** 描述道具在指定等級的效果文字 */
export interface SystemItemLevelEffect {
  level: number
  effect: string
}
/** 描述適用同一群組的武將名稱 */
export interface SystemItemGroup {
  key: string
  label: string
  members?: readonly string[]
}
/** 提供 SystemItemDetails 元件呈現道具資訊所需的資料 */
export interface SystemItemDetailsData {
  name: string
  image?: string | null
  category?: string
  level?: number | null
  levelEffects?: readonly SystemItemLevelEffect[]
  experience?: number | null
  experienceMax?: number
  effects?: readonly { label: string; value: string }[]
  groups?: readonly SystemItemGroup[]
  prices?: readonly { label: string; value: string }[]
  description?: string
}
const props = withDefaults(
  defineProps<{
    item: SystemItemDetailsData
    title?: string
    showExperience?: boolean
    closeLabel?: string
    language?: SystemLanguage
  }>(),
  { showExperience: true, language: 'zh-TW' },
)
const emit = defineEmits<{ close: [] }>()
const pinned = ref(false),
  hovered = ref(false),
  opened = ref<string | null>(null)
/** 依目前命令階段取得標題文字 */
const title = computed(() => props.title ?? systemText(props.language, 'system.label.details'))
/** 取得關閉操作的無障礙名稱 */
const closeLabel = computed(
  () => props.closeLabel ?? systemText(props.language, 'system.action.close'),
)
/** 取得等級效果區域的標籤 */
const levelEffectsLabel = computed(() => systemText(props.language, 'system.label.levelEffects'))
/** 取得查看等級效果的無障礙名稱 */
const levelAccessibilityLabel = computed(() =>
  systemText(props.language, 'system.accessibility.viewLevelEffects').replace(
    '{level}',
    String(props.item.level ?? ''),
  ),
)
/** 取得適用對象區域的標籤 */
const applicableTargetsLabel = computed(() =>
  systemText(props.language, 'system.label.applicableTargets'),
)
/** 取得無資料狀態的標籤 */
const noneLabel = computed(() => systemText(props.language, 'system.label.none'))
</script>
<template>
  <SystemModalWindow
    class="system-item-details"
    :label="title"
    @close="emit('close')"
    ><SystemGameWindow
      class="system-item-details__window"
      :title="title"
      :language="props.language"
      @close="emit('close')"
      ><div class="system-item-details__body">
        <header class="system-item-details__heading">
          <SystemImage
            class="system-item-details__image"
            :src="props.item.image"
            :alt="props.item.name"
            :decorative="true"
            :language="props.language"
          />
          <h3>{{ props.item.name }}</h3>
          <span
            v-if="props.item.category"
            class="system-item-details__category"
            >{{ props.item.category }}</span><button
            v-if="props.item.level !== null && props.item.level !== undefined"
            type="button"
            class="system-item-details__level"
            :aria-label="levelAccessibilityLabel"
            :aria-expanded="hovered || pinned"
            @mouseenter="hovered = true"
            @mouseleave="hovered = false"
            @focus="hovered = true"
            @blur="hovered = false"
            @click="pinned = !pinned"
          >
            <SystemLevelBadge :value="props.item.level" /><span
              v-if="props.item.levelEffects?.length && (hovered || pinned)"
              class="system-item-details__tooltip"
              ><strong>{{ levelEffectsLabel }}</strong
              ><span
                v-for="entry in props.item.levelEffects"
                :key="entry.level"
                ><b>Lv {{ entry.level }}</b
                >{{ entry.effect }}</span
              ></span
            >
          </button>
          <div
            v-if="
              props.showExperience &&
              props.item.experience !== null &&
              props.item.experience !== undefined
            "
            class="system-item-details__experience"
          >
            <small>EXP {{ props.item.experience }}/{{ props.item.experienceMax || 100 }}</small
            ><progress
              :value="props.item.experience"
              :max="props.item.experienceMax || 100"
            />
          </div>
        </header>
        <dl
          v-if="props.item.effects?.length"
          class="system-item-details__effects"
        >
          <div
            v-for="effect in props.item.effects"
            :key="effect.label"
          >
            <dt>{{ effect.label }}</dt>
            <dd>{{ effect.value || '—' }}</dd>
          </div>
        </dl>
        <section
          v-if="props.item.groups?.length"
          class="system-item-details__groups"
        >
          <h4>{{ applicableTargetsLabel }}</h4>
          <div>
            <button
              v-for="group in props.item.groups"
              :key="group.key"
              type="button"
              :aria-expanded="opened === group.key"
              @click="opened = opened === group.key ? null : group.key"
            >
              {{ group.label
              }}<span
                v-if="opened === group.key"
                class="system-item-details__tooltip"
                >{{ group.members?.join('、') || noneLabel }}</span
              >
            </button>
          </div>
        </section>
        <div
          v-if="props.item.prices?.length"
          class="system-item-details__prices"
        >
          <span
            v-for="price in props.item.prices"
            :key="price.label"
            >{{ price.label }} <strong>{{ price.value }}</strong></span
          >
        </div>
        <p
          v-if="props.item.description"
          class="system-item-details__description"
        >
          {{ props.item.description }}
        </p>
        <footer class="system-item-details__footer">
          <button
            type="button"
            class="system-item-details__close"
            @click="emit('close')"
          >
            {{ closeLabel }}
          </button>
        </footer>
      </div></SystemGameWindow
    ></SystemModalWindow
  >
</template>
<style>
.system-item-details {
  width: min(520px, calc(100vw - 24px));
  overflow: hidden;
}
.system-item-details__window {
  display: flex;
  flex-direction: column;
  min-width: 0;
  width: 100%;
  max-height: min(80dvh, 600px);
  box-sizing: border-box;
}
.system-item-details__window .system-game-window__body {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  width: 100%;
  padding: 0;
  overflow: hidden;
  box-sizing: border-box;
}
.system-item-details__body {
  display: grid;
  gap: 12px;
  min-height: 0;
  overflow: auto;
  box-sizing: border-box;
  padding: 16px;
  color: var(--system-text, #30291e);
  background: var(--system-surface, #e9dfc9);
}
.system-item-details__heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  padding: 8px;
  color: var(--system-item-heading-text, #f4e8cb);
  background: var(--system-item-heading, #302b24);
}
.system-item-details__image,
.system-item-details__heading .system-image__missing {
  width: 36px;
  height: 36px;
}
.system-item-details__heading h3 {
  margin: 0;
}
.system-item-details__category {
  padding: 2px 4px;
  border: 1px solid currentColor;
  font-size: 12px;
}
.system-item-details__level {
  position: relative;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: help;
}
.system-item-details__experience {
  display: grid;
  gap: 2px;
  min-width: 65px;
}
.system-item-details__experience progress {
  width: 100%;
  height: 7px;
}
.system-item-details__effects {
  display: grid;
  gap: 5px;
  margin: 0;
}
.system-item-details__effects > div {
  display: grid;
  grid-template-columns: 74px minmax(0, 1fr);
  gap: 8px;
  padding: 7px 9px;
  background: var(--system-surface-raised, #f4ecd9);
  border: 1px solid var(--system-border, #c6b38e);
}
.system-item-details__effects dt {
  font-weight: 700;
}
.system-item-details__effects dd {
  margin: 0;
  white-space: pre-wrap;
}
.system-item-details__groups h4 {
  margin: 0 0 6px;
}
.system-item-details__groups > div {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.system-item-details__groups button {
  position: relative;
}
.system-item-details__prices {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 6px 12px;
  padding: 8px 10px;
}
.system-item-details__tooltip {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 3;
  display: grid;
  min-width: 150px;
  max-height: 230px;
  overflow: auto;
  padding: 6px;
  background: var(--system-tooltip-surface, #302b24);
  color: var(--system-tooltip-text, #fff);
}
.system-item-details__description {
  margin: 0;
  padding: 10px;
  white-space: pre-wrap;
}
.system-item-details__footer {
  display: flex;
  justify-content: flex-end;
}
.system-item-details__close {
  min-width: 80px;
}
</style>
