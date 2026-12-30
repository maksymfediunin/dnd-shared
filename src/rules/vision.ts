import { type Placed, reachDistance } from './combat.js';
import { type Cell, cellKey, cellsOf, footprint, type Grid } from './grid.js';
import {
  MAP_OBSTACLE_COVER,
  MAP_OBSTACLE_LIGHT,
  type ObstaclePlacement,
  obstacleCells,
} from './obstacles.js';
import type { ZoneProps } from './spell-mechanics.js';
import { effectiveTerrain, MAP_TERRAIN_RULES, type MapTerrain } from './terrain.js';

/**
 * Обзор, свет и укрытие на сетке (план волны 5, §4.1–4.2). Одно правило
 * на сервер и подпись броска на фронте: до волны 5 обзор считала
 * функция-приближение «стоит ли кто-то из двоих в тумане», и каждое
 * правило волн 3–4 («видит атакующего», «может слышать», засада)
 * опиралось на неё. Теперь те же вопросы задаются `sightOf`, а записи
 * реестра не меняются (разбор умений §1 п.2).
 *
 * Координаты отрезков — в клетках, непрерывные: клетка (x, y) занимает
 * квадрат [x, x+1) × [y, y+1), её угол — целые числа, центр — +½.
 */

export type LightLevel = 'BRIGHT' | 'DIM' | 'DARK';
export type Sight = 'CLEAR' | 'OBSCURED' | 'NONE';
export type Cover = 'NONE' | 'HALF' | 'THREE_QUARTERS' | 'TOTAL';

export interface Point {
  x: number;
  y: number;
}

/** Чувства смотрящего в футах; ноль — чувства нет. */
export interface Senses {
  darkvision: number;
  blindsight: number;
  truesight: number;
  devilsSight: number;
  seeInvisible: boolean;
}

export const NO_SENSES: Senses = Object.freeze({
  darkvision: 0,
  blindsight: 0,
  truesight: 0,
  devilsSight: 0,
  seeInvisible: false,
});

/** Источник света: клетки, от которых он светит, и радиусы в футах (тусклый — сверх яркого, как в SRD). */
export interface LightSource {
  cells: readonly Cell[];
  bright: number;
  dim: number;
}

export interface SceneVisionInput {
  grid: Grid;
  cellSizeFeet: number;
  lighting: LightLevel;
  terrain?: MapTerrain | null;
  obstacles: readonly (ObstaclePlacement & { blocksSight?: boolean })[];
  zones: readonly {
    cells: readonly string[];
    destroyedLayers?: number;
    props: Pick<
      ZoneProps,
      'obscure' | 'magicalDarkness' | 'wall' | 'barrier' | 'illusion' | 'terrainOverride'
    >;
    /** Разглядевшие иллюзию (Р7). */
    discernedBy?: readonly string[];
    /** Бывшие внутри при сотворении — для них купол прозрачен. */
    insiders?: readonly string[];
    fissures?: readonly string[];
  }[];
  lights: readonly LightSource[];
}

/**
 * Клетки, непрозрачные не для всех (волна 5б): иллюзия — для тех, кто её
 * не разглядел (истинное зрение видит насквозь), купол «Крошечной хижины» —
 * для тех, кто снаружи.
 */
export interface VisionMask {
  cells: ReadonlySet<string>;
  /** Для кого прозрачны. */
  except: ReadonlySet<string>;
  /** Иллюзия: истинное зрение в своём радиусе её не видит. */
  illusion: boolean;
}

