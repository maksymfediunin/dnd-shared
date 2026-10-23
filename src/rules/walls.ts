import { type Cell, cellKey, fitsInGrid, type Grid } from './grid.js';
import type { WallSpec } from './spell-mechanics.js';

/**
 * Геометрия стен волны 5б (§11 плана w5, этап M). Стена — клетки сетки в
 * одну толщину: фут «Огненной стены» и пять футов «Клинкового барьера»
 * на сетке неотличимы. Ввод — ломаная по точкам (`cells` сотворения) или
 * кольцо вокруг точки (`cell`): тот же ввод на сервере и в прицеле карты.
 */

/** Клетки отрезка по сетке D&D: диагональ стоит как прямая, поэтому шагов — max(|dx|, |dy|). */
function segmentCells(a: Cell, b: Cell): Cell[] {
  const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  const out: Cell[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = steps === 0 ? 0 : i / steps;
    out.push({ x: Math.round(a.x + (b.x - a.x) * t), y: Math.round(a.y + (b.y - a.y) * t) });
  }
  return out;
}

/** Клетки ломаной по порядку, без повторов. */
export function polylineCells(points: readonly Cell[]): Cell[] {
  const seen = new Set<string>();
  const out: Cell[] = [];
  const first = points[0];
  if (!first) return out;
  const push = (cell: Cell) => {
    const key = cellKey(cell);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(cell);
  };
  push(first);
  for (let i = 1; i < points.length; i += 1) {
    for (const cell of segmentCells(points[i - 1] as Cell, points[i] as Cell)) push(cell);
  }
  return out;
}

/**
 * Кольцо радиусом `radiusFeet` от точки — пересечения линий сетки у левого
 * верхнего угла `center`, как у сферы от точки (`cellsInArea`): радиус 10 —
 * квадрат 4×4, его граница. Обход — по кругу, чтобы секции шли подряд.
 */
/**
 * Радиус кольца в клетках: на сетке в 10 футов кольцо радиусом 10 вышло бы
 * квадратом 2×2 без нутра — внутри никого. Не меньше двух клеток (ревью 5б,
 * мелочи). ponytail: на крупной клетке кольцо выходит шире записанного.
 */
const ringRadius = (radiusFeet: number, cellSizeFeet: number) =>
  Math.max(2, Math.round(radiusFeet / cellSizeFeet));

export function ringCells(center: Cell, radiusFeet: number, cellSizeFeet: number): Cell[] {
  const r = ringRadius(radiusFeet, cellSizeFeet);
  const x0 = center.x - r;
  const y0 = center.y - r;
  const x1 = center.x + r - 1;
  const y1 = center.y + r - 1;
  const out: Cell[] = [];
  for (let x = x0; x <= x1; x += 1) out.push({ x, y: y0 });
  for (let y = y0 + 1; y <= y1; y += 1) out.push({ x: x1, y });
  for (let x = x1 - 1; x >= x0; x -= 1) out.push({ x, y: y1 });
  for (let y = y1 - 1; y > y0; y -= 1) out.push({ x: x0, y });
  return out;
}

/** Внутренность кольца — клетки, которые оно окружает. */
export function ringInside(center: Cell, radiusFeet: number, cellSizeFeet: number): Cell[] {
  const r = ringRadius(radiusFeet, cellSizeFeet);
  const out: Cell[] = [];
  for (let y = center.y - r + 1; y <= center.y + r - 2; y += 1) {
    for (let x = center.x - r + 1; x <= center.x + r - 2; x += 1) out.push({ x, y });
  }
  return out;
}

export interface WallInput {
  /** Точки ломаной. */
  cells?: readonly Cell[];
  /** Центр кольца. */
  cell?: Cell;
}

/**
 * Клетки стены по вводу, по порядку (секции режутся подряд). `null` —
 * ввод не годится: кольцу нужна точка, ломаной — две и больше, а длина
 * ломаной не больше записанной. Клетки за краем сетки отбрасываются.
 */
export function wallCells(
  spec: WallSpec,
  input: WallInput,
  cellSizeFeet: number,
  grid: Grid,
): Cell[] | null {
  if (spec.ringFeet !== undefined) {
    const center = input.cell ?? (input.cells?.length === 1 ? input.cells[0] : undefined);
    if (!center) return null;
    return ringCells(center, spec.ringFeet, cellSizeFeet).filter((c) => fitsInGrid(c, 1, grid));
  }
  const points = input.cells ?? (input.cell ? [input.cell] : []);
  if (points.length === 0) return null;
  const cells = polylineCells(points);
  if (cells.length * cellSizeFeet > spec.lengthFeet) return null;
  return withJoints(cells).filter((c) => fitsInGrid(c, 1, grid));
}

