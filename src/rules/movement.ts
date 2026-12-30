import type { ParticipantSide } from '../enums/combat.js';
import { SIZE_CATEGORIES } from '../enums/size.js';
import { isEnemy, type Placed } from './combat.js';
import { cellKey, cellsOf, footprint, type Grid } from './grid.js';
import { type ObstaclePlacement, obstacleBlockedCells } from './obstacles.js';
import type { ZoneProps } from './spell-mechanics.js';
import { effectiveTerrain, MAP_TERRAIN_RULES, type MapTerrain } from './terrain.js';

/**
 * Проходимость клеток для одного шагающего (план волны 5, §4.4): три слоя
 * — местность, препятствия, зоны — и существа на пути. Одна функция на
 * сервер (цена шага) и подсветку на фронте: правила прохода сквозь
 * существ, полёта и поступи по земле иначе разошлись бы молча.
 */

/** Сквозь местность, которую летящий пролетает: пропасть, глубокая вода, лава. */
const FLYOVER = new Set(['CHASM', 'DEEP_WATER', 'LAVA']);

export interface MovementGridInput {
  grid: Grid;
  cellSizeFeet: number;
  terrain?: MapTerrain | null;
  obstacles: readonly (ObstaclePlacement & { blocksMovement: boolean })[];
  zones: readonly {
    cells: readonly string[];
    props: Pick<ZoneProps, 'difficult' | 'ground' | 'wall' | 'barrier' | 'terrainOverride'>;
    /** Держатель зоны: свой барьер его пускает. */
    holderId?: string;
    /** Бывшие внутри при сотворении («Крошечная хижина»). */
    insiders?: readonly string[];
    fissures?: readonly string[];
  }[];
  mover: Placed & {
    id: string;
    side?: ParticipantSide | null;
    monsterId?: string | null;
    /** Тип существа для барьеров по типу (волна 5б); нет — гуманоид. */
    creatureType?: string;
    /** На высоте и с полётом: пропасть и вода не держат, наземные зоны и трудность не действуют. */
    flying?: boolean;
    rules?: {
      /** Поступь по земле: немагическая трудность бесплатна. */
      ignoreNonmagicalDifficult?: boolean;
      /** Проворство полуросликов: сквозь любое существо крупнее себя. */
      moveThroughLarger?: boolean;
      /** Движение без доспехов 9: по глубокой воде, но не останавливаясь на ней. */
      liquidWalk?: boolean;
      freedom?: boolean;
      swim?: boolean;
      waterWalk?: boolean;
      jump?: boolean;
      gaseous?: boolean;
    };
  };
  others: readonly (Placed & {
    id: string;
    side?: ParticipantSide | null;
    monsterId?: string | null;
    isDead: boolean;
  })[];
}

export interface MovementGrid {
  /** Непроходимое. */
  walls: Set<string>;
  /** Трудное: шаг стоит две клетки. */
  difficult: Set<string>;
  /** Цена клетки зоны («Рост растений» — 4). */
  multipliers: Map<string, number>;
  /** Проходимое, но не для остановки: чужие существа, вода под монахом. */
  tokens: Set<string>;
}

const sizeRank = (p: Placed) => SIZE_CATEGORIES.indexOf(p.size);

/**
 * Пускает ли барьер шагающего (этап N): держатель — всегда; по типу —
 * «только этих» или «всех, кроме этих»; бывших внутри при сотворении —
 * если барьер их пускает. Тип — нижним регистром, рой — тип его существ.
 */
export function passesBarrier(
  barrier: NonNullable<ZoneProps['barrier']>,
  zone: { holderId?: string; insiders?: readonly string[] },
  mover: { id: string; creatureType?: string },
): boolean {
  if (mover.id === zone.holderId && !barrier.holderBound) return true;
  const type = (mover.creatureType ?? 'humanoid').toLowerCase();
  if (barrier.only && !barrier.only.includes(type)) return true;
  if (barrier.except?.includes(type)) return true;
  return barrier.insidersPass === true && (zone.insiders ?? []).includes(mover.id);
}

