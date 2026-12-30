import { expect, it } from 'vitest';
import { castInputSchema, encounterEventPayloadSchema } from './combat.js';

const targetId = '11111111-1111-4111-8111-111111111111';
const wish = { spellCode: 'wish', slotLevel: 9 };
it('особое желание с риском утраты требует явного выбора, несовместимого с копией', () => {
  const custom = { ...wish, targetId, wishCustom: true };
  expect(castInputSchema.parse(custom)).toMatchObject(custom);
  for (const invalid of [
    { ...wish, targetId },
    { ...custom, wishSpell: 'heal' },
    { ...custom, spellCode: 'heal' },
    { ...custom, variant: 'fire' },
  ])
    expect(castInputSchema.safeParse(invalid).success).toBe(false);
  const payload = {
    kind: 'CAST',
    ...wish,
    targetIds: [targetId],
    wishStress: { weakDays: 2, roll: 33, lost: true },
  };
  expect(encounterEventPayloadSchema.parse(payload)).toMatchObject(payload);
});
it('Желание принимает параметры именно скопированного заклинания', () => {
  for (const aim of [
    { wishSpell: 'dimension-door', destination: { x: 2, y: 3 }, passengerId: targetId },
    { wishSpell: 'dispel-magic', zoneId: targetId },
    { wishSpell: 'suggestion', targetId, instruction: 'Иди домой' },
  ]) {
    expect(castInputSchema.safeParse({ ...wish, ...aim }).success).toBe(true);
    expect(castInputSchema.safeParse({ ...wish, ...aim, wishSpell: 'fireball' }).success).toBe(
      false,
    );
  }
});
it('Желание не допускает рекурсии, подмены самого заклинания и повтора копии', () => {
  const cast = { ...wish, wishSpell: 'guidance', targetId };
  for (const invalid of [
    { wishSpell: 'wish' },
    { wishSpell: '../fireball' },
    { spellCode: 'bless' },
    { followUp: true },
    { ritual: true },
    { preCombat: true },
  ])
    expect(castInputSchema.safeParse({ ...cast, ...invalid }).success).toBe(false);
});
it('событие CAST сохраняет имя копии и потраченный круг', () => {
  const payload = {
    kind: 'CAST',
    ...wish,
    wishSpell: 'protection-from-energy',
    targetIds: [targetId],
  };
  expect(encounterEventPayloadSchema.parse(payload)).toMatchObject(payload);
});
