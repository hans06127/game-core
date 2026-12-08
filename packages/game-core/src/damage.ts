import type { DamageInput, DamageResult, EvidenceReference } from './types.js';

export interface DamageRule {
  status: 'CONFIRMED' | 'UNKNOWN';
  evidence?: EvidenceReference;
  calculate?: (input: DamageInput) => number;
}

export function calculateDamage(input: DamageInput, rule: DamageRule = { status: 'UNKNOWN' }): DamageResult {
  if (!input.attackerId || !input.defenderId) throw new TypeError('Damage calculation requires attackerId and defenderId');
  if (rule.status !== 'CONFIRMED' || typeof rule.calculate !== 'function' || rule.evidence?.status !== 'CONFIRMED') {
    return { status: 'UNKNOWN', available: false, evidence: { status: 'UNKNOWN', source: 'no confirmed cross-project damage rule' },
      reason: '傷害公式尚未確認，Core 不執行推算。' };
  }
  const amount = rule.calculate(input);
  if (!Number.isFinite(amount) || amount < 0) throw new RangeError('Confirmed damage rules must return a finite non-negative amount');
  return { status: 'AVAILABLE', available: true, amount, evidence: rule.evidence };
}
