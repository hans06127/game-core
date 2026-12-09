// @ts-nocheck
// Display groups are tool navigation, not native soldier/officer profession flags.
// Class, person, and archive-entry identities deliberately remain separate.
const EXE_SHA = '91ae20148d8a42723acd55b5b3d15f3fbbcce187ab17d11f6343c49c94810424';
const DATA_SHA = '56e85be103b95d73078f93adbeb9e46d12c0fb8bfd271da9602bb0b7bcfeb656';
const IMSG_SHA = 'c10aaf5ccba9b6ac22324911145aac5e8602ede60f5a0748e7c45a9d040e71eb';
const fail = message => { throw new Error(`角色名稱／分類資料不符：${message}`); };
const need = (condition, message) => { if (!condition) fail(message); };
const hash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

export function buildVisualOptions({ mappings, classCatalog, personCatalog }) {
  need(mappings?.schemaVersion === 1 && classCatalog?.schemaVersion === 1 && personCatalog?.schemaVersion === 1,
    '缺外觀、原兵種名稱或人物履歷索引');
  need(hash(mappings.sourceSnapshotHash) && mappings.sourceSnapshotHash === classCatalog.sourceSnapshotHash
    && mappings.sourceSnapshotHash === personCatalog.sourceSnapshotHash, '來源快照不一致');
  need(Array.isArray(mappings.classes) && mappings.classes.length === 53 && Array.isArray(classCatalog.classes)
    && classCatalog.classes.length === 53, '原兵種53筆清單缺失');
  need(Array.isArray(mappings.people) && mappings.people.length === 512 && Array.isArray(personCatalog.characters)
    && personCatalog.characters.length === 512, '原人物512筆清單缺失');
  const classes = new Map(classCatalog.classes.map(row => [row.classId, row]));
  const visuals = new Map(mappings.classes.map(row => [row.classId, row]));
  const people = new Map(mappings.people.map(row => [row.ordinal, row]));
  const peopleRecords = new Map(personCatalog.characters.map(row => [row.ordinal, row]));
  need(classes.size === 53 && visuals.size === 53 && people.size === 512 && peopleRecords.size === 512, '原ID重複');
  for (let classId = 0; classId < 53; classId++) {
    const row = classes.get(classId), evidence = row?.nameEvidence;
    need(row?.id === `class-${classId}` && visuals.has(classId) && typeof row.name === 'string' && row.name.trim(), '原兵種ID／名稱缺失');
    need(evidence?.sourcePath?.endsWith('/新三国曹操传.exe') && evidence.sourceSha256 === EXE_SHA
      && evidence.value === row.name && Number.isSafeInteger(evidence.offset) && evidence.offset >= 0
      && Number.isSafeInteger(evidence.length) && evidence.length > 0 && typeof evidence.hex === 'string'
      && evidence.hex.length === evidence.length * 2, `兵種${classId}名稱證據不符`);
  }
  const options = [], allClasses = [];
  const nativeReaders = [[0x43fc48, 258120, 129], [4221476, 24100, 81], [4221557, 24181, 786]];
  const readersConfirmed = nativeReaders.every(([va, offset, length]) => mappings.evidence?.some(e =>
    e.va === va && e.offset === offset && e.length === length && e.sourcePath?.endsWith('/新三国曹操传.exe')
    && e.sourceSha256 === EXE_SHA && e.status === 'CONFIRMED_STATIC_READER'
    && typeof e.hex === 'string' && /^[0-9a-f]+$/.test(e.hex) && e.hex.length === length * 2));
  function confirmedGeneric(visual) {
    const { classId, visualBase: base, evidence: e } = visual;
    const entries = base < 34 ? [base * 3, base * 3 + 1, base * 3 + 2] : [base + 68];
    const sameEntries = value => Array.isArray(value) && value.length === entries.length && value.every((n, i) => n === entries[i]);
    // Audited native generic range, not a name-based profession inference.
    // No person means this tool explicitly takes the proven class fallback.
    return readersConfirmed && classId >= 3 && classId <= 50 && Number.isInteger(base) && base >= 0 && base < 40
      && visual.displayPersonOrdinal === null && visual.displayPersonName === null
      && !mappings.personOverrides?.some(rule => rule.ordinal === null)
      && visual.status === 'CONFIRMED_STATIC_CLASS_FALLBACK'
      && e?.sourcePath?.endsWith('/新三国曹操传.exe') && e.sourceSha256 === EXE_SHA && e.offsetSpace === 'file'
      && e.offset === 23888 + classId * 4 && e.length === 4 && e.decodedValue === base
      && e.hex === `c645${(0xc4 + classId).toString(16)}${base.toString(16).padStart(2, '0')}`
      && entries.every(entry => entry >= 0 && entry <= 107)
      && sameEntries(visual.conditionalUnitMovEntries) && sameEntries(visual.displayUnitMovEntries);
  }
  for (let classId = 0; classId < 53; classId++) {
    const row = classes.get(classId), visual = visuals.get(classId), personOrdinal = visual.displayPersonOrdinal ?? null;
    const representative = personOrdinal === null ? null : people.get(personOrdinal);
    need(personOrdinal === null || Number.isInteger(personOrdinal) && representative
      && representative.name === visual.displayPersonName, '工具示例人物對應不符');
    const option = { value: `class-${classId}`, sourceId: row.id, kind: 'class', group: 'classes', classId, personOrdinal,
      label: `${row.name}${representative ? ` · ${representative.name}示例` : ''}`, originalName: row.name,
      classificationBasis: 'TOOL_CLASS_APPEARANCE_ONLY', representativeName: representative?.name ?? null };
    // Preserve the complete53-class information catalog, separately from the
    // positively verified generic appearances that can be selected as soldiers.
    allClasses.push(option);
    if (confirmedGeneric(visual)) options.push({ ...option, classificationBasis: 'CONFIRMED_GENERIC_CLASS_FALLBACK' });
  }
  for (let ordinal = 0; ordinal < 512; ordinal++) {
    const row = peopleRecords.get(ordinal), visual = people.get(ordinal), evidence = visual?.evidence;
    need(row && visual && typeof row.id === 'string' && row.id && row.name === visual.name
      && typeof row.name === 'string' && row.name.trim() && Number.isInteger(row.baseClass?.classId)
      && row.baseClass.classId === visual.classId && classes.has(visual.classId), `人物${ordinal}姓名／兵種對應不符`);
    need(evidence?.sourcePath?.endsWith('/Data.e5') && evidence.sourceSha256 === DATA_SHA
      && evidence.entryIndex === 0 && evidence.offset === ordinal * 32 && evidence.length === 32, `人物${ordinal}原列證據不符`);
    need(['CONFIRMED_PERSONAL_HISTORY_PAGE_INDEX', 'UNKNOWN_MIXED_DATA_TABLE_ENTRY'].includes(row.entityIdentity),
      `人物${ordinal}身分證據未知，不能猜分類`);
    const general = row.entityIdentity === 'CONFIRMED_PERSONAL_HISTORY_PAGE_INDEX';
    if (general) need(row.biographyLookup?.sourcePath?.endsWith('/Imsg.e5') && row.biographyLookup.sourceSha256 === IMSG_SHA,
      `人物${ordinal}缺原履歷索引證據`);
    options.push({ value: `person-${ordinal}`, sourceId: row.id, kind: 'person', group: general ? 'generals' : 'other',
      classId: visual.classId, personOrdinal: ordinal, label: `${row.name} · ${classes.get(visual.classId).name}`,
      originalName: row.name, classificationBasis: row.entityIdentity, representativeName: null });
  }
  need(new Set(options.map(row => row.value)).size === options.length, '選擇命名空間重複');
  return { version: 1,
    groups: [{ id: 'classes', label: '士兵／通用兵種' }, { id: 'generals', label: '武將' }, { id: 'other', label: '其他原資料' }],
    options, allClasses,
    note: '士兵／通用兵種僅列已確認的純通用外觀，不含人物專屬示例、皇帝或百姓；分組不代表原人物職業。武將組有原履歷索引，不等同全可玩人物；其他原資料身分未分類。' };
}

export function visualOptionsForGroup(model, group) {
  need(model?.version === 1 && model.groups?.some(row => row.id === group), '選擇分類不存在');
  return model.options.filter(row => row.group === group);
}

export function findVisualOption(model, value) {
  need(typeof value === 'string' && model?.version === 1, '角色選擇不符');
  const option = model.options.find(row => row.value === value);
  need(option, '角色ID不存在，不沿用其他人物');
  return option;
}
