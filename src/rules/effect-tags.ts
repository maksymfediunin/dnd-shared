import type { ConditionCode } from '../enums/conditions.js';
import {
  type EffectTag,
  type SpellEffectRow,
  type SpellRemoves,
  spellMechanicFor,
} from './spell-mechanics.js';

/**
 * Метки эффектов и снятие по ним (план волны 8, р. 18): «Малое
 * восстановление» снимает одно состояние или одну болезнь, «Высшее» —
 * одно из своего списка, «Снятие проклятия» — все проклятия. Чистые
 * правила: сервер снимает, фронт строит выбор теми же ключами.
 */

/** Метки эффекта — из записи заклинания (и варианта), а не из данных строки. */
export function effectTagsOf(effect: SpellEffectRow): EffectTag[] {
  if (!effect.spellCode) return [];
  const variant = (effect.data as { variant?: unknown } | null)?.variant;
  return (
    spellMechanicFor(effect.spellCode, typeof variant === 'string' ? variant : null)?.effectTags ??
    []
  );
}

/** Ключи выбора снятия: состояние, `tag:<метка>`, прочее («maxHpReduction»). */
export function removalChoices(removes: SpellRemoves): string[] {
  return [
    ...(removes.conditions ?? []),
    ...(removes.tags ?? []).map((tag) => `tag:${tag}`),
    ...(removes.options ?? []),
  ];
}

/** Цель снятия глазами правила: её состояния и эффекты с id. */
export interface RemovalTarget {
  conditions: readonly { code: string; level?: number | null }[];
  effects: readonly (SpellEffectRow & { id: string })[];
}

export interface Removal {
  /** Состояния — целиком; истощение — на степень вниз (`toLevel`). */
  conditions: { code: ConditionCode; toLevel?: number }[];
  /** Эффекты, снятые по метке или как снижение максимума хитов. */
  effectIds: string[];
}

/** Эффект снижает максимум хитов носителя («Вред»): число в `data`. */
function reducesMaxHp(effect: SpellEffectRow): boolean {
  const value = (effect.data as { maxHpReduction?: unknown } | null)?.maxHpReduction;
  return typeof value === 'number' && value > 0;
}

/**
 * Что снимет заклинание с этой цели. С выбором — одно: названное (`choice`)
 * или первое, что на цели есть, по порядку записи; без выбора (`choose`
 * нет) — все эффекты с метками. Пусто — снимать нечего; названное, которого
 * на цели нет или которого заклинание не снимает, — `null` (отказ до ячейки).
 */
export function removalFor(
  removes: SpellRemoves,
  target: RemovalTarget,
  choice?: string,
): Removal | null {
  const tagged = (tag: EffectTag) =>
    target.effects.filter((effect) => effectTagsOf(effect).includes(tag));
  if (removes.choose !== 1) {
    const ids = (removes.tags ?? []).flatMap((tag) => tagged(tag).map((effect) => effect.id));
    return { conditions: [], effectIds: [...new Set(ids)] };
  }
  const choices = removalChoices(removes);
  if (choice !== undefined && !choices.includes(choice)) return null;
  const present = (key: string): Removal | null => {
    if (key.startsWith('tag:')) {
      const effect = tagged(key.slice(4) as EffectTag)[0];
      return effect ? { conditions: [], effectIds: [effect.id] } : null;
    }
    if (key === 'maxHpReduction') {
      const effect = target.effects.find(reducesMaxHp);
      return effect ? { conditions: [], effectIds: [effect.id] } : null;
    }
    const on = target.conditions.find((c) => c.code === key);
    if (!on) return null;
    const level = on.level ?? 1;
    const code = key as ConditionCode;
    return {
      conditions: [code === 'exhaustion' && level > 1 ? { code, toLevel: level - 1 } : { code }],
      effectIds: [],
    };
  };
  if (choice !== undefined) return present(choice);
  for (const key of choices) {
    const found = present(key);
    if (found) return found;
  }
  return { conditions: [], effectIds: [] };
}
