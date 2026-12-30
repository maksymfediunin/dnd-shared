import { describe, expect, it } from 'vitest';
import { canConjure, conjureOptions } from './conjuration.js';

describe('ограничения призыва по справочнику SRD', () => {
  it.each([
    ['conjure-animals', 3],
    ['conjure-woodland-beings', 4],
    ['conjure-minor-elementals', 4],
  ] as const)('%s — сила и численность группы', (spell, base) => {
    expect(conjureOptions(spell, base - 1)).toEqual([]);
    for (const [slot, multiplier] of [
      [base, 1],
      [base + 1, 1],
      [base + 2, 2],
      [base + 3, 2],
      [base + 4, 3],
      [9, 3],
    ] as const) {
      expect(conjureOptions(spell, slot)).toEqual([
        { count: multiplier, maxCr: 2 },
        { count: multiplier * 2, maxCr: 1 },
        { count: multiplier * 4, maxCr: 0.5 },
        { count: multiplier * 8, maxCr: 0.25 },
      ]);
    }
  });
  it('единорог доступен небожителю только с девятым кругом', () => {
    const unicorn = { type: 'celestial', challengeRating: 5 };
    expect(canConjure('conjure-celestial', 8, 1, unicorn)).toBe(false);
    expect(canConjure('conjure-celestial', 9, 1, unicorn)).toBe(true);
    expect(canConjure('conjure-celestial', 9, 2, unicorn)).toBe(false);
  });
  it('призыв феи допускает облик зверя, элементаль ограничен своим типом и кругом', () => {
    const beast = { type: 'Beast', challengeRating: 7 };
    expect(canConjure('conjure-fey', 6, 1, beast)).toBe(false);
    expect(canConjure('conjure-fey', 7, 1, beast)).toBe(true);
    expect(canConjure('conjure-elemental', 7, 1, beast)).toBe(false);
    const elemental = { type: 'elemental', challengeRating: 6 };
    expect(canConjure('conjure-elemental', 5, 1, elemental)).toBe(false);
    expect(canConjure('conjure-elemental', 6, 1, elemental)).toBe(true);
  });
});

describe('Спутники до начала боя', () => {
  it.each([
    ['find-familiar', 1, 'owl'],
    ['find-steed', 2, 'warhorse'],
    ['phantom-steed', 3, 'riding-horse'],
  ] as const)('%s допускает только одну фишку из разрешённого списка', (code, level, form) => {
    const creature = { code: form, type: 'beast', challengeRating: 0 };
    expect(canConjure(code, level, 1, creature)).toBe(true);
    expect(canConjure(code, level - 1, 1, creature)).toBe(false);
    expect(canConjure(code, 9, 2, creature)).toBe(false);
    expect(canConjure(code, 9, 1, { ...creature, code: 'wolf' })).toBe(false);
    expect(canConjure(code, 9, 1, { ...creature, type: 'fiend' })).toBe(false);
  });
});
