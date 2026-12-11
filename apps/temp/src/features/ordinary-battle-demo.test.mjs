import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceDemoMove, applyDemoHit, beginDemoMove, beginEnemyTurn, cancelDemo,
  chooseDemoCommand, chooseDemoTarget, confirmDemoAction, createDemoBattle,
  currentHit, enemyAttack, finishDemoAction, finishDemoHit, finishEnemyAttack, finishEnemyHit,
  nextEnemyPlan, selectDemoUnit, movement, attackRange, terrainAt,
} from './ordinary-battle-demo.ts';

const byId = (battle, id) => battle.units.find(unit => unit.id === id);
function moveTo(battle, cell) { assert.equal(beginDemoMove(battle, cell), true); while (battle.phase === 'moving') advanceDemoMove(battle); }

test('source terrain blocks fence, charges terrain costs, and pattern 1 includes diagonals', () => {
  const battle = createDemoBattle(), cao = byId(battle, 'cao');
  assert.equal(cao.move, 6);
  assert.equal(terrainAt(4, 5), 14);
  assert.equal(movement(battle, cao).paths.has('4,5'), false);
  assert.equal(movement(battle, cao).paths.has('4,4'), true);
  assert.ok(attackRange(cao).some(cell => cell.x === 4 && cell.y === 4));
  assert.equal(attackRange(cao).length, 8);
});

test('all three sides reveal ranges; only the player can move and cancel restores position', () => {
  const battle = createDemoBattle();
  for (const id of ['cao', 'ally', 'yellow-1']) {
    assert.equal(selectDemoUnit(battle, id), true);
    assert.ok(battle.reachable.length > 0);
    assert.ok(battle.attackCells.length > 0);
  }
  assert.equal(beginDemoMove(battle, { x: 7, y: 5 }), false);
  selectDemoUnit(battle, 'cao');
  moveTo(battle, { x: 3, y: 4 });
  assert.equal(battle.phase, 'commandMenu');
  assert.equal(byId(battle, 'cao').y, 4);
  assert.equal(cancelDemo(battle), true);
  assert.equal(battle.phase, 'unitSelected');
  assert.equal(byId(battle, 'cao').y, 5);
  assert.equal(cancelDemo(battle), true);
  assert.equal(battle.phase, 'idle');
});

test('physical attack uses diagonal range, persists facing, and omits unproven automatic double', () => {
  const battle = createDemoBattle();
  selectDemoUnit(battle, 'cao');
  moveTo(battle, { x: 5, y: 4 });
  assert.equal(chooseDemoCommand(battle, 'attack'), true);
  assert.equal(chooseDemoTarget(battle, 'yellow-1'), true);
  assert.equal(battle.preview.damage, 37);
  assert.equal(cancelDemo(battle), true);
  assert.equal(battle.phase, 'targetSelect');
  chooseDemoTarget(battle, 'yellow-1');
  assert.equal(confirmDemoAction(battle), true);
  assert.equal(cancelDemo(battle), false);
  assert.deepEqual(battle.hits.map(hit => hit.kind), ['attack', 'counter']);
  assert.equal(byId(battle, 'cao').facing, 'east');
  assert.equal(byId(battle, 'yellow-1').facing, 'west');
  applyDemoHit(battle); finishDemoHit(battle);
  assert.equal(byId(battle, 'cao').exp, 5, 'first strike experience settles before counter');
  while (battle.phase === 'resolving') { applyDemoHit(battle); finishDemoHit(battle); }
  finishDemoAction(battle);
  assert.equal(battle.phase, 'idle');
  assert.equal(byId(battle, 'cao').hp, 144);
  assert.equal(byId(battle, 'yellow-1').hp, 39);
  assert.equal(byId(battle, 'cao').exp, 5);
  assert.equal(byId(battle, 'cao').acted, true);
});

test('strategy spends MP and item heals, using explicit demo effects', () => {
  const battle = createDemoBattle();
  selectDemoUnit(battle, 'cao');
  moveTo(battle, { x: 5, y: 4 });
  assert.equal(chooseDemoCommand(battle, 'strategy'), true);
  assert.equal(chooseDemoTarget(battle, 'yellow-1'), true);
  assert.equal(confirmDemoAction(battle), true);
  applyDemoHit(battle); finishDemoHit(battle); finishDemoAction(battle);
  assert.equal(byId(battle, 'cao').mp, 15);
  assert.equal(byId(battle, 'yellow-1').hp, 52);
  byId(battle, 'cao').hp = 110;
  byId(battle, 'cao').acted = false;
  selectDemoUnit(battle, 'cao'); beginDemoMove(battle, { x: 5, y: 4 });
  assert.equal(chooseDemoCommand(battle, 'item'), true);
  assert.equal(confirmDemoAction(battle), true);
  applyDemoHit(battle); finishDemoHit(battle); finishDemoAction(battle);
  assert.equal(byId(battle, 'cao').hp, 140);
  assert.equal(battle.inventory, 1);
});

test('enemy turn can counter and advances past a defeated enemy', () => {
  const battle = createDemoBattle();
  assert.equal(beginEnemyTurn(battle), true);
  const first = nextEnemyPlan(battle);
  assert.equal(first.enemyId, 'yellow-1');
  for (const cell of first.path) Object.assign(byId(battle, first.enemyId), cell);
  assert.equal(enemyAttack(battle, first.enemyId), true);
  assert.deepEqual(battle.hits.map(hit => hit.kind), ['attack', 'counter']);
  while (currentHit(battle)) { applyDemoHit(battle); finishEnemyHit(battle); }
  finishEnemyAttack(battle);
  byId(battle, 'yellow-1').hp = 0;
  const second = nextEnemyPlan(battle);
  assert.equal(second.enemyId, 'yellow-2');
});

test('last defeated enemy ends in victory; Cao at zero HP ends in defeat', () => {
  const victory = createDemoBattle();
  byId(victory, 'yellow-2').hp = 0;
  byId(victory, 'yellow-3').hp = 0;
  byId(victory, 'yellow-1').hp = 1;
  selectDemoUnit(victory, 'cao');
  moveTo(victory, { x: 5, y: 4 });
  chooseDemoCommand(victory, 'attack'); chooseDemoTarget(victory, 'yellow-1'); confirmDemoAction(victory);
  while (victory.phase === 'resolving') { applyDemoHit(victory); finishDemoHit(victory); }
  finishDemoAction(victory);
  assert.equal(victory.result, 'victory');

  const defeat = createDemoBattle();
  byId(defeat, 'cao').hp = 1;
  byId(defeat, 'yellow-1').x = 4;
  byId(defeat, 'yellow-1').y = 4;
  beginEnemyTurn(defeat);
  assert.equal(enemyAttack(defeat, 'yellow-1'), true);
  while (currentHit(defeat)) { applyDemoHit(defeat); finishEnemyHit(defeat); }
  finishEnemyAttack(defeat);
  assert.equal(defeat.result, 'defeat');
});
