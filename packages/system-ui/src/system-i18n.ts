import zhTW from './locales/system-zh-tw.json'
import zhCN from './locales/system-zh-cn.json'
import ja from './locales/system-ja.json'
import en from './locales/system-en.json'

/**
 * Core 共用介面的翻譯入口。元件透過 systemText 依指定語言取字；
 * 詞條由 Core 字典擁有，缺少翻譯時回退至繁體中文
 */
/** 描述 Core 元件目前支援的語言代碼 */
export type SystemLanguage = 'zh-TW' | 'zh-CN' | 'ja' | 'en'
/** 限定 Core 對外提供的翻譯 key，避免呼叫端引用不存在的詞條 */
export type SystemMessageKey =
  | 'system.action.accept'
  | 'system.action.back'
  | 'system.action.cancel'
  | 'system.action.close'
  | 'system.action.confirm'
  | 'system.action.continue'
  | 'system.action.gridView'
  | 'system.action.load'
  | 'system.action.menu'
  | 'system.action.save'
  | 'system.action.settings'
  | 'system.action.switchToLoad'
  | 'system.action.switchToSave'
  | 'system.accessibility.decreaseQuantity'
  | 'system.accessibility.dismissNotification'
  | 'system.accessibility.increaseQuantity'
  | 'system.accessibility.viewLevelEffects'
  | 'system.dialogue.title'
  | 'system.dialogue.noText'
  | 'system.error.invalidCommand'
  | 'system.label.applicableTargets'
  | 'system.label.details'
  | 'system.label.language'
  | 'system.label.levelEffects'
  | 'system.label.listView'
  | 'system.label.none'
  | 'system.label.quantity'
  | 'system.label.viewMode'
  | 'system.notification.empty'
  | 'system.notification.error'
  | 'system.notification.prompt'
  | 'system.notification.title'
  | 'system.orientation.landscapeHint'
  | 'system.status.empty'
  | 'system.status.emptyData'
  | 'system.status.emptyItems'
  | 'system.status.emptyOptions'
  | 'system.status.emptyTabs'
  | 'system.status.loading'
  | 'system.status.missingImage'
  | 'system.status.noContent'
  | 'system.status.notLoadedYet'
  | 'system.status.operationFailed'
  | 'system.status.screenUpdated'
  | 'system.status.showSidebar'
  | 'system.status.unavailable'
  | 'system.status.collapseSidebar'

/** 每種語言都必須提供完整的 Core 對外詞條 */
type SystemDictionary = Record<SystemMessageKey, string>
type DictionaryNode = string | { [key: string]: DictionaryNode }

/** 將巢狀 JSON 詞條展開為以點分隔 key 索引的字典 */
function flatten(
  node: DictionaryNode,
  prefix = '',
  result: Record<string, string> = {},
): Record<string, string> {
  if (typeof node === 'string') {
    result[prefix] = node
    return result
  }
  for (const [part, value] of Object.entries(node))
    flatten(value, prefix ? `${prefix}.${part}` : part, result)
  return result
}

const dictionaries: Record<SystemLanguage, SystemDictionary> = {
  'zh-TW': flatten(zhTW) as SystemDictionary,
  'zh-CN': flatten(zhCN) as SystemDictionary,
  ja: flatten(ja) as SystemDictionary,
  en: flatten(en) as SystemDictionary,
}

/**
 * 依 Core 元件傳入的語言與 key 取得共用介面文字。
 * 缺少所選語言詞條時使用繁體中文；若 key 也不存在，回傳 key 供呼叫端辨識
 */
export function systemText(language: SystemLanguage, key: SystemMessageKey): string {
  return dictionaries[language][key] || dictionaries['zh-TW'][key] || key
}