export interface SceneVision {
  grid: Grid;
  cellSizeFeet: number;
  /** Гасит обзор и свет: стена, высокое препятствие. */
  opaque: ReadonlySet<string>;
  /** Полное укрытие без заслона обзору: «Силовая стена», лёд. */
  solid: ReadonlySet<string>;
  /** Укрытие ¾ сквозь клетку без заслона обзору: «Клинковый барьер». */
  partial: ReadonlySet<string>;
  /**
   * Режет области заклинаний: стены карты, высокие препятствия, твёрдые
   * стены зон и призма (её индиго не пропускает заклинаний). «Огненная
   * стена» и «Стена из шипов» непрозрачны, но не твёрдые — области сквозь
   * них проходят (ревью 5б, решение по спорному).
   */
  blocksAreas: ReadonlySet<string>;
  /** Непрозрачное не для всех: иллюзии, купол хижины. */
  masks: readonly VisionMask[];
  /** Низкое препятствие: укрытие не больше трёх четвертей. */
  low: ReadonlySet<string>;
  /** Сильное заслонение: туман, облака. */
  heavy: ReadonlySet<string>;
  /** Лёгкое заслонение: паутина, рой насекомых. */
  lightObscured: ReadonlySet<string>;
  /** Магическая тьма: всегда темно, пробивают дьявольское и истинное зрение. */
  magicalDarkness: ReadonlySet<string>;
  /** Освещённость клетки; нет ключа — ярко. */
  light: ReadonlyMap<string, 'DIM' | 'DARK'>;
}

/** То же в массивах — для снимка сцены (JSON не знает множеств). */
export interface SerializedVision {
  grid: Grid;
  cellSizeFeet: number;
  opaque: string[];
  solid: string[];
  /** Нет у снимка до волны 5б. */
  partial?: string[];
  /** Нет у снимка до ревью 5б — тогда непрозрачное и сплошное. */
  blocksAreas?: string[];
  masks?: { cells: string[]; except: string[]; illusion: boolean }[];
  low: string[];
  heavy: string[];
  lightObscured: string[];
  magicalDarkness: string[];
  light: [string, 'DIM' | 'DARK'][];
}

const RANK: Record<LightLevel, number> = { DARK: 0, DIM: 1, BRIGHT: 2 };
const BY_RANK: LightLevel[] = ['DARK', 'DIM', 'BRIGHT'];

const center = (cell: Cell): Point => ({ x: cell.x + 0.5, y: cell.y + 0.5 });
const near = (value: number): boolean => Math.abs(value - Math.round(value)) < 1e-9;

/** Расстояние Чебышёва между клетками — как всё прочее на сетке D&D. */
const cellGap = (a: Cell, b: Cell): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/**
 * Чист ли отрезок от препятствий (решение 9). Выборка точек с шагом ⅛
 * клетки: точка внутри клетки проверяется по ней, точка на грани — по
 * обеим клеткам (отрезок вдоль стены из двух клеток не проходит между
 * ними, а вдоль одинокой — касается и не перекрыт), точка в углу сетки
 * пропускается — диагональ мимо двух угловых стен проходит.
 *
 * ponytail: осколок угла уже ⅛ клетки выборка не заметит; если всплывёт —
 * точный обход клеток (Amanatides–Woo).
 */
export function segmentClear(a: Point, b: Point, blocked: ReadonlySet<string>): boolean {
  if (blocked.size === 0) return true;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * 8));
  for (let i = 1; i < steps; i += 1) {
    const px = a.x + (dx * i) / steps;
    const py = a.y + (dy * i) / steps;
    const onX = near(px);
    const onY = near(py);
    if (onX && onY) continue;
    if (onX) {
      const x = Math.round(px);
      const y = Math.floor(py);
      if (blocked.has(`${x - 1}:${y}`) && blocked.has(`${x}:${y}`)) return false;
      continue;
    }
    if (onY) {
      const x = Math.floor(px);
      const y = Math.round(py);
      if (blocked.has(`${x}:${y - 1}`) && blocked.has(`${x}:${y}`)) return false;
      continue;
    }
    if (blocked.has(`${Math.floor(px)}:${Math.floor(py)}`)) return false;
  }
  return true;
}

/** Клетки, через которые идёт отрезок, — для заслонения на линии. */
function cellsOnSegment(a: Point, b: Point): Set<string> {
  const out = new Set<string>();
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * 8));
  for (let i = 0; i <= steps; i += 1) {
    const px = a.x + (dx * i) / steps;
    const py = a.y + (dy * i) / steps;
    if (near(px) || near(py)) continue;
    out.add(`${Math.floor(px)}:${Math.floor(py)}`);
  }
  return out;
}