/**
 * Стык диагонали (ревью 5б, п. 5): две клетки стены, касающиеся углом,
 * пропускали бы шаг наискось и взгляд в угол — сетка и обзор диагональ
 * мимо двух угловых клеток пропускают. Между ними встаёт третья клетка,
 * и стена связна по граням. Длину стыки не тратят — диагональ на сетке
 * стоит как прямая. ponytail: секции режутся по клеткам со стыками, на
 * диагонали их чуть больше.
 */
function withJoints(cells: readonly Cell[]): Cell[] {
  const out: Cell[] = [];
  const seen = new Set(cells.map(cellKey));
  for (const cell of cells) {
    const last = out[out.length - 1];
    if (last && Math.abs(cell.x - last.x) === 1 && Math.abs(cell.y - last.y) === 1) {
      const joint = { x: cell.x, y: last.y };
      if (!seen.has(cellKey(joint))) out.push(joint);
    }
    out.push(cell);
  }
  return out;
}

/** Секции стены: подряд по `feet` футов; хиты — на секцию. */
export function wallSections(
  cells: readonly string[],
  spec: NonNullable<WallSpec['sections']>,
  cellSizeFeet: number,
): { cells: string[]; hp: number }[] {
  const per = Math.max(1, Math.round(spec.feet / cellSizeFeet));
  const out: { cells: string[]; hp: number }[] = [];
  for (let i = 0; i < cells.length; i += per) {
    out.push({ cells: cells.slice(i, i + per), hp: spec.hp });
  }
  return out;
}

/**
 * Горячая сторона стены (`hotSide`): клетки в `withinFeet` по одну сторону.
 * Сторона ломаной — левая или правая по ходу от первой точки к последней
 * (перпендикуляр каждого отрезка), кольца — внутрь или наружу.
 */
export function hotSideCells(input: {
  wall: readonly Cell[];
  side: 'LEFT' | 'RIGHT' | 'IN' | 'OUT';
  withinFeet: number;
  cellSizeFeet: number;
  grid: Grid;
  ring?: { center: Cell; radiusFeet: number };
}): string[] {
  const depth = Math.max(1, Math.floor(input.withinFeet / input.cellSizeFeet));
  const wall = new Set(input.wall.map(cellKey));
  const out = new Set<string>();
  const add = (c: Cell) => {
    const key = cellKey(c);
    if (!wall.has(key) && fitsInGrid(c, 1, input.grid)) out.add(key);
  };
  if (input.ring) {
    const r = ringRadius(input.ring.radiusFeet, input.cellSizeFeet);
    const { center } = input.ring;
    // Расстояние до кольца — по Чебышёву от его квадрата [x0, x1] × [y0, y1].
    const x0 = center.x - r;
    const y0 = center.y - r;
    const x1 = center.x + r - 1;
    const y1 = center.y + r - 1;
    for (let y = y0 - depth; y <= y1 + depth; y += 1) {
      for (let x = x0 - depth; x <= x1 + depth; x += 1) {
        const inside = x > x0 && x < x1 && y > y0 && y < y1;
        const outside = x < x0 || x > x1 || y < y0 || y > y1;
        if (input.side === 'IN' && inside) {
          const gap = Math.min(x - x0, x1 - x, y - y0, y1 - y);
          if (gap <= depth) add({ x, y });
        }
        if (input.side === 'OUT' && outside) add({ x, y });
      }
    }
    return [...out];
  }
  const cells = input.wall;
  for (let i = 0; i < cells.length; i += 1) {
    const here = cells[i] as Cell;
    const next = cells[Math.min(i + 1, cells.length - 1)] as Cell;
    const prev = cells[Math.max(i - 1, 0)] as Cell;
    const dx = Math.sign(next.x - prev.x);
    const dy = Math.sign(next.y - prev.y);
    if (dx === 0 && dy === 0) continue;
    // Экранные координаты: y вниз. Слева по ходу — (dy, −dx), справа — (−dy, dx).
    const [px, py] = input.side === 'LEFT' ? [dy, -dx] : [-dy, dx];
    for (let k = 1; k <= depth; k += 1) add({ x: here.x + px * k, y: here.y + py * k });
  }
  return [...out];
}

/**
 * Клетки, куда можно дойти от `start` в обход `walls` (восемь соседей), —
 * не дальше `limit` клеток счётом: «окружён» значит, что выход к краю
 * карты закрыт и пространство маленькое.
 */
export function reachableRegion(
  start: Cell,
  walls: ReadonlySet<string>,
  grid: Grid,
  limit: number,
): { cells: Set<string>; open: boolean } {
  const cells = new Set<string>([cellKey(start)]);
  const queue: Cell[] = [start];
  while (queue.length > 0) {
    const at = queue.shift() as Cell;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const next = { x: at.x + dx, y: at.y + dy };
        if (!fitsInGrid(next, 1, grid)) return { cells, open: true };
        const key = cellKey(next);
        if (cells.has(key) || walls.has(key)) continue;
        cells.add(key);
        if (cells.size > limit) return { cells, open: true };
        queue.push(next);
      }
    }
  }
  return { cells, open: false };
}
