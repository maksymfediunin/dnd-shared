import { describe, expect, it } from 'vitest';
import { abilityModifier } from './abilities.js';
import {
  armorClass,
  favoredEnemyLanguages,
  initiative,
  initiativeParts,
  maxHitPoints,
  passivePerception,
  savingThrow,
  savingThrowParts,
  skillBonus,
  skillParts,
  sumParts,
} from './character.js';
import { proficiencyBonus } from './progression.js';

/** Профили из справочника: кольчуга, кожаная броня, кольчужная рубаха. */
const CHAIN_MAIL = { baseAc: 16, dexBonusCap: 0 };
const LEATHER = { baseAc: 11, dexBonusCap: null };
const CHAIN_SHIRT = { baseAc: 13, dexBonusCap: 2 };

describe('класс доспеха', () => {
  it('без брони — десять плюс Ловкость', () => {
    expect(armorClass({ dexterityModifier: 3 })).toBe(13);
    expect(armorClass({ dexterityModifier: -1 })).toBe(9);
  });

  it('щит добавляет два', () => {
    expect(armorClass({ dexterityModifier: 3, hasShield: true })).toBe(15);
    expect(armorClass({ armor: CHAIN_MAIL, dexterityModifier: 3, hasShield: true })).toBe(18);
  });

  it('тяжёлая броня не пускает Ловкость', () => {
    expect(armorClass({ armor: CHAIN_MAIL, dexterityModifier: 3 })).toBe(16);
    expect(armorClass({ armor: CHAIN_MAIL, dexterityModifier: -1 })).toBe(16);
  });

  it('лёгкая броня берёт Ловкость целиком', () => {
    expect(armorClass({ armor: LEATHER, dexterityModifier: 4 })).toBe(15);
  });

  it('средняя броня ограничивает Ловкость двойкой', () => {
    expect(armorClass({ armor: CHAIN_SHIRT, dexterityModifier: 4 })).toBe(15);
    expect(armorClass({ armor: CHAIN_SHIRT, dexterityModifier: 1 })).toBe(14);
  });

  it('отрицательная Ловкость вычитается и в броне с ограничением', () => {
    expect(armorClass({ armor: CHAIN_SHIRT, dexterityModifier: -1 })).toBe(12);
  });
});

describe('максимум хитов', () => {
  it('первый уровень — полная кость плюс Телосложение', () => {
    expect(maxHitPoints({ hitDie: 8, level: 1, constitutionModifier: 2 })).toBe(10);
  });

  it('дальше — среднее кости плюс Телосложение за уровень', () => {
    expect(maxHitPoints({ hitDie: 8, level: 5, constitutionModifier: 2 })).toBe(38);
    expect(maxHitPoints({ hitDie: 12, level: 5, constitutionModifier: 3 })).toBe(55);
    expect(maxHitPoints({ hitDie: 6, level: 1, constitutionModifier: 0 })).toBe(6);
  });

  it('уровень даёт не меньше одного хита при плохом Телосложении', () => {
    expect(maxHitPoints({ hitDie: 6, level: 2, constitutionModifier: -4 })).toBe(3);
  });
});

describe('спасброски и навыки', () => {
  it('владение спасброском добавляет бонус мастерства', () => {
    expect(savingThrow({ abilityModifier: 2, proficiencyBonus: 2, isProficient: false })).toBe(2);
    expect(savingThrow({ abilityModifier: 2, proficiencyBonus: 2, isProficient: true })).toBe(4);
  });

  it('навык без владения — только модификатор', () => {
    expect(skillBonus({ abilityModifier: 3, proficiencyBonus: 3, proficiency: null })).toBe(3);
  });

  it('владение навыком добавляет мастерство, экспертиза — удвоенное', () => {
    expect(skillBonus({ abilityModifier: 3, proficiencyBonus: 3, proficiency: 'PROFICIENT' })).toBe(
      6,
    );
    expect(skillBonus({ abilityModifier: 3, proficiencyBonus: 3, proficiency: 'EXPERTISE' })).toBe(
      9,
    );
  });
});

describe('пассивная Внимательность и инициатива', () => {
  it('пассивная Внимательность — десять плюс бонус навыка', () => {
    expect(passivePerception(4)).toBe(14);
    expect(passivePerception(-1)).toBe(9);
  });

  it('инициатива — модификатор Ловкости', () => {
    expect(initiative(3)).toBe(3);
    expect(initiative(-2)).toBe(-2);
  });
});

