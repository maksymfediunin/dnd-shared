import { describe, expect, it } from 'vitest';
import { cellKey, reachableCells } from './grid.js';
import { type MovementGridInput, movementGrid } from './movement.js';
import { effectiveTerrain } from './terrain.js';
import { coverOf, type Looker, NO_SENSES, sceneVision, sightOf } from './vision.js';
import {
  hotSideCells,
  polylineCells,
  reachableRegion,
  ringCells,
  ringInside,
  wallCells,
  wallSections,
} from './walls.js';

const grid = { width: 20, height: 20 };
const keys = (cells: { x: number; y: number }[]) => cells.map(cellKey);

describe('геометрия стен (волна 5б, этап M)', () => {
  it('ломаная: диагональ стоит как прямая, повторов нет', () => {
    expect(
      keys(
        polylineCells([
          { x: 0, y: 0 },
          { x: 2, y: 2 },
          { x: 2, y: 4 },
        ]),
      ),
    ).toEqual(['0:0', '1:1', '2:2', '2:3', '2:4']);
  });

  it('на сетке в 10 футов кольцо радиусом 10 — с нутром, не квадрат 2×2', () => {
    const ring = ringCells({ x: 5, y: 5 }, 10, 10);
    expect(ring).toHaveLength(12);
    expect(ringInside({ x: 5, y: 5 }, 10, 10)).toHaveLength(4);
  });

  it('кольцо радиусом 10 от точки — граница квадрата 4×4: 12 клеток', () => {
    const ring = keys(ringCells({ x: 5, y: 5 }, 10, 5));
    expect(ring).toHaveLength(12);
    expect(new Set(ring).size).toBe(12);
    expect(ring).toContain('3:3');
    expect(ring).toContain('6:6');
    expect(ring).not.toContain('4:4');
  });

  it('длина ломаной не больше записанной; кольцу нужна точка', () => {
    const spec = { lengthFeet: 60 };
    const ok = wallCells(
      spec,
      {
        cells: [
          { x: 0, y: 0 },
          { x: 11, y: 0 },
        ],
      },
      5,
      grid,
    );
    expect(ok).toHaveLength(12);
    expect(
      wallCells(
        spec,
        {
          cells: [
            { x: 0, y: 0 },
            { x: 12, y: 0 },
          ],
        },
        5,
        grid,
      ),
    ).toBeNull();
    expect(
      wallCells({ lengthFeet: 60, ringFeet: 10 }, { cell: { x: 5, y: 5 } }, 5, grid),
    ).toHaveLength(12);
  });

  it('диагональ стены связна по граням: стык не тратит длины; сквозь угол не пройти и не увидеть', () => {
    const diagonal = {
      cells: [
        { x: 3, y: 3 },
        { x: 8, y: 8 },
      ],
    };
    const cells = wallCells({ lengthFeet: 30 }, diagonal, 5, grid);
    expect(cells).toHaveLength(11);
    const wall = keys(cells ?? []);
    expect(wall).toContain('4:3');
    // Над диагональю (6, 4), под ней (4, 6): наискось через угол — два шага.
    const stone = move({
      zones: [{ cells: wall, props: { wall: { lengthFeet: 30, blocksMove: true } } }],
      mover: { id: 'm', x: 6, y: 4, size: 'MEDIUM', side: 'PARTY' },
    });
    const near = reachableCells({ from: { x: 6, y: 4 }, span: 1, grid, ...stone, maxSteps: 3 });
    expect(near.has('4:6')).toBe(false);
    const fire = vision([{ cells: wall, props: { wall: { lengthFeet: 30, opaque: true } } }]);
    expect(sightOf(looker(6, 4), target(4, 6), fire)).toBe('NONE');
  });

  it('секции по 10 футов — по две клетки, хиты на секцию', () => {
    const sections = wallSections(['0:0', '1:0', '2:0'], { feet: 10, ac: 12, hp: 30 }, 5);
    expect(sections).toEqual([
      { cells: ['0:0', '1:0'], hp: 30 },
      { cells: ['2:0'], hp: 30 },
    ]);
  });

  it('горячая сторона ломаной — слева по ходу, на 10 футов', () => {
    const wall = [
      { x: 5, y: 5 },
      { x: 6, y: 5 },
    ];
    const left = hotSideCells({ wall, side: 'LEFT', withinFeet: 10, cellSizeFeet: 5, grid });
    expect(left.sort()).toEqual(['5:3', '5:4', '6:3', '6:4']);
    const right = hotSideCells({ wall, side: 'RIGHT', withinFeet: 10, cellSizeFeet: 5, grid });
    expect(right.sort()).toEqual(['5:6', '5:7', '6:6', '6:7']);
  });

  it('окружённый: заливка не дошла до края и мала', () => {
    const ring = new Set(keys(ringCells({ x: 5, y: 5 }, 10, 5)));
    expect(reachableRegion({ x: 4, y: 4 }, ring, grid, 50).open).toBe(false);
    expect(reachableRegion({ x: 0, y: 0 }, ring, grid, 50).open).toBe(true);
  });
});