export function movementGrid(input: MovementGridInput): MovementGrid {
  const { mover } = input;
  const rules = mover.rules ?? {};
  const walls = obstacleBlockedCells(input.obstacles.filter((o) => o.blocksMovement));
  const difficult = new Set<string>();
  const multipliers = new Map<string, number>();
  const tokens = new Set<string>();

  for (const [key, kind] of Object.entries(effectiveTerrain(input.terrain, input.zones))) {
    const rule = MAP_TERRAIN_RULES[kind];
    if (rules.waterWalk && ['SHALLOW_WATER', 'DEEP_WATER', 'LAVA', 'MUD'].includes(kind)) continue;
    if ((rules.swim || rules.freedom) && ['SHALLOW_WATER', 'DEEP_WATER'].includes(kind)) continue;
    if (!mover.flying && rules.jump && kind === 'CHASM') {
      tokens.add(key);
      continue;
    }
    if (rule.blocksMovement) {
      if (mover.flying && FLYOVER.has(kind)) continue;
      if (rules.liquidWalk && kind === 'DEEP_WATER') {
        tokens.add(key);
        continue;
      }
      walls.add(key);
    } else if (rule.difficult && !mover.flying && !rules.ignoreNonmagicalDifficult) {
      difficult.add(key);
    }
  }

  for (const zone of input.zones) {
    if (!zone.props.difficult || (zone.props.ground && mover.flying)) continue;
    for (const key of zone.cells) {
      multipliers.set(key, Math.max(multipliers.get(key) ?? 1, zone.props.difficult));
    }
  }

  // Стены и барьеры волны 5б (§11 плана w5, этапы M–N).
  const moverCells = cellsOf(mover, footprint(mover.size)).map(cellKey);
  for (const zone of input.zones) {
    const wall = zone.props.wall;
    if (wall) {
      const blocksFlyer =
        wall.blocksFlyingUpTo !== undefined &&
        mover.flying === true &&
        sizeRank(mover) <= SIZE_CATEGORIES.indexOf(wall.blocksFlyingUpTo);
      if (wall.blocksMove || blocksFlyer) for (const key of zone.cells) walls.add(key);
    }
    const barrier = zone.props.barrier;
    if (barrier && !passesBarrier(barrier, zone, mover)) {
      const cells = new Set(zone.cells);
      const inside = moverCells.some((key) => cells.has(key));
      if (!inside && barrier.crossing !== 'OUT') for (const key of cells) walls.add(key);
      if (inside && barrier.crossing !== 'IN') {
        for (const key of cells) {
          const [x = 0, y = 0] = key.split(':').map(Number);
          for (let dy = -1; dy <= 1; dy += 1) {
            for (let dx = -1; dx <= 1; dx += 1) {
              const next = cellKey({ x: x + dx, y: y + dy });
              if (!cells.has(next)) walls.add(next);
            }
          }
        }
      }
    }
  }

  // PHB «Moving Around Other Creatures»: сквозь враждебного — только при
  // разнице размеров от двух; пространство любого другого — трудная
  // местность; остановиться в чужом нельзя (решение 23).
  for (const other of input.others) {
    if (other.isDead || other.id === mover.id) continue;
    const gap = sizeRank(other) - sizeRank(mover);
    const passable =
      rules.gaseous ||
      !isEnemy(mover, other) ||
      Math.abs(gap) >= 2 ||
      (rules.moveThroughLarger === true && gap >= 1);
    for (const cell of cellsOf(other, footprint(other.size))) {
      const key = cellKey(cell);
      if (passable) {
        if (!rules.gaseous) difficult.add(key);
        tokens.add(key);
      } else {
        walls.add(key);
      }
    }
  }

  if (rules.freedom) {
    difficult.clear();
    multipliers.clear();
  }
  return { walls, difficult, multipliers, tokens };
}

/** Одинаковые права прохода для подсветки карты и расчёта маршрута. */
export function spellMovementRules(
  effects: readonly {
    code: string;
    spellCode?: string | null;
    sourceSpellCode?: string | null;
    data?: unknown;
  }[],
) {
  const active = (spell: string) =>
    effects.find((e) => e.code === 'SPELL' && (e.spellCode ?? e.sourceSpellCode) === spell);
  const form = active('alter-self');
  return {
    freedom: !!active('freedom-of-movement'),
    swim:
      !!form && ((form.data as { variant?: string } | null)?.variant ?? 'aquatic') === 'aquatic',
    waterWalk: !!active('water-walk'),
    jump: !!active('jump'),
    gaseous: !!active('gaseous-form'),
  };
}
