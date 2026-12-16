import zhTW from './locales/system-zh-tw.json'
import zhCN from './locales/system-zh-cn.json'
import ja from './locales/system-ja.json'
import en from './locales/system-en.json'

export type SystemLanguage = 'zh-TW' | 'zh-CN' | 'ja' | 'en'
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

type SystemDictionary = Record<SystemMessageKey, string>
type DictionaryNode = string | { [key: string]: DictionaryNode }

function flatten(node: DictionaryNode, prefix = '', result: Record<string, string> = {}): Record<string, string> {
  if (typeof node === 'string') {
    result[prefix] = node
    return result
  }
  for (const [part, value] of Object.entries(node)) flatten(value, prefix ? `${prefix}.${part}` : part, result)
  return result
}

const dictionaries: Record<SystemLanguage, SystemDictionary> = {
  'zh-TW': flatten(zhTW) as SystemDictionary,
  'zh-CN': flatten(zhCN) as SystemDictionary,
  ja: flatten(ja) as SystemDictionary,
  en: flatten(en) as SystemDictionary
}

/** Read Core-owned UI wording. Missing localized entries fall back to Traditional Chinese. */
export function systemText(language: SystemLanguage, key: SystemMessageKey): string {
  return dictionaries[language][key] || dictionaries['zh-TW'][key] || key
}