const looker = (x: number, y: number, patch: Partial<Looker> = {}): Looker => ({
  x,
  y,
  size: 'MEDIUM',
  senses: { ...NO_SENSES },
  blinded: false,
  ...patch,
});
const target = (x: number, y: number) => ({
  x,
  y,
  size: 'MEDIUM' as const,
  invisible: false,
  revealed: false,
});
const vision = (zones: Parameters<typeof sceneVision>[0]['zones']) =>
  sceneVision({ grid, cellSizeFeet: 5, lighting: 'BRIGHT', obstacles: [], zones, lights: [] });
const column = (x: number) => Array.from({ length: 20 }, (_, y) => `${x}:${y}`);

describe('стены, иллюзии и купол в обзоре', () => {
  it('непрозрачная стена гасит обзор; силовая — видна, но укрытие полное', () => {
    const fire = vision([{ cells: column(5), props: { wall: { lengthFeet: 100, opaque: true } } }]);
    expect(sightOf(looker(2, 5), target(8, 5), fire)).toBe('NONE');
    const force = vision([{ cells: column(5), props: { wall: { lengthFeet: 100, solid: true } } }]);
    expect(sightOf(looker(2, 5), target(8, 5), force)).toBe('CLEAR');
    expect(coverOf(looker(2, 5), target(8, 5), force, [])).toBe('TOTAL');
  });

  it('области режут твёрдые стены и призму, но не огонь и шипы', () => {
    const fire = vision([{ cells: column(5), props: { wall: { lengthFeet: 60, opaque: true } } }]);
    expect(fire.blocksAreas.has('5:5')).toBe(false);
    const stone = vision([
      { cells: column(5), props: { wall: { lengthFeet: 100, opaque: true, blocksMove: true } } },
    ]);
    expect(stone.blocksAreas.has('5:5')).toBe(true);
    const prism = vision([
      { cells: column(5), props: { wall: { lengthFeet: 90, opaque: true, prismatic: true } } },
    ]);
    expect(prism.blocksAreas.has('5:5')).toBe(true);
  });

  it('стена клинков — укрытие ¾', () => {
    const blades = vision([
      { cells: column(5), props: { wall: { lengthFeet: 100, cover: 'THREE_QUARTERS' } } },
    ]);
    expect(coverOf(looker(2, 5), target(8, 5), blades, [])).toBe('THREE_QUARTERS');
  });

  it('иллюзия слепит неразглядевших; разглядевший и истинное зрение видят насквозь', () => {
    const image = vision([{ cells: column(5), props: { illusion: {} }, discernedBy: ['seer'] }]);
    expect(sightOf(looker(2, 5, { id: 'orc' }), target(8, 5), image)).toBe('NONE');
    expect(sightOf(looker(2, 5, { id: 'seer' }), target(8, 5), image)).toBe('CLEAR');
    const truesight = looker(2, 5, { id: 'mage', senses: { ...NO_SENSES, truesight: 120 } });
    expect(sightOf(truesight, target(8, 5), image)).toBe('CLEAR');
  });

  it('купол хижины: изнутри видно наружу, снаружи внутрь — нет', () => {
    const hut = vision([
      {
        cells: ['8:5', '9:5', '8:6', '9:6'],
        props: { barrier: { crossing: 'IN', insidersPass: true, opaqueFromOutside: true } },
        insiders: ['in'],
      },
    ]);
    expect(sightOf(looker(2, 5, { id: 'out' }), target(8, 5), hut)).toBe('NONE');
    expect(sightOf(looker(8, 5, { id: 'in' }), target(2, 5), hut)).toBe('CLEAR');
  });
});

