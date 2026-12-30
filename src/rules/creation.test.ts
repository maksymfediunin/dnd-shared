import { expect, it } from 'vitest';
import {
  ANIMATED_OBJECTS,
  canConjure,
  creationLimits,
  mentalCommandFeet,
  renewalLimit,
} from './conjuration.js';

it('предметы расходуют общий запас с учётом размера и круга', () => {
  expect(creationLimits('animate-objects', 4)).toEqual({});
  for (const slot of [5, 7, 9]) {
    for (const m of ANIMATED_OBJECTS) {
      const limit = Math.floor((10 + 2 * (slot - 5)) / m.cost);
      const creature = { code: m.code, type: 'construct', challengeRating: 0 };
      expect(canConjure('animate-objects', slot, limit, creature)).toBe(true);
      expect(canConjure('animate-objects', slot, limit + 1, creature)).toBe(false);
    }
  }
  expect(
    ANIMATED_OBJECTS.map((m) => [m.hitPoints, m.armorClass, m.attackBonus, m.damageDice]),
  ).toEqual([
    [20, 18, 8, '1d4+4'],
    [25, 16, 6, '1d8+2'],
    [40, 13, 5, '2d6+1'],
    [50, 10, 6, '2d10+2'],
    [80, 10, 8, '2d12+4'],
  ]);
});
it('разрешены именно указанные виды насекомых и нежити', () => {
  expect(creationLimits('giant-insect', 4)).toEqual({
    'giant-centipede': 10,
    'giant-spider': 3,
    'giant-wasp': 5,
    'giant-scorpion': 1,
  });
  expect(creationLimits('animate-dead', 9)).toEqual({ skeleton: 13, zombie: 13 });
  expect(creationLimits('create-undead', 6)).toEqual({ ghoul: 3 });
  expect(creationLimits('create-undead', 7)).toEqual({ ghoul: 4 });
  expect(creationLimits('create-undead', 8)).toEqual({ ghoul: 5, ghast: 2, wight: 2 });
  expect(creationLimits('create-undead', 9)).toEqual({ ghoul: 6, ghast: 3, wight: 3, mummy: 2 });
  expect(
    canConjure('giant-insect', 4, 1, { code: 'wolf', type: 'beast', challengeRating: 0.25 }),
  ).toBe(false);
  expect(
    canConjure('create-undead', 8, 1, { code: 'mummy', type: 'undead', challengeRating: 3 }),
  ).toBe(false);
  expect(
    canConjure('animate-dead', 3, 0, { code: 'zombie', type: 'undead', challengeRating: 0.25 }),
  ).toBe(false);
});
it('голос не требует бонусного действия, дальность мысленного приказа задана заклинанием', () => {
  expect(mentalCommandFeet('giant-insect')).toBeNull();
  expect(mentalCommandFeet('animate-objects')).toBe(500);
  expect(mentalCommandFeet('animate-dead')).toBe(60);
  expect(mentalCommandFeet('create-undead')).toBe(120);
});

it('продление следует отдельной таблице числа целей', () => {
  expect(renewalLimit('animate-dead', 3, 'skeleton')).toBe(4);
  expect(renewalLimit('animate-dead', 9, 'zombie')).toBe(16);
  expect(renewalLimit('create-undead', 8, 'wight')).toBe(2);
  expect(renewalLimit('create-undead', 8, 'mummy')).toBe(0);
  expect(renewalLimit('giant-insect', 5, 'giant-spider')).toBe(0);
});
