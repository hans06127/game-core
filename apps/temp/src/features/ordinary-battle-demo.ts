// S00-style interactive demo rules. The numbers, deployment and AI here are
// explicit web-demo choices; they are not decoded original battle data.
// Hexzmap.e5 entry 0 center crop and Data.e5 entry 4 class groups 0/14.
// Exact original-source pins: docs/research/ORDINARY_BATTLE_SETTINGS_EVIDENCE_2026-12-10.json
const TERRAIN_GRID = [
  [1,1,0,0,0,0,0,1,1,1], [14,14,14,14,0,0,14,14,14,14],
  [14,23,0,0,0,0,0,0,23,14], [14,23,0,0,0,0,0,0,23,14],
  [14,23,0,0,0,0,0,0,0,14], [0,0,0,0,14,14,0,0,0,14],
  [0,0,0,0,20,22,0,0,0,14], [14,0,0,0,0,0,0,0,22,14],
  [14,23,23,0,0,0,0,0,22,14], [14,14,14,14,0,0,14,14,14,14],
] as const;
const MOVE_COST: Record<0 | 40, readonly number[]> = {
  0: [1,1,2,2,3,255,255,2,1,2,3,255,255,2,255,255,1,255,1,1,2,2,2,3,2,255,255,255,255,255],
  40: [1,1,1,1,2,255,255,1,1,2,2,255,255,2,255,255,1,255,1,1,1,1,1,2,1,255,255,255,255,255],
};
export const terrainAt = (x: number, y: number): number => TERRAIN_GRID[y]?.[x] ?? 255;
export const movementCost = (classId: 0 | 40, terrainId: number): number => MOVE_COST[classId][terrainId] ?? 255;
export type DemoSide = 'player' | 'ally' | 'enemy';
export type DemoPhase = 'idle' | 'unitSelected' | 'moving' | 'commandMenu' | 'targetSelect' | 'preview' | 'resolving' | 'actionEnd' | 'enemyTurn' | 'finished';
export type DemoCommand = 'attack' | 'strategy' | 'item' | 'wait';
export type Cell = { x: number; y: number };
export type UnitFacing = 'north' | 'east' | 'south' | 'west';
export type DemoUnit = Cell & {
  id: string; name: string; side: DemoSide; kind: 'cao' | 'yellow'; hp: number; maxHp: number;
  mp: number; maxMp: number; attack: number; defense: number; move: number; range: number;
  speed: number; facing: UnitFacing; attackPatternId: number; exp: number; weaponExp: number; armorExp: number; acted: boolean; status: string;
};
export type DemoPreview = { chance: number; damage: number; counter: boolean; double: boolean; heal?: number };
export type DemoHit = { attackerId: string; defenderId: string; damage: number; hit: boolean; kind: 'attack' | 'counter' | 'double' | 'strategy' | 'item' };
export type DemoBattle = {
  phase: DemoPhase; turn: number; units: DemoUnit[]; selectedId: string | null; targetId: string | null;
  command: DemoCommand | null; origin: Cell | null; path: Cell[]; reachable: Cell[]; attackCells: Cell[];
  preview: DemoPreview | null; hits: DemoHit[]; hitIndex: number; lastPair: [string, string] | null;
  inventory: number; result: 'victory' | 'defeat' | null; message: string; actionSerial: number; enemyIndex: number;
};
const SIZE = 10;
const cellKey = (p: Cell) => `${p.x},${p.y}`;
const inside = (p: Cell) => p.x >= 0 && p.x < SIZE && p.y >= 0 && p.y < SIZE;
const distance = (a: Cell, b: Cell) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const attackable = (a: Cell, b: Cell) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) === 1;
export function directionTo(a: Cell, b: Cell): UnitFacing {
  const dx = b.x - a.x, dy = b.y - a.y;
  return Math.abs(dx) >= Math.abs(dy) ? dx >= 0 ? 'east' : 'west' : dy >= 0 ? 'south' : 'north';
}
const neighbors = (p: Cell): Cell[] => [{ x: p.x + 1, y: p.y }, { x: p.x - 1, y: p.y }, { x: p.x, y: p.y + 1 }, { x: p.x, y: p.y - 1 }].filter(inside);
export const alive = (battle: DemoBattle) => battle.units.filter(unit => unit.hp > 0);
export const selectedUnit = (battle: DemoBattle) => battle.units.find(unit => unit.id === battle.selectedId && unit.hp > 0);
export const targetUnit = (battle: DemoBattle) => battle.units.find(unit => unit.id === battle.targetId && unit.hp > 0);
export const currentHit = (battle: DemoBattle) => battle.hits[battle.hitIndex];

