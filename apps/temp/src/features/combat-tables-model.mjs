export function validateCombatTables(data) {
  if (!data || data.schemaVersion !== 1 || data.classes?.length !== 53 || data.terrains?.length !== 30
    || data.suitability?.length !== 53 || data.counters?.length !== 53 || data.learning?.length !== 53) {
    throw new Error('兵種表結構或數量不符');
  }
  for (let i = 0; i < 53; i++) {
    const cls = data.classes[i], suitability = data.suitability[i], counters = data.counters[i], learning = data.learning[i];
    if (!cls || cls.classId !== i || suitability?.classId !== i || counters?.attackerClassId !== i || learning?.classId !== i
      || suitability.cells?.length !== 30 || counters.cells?.length !== 53 || !Array.isArray(learning.skills)) {
      throw new Error('兵種表 ID 或欄數不符');
    }
    for (let t = 0; t < 30; t++) {
      if (data.terrains[t]?.terrainId !== t || suitability.cells[t]?.terrainId !== t) throw new Error('地形表 ID 不符');
    }
    for (let d = 0; d < 53; d++) {
      if (counters.cells[d]?.defenderClassId !== d) throw new Error('克制表 ID 不符');
    }
    const ids = new Set();
    for (const skill of learning.skills) {
      if (!Number.isInteger(skill.abilityId) || skill.abilityId < 0 || skill.abilityId >= 68 || ids.has(skill.abilityId)
        || !Number.isInteger(skill.level) || skill.level <= 0 || skill.level > 255) {
        throw new Error('兵種技能 ID 或門檻不符');
      }
      ids.add(skill.abilityId);
    }
  }
  return data;
}

export function percentPresentation(value) {
  if (!Number.isFinite(value)) return { text: '未確認', tone: 'unknown' };
  return { text: `${value}%`, tone: value > 100 ? 'high' : value < 100 ? 'low' : 'neutral' };
}

export function movementPresentation(cost) {
  if (cost === 255) return { text: 'X 不可通行', tone: 'low' };
  if (!Number.isInteger(cost) || cost < 1 || cost > 254) return { text: '? 未確認', tone: 'unknown' };
  return { text: `每格 ${cost} 點`, tone: cost > 1 ? 'low' : 'neutral' };
}

export function counterTitle(attacker, defender, percent, reversePercent) {
  const forward = percentPresentation(percent).text;
  const reverse = percentPresentation(reversePercent).text;
  return `${attacker} → ${defender}：${forward}；反向 ${reverse}`;
}

export function suitabilityTitle(className, terrainName, cell) {
  const percent = percentPresentation(cell?.percent).text;
  const movement = cell?.passable === false
    ? '不可通行'
    : movementPresentation(cell?.movementRaw).text;
  return `${className}／${terrainName}：${percent}；${movement}`;
}
