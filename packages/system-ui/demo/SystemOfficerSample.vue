<script setup lang="ts">
import type { SystemUiOption } from '../src/system-contract'

defineProps<{
  name: string
  level: number
  hp: number
  mp: number
  stats: { label: string; value: number }[]
}>()
const selected = ref('ability')
const biography = ref(false)
const tabs: SystemUiOption[] = [
  { key: 'ability', label: '能力', available: true },
  { key: 'class', label: '兵種', available: true },
  { key: 'strategy', label: '策略', available: true },
]
</script>

<template>
  <div
    class="system-officer-sample"
    aria-label="武將情報樣式範例"
  >
    <SystemGameWindow
      title="武將"
      disabled
      disabled-reason="樣本視窗"
    >
      <div class="system-officer-sample__layout">
        <aside class="system-officer-sample__left">
          <div class="system-officer-sample__identity">
            <span class="system-officer-sample__portrait">頭像</span>
            <div>
              <strong>{{ name }}</strong>
              <p>Lv {{ level }}</p>
            </div>
          </div>
          <div class="system-officer-sample__vitals">
            <SystemValueBar
              label="HP 上限"
              :value="hp"
              :max="hp"
              style="--system-bar-fill: #268f43"
            />
            <SystemValueBar
              label="MP 上限"
              :value="mp"
              :max="mp"
              style="--system-bar-fill: #c7a22d"
            />
            <SystemValueBar
              label="Exp 樣式"
              :value="0"
              :max="100"
              style="--system-bar-fill: #8e6ca8"
            />
          </div>
          <button
            type="button"
            class="system-officer-sample__switch"
            @click="biography = !biography"
          >
            {{ biography ? '裝備' : '列傳' }}
          </button>
          <div
            v-if="biography"
            class="system-officer-sample__card"
          >
            列傳內容由主專案提供
          </div>
          <div
            v-else
            class="system-officer-sample__gear"
          >
            <div
              v-for="slot in ['武器', '防具', '輔助']"
              :key="slot"
              class="system-officer-sample__card"
            >
              <span class="system-officer-sample__slot"></span>{{ slot }}欄位
            </div>
          </div>
        </aside>
        <section class="system-officer-sample__right">
          <SystemTabs
            :tabs="tabs"
            :selected-key="selected"
            @select="selected = $event"
          >
            <div
              v-if="selected === 'ability'"
              class="system-officer-sample__panel"
            >
              <h3>基本能力</h3>
              <div class="system-officer-sample__base">
                <span
                  v-for="label in ['武力', '智力', '統帥', '敏捷', '運氣']"
                  :key="label"
                  >{{ label }} <small>—</small></span
                >
              </div>
              <h3>戰鬥能力</h3>
              <div
                v-for="stat in stats"
                :key="stat.label"
                class="system-officer-sample__stat"
              >
                <span>{{ stat.label }}</span><meter
                  :value="stat.value"
                  min="0"
                  max="400"
                >
                  {{ stat.value }}</meter
                ><strong>{{ stat.value }}</strong>
              </div>
            </div>
            <div
              v-else-if="selected === 'class'"
              class="system-officer-sample__panel system-officer-sample__class"
            >
              <div>
                <div class="system-officer-sample__unit">部隊圖</div>
                <strong>兵種</strong>
              </div>
              <div
                v-for="title in ['攻擊距離', '攻擊範圍']"
                :key="title"
                class="system-officer-sample__pattern"
              >
                <strong>{{ title }}</strong>
                <div class="system-officer-sample__grid">
                  <span
                    v-for="i in 9"
                    :key="i"
                    :class="{ 'system-officer-sample__grid-center': i === 5 }"
                  ></span>
                </div>
              </div>
              <p>兵種說明由主專案提供。</p>
            </div>
            <div
              v-else
              class="system-officer-sample__panel system-officer-sample__strategies"
            >
              <button
                v-for="i in 3"
                :key="i"
                type="button"
                disabled
              >
                策略欄位 {{ i }} <span>MP —</span>
              </button>
            </div>
          </SystemTabs>
          <div class="system-officer-sample__status">
            <h3>狀態</h3>
            <p>正常</p>
          </div>
        </section>
      </div>
      <footer class="system-officer-sample__footer">
        <button
          type="button"
          disabled
        >
          ◀ 上一位</button
        ><span>1 / 1</span
        ><button
          type="button"
          disabled
        >
          下一位 ▶
        </button>
      </footer>
    </SystemGameWindow>
  </div>
