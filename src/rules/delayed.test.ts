import { describe, expect, it } from 'vitest';
import { delayedDice, saveTrackStep } from './delayed.js';
import { spellMechanic, spellMechanicFor } from './spell-mechanics.js';

describe('отложенный урон', () => {
  it('«Кислотная стрела» ячейкой 3 — 3к4 в конце хода цели', () => {
    const spec = spellMechanic('acid-arrow')?.delayedDamage;
    if (!spec) throw new Error('нет записи');
    expect(delayedDice(spec, 2, 3)).toBe('3d4');
    expect(delayedDice(spec, 2, 2)).toBe('2d4');
  });

  it('бусина круга 7 после двух концов хода заклинателя — 14к6', () => {
    const spec = spellMechanic('delayed-blast-fireball')?.delayedDamage;
    if (!spec) throw new Error('нет записи');
    expect(delayedDice(spec, 7, 7, 2)).toBe('14d6');
    expect(delayedDice(spec, 7, 8, 0)).toBe('13d6');
  });

  it('удержанная «Ледяная сфера» ячейкой 7 — 11к6, брошенная сразу отложенного не несёт', () => {
    const hold = spellMechanicFor('freezing-sphere', 'hold')?.delayedDamage;
    if (!hold) throw new Error('нет записи');
    expect(delayedDice(hold, 6, 7)).toBe('11d6');
    expect(spellMechanicFor('freezing-sphere', 'throw')?.delayedDamage).toBeUndefined();
  });
});

describe('счёт спасбросков', () => {
  const stone = spellMechanic('flesh-to-stone')?.saveTrack;
  const disease = spellMechanic('contagion')?.saveTrack;

  it('«Превращение плоти в камень»: У, П, П, П — окаменел на третьем провале', () => {
    if (!stone) throw new Error('нет записи');
    let state = { successes: 0, failures: 0 };
    const outcomes = [true, false, false, false].map((success) => {
      const step = saveTrackStep(stone, state, success);
      state = step.state;
      return step.outcome;
    });
    expect(outcomes).toEqual(['CONTINUE', 'CONTINUE', 'CONTINUE', 'APPLY']);
  });

  it('«Зараза»: У, П, У, У — третий успех снимает; три провала счёт замораживают', () => {
    if (!disease) throw new Error('нет записи');
    let state = { successes: 0, failures: 0 };
    let last = '';
    for (const success of [true, false, true, true]) {
      const step = saveTrackStep(disease, state, success);
      state = step.state;
      last = step.outcome;
    }
    expect(last).toBe('END');
    expect(saveTrackStep(disease, { successes: 2, failures: 2 }, false).outcome).toBe('LOCK');
  });
});
