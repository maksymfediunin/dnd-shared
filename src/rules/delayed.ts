import type { DelayedDamage, SaveTrack } from './spell-mechanics.js';

/**
 * Отложенное и счёт спасбросков (план волны 8, §4): чистые правила, по
 * которым сервер считает кости «Кислотной стрелы» и бусины и ведёт счёт
 * «Превращения плоти в камень» и «Заразы».
 */

/**
 * Кости одной грани, сложенные: «2d4» и «1d4» дважды — «4d4». Разные
 * грани не складываются — запись остаётся прежней (такой записи в
 * реестре нет, а молча выдумать кость хуже).
 */
export function addDice(base: string, extra: string | undefined, times: number): string {
  const a = /^(\d+)d(\d+)$/i.exec(base.trim());
  const b = extra ? /^(\d+)d(\d+)$/i.exec(extra.trim()) : null;
  if (!a || !b || a[2] !== b[2] || times <= 0) return base;
  return `${Number(a[1]) + Number(b[1]) * times}d${a[2]}`;
}

/**
 * Кости отложенного урона: за каждый круг ячейки выше круга заклинания и
 * за каждый конец хода заклинателя без взрыва (бусина).
 */
export function delayedDice(
  spec: DelayedDamage,
  spellLevel: number,
  slotLevel: number | null,
  grown = 0,
): string {
  const above = Math.max(0, (slotLevel ?? spellLevel) - spellLevel);
  return addDice(addDice(spec.dice, spec.perSlot, above), spec.growsAtCasterTurnEnd, grown);
}

export interface SaveTrackState {
  successes: number;
  failures: number;
}

/**
 * Шаг счёта: `END` — успехов набралось, заклинание кончается; `APPLY` —
 * провалов набралось, ложатся состояния («окаменел»); `LOCK` — провалов
 * набралось, счёт замирает («Зараза» держится до конца срока).
 */
export function saveTrackStep(
  track: SaveTrack,
  state: SaveTrackState,
  success: boolean,
): { state: SaveTrackState; outcome: 'CONTINUE' | 'END' | 'APPLY' | 'LOCK' } {
  const next = {
    successes: state.successes + (success ? 1 : 0),
    failures: state.failures + (success ? 0 : 1),
  };
  if (next.successes >= track.successes) return { state: next, outcome: 'END' };
  if (next.failures >= track.failures) {
    return { state: next, outcome: track.onFailures === 'LOCK' ? 'LOCK' : 'APPLY' };
  }
  return { state: next, outcome: 'CONTINUE' };
}
