/** Варианты призыва по локальному SRD. Количество указано уже с учётом круга. */
export const CREATION_SPELLS = [
  'animate-objects',
  'giant-insect',
  'animate-dead',
  'create-undead',
] as const;
export type CreationSpell = (typeof CREATION_SPELLS)[number];
export function isCreationSpell(code: string): code is CreationSpell {
  return CREATION_SPELLS.some((spell) => spell === code);
}

export function undeadCreation(code: string) {
  return code === 'animate-dead' || code === 'create-undead';
}

export function mentalCommandFeet(code: string): number | null {
  switch (code) {
    case 'animate-dead':
      return 60;
    case 'create-undead':
      return 120;
    case 'animate-objects':
      return 500;
    default:
      return null;
  }
}

/** Статистика оживлённых предметов из таблицы заклинания, без вымышленных записей бестиария. */
export const ANIMATED_OBJECTS = [
  {
    code: 'animated-object-tiny',
    size: 'TINY',
    cost: 1,
    hitPoints: 20,
    armorClass: 18,
    attackBonus: 8,
    damageDice: '1d4+4',
    strength: 4,
    dexterity: 18,
  },
  {
    code: 'animated-object-small',
    size: 'SMALL',
    cost: 1,
    hitPoints: 25,
    armorClass: 16,
    attackBonus: 6,
    damageDice: '1d8+2',
    strength: 6,
    dexterity: 14,
  },
  {
    code: 'animated-object-medium',
    size: 'MEDIUM',
    cost: 2,
    hitPoints: 40,
    armorClass: 13,
    attackBonus: 5,
    damageDice: '2d6+1',
    strength: 10,
    dexterity: 12,
  },
  {
    code: 'animated-object-large',
    size: 'LARGE',
    cost: 4,
    hitPoints: 50,
    armorClass: 10,
    attackBonus: 6,
    damageDice: '2d10+2',
    strength: 14,
    dexterity: 10,
  },
  {
    code: 'animated-object-huge',
    size: 'HUGE',
    cost: 8,
    hitPoints: 80,
    armorClass: 10,
    attackBonus: 8,
    damageDice: '2d12+4',
    strength: 18,
    dexterity: 6,
  },
] as const;

export function creationLimits(
  code: CreationSpell,
  slot: number,
): Readonly<Record<string, number>> {
  if (!Number.isInteger(slot) || slot > 9) return {};
  switch (code) {
    case 'animate-objects':
      return slot < 5
        ? {}
        : Object.fromEntries(
            ANIMATED_OBJECTS.map((m) => [m.code, Math.floor((10 + 2 * (slot - 5)) / m.cost)]),
          );
    case 'giant-insect':
      return slot < 4
        ? {}
        : { 'giant-centipede': 10, 'giant-spider': 3, 'giant-wasp': 5, 'giant-scorpion': 1 };
    case 'animate-dead':
      return slot < 3 ? {} : { zombie: 1 + 2 * (slot - 3), skeleton: 1 + 2 * (slot - 3) };
    case 'create-undead':
      return slot < 6
        ? {}
        : {
            ghoul: slot - 3,
            ...(slot >= 8 ? { ghast: slot - 6, wight: slot - 6 } : {}),
            ...(slot === 9 ? { mummy: 2 } : {}),
          };
  }
}

export const COMPANION_FORMS: Record<'find-familiar' | 'find-steed' | 'phantom-steed', string[]> = {
  'find-familiar': [
    'bat',
    'cat',
    'crab',
    'frog',
    'hawk',
    'lizard',
    'octopus',
    'owl',
    'poisonous-snake',
    'quipper',
    'rat',
    'raven',
    'sea-horse',
    'spider',
    'weasel',
  ],
  'find-steed': ['warhorse', 'pony', 'camel', 'elk', 'mastiff'],
  'phantom-steed': ['riding-horse'],
};

export function isCompanionSpell(code: string): code is keyof typeof COMPANION_FORMS {
  return Object.hasOwn(COMPANION_FORMS, code);
}