</template>

<style scoped>
.system-officer-sample {
  width: min(530px, 100%);
  font-family: var(--system-font);
}
.system-officer-sample :deep(.system-game-window) {
  color: #f2e7ca;
  background: #272b2a;
  border: 3px double #b39a65;
  box-shadow:
    0 0 0 2px #251e16,
    0 14px 40px #0008,
    inset 0 0 0 1px #54462e;
}
.system-officer-sample :deep(.system-game-window__header) {
  min-height: 42px;
  padding: 3px 9px 3px 13px;
  color: #efd9a1;
  background: linear-gradient(#393d3b, #1d2222);
  border-bottom: 2px solid #a48a59;
}
.system-officer-sample :deep(.system-game-window__title) {
  font-size: 20px;
  letter-spacing: 0.12em;
  text-shadow: 1px 2px #100e0a;
}
.system-officer-sample :deep(.system-game-window__close) {
  min-width: 36px;
  min-height: 36px;
  padding: 0;
  color: #f1dfb3;
  background: linear-gradient(#6d422d, #3b271d);
  border: 1px solid #b99458;
}
.system-officer-sample :deep(.system-game-window__body) {
  padding: 11px 12px;
}
.system-officer-sample :deep(.system-game-window__reason) {
  display: none;
}
.system-officer-sample__layout {
  display: grid;
  grid-template-columns: minmax(0, 43%) minmax(0, 57%);
  gap: 9px;
}
.system-officer-sample__identity {
  display: flex;
  gap: 8px;
  align-items: center;
  min-height: 105px;
  margin-bottom: 9px;
  color: #f3e1ae;
}
.system-officer-sample__identity strong {
  font-size: 23px;
}
.system-officer-sample__identity p {
  margin: 2px 0;
}
.system-officer-sample__portrait {
  display: grid;
  place-items: center;
  flex: 0 0 70px;
  height: 96px;
  color: #cfbea0;
  background: #343935;
  border: 2px solid #ac8e53;
}
.system-officer-sample__vitals {
  display: grid;
  gap: 6px;
  padding: 9px 7px;
  background: #343a38;
  border: 1px solid #9b8054;
}
.system-officer-sample__vitals :deep(.system-value-bar) {
  color: #f4ead4;
}
.system-officer-sample__vitals :deep(.system-value-bar__value) {
  color: white;
  font-weight: 700;
  text-shadow:
    -1px -1px 1px #29241f,
    1px 1px 1px #29241f;
}
.system-officer-sample__vitals :deep(.el-progress-bar__outer) {
  background: #c2beb2;
  border-color: #ad9369;
}
.system-officer-sample__switch {
  min-height: 35px !important;
  margin: 9px 0;
  color: #f3e7c9 !important;
  background: linear-gradient(#426b50, #214430) !important;
  border: 1px solid #b19a61 !important;
  font-weight: bold !important;
}
.system-officer-sample__gear {
  display: grid;
  gap: 5px;
}
.system-officer-sample__card {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 48px;
  padding: 6px;
  color: #e9ddc5;
  background: #343935;
  border: 1px solid #9b8058;
}
.system-officer-sample__slot {
  flex: 0 0 40px;
  height: 40px;
  border: 1px dashed #8d7854;
}
.system-officer-sample__right {
  min-width: 0;
  padding: 7px;
  color: #30291e;
  background: #e7ddc5;
  border: 2px solid #b49c70;
  box-shadow: inset 0 0 0 2px #f5eedc;
}
.system-officer-sample__right :deep(.system-tabs) {
  padding: 0;
  background: transparent;
  border: 0;
  box-shadow: none;
}
.system-officer-sample__right :deep(.system-tabs__list) {
  gap: 3px;
  border-bottom: 2px solid #a88e60;
}
.system-officer-sample__right :deep(.system-tabs__tab) {
  flex: 1;
  min-width: 0;
  min-height: 39px;
  padding: 5px 2px;
  color: #e8dcc0;
  background: linear-gradient(#464944, #242826);
  border: 1px solid #8d7856;
  font-weight: bold;
}
.system-officer-sample__right :deep(.system-tabs__tab[aria-selected='true']) {
  color: #241c12;
  background: linear-gradient(#ddc28a, #b99b5d) !important;
  border: 2px solid #8f6936;
}
.system-officer-sample__right :deep(.system-tabs__panel) {
  padding: 8px 2px;
  background: transparent;
}
.system-officer-sample__panel,
.system-officer-sample__status {
  padding: 7px;
  color: #30291e;
  background: #f1e8d5;
}
.system-officer-sample__panel h3,
.system-officer-sample__status h3 {
  display: inline-block;
  min-width: 78px;
  margin: 0 0 8px;
  padding: 3px 9px;
  color: #f3e2b9;
  background: linear-gradient(#5d482f, #2e271f);
  border: 1px solid #a98b53;
  font-size: 15px;
}
.system-officer-sample__base {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px;
  margin-bottom: 10px;
}
.system-officer-sample__base span {
  display: flex;
  justify-content: space-between;
  gap: 3px;
  padding: 5px;
  border: 1px solid #bba17c;
  background: #efe0c4;
}
.system-officer-sample__base small {
  color: #67573d;
}
.system-officer-sample__class {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 4px;
  font-size: 11px;
}
.system-officer-sample__class p {
  grid-column: 1 / -1;
  margin: 4px 0;
}
.system-officer-sample__unit {
  display: grid;
  place-items: center;
  height: 62px;
  border: 1px dashed #bba17c;
}
.system-officer-sample__pattern {
  text-align: center;
}
.system-officer-sample__pattern strong {
  display: block;
  white-space: nowrap;
}
.system-officer-sample__grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  aspect-ratio: 1;
  gap: 1px;
  max-width: 72px;
  margin: 4px auto 0;
  padding: 1px;
  background: #695e49;
}
.system-officer-sample__grid span {
  background: #b8b4a9;
}
.system-officer-sample__grid .system-officer-sample__grid-center {
  background: #2858ba;
}
.system-officer-sample__strategies {
  display: grid;
  gap: 3px;
}
.system-officer-sample__strategies button {
  display: flex;
  justify-content: space-between;
  width: 100%;
  min-height: 30px !important;
  padding: 4px 6px !important;
  text-align: left;
  background: #f1e8d5 !important;
  border: 1px solid #b8a57c !important;
}
.system-officer-sample__stat {
  display: grid;
  grid-template-columns: 4em minmax(0, 1fr) 3ch;
  gap: 5px;
  align-items: center;
  min-height: 20px;
}
.system-officer-sample__stat meter {
  width: 100%;
}
.system-officer-sample__stat strong {
  text-align: right;
}
.system-officer-sample__status {
  margin-top: 8px;
  border-top: 1px solid #bba376;
}
.system-officer-sample__status p {
  margin: 0;
}
.system-officer-sample__footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-top: 12px;
}
.system-officer-sample__footer button {
  min-height: 35px !important;
  color: #e1d5b8 !important;
  background: #3d352a !important;
  border: 1px solid #9b8058 !important;
}
@media (max-width: 420px) {
  .system-officer-sample__layout {
    grid-template-columns: 1fr;
  }
}
</style>