const cellOfKey = (key: string): Cell => {
  const [x, y] = key.split(':').map(Number);
  return { x: x ?? 0, y: y ?? 0 };
};

/**
 * Свойства клеток сцены по трём слоям (решение 4): местность, препятствия
 * по виду (решение 11) и зоны заклинаний. Свет — от источников прямой
 * линией, непрозрачное его гасит; магическая тьма темна всегда.
 */
export function sceneVision(input: SceneVisionInput): SceneVision {
  const opaque = new Set<string>();
  const solid = new Set<string>();
  const partial = new Set<string>();
  const blocksAreas = new Set<string>();
  const masks: VisionMask[] = [];
  const low = new Set<string>();
  const heavy = new Set<string>();
  const lightObscured = new Set<string>();
  const magicalDarkness = new Set<string>();

  for (const [key, kind] of Object.entries(effectiveTerrain(input.terrain, input.zones))) {
    if (MAP_TERRAIN_RULES[kind].blocksSight) {
      opaque.add(key);
      blocksAreas.add(key);
    }
  }
  for (const o of input.obstacles) {
    const cover = o.blocksSight ? 'HIGH' : MAP_OBSTACLE_COVER[o.kind];
    if (cover === 'NONE') continue;
    for (const cell of obstacleCells(o.kind, { x: o.x, y: o.y }, o.scale)) {
      (cover === 'HIGH' ? opaque : low).add(cellKey(cell));
      if (cover === 'HIGH') blocksAreas.add(cellKey(cell));
    }
  }
  for (const zone of input.zones) {
    for (const key of zone.cells) {
      // Тьма — свой слой: туман дьявольское зрение не пробивает, а тьму — да.
      if (zone.props.magicalDarkness) magicalDarkness.add(key);
      else if (zone.props.obscure === 'HEAVY') heavy.add(key);
      else if (zone.props.obscure === 'LIGHT') lightObscured.add(key);
    }
    const wall = zone.props.wall;
    if (wall) {
      // Once red is gone the wall is still opaque, but ceases to be solid
      // cover for ordinary projectiles. Orange and indigo are checked per action.
      const masked = wall.prismatic && (zone.destroyedLayers ?? 0) >= 1;
      if (masked) masks.push({ cells: new Set(zone.cells), except: new Set(), illusion: false });
      for (const key of zone.cells) {
        if (wall.opaque && !masked) opaque.add(key);
        else if (wall.solid) solid.add(key);
        else if (wall.cover) partial.add(key);
        if (wall.solid || wall.blocksMove || (wall.prismatic && (zone.destroyedLayers ?? 0) < 6))
          blocksAreas.add(key);
      }
    }
    if (zone.props.illusion) {
      masks.push({
        cells: new Set(zone.cells),
        except: new Set(zone.discernedBy ?? []),
        illusion: true,
      });
    }
    if (zone.props.barrier?.opaqueFromOutside) {
      masks.push({
        cells: new Set(zone.cells),
        except: new Set(zone.insiders ?? []),
        illusion: false,
      });
    }
  }

  const light = new Map<string, 'DIM' | 'DARK'>();
  const base = RANK[input.lighting];
  const levels = new Map<string, number>();
  const raise = (key: string, rank: number) => {
    if (rank > (levels.get(key) ?? base)) levels.set(key, rank);
  };
  if (base < RANK.BRIGHT) {
    for (const source of input.lights) {
      const reach = Math.floor((source.bright + source.dim) / input.cellSizeFeet);
      const brightCells = Math.floor(source.bright / input.cellSizeFeet);
      for (const from of source.cells) {
        for (let y = from.y - reach; y <= from.y + reach; y += 1) {
          for (let x = from.x - reach; x <= from.x + reach; x += 1) {
            if (x < 0 || y < 0 || x >= input.grid.width || y >= input.grid.height) continue;
            const cell = { x, y };
            const gap = cellGap(from, cell);
            if (gap > 0 && !segmentClear(center(from), center(cell), opaque)) continue;
            raise(cellKey(cell), gap <= brightCells && source.bright > 0 ? RANK.BRIGHT : RANK.DIM);
          }
        }
      }
    }
    for (let y = 0; y < input.grid.height; y += 1) {
      for (let x = 0; x < input.grid.width; x += 1) {
        const key = cellKey({ x, y });
        const rank = levels.get(key) ?? base;
        if (rank < RANK.BRIGHT) light.set(key, rank === RANK.DIM ? 'DIM' : 'DARK');
      }
    }
  }
  for (const key of magicalDarkness) light.set(key, 'DARK');

  return {
    grid: input.grid,
    cellSizeFeet: input.cellSizeFeet,
    opaque,
    solid,
    partial,
    blocksAreas,
    masks,
    low,
    heavy,
    lightObscured,
    magicalDarkness,
    light,
  };
}

