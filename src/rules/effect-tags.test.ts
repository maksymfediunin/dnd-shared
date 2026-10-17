import { describe, expect, it } from 'vitest';
import { effectTagsOf, removalChoices, removalFor } from './effect-tags.js';
import { spellMechanic } from './spell-mechanics.js';

const effect = (id: string, spellCode: string, data: unknown = null) => ({
  id,
  code: 'SPELL',
  spellCode,
  data,
});

describe('метки эффектов', () => {
  it('метка — из записи заклинания: «Зараза» и «Вред» — болезнь', () => {
    expect(effectTagsOf(effect('a', 'contagion', { variant: 'seizure' }))).toEqual(['disease']);
    expect(effectTagsOf(effect('b', 'harm', { maxHpReduction: 40 }))).toEqual(['disease']);
    expect(effectTagsOf(effect('c', 'bless'))).toEqual([]);
  });

  it('«Высшее восстановление»: выбран максимум хитов — снят «Вред», очарование не тронуто', () => {
    const removes = spellMechanic('greater-restoration')?.removes;
    if (!removes) throw new Error('нет записи');
    const target = {
      conditions: [{ code: 'charmed' }],
      effects: [effect('charm', 'charm-person'), effect('harm', 'harm', { maxHpReduction: 40 })],
    };
    expect(removalFor(removes, target, 'maxHpReduction')).toEqual({
      conditions: [],
      effectIds: ['harm'],
    });
    // Без выбора — первое по списку записи: очарование.
    expect(removalFor(removes, target)).toEqual({
      conditions: [{ code: 'charmed' }],
      effectIds: [],
    });
  });

  it('«Снятие проклятия» снимает все проклятия разом', () => {
    const removes = spellMechanic('remove-curse')?.removes;
    if (!removes) throw new Error('нет записи');
    // Метка `curse` у «Наложения проклятия» — волна 8в; здесь — на «Слабоумии» нет.
    expect(removalFor(removes, { conditions: [], effects: [effect('x', 'feeblemind')] })).toEqual({
      conditions: [],
      effectIds: [],
    });
  });

  it('«Малое восстановление»: болезнь — на выбор; чего нет на цели — отказ', () => {
    const removes = spellMechanic('lesser-restoration')?.removes;
    if (!removes) throw new Error('нет записи');
    expect(removalChoices(removes)).toEqual([
      'blinded',
      'deafened',
      'paralyzed',
      'poisoned',
      'tag:disease',
    ]);
    const target = { conditions: [{ code: 'poisoned' }], effects: [effect('d', 'contagion')] };
    expect(removalFor(removes, target, 'tag:disease')?.effectIds).toEqual(['d']);
    expect(removalFor(removes, target, 'paralyzed')).toBeNull();
    expect(removalFor(removes, target, 'tag:curse')).toBeNull();
  });

  it('истощение — на степень вниз', () => {
    const removes = spellMechanic('greater-restoration')?.removes;
    if (!removes) throw new Error('нет записи');
    expect(
      removalFor(
        removes,
        { conditions: [{ code: 'exhaustion', level: 3 }], effects: [] },
        'exhaustion',
      ),
    ).toEqual({ conditions: [{ code: 'exhaustion', toLevel: 2 }], effectIds: [] });
  });
});

describe('сторож меток (план w8, §8)', () => {
  it('снимаемые метки стоят хотя бы у одной записи; яд — у наездников монстров волны 7', async () => {
    const { SPELL_MECHANICS } = await import('./spell-mechanics.data.js');
    const records = Object.values(SPELL_MECHANICS);
    const removable = new Set(records.flatMap((record) => record.removes?.tags ?? []));
    const carried = new Set(records.flatMap((record) => record.effectTags ?? []));
    const orphan = [...removable].filter((tag) => !carried.has(tag) && tag !== 'poison');
    expect(orphan).toEqual([]);
  });
});