/** Самоцель, одно действие, без концентрации и дополнительных решений при срабатывании. */
export const CONTINGENCY_SPELLS: readonly string[] = [
  'longstrider',
  'darkvision',
  'freedom-of-movement',
  'see-invisibility',
  'mirror-image',
];

export const CONJURE_SPELLS = [
  'find-familiar',
  'find-steed',
  'phantom-steed',
  ...CREATION_SPELLS,
  'conjure-animals',
  'conjure-woodland-beings',
  'conjure-minor-elementals',
  'conjure-elemental',
  'conjure-fey',
  'conjure-celestial',
] as const;

export type ConjureSpell = (typeof CONJURE_SPELLS)[number];

export function isConjureSpell(code: string): code is ConjureSpell {
  return CONJURE_SPELLS.some((spell) => spell === code);
}

export interface ConjureOption {
  count: number;
  maxCr: number;
}

export interface ConjureCreature {
  code: string;
  name: string;
  type: string;
  challengeRating: number;
  size: string;
}

export function conjureOptions(code: ConjureSpell, slot: number): ConjureOption[] {
  if (!Number.isInteger(slot) || slot < 1 || slot > 9) return [];
  if (isCompanionSpell(code)) {
    const min = code === 'find-familiar' ? 1 : code === 'find-steed' ? 2 : 3;
    return slot < min ? [] : [{ count: 1, maxCr: 1 }];
  }
  if (isCreationSpell(code)) {
    const limits = Object.values(creationLimits(code, slot));
    return Array.from({ length: Math.max(0, ...limits) }, (_, i) => ({ count: i + 1, maxCr: 3 }));
  }
  if (code === 'conjure-celestial')
    return slot < 7 ? [] : [{ count: 1, maxCr: slot === 9 ? 5 : 4 }];
  if (code === 'conjure-elemental' || code === 'conjure-fey') {
    return slot < (code === 'conjure-elemental' ? 5 : 6) ? [] : [{ count: 1, maxCr: slot }];
  }
  const base = code === 'conjure-animals' ? 3 : 4;
  if (slot < base) return [];
  const multiplier = Math.min(3, 1 + Math.floor((slot - base) / 2));
  return [1, 2, 4, 8].map((number) => ({ count: number * multiplier, maxCr: 2 / number }));
}

export function conjureTypes(code: ConjureSpell): string[] {
  switch (code) {
    case 'animate-objects':
      return ['construct'];
    case 'animate-dead':
    case 'create-undead':
      return ['undead'];
    case 'find-familiar':
    case 'find-steed':
    case 'phantom-steed':
    case 'giant-insect':
    case 'conjure-animals':
      return ['beast'];
    case 'conjure-fey':
      return ['fey', 'beast'];
    case 'conjure-woodland-beings':
      return ['fey'];
    case 'conjure-celestial':
      return ['celestial'];
    default:
      return ['elemental'];
  }
}

export function canConjure(
  code: ConjureSpell,
  slot: number,
  count: number,
  creature: Pick<ConjureCreature, 'type' | 'challengeRating'> & { code?: string },
): boolean {
  if (isCompanionSpell(code) && !COMPANION_FORMS[code].includes(creature.code ?? '')) return false;
  if (isCreationSpell(code)) {
    const limit = creature.code && creationLimits(code, slot)[creature.code];
    return (
      typeof limit === 'number' &&
      Number.isInteger(count) &&
      count >= 1 &&
      count <= limit &&
      conjureTypes(code).includes(creature.type.toLowerCase())
    );
  }
  return (
    conjureTypes(code).includes(creature.type.toLowerCase()) &&
    conjureOptions(code, slot).some(
      (option) => option.count === count && creature.challengeRating <= option.maxCr,
    )
  );
}

export function renewalLimit(code: string, slot: number, monsterCode: string): number {
  if (code !== 'animate-dead' && code !== 'create-undead') return 0;
  const max = creationLimits(code, slot)[monsterCode];
  return typeof max === 'number' ? max + (code === 'animate-dead' ? 3 : 0) : 0;
}