export function serializeVision(v: SceneVision): SerializedVision {
  return {
    grid: v.grid,
    cellSizeFeet: v.cellSizeFeet,
    opaque: [...v.opaque],
    solid: [...v.solid],
    partial: [...v.partial],
    blocksAreas: [...v.blocksAreas],
    masks: v.masks.map((m) => ({
      cells: [...m.cells],
      except: [...m.except],
      illusion: m.illusion,
    })),
    low: [...v.low],
    heavy: [...v.heavy],
    lightObscured: [...v.lightObscured],
    magicalDarkness: [...v.magicalDarkness],
    light: [...v.light.entries()],
  };
}

export function deserializeVision(s: SerializedVision): SceneVision {
  return {
    grid: s.grid,
    cellSizeFeet: s.cellSizeFeet,
    opaque: new Set(s.opaque),
    solid: new Set(s.solid),
    partial: new Set(s.partial ?? []),
    blocksAreas: new Set(s.blocksAreas ?? [...s.opaque, ...s.solid]),
    masks: (s.masks ?? []).map((m) => ({
      cells: new Set(m.cells),
      except: new Set(m.except),
      illusion: m.illusion,
    })),
    low: new Set(s.low),
    heavy: new Set(s.heavy),
    lightObscured: new Set(s.lightObscured),
    magicalDarkness: new Set(s.magicalDarkness),
    light: new Map(s.light),
  };
}

/** Смотрящий: где стоит, на какой высоте (в клетках), чем видит, ослеплён ли. */
export interface Looker extends Placed {
  /** Кто смотрит — для иллюзий и купола хижины (волна 5б); нет — маски непрозрачны. */
  id?: string;
  z?: number;
  senses: Senses;
  blinded: boolean;
}

/** Цель взгляда: невидима ли и подсвечена ли («Огонь фей» снимает выгоду невидимости). */
export interface Looked extends Placed {
  z?: number;
  invisible: boolean;
  revealed: boolean;
}

const feetBetween = (
  a: Placed & { z?: number },
  b: Placed & { z?: number },
  cellSizeFeet: number,
) => reachDistance(a, b) * cellSizeFeet;

function squareCorners(p: Placed): Point[] {
  const span = footprint(p.size);
  return [
    { x: p.x, y: p.y },
    { x: p.x + span, y: p.y },
    { x: p.x, y: p.y + span },
    { x: p.x + span, y: p.y + span },
  ];
}

function squareCenter(p: Placed): Point {
  const span = footprint(p.size);
  return { x: p.x + span / 2, y: p.y + span / 2 };
}

/** Есть ли линия обзора (DMG): от какой-нибудь точки одного пространства к другому. */
export function hasLineOfSight(a: Placed, b: Placed, opaque: ReadonlySet<string>): boolean {
  if (opaque.size === 0) return true;
  const from = [squareCenter(a), ...squareCorners(a)];
  const to = [squareCenter(b), ...squareCorners(b)];
  return from.some((p) => to.some((q) => segmentClear(p, q, opaque)));
}