export function createDemoBattle(): DemoBattle {
  const unit = (id: string, name: string, side: DemoSide, x: number, y: number, hp: number, attack: number, defense: number, move: number, speed: number): DemoUnit =>
    ({ id, name, side, kind: id === 'cao' ? 'cao' : 'yellow', x, y, hp, maxHp: hp, mp: side === 'player' ? 20 : 8,
      maxMp: side === 'player' ? 20 : 8, attack, defense, move, range: 1, speed, facing: side === 'enemy' ? 'west' : 'east', attackPatternId: 1, exp: 0, weaponExp: 0, armorExp: 0, acted: false, status: '正常' });
  return { phase: 'idle', turn: 1, units: [unit('cao', '曹操', 'player', 3, 5, 160, 42, 20, 6, 12),
    unit('ally', '友軍步兵（示範）', 'ally', 2, 6, 95, 25, 12, 4, 7),
    unit('yellow-1', '黃巾兵一', 'enemy', 6, 5, 76, 26, 10, 4, 6),
    unit('yellow-2', '黃巾兵二', 'enemy', 7, 3, 76, 26, 10, 4, 6),
    unit('yellow-3', '黃巾兵三', 'enemy', 7, 7, 76, 26, 10, 4, 6)],
    selectedId: null, targetId: null, command: null, origin: null, path: [], reachable: [], attackCells: [],
    preview: null, hits: [], hitIndex: 0, lastPair: null, inventory: 2, result: null,
    message: '點選我方、友軍或敵軍查看移動與攻擊範圍；只有曹操可在我方回合行動。', actionSerial: 0, enemyIndex: 0 };
}

