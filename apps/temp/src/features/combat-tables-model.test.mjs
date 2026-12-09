import test from 'node:test';
import assert from 'node:assert/strict';
import { counterTitle, movementPresentation, percentPresentation, suitabilityTitle, validateCombatTables } from './combat-tables-model.mjs';

function fixture() {
  const classes = Array.from({ length: 53 }, (_, classId) => ({ classId, name: `兵種 ${classId}` }));
  const terrains = Array.from({ length: 30 }, (_, terrainId) => ({ terrainId, name: `地形 ${terrainId}` }));
  return {
    schemaVersion: 1, classes, terrains,
    suitability: classes.map(({ classId }) => ({ classId, cells: terrains.map(({ terrainId }) => ({ terrainId, percent: 100, movementRaw: 1, passable: true })) })),
    counters: classes.map(({ classId }) => ({ attackerClassId: classId, cells: classes.map(({ classId: defenderClassId }) => ({ defenderClassId, percent: 100 })) })),
    learning: classes.map(({ classId }) => ({ classId, skills: [] })),
  };
}

test('validates all pinned matrix dimensions and stable row IDs', () => {
  const data = fixture();
  assert.equal(validateCombatTables(data), data);
  data.counters[2].cells[3].defenderClassId = 4;
  assert.throws(() => validateCombatTables(data), /克制表 ID/);
});

test('rejects duplicate, out-of-range, and malformed skill thresholds', () => {
  const data = fixture();
  data.learning[0].skills = [{ abilityId: 2, level: 1 }, { abilityId: 2, level: 2 }];
  assert.throws(() => validateCombatTables(data), /兵種技能 ID/);
  data.learning[0].skills = [{ abilityId: 68, level: 1 }];
  assert.throws(() => validateCombatTables(data), /兵種技能 ID/);
  data.learning[0].skills = [{ abilityId: 1, level: 0 }];
  assert.throws(() => validateCombatTables(data), /兵種技能 ID/);
});

test('keeps percent, movement, passability and reverse counter values explicit', () => {
  assert.deepEqual(percentPresentation(150), { text: '150%', tone: 'high' });
  assert.deepEqual(percentPresentation(undefined), { text: '未確認', tone: 'unknown' });
  assert.deepEqual(movementPresentation(255), { text: 'X 不可通行', tone: 'low' });
  assert.deepEqual(movementPresentation(0), { text: '? 未確認', tone: 'unknown' });
  assert.equal(suitabilityTitle('步兵', '山地', { percent: 70, movementRaw: 255, passable: false }), '步兵／山地：70%；不可通行');
  assert.equal(counterTitle('步兵', '騎兵', 150, 60), '步兵 → 騎兵：150%；反向 60%');
  assert.equal(counterTitle('步兵', '騎兵', 100, undefined), '步兵 → 騎兵：100%；反向 未確認');
});