/**
 * Непрозрачное для этого смотрящего: общее плюс маски, кроме тех, что
 * прозрачны для него. Иллюзию в своём радиусе пробивает истинное зрение
 * (ponytail: радиус — до цели, а не до самой иллюзии; иллюзия всегда ближе).
 */
function masksFor(viewer: Looker, feet: number, v: SceneVision): VisionMask[] {
  return (v.masks ?? []).filter(
    (m) =>
      !(viewer.id !== undefined && m.except.has(viewer.id)) &&
      !(m.illusion && viewer.senses.truesight >= feet && viewer.senses.truesight > 0),
  );
}

export function opaqueFor(viewer: Looker, feet: number, v: SceneVision): ReadonlySet<string> {
  const masks = masksFor(viewer, feet, v);
  if (masks.length === 0) return v.opaque;
  const out = new Set(v.opaque);
  for (const m of masks) for (const key of m.cells) out.add(key);
  return out;
}

/** Пробивает ли смотрящий магическую тьму на этом расстоянии. */
const piercesDarkness = (senses: Senses, feet: number) =>
  senses.devilsSight >= feet || senses.truesight >= feet;

/**
 * Освещённость клетки глазами смотрящего: тёмное зрение в своём радиусе
 * поднимает тьму до тусклого и тусклый до яркого; дьявольское и истинное
 * — сразу до яркого, и в магической тьме тоже.
 */
export function cellLightFor(viewer: Looker, cell: string, v: SceneVision): LightLevel {
  const at = cellOfKey(cell);
  const feet = feetBetween(viewer, { ...at, size: 'MEDIUM' }, v.cellSizeFeet);
  if (v.magicalDarkness.has(cell)) return piercesDarkness(viewer.senses, feet) ? 'BRIGHT' : 'DARK';
  const level = v.light.get(cell) ?? 'BRIGHT';
  if (level === 'BRIGHT' || piercesDarkness(viewer.senses, feet)) return 'BRIGHT';
  if (viewer.senses.darkvision >= feet) return BY_RANK[RANK[level] + 1] as LightLevel;
  return level;
}

/**
 * Правило обзора (решение 7), проверки по порядку: слепое зрение,
 * слепота, линия обзора, невидимость, сильное заслонение и тьма на
 * линии, освещённость клетки цели, засада. Темнота **между** двумя
 * зрению не мешает (освещённую цель видно через тёмное поле), туман —
 * мешает.
 */
export function sightOf(
  viewer: Looker,
  target: Looked,
  v: SceneVision,
  opts: { hiddenFromViewer?: boolean } = {},
): Sight {
  const feet = feetBetween(viewer, target, v.cellSizeFeet);
  // Слепое зрение иллюзией и куполом не обманешь — ему нужна только настоящая линия.
  if (
    viewer.senses.blindsight > 0 &&
    viewer.senses.blindsight >= feet &&
    hasLineOfSight(viewer, target, v.opaque)
  ) {
    return 'CLEAR';
  }
  const line = hasLineOfSight(viewer, target, opaqueFor(viewer, feet, v));
  if (viewer.blinded || !line) return 'NONE';
  // Стоит целиком внутри маски, а смотрящий снаружи: ящик-иллюзия прячет
  // того, кто в нём, купол — сидящих под ним (касание угла линию не рвёт).
  const inside = (p: Placed, cells: ReadonlySet<string>) =>
    cellsOf(p, footprint(p.size)).every((cell) => cells.has(cellKey(cell)));
  if (masksFor(viewer, feet, v).some((m) => inside(target, m.cells) && !inside(viewer, m.cells))) {
    return 'NONE';
  }
  const trueSees = viewer.senses.truesight >= feet;
  if (target.invisible && !target.revealed && !viewer.senses.seeInvisible && !trueSees) {
    return 'NONE';
  }

  const targetCells = cellsOf(target, footprint(target.size)).map(cellKey);
  const onLine = new Set([
    ...cellsOf(viewer, footprint(viewer.size)).map(cellKey),
    ...targetCells,
    ...cellsOnSegment(squareCenter(viewer), squareCenter(target)),
  ]);
  for (const key of onLine) {
    if (v.heavy.has(key)) return 'NONE';
    if (v.magicalDarkness.has(key) && !piercesDarkness(viewer.senses, feet)) return 'NONE';
  }

  const best = Math.max(...targetCells.map((key) => RANK[cellLightFor(viewer, key, v)]));
  if (best === RANK.DARK) return 'NONE';
  if (opts.hiddenFromViewer) return 'NONE';
  if (best === RANK.DIM || targetCells.some((key) => v.lightObscured.has(key))) return 'OBSCURED';
  return 'CLEAR';
}