// Dijkstra over the source map crop; movement cost is paid on entering a tile.
export function movement(battle: DemoBattle, unit: DemoUnit): { cells: Cell[]; paths: Map<string, Cell[]> } {
  const paths = new Map<string, Cell[]>([[cellKey(unit), []]]);
  const costs = new Map<string, number>([[cellKey(unit), 0]]);
  const queue: Cell[] = [{ x: unit.x, y: unit.y }];
  while (queue.length) {
    queue.sort((a, b) => costs.get(cellKey(a))! - costs.get(cellKey(b))!);
    const from = queue.shift()!, path = paths.get(cellKey(from))!, spent = costs.get(cellKey(from))!;
    for (const cell of neighbors(from)) {
      const key = cellKey(cell), step = movementCost(unit.kind === 'cao' ? 0 : 40, terrainAt(cell.x, cell.y));
      if (step === 255 || spent + step > unit.move || spent + step >= (costs.get(key) ?? Infinity)) continue;
      const occupant = alive(battle).find(other => other.id !== unit.id && other.x === cell.x && other.y === cell.y);
      if (occupant?.side === 'enemy' && unit.side !== 'enemy' || occupant?.side !== 'enemy' && occupant && unit.side === 'enemy') continue;
      costs.set(key, spent + step); paths.set(key, [...path, cell]); queue.push(cell);
    }
  }
  return { cells: [...paths.keys()].map(key => { const [x, y] = key.split(',').map(Number); return { x, y }; })
    .filter(cell => !alive(battle).some(other => other.id !== unit.id && other.x === cell.x && other.y === cell.y)), paths };
}
export function attackRange(unit: DemoUnit, range = unit.range): Cell[] {
  const cells: Cell[] = [];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const cell = { x, y }; if (range === 1 && unit.attackPatternId === 1 ? attackable(unit, cell) : distance(unit, cell) > 0 && distance(unit, cell) <= range) cells.push(cell);
  }
  return cells;
}
export function selectDemoUnit(battle: DemoBattle, id: string): boolean {
  if (!['idle', 'unitSelected'].includes(battle.phase)) return false;
  const unit = alive(battle).find(row => row.id === id); if (!unit) return false;
  battle.selectedId = id; battle.targetId = null; battle.phase = 'unitSelected'; battle.origin = { x: unit.x, y: unit.y };
  battle.reachable = movement(battle, unit).cells; battle.attackCells = attackRange(unit);
  battle.message = unit.side === 'player' && !unit.acted ? `${unit.name}：選可達格移動，或點原地開啟指令。` : `${unit.name}：可查看移動與攻擊範圍；目前不能代替曹操行動。`;
  return true;
}
export function beginDemoMove(battle: DemoBattle, cell: Cell): boolean {
  const unit = selectedUnit(battle);
  if (battle.phase !== 'unitSelected' || !unit || unit.side !== 'player' || unit.acted) return false;
  if (!battle.reachable.some(p => cellKey(p) === cellKey(cell))) return false;
  if (cellKey(unit) === cellKey(cell)) { battle.phase = 'commandMenu'; battle.message = '請選擇指令。'; return true; }
  battle.path = movement(battle, unit).paths.get(cellKey(cell)) ?? [];
  if (!battle.path.length) return false;
  battle.phase = 'moving'; battle.reachable = []; battle.attackCells = []; battle.message = '移動中…'; return true;
}
export function advanceDemoMove(battle: DemoBattle): boolean {
  const unit = selectedUnit(battle), cell = battle.path.shift();
  if (!unit || !cell) return false;
  unit.facing = directionTo(unit, cell);
  unit.x = cell.x; unit.y = cell.y;
  if (!battle.path.length) { battle.phase = 'commandMenu'; battle.message = '移動完成，請選擇指令。'; }
  return true;
}
export function cancelDemo(battle: DemoBattle): boolean {
  if (battle.phase === 'unitSelected') { battle.phase = 'idle'; battle.selectedId = null; battle.reachable = []; battle.attackCells = []; }
  else if (battle.phase === 'commandMenu') {
    const unit = selectedUnit(battle); if (unit && battle.origin) { unit.x = battle.origin.x; unit.y = battle.origin.y; }
    battle.phase = 'unitSelected'; battle.reachable = unit ? movement(battle, unit).cells : []; battle.attackCells = unit ? attackRange(unit) : [];
  } else if (battle.phase === 'targetSelect') { battle.phase = 'commandMenu'; battle.attackCells = []; }
  else if (battle.phase === 'preview') { battle.phase = 'targetSelect'; battle.targetId = null; battle.preview = null; }
  else return false;
  battle.message = '已取消，返回上一階段。'; return true;
}
export function chooseDemoCommand(battle: DemoBattle, command: DemoCommand): boolean {
  const unit = selectedUnit(battle); if (battle.phase !== 'commandMenu' || !unit || unit.side !== 'player') return false;
  if (command === 'wait') { unit.acted = true; battle.command = command; battle.phase = 'actionEnd'; battle.message = '待命，行動結束。'; return true; }
  if (command === 'strategy' && unit.mp < 5 || command === 'item' && (battle.inventory < 1 || unit.hp === unit.maxHp)) return false;
  if (command === 'attack' || command === 'strategy') {
    const range = command === 'attack' ? unit.range : 2;
    if (!alive(battle).some(other => other.side === 'enemy' && (command === 'attack' ? attackable(unit, other) : distance(unit, other) <= range))) return false;
    battle.attackCells = attackRange(unit, range); battle.phase = 'targetSelect';
  } else { battle.phase = 'preview'; battle.targetId = unit.id; battle.preview = { chance: 100, damage: 0, counter: false, double: false, heal: Math.min(30, unit.maxHp - unit.hp) }; }
  battle.command = command; battle.message = command === 'item' ? '道具示範：回復自身 HP。' : '選擇射程內的敵軍。'; return true;
}
export function chooseDemoTarget(battle: DemoBattle, id: string): boolean {
  const unit = selectedUnit(battle), target = alive(battle).find(row => row.id === id);
  if (battle.phase !== 'targetSelect' || !unit || !target || target.side !== 'enemy') return false;
  const range = battle.command === 'strategy' ? 2 : unit.range;
  if (battle.command === 'attack' ? !attackable(unit, target) : distance(unit, target) > range) return false;
  battle.targetId = id; battle.preview = { chance: battle.command === 'strategy' ? 100 : 85,
    damage: battle.command === 'strategy' ? 24 : Math.max(1, unit.attack - Math.floor(target.defense / 2)),
    counter: battle.command === 'attack' && target.hp > Math.max(1, unit.attack - Math.floor(target.defense / 2)) && target.status === '正常' && attackable(target, unit),
    double: false };
  battle.phase = 'preview'; battle.message = `${target.name}：確認後出手；預覽與結算共用示範傷害。`; return true;
}
function roll(seed: number): number { return ((Math.imul(seed ^ 0x9e3779b9, 1664525) + 1013904223) >>> 0) % 100; }
export function confirmDemoAction(battle: DemoBattle): boolean {
  const unit = selectedUnit(battle), target = targetUnit(battle), preview = battle.preview;
  if (battle.phase !== 'preview' || !unit || !target || !preview || !battle.command) return false;
  const serial = ++battle.actionSerial; const hits: DemoHit[] = [];
  if (battle.command === 'item') {
    hits.push({ attackerId: unit.id, defenderId: unit.id, damage: -(preview.heal ?? 0), hit: true, kind: 'item' });
    battle.inventory--;
  } else if (battle.command === 'strategy') {
    hits.push({ attackerId: unit.id, defenderId: target.id, damage: preview.damage, hit: true, kind: 'strategy' }); unit.mp -= 5;
  } else {
    const hit = roll(serial * 31 + target.id.length) < preview.chance;
    hits.push({ attackerId: unit.id, defenderId: target.id, damage: hit ? preview.damage : 0, hit, kind: 'attack' });
    const remaining = target.hp - (hit ? preview.damage : 0);
    if (remaining > 0 && attackable(target, unit) && target.status === '正常') {
      const counterHit = roll(serial * 47 + 3) < 75;
      hits.push({ attackerId: target.id, defenderId: unit.id, damage: counterHit ? Math.max(1, target.attack - Math.floor(unit.defense / 2)) : 0, hit: counterHit, kind: 'counter' });
    }
    // Native second-strike chance needs stats/RNG unavailable for this fixed demo.
  }
  if (battle.command === 'attack') { unit.facing = directionTo(unit, target); target.facing = directionTo(target, unit); }
  battle.hits = hits; battle.hitIndex = 0; battle.phase = 'resolving'; battle.attackCells = []; battle.message = '已確認出手，不能取消已結算的攻擊。'; return true;
}
export function applyDemoHit(battle: DemoBattle): boolean {
  const hit = currentHit(battle); if (!['resolving', 'enemyTurn'].includes(battle.phase) || !hit) return false;
  const defender = battle.units.find(row => row.id === hit.defenderId); if (!defender || defender.hp <= 0) return false;
  defender.hp = Math.max(0, Math.min(defender.maxHp, defender.hp - hit.damage));
  battle.lastPair = [hit.attackerId, hit.defenderId];
  battle.message = hit.kind === 'item' ? `${defender.name} 回復 ${-hit.damage} HP。` : hit.hit ? `${defender.name} 受到 ${hit.damage} 點${hit.kind === 'strategy' ? '策略' : '物理'}傷害。` : `${defender.name} 閃避。`;
  return true;
}
function settleHitExperience(battle: DemoBattle): void {
  const hit = currentHit(battle);
  if (!hit?.hit || hit.damage <= 0) return;
  const attacker = battle.units.find(row => row.id === hit.attackerId);
  const defender = battle.units.find(row => row.id === hit.defenderId);
  if (!attacker) return;
  attacker.exp += hit.damage >= (defender?.maxHp ?? Infinity) ? 12 : 5;
  attacker.weaponExp += hit.kind === 'strategy' ? 0 : 2;
  attacker.armorExp += hit.kind === 'counter' ? 1 : 0;
}
export function finishDemoHit(battle: DemoBattle): boolean {
  if (battle.phase !== 'resolving') return false;
  settleHitExperience(battle);
  battle.hitIndex++;
  while (battle.hitIndex < battle.hits.length && (battle.units.find(row => row.id === currentHit(battle).attackerId)?.hp ?? 0) <= 0) battle.hitIndex++;
  if (battle.hitIndex >= battle.hits.length) { battle.phase = 'actionEnd'; battle.message = '攻擊結束，結算經驗。'; }
  return true;
}
export function finishEnemyHit(battle: DemoBattle): void {
  if (battle.phase !== 'enemyTurn' || !currentHit(battle)) return;
  settleHitExperience(battle);
  battle.hitIndex++;
}
export function finishDemoAction(battle: DemoBattle): void {
  if (battle.phase !== 'actionEnd') return;
  const selected = selectedUnit(battle); if (selected?.side === 'player') selected.acted = true;
  battle.hits = []; battle.hitIndex = 0; battle.preview = null; battle.command = null; battle.targetId = null;
  battle.reachable = []; battle.attackCells = [];
  const cao = battle.units.find(row => row.id === 'cao')!;
  if (cao.hp <= 0) { battle.phase = 'finished'; battle.result = 'defeat'; battle.message = '曹操倒下，示範戰鬥敗北。'; }
  else if (!alive(battle).some(row => row.side === 'enemy')) { battle.phase = 'finished'; battle.result = 'victory'; battle.message = '三名黃巾兵全滅，示範戰鬥勝利。'; }
  else { battle.phase = 'idle'; battle.selectedId = null; battle.message = '行動結束。可選其他單位查看範圍，或結束我方回合。'; }
}
export function beginEnemyTurn(battle: DemoBattle): boolean {
  if (battle.phase !== 'idle') return false;
  battle.phase = 'enemyTurn'; battle.enemyIndex = 0; battle.selectedId = null; battle.reachable = []; battle.attackCells = [];
  battle.message = '敵方回合。'; return true;
}
export function nextEnemyPlan(battle: DemoBattle): { enemyId: string; path: Cell[]; attack: boolean } | null {
  if (battle.phase !== 'enemyTurn') return null;
  const enemies = battle.units.filter(row => row.side === 'enemy');
  while (battle.enemyIndex < enemies.length && enemies[battle.enemyIndex].hp <= 0) battle.enemyIndex++;
  if (battle.enemyIndex >= enemies.length) {
    battle.turn++; battle.phase = 'idle'; battle.units.filter(row => row.side === 'player').forEach(row => { row.acted = false; });
    battle.message = `第 ${battle.turn} 回合。`; return null;
  }
  const enemy = enemies[battle.enemyIndex++], cao = battle.units.find(row => row.id === 'cao')!;
  const reachable = movement(battle, enemy);
  const destination = reachable.cells.sort((a, b) => Number(attackable(b, cao)) - Number(attackable(a, cao)) || distance(a, cao) - distance(b, cao) || distance(enemy, a) - distance(enemy, b))[0] ?? enemy;
  return { enemyId: enemy.id, path: attackable(enemy, cao) ? [] : reachable.paths.get(cellKey(destination)) ?? [], attack: attackable(destination, cao) };
}
export function enemyAttack(battle: DemoBattle, id: string): boolean {
  const enemy = battle.units.find(row => row.id === id && row.hp > 0), cao = battle.units.find(row => row.id === 'cao' && row.hp > 0);
  if (battle.phase !== 'enemyTurn' || !enemy || !cao || !attackable(enemy, cao)) return false;
  enemy.facing = directionTo(enemy, cao); cao.facing = directionTo(cao, enemy);
  const serial = ++battle.actionSerial, hit = roll(serial * 67 + id.length) < 75;
  const damage = hit ? Math.max(1, enemy.attack - Math.floor(cao.defense / 2)) : 0;
  battle.hits = [{ attackerId: id, defenderId: 'cao', damage, hit, kind: 'attack' }];
  if (cao.hp > damage && attackable(cao, enemy) && cao.status === '正常') {
    const counterHit = roll(serial * 73 + 9) < 85;
    battle.hits.push({ attackerId: 'cao', defenderId: id,
      damage: counterHit ? Math.max(1, cao.attack - Math.floor(enemy.defense / 2)) : 0, hit: counterHit, kind: 'counter' });
  }
  battle.hitIndex = 0; battle.lastPair = [id, 'cao']; battle.message = `${enemy.name} 攻擊曹操。`; return true;
}
export function finishEnemyAttack(battle: DemoBattle): void {
  const cao = battle.units.find(row => row.id === 'cao')!;
  battle.hits = []; battle.hitIndex = 0;
  if (cao.hp <= 0) { battle.phase = 'finished'; battle.result = 'defeat'; battle.message = '曹操倒下，示範戰鬥敗北。'; }
  else if (!alive(battle).some(row => row.side === 'enemy')) { battle.phase = 'finished'; battle.result = 'victory'; battle.message = '三名黃巾兵全滅，示範戰鬥勝利。'; }
}
