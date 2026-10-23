import type { MechanicRecord } from './types.js';

/** Расовые черты (`traits.json`) — по коду источника, без хвоста расы. */
export const TRAIT_MECHANICS: Readonly<Record<string, MechanicRecord>> = {
  'dwarven-resilience': {
    facets: [
      { kind: 'defense', resistance: ['poison'] },
      { kind: 'advantage', roll: 'save', mode: 'ADVANTAGE', when: ['vsPoison'] },
    ],
  },
  'fey-ancestry': {
    facets: [
      { kind: 'advantage', roll: 'save', mode: 'ADVANTAGE', when: [{ vsCondition: 'charmed' }] },
      { kind: 'rule', rule: 'immuneMagicalSleep' },
    ],
  },
  // Перебрасывается кость, ушедшая в итог, — сама, до окна (П4 #56).
  darkvision: { facets: [{ kind: 'sense', sense: 'darkvision', rangeFeet: 60 }] },
  'halfling-nimbleness': { facets: [{ kind: 'rule', rule: 'moveThroughLargerCreatures' }] },
  'naturally-stealthy': { facets: [{ kind: 'rule', rule: 'hideBehindLargerCreature' }] },
  lucky: { facets: [{ kind: 'reroll', die: 'd20', on: [1], rolls: ['attack', 'check', 'save'] }] },
  brave: {
    facets: [
      { kind: 'advantage', roll: 'save', mode: 'ADVANTAGE', when: [{ vsCondition: 'frightened' }] },
    ],
  },
  'gnome-cunning': {
    facets: [
      {
        kind: 'advantage',
        roll: 'save',
        abilities: ['intelligence', 'wisdom', 'charisma'],
        mode: 'ADVANTAGE',
        when: ['vsMagic'],
      },
    ],
  },
  'hellish-resistance': { facets: [{ kind: 'defense', resistance: ['fire'] }] },
  'damage-resistance': { facets: [{ kind: 'defense', resistance: ['ANCESTRY'] }] },
  'dwarven-toughness': { facets: [{ kind: 'modifier', target: 'hpPerLevel', amount: 1 }] },
  // Форма, вид урона и спасбросок — из `TraitEffects.breathWeapon` выбранного предка.
  'breath-weapon': {
    facets: [
      { kind: 'resource', code: 'BREATH_WEAPON', recovery: 'SHORT' },
      {
        kind: 'action',
        ability: 'BREATH_WEAPON',
        economy: 'ACTION',
        resource: 'BREATH_WEAPON',
        input: { target: 'AREA' },
      },
    ],
  },
  // Удар без оружия кости оружия не имеет — не действует (разбор §14).
  'savage-attacks': {
    facets: [{ kind: 'crit', extraWeaponDice: 1, when: ['meleeWeaponAttack', 'weaponItem'] }],
  },
  // Окно, а не само: у черты цена, её берегут (П4 #57).
  'relentless-endurance': {
    facets: [
      { kind: 'resource', code: 'RELENTLESS_ENDURANCE', recovery: 'LONG' },
      {
        kind: 'reaction',
        ability: 'RELENTLESS_ENDURANCE',
        event: ['reducedToZero'],
        economy: 'FREE',
        who: 'self',
        when: [{ not: 'killedOutright' }],
        cost: { resource: 'RELENTLESS_ENDURANCE', amount: 1 },
        effect: { setHp: 1 },
      },
    ],
  },
  // Заклинания черты — Харизмой, без ячейки; «Адское возмездие» вторым
  // кругом раз до длинного отдыха, «Тьма» — с пятого уровня.
  'infernal-legacy': {
    facets: [
      { kind: 'resource', code: 'INFERNAL_REBUKE', recovery: 'LONG', fromLevel: 3 },
      { kind: 'resource', code: 'INFERNAL_DARKNESS', recovery: 'LONG', fromLevel: 5 },
      { kind: 'spellGrant', spell: 'thaumaturgy', slot: 'none', atWill: true, ability: 'charisma' },
      {
        kind: 'spellGrant',
        spell: 'hellish-rebuke',
        slot: 'none',
        castLevel: 2,
        uses: 'INFERNAL_REBUKE',
        fromLevel: 3,
        ability: 'charisma',
      },
      {
        kind: 'spellGrant',
        spell: 'darkness',
        slot: 'none',
        uses: 'INFERNAL_DARKNESS',
        fromLevel: 5,
        ability: 'charisma',
      },
    ],
  },

  // Пометки: механики в бою нет, и запись говорит почему.
  'draconic-ancestry': { holder: 'choice' },
  'draconic-ancestry-black': { holder: 'choice' },
  'draconic-ancestry-blue': { holder: 'choice' },
  'draconic-ancestry-brass': { holder: 'choice' },
  'draconic-ancestry-bronze': { holder: 'choice' },
  'draconic-ancestry-copper': { holder: 'choice' },
  'draconic-ancestry-gold': { holder: 'choice' },
  'draconic-ancestry-green': { holder: 'choice' },
  'draconic-ancestry-red': { holder: 'choice' },
  'draconic-ancestry-silver': { holder: 'choice' },
  'draconic-ancestry-white': { holder: 'choice' },
  'dwarven-combat-training': { sheet: 'proficiencies' },
  'tool-proficiency': { sheet: 'proficiencies' },
  'elf-weapon-training': { sheet: 'proficiencies' },
  'keen-senses': { sheet: 'proficiencies' },
  'skill-versatility': { sheet: 'proficiencies' },
  menacing: { sheet: 'proficiencies' },
  'high-elf-cantrip': { sheet: 'spells' },
  stonecunning: { outOfCombat: 'знания о камне' },
  trance: { outOfCombat: 'отдых' },
  'extra-language': { outOfCombat: 'язык' },
  'artificers-lore': { outOfCombat: 'знания о предметах' },
  tinker: { outOfCombat: 'поделки — минуты и часы' },
};