/** Прибавка укрытия к КД и спасброскам Ловкости. Полное — не прибавка, а запрет цели. */
export const COVER_BONUS: Record<Cover, number> = {
  NONE: 0,
  HALF: 2,
  THREE_QUARTERS: 5,
  TOTAL: 0,
};

const COVER_RANK: Cover[] = ['NONE', 'HALF', 'THREE_QUARTERS', 'TOTAL'];

/**
 * Укрытие цели от атакующего или от точки исхода области (решения 9–10,
 * правило DMG): от угла клетки атакующего к четырём углам клетки цели;
 * берутся лучший для атакующего угол и лучшая клетка цели. Перекрыто 1–2
 * линии — половинное, 3–4 — три четверти, все четыре стеной — полное.
 * Существа (кроме двоих) дают не больше половинного, низкие преграды — не
 * больше трёх четвертей, а с высоты от десяти футов (`aloft`) низкие не в счёт.
 */
export function coverOf(
  from: Placed | { point: Point },
  target: Placed,
  v: SceneVision,
  creatures: readonly Placed[],
  opts: { aloft?: boolean } = {},
): Cover {
  const hard = new Set([...v.opaque, ...v.solid]);
  const lowCells = opts.aloft ? new Set<string>() : v.low;
  const partialCells = v.partial ?? new Set<string>();
  const bodies = new Set<string>();
  for (const c of creatures) {
    for (const cell of cellsOf(c, footprint(c.size))) bodies.add(cellKey(cell));
  }
  if (hard.size === 0 && lowCells.size === 0 && partialCells.size === 0 && bodies.size === 0) {
    return 'NONE';
  }

  const origins: Point[] =
    'point' in from
      ? [from.point]
      : cellsOf(from, footprint(from.size)).flatMap((cell) =>
          squareCorners({ x: cell.x, y: cell.y, size: 'MEDIUM' }),
        );
  let best = COVER_RANK.length - 1;
  for (const origin of origins) {
    for (const cell of cellsOf(target, footprint(target.size))) {
      let byHard = 0;
      let byLow = 0;
      let byPartial = 0;
      let byBody = 0;
      for (const corner of squareCorners({ x: cell.x, y: cell.y, size: 'MEDIUM' })) {
        if (!segmentClear(origin, corner, hard)) byHard += 1;
        else if (!segmentClear(origin, corner, partialCells)) byPartial += 1;
        else if (!segmentClear(origin, corner, lowCells)) byLow += 1;
        else if (!segmentClear(origin, corner, bodies)) byBody += 1;
      }
      const blocked = byHard + byLow + byPartial + byBody;
      let rank = byHard === 4 ? 3 : blocked >= 3 ? 2 : blocked >= 1 ? 1 : 0;
      if (byHard === 0 && byLow === 0 && byPartial === 0) rank = Math.min(rank, 1);
      // Стена клинков даёт ¾ (её текст), сколько бы линий она ни перекрыла.
      if (byPartial > 0 && rank < 3) rank = 2;
      best = Math.min(best, rank);
      if (best === 0) return 'NONE';
    }
  }
  return COVER_RANK[best] as Cover;
}