const move = (patch: Partial<MovementGridInput>) =>
  movementGrid({
    grid,
    cellSizeFeet: 5,
    obstacles: [],
    zones: [],
    mover: { id: 'm', x: 0, y: 5, size: 'MEDIUM', side: 'PARTY' },
    others: [],
    ...patch,
  });
const reach = (g: ReturnType<typeof movementGrid>, from = { x: 0, y: 5 }) =>
  reachableCells({ from, span: 1, grid, ...g, maxSteps: 40 });

describe('стены и барьеры в проходимости', () => {
  it('каменная стена непроходима; стена ветра держит только мелких летящих', () => {
    const stone = move({
      zones: [{ cells: column(5), props: { wall: { lengthFeet: 100, blocksMove: true } } }],
    });
    expect(reach(stone).has('8:5')).toBe(false);
    const wind = {
      cells: column(5),
      props: { wall: { lengthFeet: 50, blocksFlyingUpTo: 'SMALL' as const } },
    };
    expect(reach(move({ zones: [wind] })).has('8:5')).toBe(true);
    const bat = move({
      zones: [wind],
      mover: { id: 'b', x: 0, y: 5, size: 'TINY', side: 'HOSTILE', flying: true },
    });
    expect(reach(bat).has('8:5')).toBe(false);
  });

  it('оболочка от живого: орку внутрь нельзя, скелету — можно', () => {
    const shell = {
      cells: ['8:4', '8:5', '8:6', '9:4', '9:5', '9:6'],
      props: { barrier: { crossing: 'IN' as const, except: ['undead', 'construct'] } },
      holderId: 'cleric',
    };
    expect(reach(move({ zones: [shell] })).has('8:5')).toBe(false);
    const skeleton = move({
      zones: [shell],
      mover: { id: 's', x: 0, y: 5, size: 'MEDIUM', side: 'HOSTILE', creatureType: 'undead' },
    });
    expect(reach(skeleton).has('8:5')).toBe(true);
  });

  it('клетка силы: изнутри не выйти, снаружи не войти', () => {
    const cage = {
      cells: ['8:4', '8:5', '9:4', '9:5'],
      props: { barrier: { crossing: 'BOTH' as const } },
    };
    const inside = move({ zones: [cage], mover: { id: 'o', x: 8, y: 5, size: 'MEDIUM' } });
    expect(reach(inside, { x: 8, y: 5 }).has('9:4')).toBe(true);
    expect(reach(inside, { x: 8, y: 5 }).has('10:5')).toBe(false);
    expect(reach(move({ zones: [cage] })).has('8:5')).toBe(false);
  });
});

describe('местность под зонами', () => {
  it('проход в стене открывает камень; «Землетрясение» рвёт трещины', () => {
    const terrain = { '5:5': 'WALL' as const, '6:5': 'WALL' as const };
    const shifted = effectiveTerrain(terrain, [
      { cells: ['5:5'], props: { terrainOverride: { from: ['WALL'], to: null } } },
      { cells: [], props: {}, fissures: ['1:1'] },
    ]);
    expect(shifted).toEqual({ '6:5': 'WALL', '1:1': 'CHASM' });
  });
});