// Число листа — сумма частей, и расклад, который видит стол, не может с
// ним разойтись ни при каком сочетании владения.
describe('части модификатора', () => {
  it('навык: сумма частей — бонус навыка при любом владении', () => {
    for (const proficiency of [null, 'PROFICIENT', 'EXPERTISE'] as const) {
      for (const halfProficiency of [false, true]) {
        const input = { abilityModifier: 3, proficiencyBonus: 3, proficiency, halfProficiency };
        expect(sumParts(skillParts('wisdom', input))).toBe(skillBonus(input));
      }
    }
  });

  it('компетентность — отдельной частью рядом с мастерством', () => {
    expect(
      skillParts('dexterity', {
        abilityModifier: 2,
        proficiencyBonus: 2,
        proficiency: 'EXPERTISE',
      }),
    ).toEqual([
      { source: 'dexterity', value: 2 },
      { source: 'proficiency', value: 2 },
      { source: 'expertise', value: 2 },
    ]);
  });

  it('спасбросок: характеристика и мастерство только при владении', () => {
    expect(
      savingThrowParts('wisdom', { abilityModifier: 1, proficiencyBonus: 2, isProficient: true }),
    ).toEqual([
      { source: 'wisdom', value: 1 },
      { source: 'proficiency', value: 2 },
    ]);
    expect(
      savingThrowParts('wisdom', { abilityModifier: 1, proficiencyBonus: 2, isProficient: false }),
    ).toEqual([{ source: 'wisdom', value: 1 }]);
  });

  it('инициатива: Ловкость и мастер на все руки', () => {
    expect(initiativeParts(2, 1)).toEqual([
      { source: 'dexterity', value: 2 },
      { source: 'jackOfAllTrades', value: 1 },
    ]);
    expect(sumParts(initiativeParts(-1))).toBe(initiative(-1));
  });
});

describe('язык избранного врага', () => {
  // Ожидания — по колонке «типичные носители» таблицы языков SRD.
  it('у типа с языком — его языки', () => {
    expect(favoredEnemyLanguages('dragons')).toEqual(['draconic']);
    expect(favoredEnemyLanguages('fiends')).toEqual(['abyssal', 'infernal']);
    expect(favoredEnemyLanguages('aberrations')).toEqual(['deep-speech']);
    expect(favoredEnemyLanguages('humanoids')).toContain('common');
  });

  it('у безъязыких типов и незнакомого кода — пусто', () => {
    for (const type of ['beasts', 'constructs', 'monstrosities', 'oozes', 'plants', 'undead']) {
      expect(favoredEnemyLanguages(type)).toEqual([]);
    }
    expect(favoredEnemyLanguages('nonsense')).toEqual([]);
  });
});

describe('бонусы навыков на уровнях 1–10', () => {
  // Независимые таблицы исключают общую ошибку в обеих частях сравнения.
  const modifiers = [-5, -4, -4, -3, -3, -2, -2, -1, -1, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5];
  const bonuses = [2, 2, 2, 2, 3, 3, 3, 3, 4, 4];
  for (const [index, bonus] of bonuses.entries()) {
    const level = index + 1;
    it(`уровень ${level} — владение, компетентность и половина мастерства`, () => {
      for (const [i, modifier] of modifiers.entries()) {
        for (const proficiency of [null, 'PROFICIENT', 'EXPERTISE'] as const) {
          for (const halfProficiency of [false, true]) {
            const score = i + 1;
            const input = {
              abilityModifier: abilityModifier(score),
              proficiencyBonus: proficiencyBonus(level),
              proficiency,
              halfProficiency,
            };
            const extra =
              proficiency === 'EXPERTISE'
                ? 2 * bonus
                : proficiency === 'PROFICIENT'
                  ? bonus
                  : halfProficiency
                    ? Math.floor(bonus / 2)
                    : 0;
            const actual = skillBonus(input);
            const context = JSON.stringify({ score, proficiency, halfProficiency });
            expect(actual, context).toBe(modifier + extra);
            expect(passivePerception(actual), context).toBe(10 + modifier + extra);
          }
        }
      }
    });
  }
});
