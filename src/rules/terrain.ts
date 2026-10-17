import type { MapTerrainKind } from '../enums/map.js';
import type { Grid } from './grid.js';
import { type ObstaclePlacement, obstacleBlockedCells } from './obstacles.js';
import type { ZoneProps } from './spell-mechanics.js';

/**
 * Слой местности: ключ клетки (`cellKey`) → вид. Словарь, а не список:
 * в клетке ровно один вид, и дублей не бывает по построению.
 */
export type MapTerrain = Record<string, MapTerrainKind>;

export interface TerrainRule {
  blocksMovement: boolean;
  /** Хранится на будущее: линию видимости считает кусок 10, не этот. */
  blocksSight: boolean;
  /** Шаг в такую клетку стоит две клетки хода. */
  difficult: boolean;
}

/**
 * Свойства закреплены за видом, а не за клеткой: переключателей у
 * ведущего нет, как нет их у препятствий. Одна таблица на сервер,
 * подсветку и сборщик текстур — разойтись им нечем. Глубокая вода
 * непроходима, а не «вплавь за двойную цену»: реку ведущий рисует
 * преградой, переправу — бродом.
 */
export const MAP_TERRAIN_RULES: Record<MapTerrainKind, TerrainRule> = {
  WALL: { blocksMovement: true, blocksSight: true, difficult: false },
  DEEP_WATER: { blocksMovement: true, blocksSight: false, difficult: false },
  CHASM: { blocksMovement: true, blocksSight: false, difficult: false },
  LAVA: { blocksMovement: true, blocksSight: false, difficult: false },
  SHALLOW_WATER: { blocksMovement: false, blocksSight: false, difficult: true },
  MUD: { blocksMovement: false, blocksSight: false, difficult: true },
  RUBBLE: { blocksMovement: false, blocksSight: false, difficult: true },
  UNDERBRUSH: { blocksMovement: false, blocksSight: false, difficult: true },
};

/**
 * Лежит ли клетка ключа в сетке. Сравнение «меньше», а не «больше или
 * равно» наоборот: у кривого ключа `Number` даёт NaN, и с ним любое
 * сравнение ложно — такая клетка честно оказывается вне сетки.
 */
export function terrainKeyInGrid(key: string, grid: Grid): boolean {
  const [x, y] = key.split(':').map(Number);
  return x !== undefined && y !== undefined && x < grid.width && y < grid.height;
}

/** Первый ключ за краем — схема подсвечивает в ответе именно его. */
export function terrainOutsideGrid(terrain: MapTerrain, grid: Grid): string | null {
  return Object.keys(terrain).find((key) => !terrainKeyInGrid(key, grid)) ?? null;
}

export function terrainCells(
  terrain: MapTerrain,
  test: (rule: TerrainRule) => boolean,
): Set<string> {
  const set = new Set<string>();
  for (const [key, kind] of Object.entries(terrain)) {
    if (test(MAP_TERRAIN_RULES[kind])) set.add(key);
  }
  return set;
}

/** Зона заклинания — то, что из неё нужно местности и проходимости (волна 5б). */
export interface TerrainZone {
  cells: readonly string[];
  props: Pick<ZoneProps, 'terrainOverride' | 'wall'>;
  fissures?: readonly string[];
}

/**
 * Местность с поправками зон (решение 4, этап P волны 5б): «Проход сквозь
 * стену» открывает камень, «Управление водой» осушает и затапливает,
 * «Разговор с растениями» расчищает заросли, землетрясение рвёт трещины.
 * Слой `Encounter.terrain` не правится — поправка живёт и уходит со
 * сроком зоны. `NONE` в `from` — клетка без местности.
 */
export function effectiveTerrain(
  terrain: MapTerrain | null | undefined,
  zones: readonly TerrainZone[] = [],
): MapTerrain {
  const out: MapTerrain = { ...(terrain ?? {}) };
  for (const zone of zones) {
    const shift = zone.props.terrainOverride;
    if (shift) {
      for (const key of zone.cells) {
        const now = out[key] ?? 'NONE';
        if (shift.from && !shift.from.includes(now)) continue;
        if (shift.to === null) delete out[key];
        else out[key] = shift.to as MapTerrainKind;
      }
    }
    for (const key of zone.fissures ?? []) out[key] = 'CHASM';
  }
  return out;
}

export interface SceneMap {
  obstacles: readonly (ObstaclePlacement & { blocksMovement: boolean })[];
  /** Нет — пустой слой: строки и снимки до появления местности. */
  terrain?: MapTerrain | null;
  /** Зоны заклинаний: поправки местности и непроходимые стены (волна 5б). */
  zones?: readonly TerrainZone[];
}

/**
 * Непроходимое и трудное на сцене — препятствия и местность разом.
 * До местности стены собирались одним и тем же фильтром в шести
 * местах (ход, развёртывание, добавление монстра, толчок, телепорт,
 * подсветка); добавлять слой в каждое — значит однажды забыть одно.
 */
export function sceneBlockedCells(scene: SceneMap): {
  walls: Set<string>;
  difficult: Set<string>;
} {
  const terrain = effectiveTerrain(scene.terrain, scene.zones);
  return {
    walls: new Set([
      ...obstacleBlockedCells(scene.obstacles.filter((o) => o.blocksMovement)),
      ...terrainCells(terrain, (rule) => rule.blocksMovement),
      ...(scene.zones ?? []).flatMap((zone) => (zone.props.wall?.blocksMove ? zone.cells : [])),
    ]),
    difficult: terrainCells(terrain, (rule) => rule.difficult),
  };
}
