import type { ConditionCode } from '../enums/conditions.js';
import type {
  SpellMechanic,
  SpellVariant,
  WallSpec,
  ZoneProps,
  ZoneRound,
} from './spell-mechanics.js';

// Волна 5б: общие куски записей стен, барьеров и бури.

/** Кого не пускают «Освящение» и «Магический круг». */
const OUTSIDER_TYPES = ['celestial', 'elemental', 'fey', 'fiend', 'undead'] as const;
const CHARM_FEAR: ConditionCode[] = ['charmed', 'frightened'];

const HALLOW_ZONE: ZoneProps = {
  barrier: { crossing: 'IN', only: OUTSIDER_TYPES },
  // «No longer charmed, frightened upon entering» — снятие насовсем.
  guards: [{ types: OUTSIDER_TYPES, conditions: CHARM_FEAR, cures: true }],
};

/** Тип круга — и прямой, и обращённый (держит внутри). Направление определяет защищаемую сторону. */
const MAGIC_CIRCLE_VARIANTS: SpellVariant[] = OUTSIDER_TYPES.flatMap((type) => [
  {
    key: type,
    zone: {
      barrier: { crossing: 'IN', only: [type] },
      noTeleport: { direction: 'IN', save: 'charisma', only: [type] },
      heightFeet: 20,
      guards: [{ types: [type], conditions: CHARM_FEAR, incomingDisadvantage: true }],
    },
  },
  {
    key: `${type}-reverse`,
    zone: {
      barrier: { crossing: 'OUT', only: [type] },
      noTeleport: { direction: 'OUT', save: 'charisma', only: [type] },
      heightFeet: 20,
      guards: [{ types: [type], conditions: CHARM_FEAR, incomingDisadvantage: true }],
    },
  },
]);

/** Тип существ и вид урона «Запрета»: один тип или все пять. */
const FORBIDDANCE_VARIANTS: SpellVariant[] = ['radiant', 'necrotic'].flatMap((damageType) =>
  [...OUTSIDER_TYPES, 'all'].map((type) => ({
    key: `${type}-${damageType}`,
    override: { damageType },
    zone: { typeFilter: type === 'all' ? OUTSIDER_TYPES : [type] },
  })),
);

/** Пролёт длиннее 20 футов требует опор и половины длины панелей. */
function stonePanels(thin: boolean, supported: boolean): WallSpec {
  const feet = (thin ? 20 : 10) / (supported ? 2 : 1);
  return {
    lengthFeet: feet * 10,
    ...(supported
      ? {}
      : { opaque: true as const, blocksMove: true as const, encloses: true as const }),
    sections: { feet, ac: 15, hp: thin ? 90 : 180 },
  };
}

const ICE_WALL: WallSpec = {
  lengthFeet: 100,
  solid: true,
  blocksMove: true,
  sections: { feet: 10, ac: 12, hp: 30, vulnerable: ['fire'] },
  breach: { ability: 'constitution', dice: '5d6', perSlot: '1d6', type: 'cold' },
};

const STORM_ROUNDS: Readonly<Record<number, ZoneRound>> = {
  2: { damage: { dice: '1d6', type: 'acid' } },
  3: { bolts: { count: 6, ability: 'dexterity', dice: '10d6', type: 'lightning' } },
  4: { damage: { dice: '2d6', type: 'bludgeoning' } },
  ...Object.fromEntries(
    [5, 6, 7, 8, 9, 10].map((round) => [
      round,
      { damage: { dice: '1d6', type: 'cold' }, storm: true } as ZoneRound,
    ]),
  ),
};

/**
 * Механика заклинаний сверх машинных полей SRD — по тексту описания
 * каждого из 319 заклинаний. Запись без полей кроме `gm` значит: всё,
 * что система может посчитать, она уже считает по SRD, а остальное — ведущему.
 * Правила чтения записи — `SpellMechanic` в `spell-mechanics.ts`.
 */
export const SPELL_MECHANICS: Readonly<Record<string, SpellMechanic>> = {
  'acid-arrow': {
    override: { missHalf: true },
    delayedDamage: { at: 'TARGET_TURN_END', dice: '2d4', perSlot: '1d4', onlyOnHit: true },
  },
  'acid-splash': { targets: { base: 2 }, targetSpread: { withinFeet: 5, from: 'EACH_OTHER' } },
  aid: { targets: { base: 3 }, hitPointBonus: { flat: 5, perSlot: 5 }, override: { heal: false } },
  alarm: {
    outOfCombat:
      'Время сотворения 1 минута, срок 8 часов; только оповещение о входе — разведка и охрана лагеря, следствий в бою нет.',
  },
  'alter-self': {
    selfOnly: true,
    variants: [
      { key: 'aquatic', modifiers: { mobility: 'alter' } },
      { key: 'appearance', modifiers: { mobility: 'alter' } },
      { key: 'slashing', modifiers: { mobility: 'alter' } },
      { key: 'piercing', modifiers: { mobility: 'alter' } },
      { key: 'bludgeoning', modifiers: { mobility: 'alter' } },
    ],
  },
  'animal-friendship': {
    seen: 'TARGET',
    conditions: ['charmed'],
    targetFilter: { types: ['beast'], maxInt: 3 },
    perceives: ['SEE_CASTER', 'HEAR'],
    endsOnDamage: 'casterSide',
    endsOn: ['HARMED_BY_CASTER_SIDE'],
  },
  'animal-messenger': {
    seen: 'TARGET',
    targetFilter: { types: ['beast'], size: 'TINY' },
    outOfCombat: 'Доставка сообщения зверем за 24 часа — сюжетное, на поле боя следствий нет.',
  },
  'animal-shapes': {
    followUps: [{ kind: 'RESHAPE', economy: 'ACTION', laterTurns: true }],
    notSelf: true,
    targets: { base: 20 },
    seen: 'TARGET',
  },
  'animate-dead': {
    point: true,
  },
  'animate-objects': {
    point: true,
  },
  'antilife-shell': {
    // Барьер ходит с заклинателем; вдавил его в живого — заклинание кончилось.
    zone: {
      aura: 10,
      barrier: {
        crossing: 'IN',
        except: ['undead', 'construct'],
        endsIfPressed: true,
        blocksReach: true,
      },
    },
  },
  'antimagic-field': {
    // Большая механика (§7 разбора): подавление в клетках сферы.
    zone: { aura: 10, antimagic: true },
  },
  'antipathy-sympathy': {
    control: true,
    override: { saveAbility: 'wisdom', area: null },
    variants: [
      { key: 'antipathy', conditions: ['frightened'], repeatSave: true },
      { key: 'sympathy', repeatSave: true },
    ],
  },
  'arcane-eye': {
    outOfCombat:
      'Невидимое око для разведки: перенос зрения, ни урона, ни состояний — разведка вне программы.',
  },
  'arcane-hand': {
    seen: 'POINT',
    zone: { token: {} },
    followUps: [{ kind: 'TOKEN_ATTACK', economy: 'BONUS_ACTION', moveFeet: 60, laterTurns: true }],
    override: {
      attackType: 'MELEE',
      damageType: 'force',
      damageAtSlotLevel: { '5': '4d8', '6': '6d8', '7': '8d8', '8': '10d8', '9': '12d8' },
    },
  },
  'arcane-lock': {
    point: true,
    outOfCombat:
      'Запирает дверь (СЛ взлома +10) — двери и замки на сцене не моделируются, разведка.',
  },
  'arcane-sword': {
    seen: 'POINT',
    zone: { token: {} },
    followUps: [{ kind: 'TOKEN_ATTACK', economy: 'BONUS_ACTION', moveFeet: 20 }],
  },
  'arcanists-magic-aura': { outOfCombat: 'Обманывает предсказания и обнаружение — разведка.' },
  'astral-projection': {
    outOfCombat: 'Сотворение 1 час, путешествие по Астральному плану — вне сцены боя.',
  },
  augury: { outOfCombat: 'Предсказание исхода — ответ ведущего, не механика.' },
  awaken: {
    outOfCombat:
      'Сотворение 8 часов; разум зверю или растению — сюжетное (пробуждённый может потом участвовать в бою обычным статблоком `awakened-tree`/`awakened-shrub`).',
  },
  bane: {
    seen: 'TARGET',
    targets: { base: 3, perSlot: 1 },
    modifiers: { attackDice: '-1d4', saveDice: '-1d4' },
  },
  banishment: {
    seen: 'TARGET',
    targets: { base: 1, perSlot: 1 },
    conditions: ['incapacitated'],
    planar: 'BANISHMENT',
  },
  barkskin: { modifiers: { acMinimum: 16 } },
  'beacon-of-hope': {
    modifiers: { saveAdvantage: ['wisdom'], deathSaveAdvantage: true, healMaximized: true },
    // «Any number of creatures» — потолок входа.
    targets: { base: 20 },
  },
  'bestow-curse': {
    effectTags: ['curse'],
    variants: [
      {
        key: 'str',
        modifiers: { saveDisadvantage: ['strength'], abilityCheckDisadvantage: ['strength'] },
      },
      {
        key: 'dex',
        modifiers: { saveDisadvantage: ['dexterity'], abilityCheckDisadvantage: ['dexterity'] },
      },
      {
        key: 'con',
        modifiers: {
          saveDisadvantage: ['constitution'],
          abilityCheckDisadvantage: ['constitution'],
        },
      },
      {
        key: 'int',
        modifiers: {
          saveDisadvantage: ['intelligence'],
          abilityCheckDisadvantage: ['intelligence'],
        },
      },
      {
        key: 'wis',
        modifiers: { saveDisadvantage: ['wisdom'], abilityCheckDisadvantage: ['wisdom'] },
      },
      {
        key: 'cha',
        modifiers: { saveDisadvantage: ['charisma'], abilityCheckDisadvantage: ['charisma'] },
      },
      { key: 'attacks', modifiers: { ownAttacks: 'DISADVANTAGE', vsSourceOnly: true } },
      { key: 'action' },
      { key: 'necrotic' },
    ],
  },
  'black-tentacles': {
    seen: 'POINT',
    conditions: ['restrained'],
    zone: {
      on: ['ENTER', 'START'],
      conditions: ['restrained'],
      restrainedTakeDamage: true,
      difficult: 2,
      escape: { checks: ['strength', 'dexterity'], economy: 'ACTION' },
    },
  },
  'blade-barrier': {
    zone: {
      on: ['ENTER', 'START'],
      difficult: 2,
      wall: { lengthFeet: 100, cover: 'THREE_QUARTERS' },
    },
    variants: [
      { key: 'line' },
      {
        key: 'ring',
        zone: { wall: { lengthFeet: 100, ringFeet: 30, cover: 'THREE_QUARTERS' } },
      },
    ],
  },
  bless: { targets: { base: 3, perSlot: 1 }, modifiers: { attackDice: '1d4', saveDice: '1d4' } },
  blight: {
    seen: 'TARGET',
    targetFilter: { excludeTypes: ['undead', 'construct'] },
    saveByType: { disadvantage: ['plant'] },
    maxDamageVs: ['plant'],
  },
  'blindness-deafness': {
    seen: 'TARGET',
    targets: { base: 1, perSlot: 1 },
    conditions: ['blinded'],
    repeatSave: true,
    variants: [
      { key: 'blinded', conditions: ['blinded'], repeatSave: true },
      { key: 'deafened', conditions: ['deafened'], repeatSave: true },
    ],
  },
  blink: { planar: 'BLINK' },
  blur: {
    selfOnly: true,
    modifiers: { incoming: 'DISADVANTAGE', sightOnlyIncoming: true },
  },
  'branding-smite': {
    selfOnly: true,
    modifiers: { weaponDamage: { dice: '2d6', type: 'radiant', perSlot: 1 } },
    consumedOnOwnAttack: true,
    // Поражённый светится и не может быть невидимым — эффект переходит на него.
    revealInvisible: true,
    light: { bright: 0, dim: 5, on: 'BEARER' },
    override: { damage: false },
  },
  'burning-hands': {},
  'call-lightning': {
    seen: 'POINT',
    override: { saveAbility: 'dexterity', saveHalfOnSuccess: true },
    followUps: [{ kind: 'RECAST_AREA', economy: 'ACTION' }],
  },
  'calm-emotions': {
    targetFilter: { types: ['humanoid'] },
    control: true,
    variants: [{ key: 'suppress' }, { key: 'indifferent', endsOnDamage: true }],
  },
  'chain-lightning': {
    seen: 'TARGET',
    targets: { base: 4, perSlot: 1 },
    targetSpread: { withinFeet: 30, from: 'PRIMARY' },
  },
  'charm-person': {
    seen: 'TARGET',
    targets: { base: 1, perSlot: 1 },
    conditions: ['charmed'],
    targetFilter: { types: ['humanoid'] },
    targetSpread: { withinFeet: 30, from: 'EACH_OTHER' },
    saveAdvIfHostile: true,
    endsOnDamage: 'casterSide',
    endsOn: ['HARMED_BY_CASTER_SIDE'],
  },
  'chill-touch': {
    modifiers: { noHealing: true },
    until: { who: 'CASTER', at: 'START' },
    // Два срока в одном заклинании — два эффекта на нежити (разбор §4).
    vsTypes: {
      types: ['undead'],
      modifiers: { ownAttacks: 'DISADVANTAGE', vsSourceOnly: true },
      until: { who: 'CASTER', at: 'END' },
    },
  },
  clairvoyance: { outOfCombat: 'Сотворение 10 минут; невидимый сенсор — разведка.', point: true },
  clone: { outOfCombat: 'Сотворение 1 час, клон на случай смерти — вне боя.' },
  cloudkill: {
    zone: {
      on: ['ENTER', 'START'],
      obscure: 'HEAVY',
      // «Poisonous, yellow-green fog» — туман по тексту: его снимает «Уничтожение воды».
      fog: true,
      move: { economy: 'CASTER_TURN_START', feet: 10, direction: 'AWAY_FROM_CASTER' },
      dispersedBy: 'WIND',
    },
  },
  'color-spray': {
    conditions: ['blinded'],
    perceives: ['SEE_CASTER'],
    scripted: true,
    until: { who: 'CASTER', at: 'END' },
  },
  command: {
    mindTurn: 'command',
    targetFilter: { excludeTypes: ['undead'] },
    perceives: ['HEAR'],
    targetSpread: { from: 'EACH_OTHER', withinFeet: 30 },
    seen: 'TARGET',
    targets: { base: 1, perSlot: 1 },
    until: { who: 'TARGET', at: 'END' },
    variants: [
      { key: 'halt' },
      { key: 'approach' },
      { key: 'drop' },
      { key: 'flee' },
      { key: 'grovel' },
      { key: 'other' },
    ],
  },
  commune: { outOfCombat: 'Сотворение 1 минута, три вопроса божеству — ответ ведущего.' },
  'commune-with-nature': { outOfCombat: 'Сотворение 1 минута, сведения о местности — разведка.' },
  'comprehend-languages': { outOfCombat: 'Понимание языков — общение.' },
  compulsion: {
    targetFilter: { canBeCharmed: true },
    perceives: ['HEAR'],
    seen: 'TARGET',
    targets: { base: 20 },
    repeatSave: true,
  },
  'cone-of-cold': {},
  confusion: {
    mindTurn: 'confusion',
    modifiers: { noReactions: true },
    repeatSave: true,
    areaFeetPerSlot: 5,
  },
  'conjure-animals': {
    seen: 'POINT',
    point: true,
  },
  'conjure-celestial': {
    seen: 'POINT',
    point: true,
  },
  'conjure-elemental': {
    point: true,
  },
  'conjure-fey': {
    seen: 'POINT',
    point: true,
  },
  'conjure-minor-elementals': {
    seen: 'POINT',
    point: true,
  },
  'conjure-woodland-beings': {
    seen: 'POINT',
    point: true,
  },
  'contact-other-plane': {
    outOfCombat:
      'Сотворение 1 минута, пять вопросов сущности; самоспасбросок и безумие до долгого отдыха — вне сцены.',
    override: { saveAbility: null },
  },
  // Болезнь действует с попадания; три провала лишь закрепляют её (SRD 5.1).
  contagion: {
    // Спасбросок — не при сотворении, а счётом в конце ходов цели.
    override: { saveAbility: null },
    saveTrack: { ability: 'constitution', successes: 3, failures: 3, onFailures: 'LOCK' },
    effectTags: ['disease'],
    variants: [
      { key: 'blinding', conditions: ['blinded'], modifiers: { saveDisadvantage: ['wisdom'] } },
      {
        key: 'filth',
        modifiers: { saveDisadvantage: ['strength'], attackDisadvantageAbilities: ['strength'] },
      },
      { key: 'fleshRot', modifiers: { vulnerableAll: true } },
      // Смятение «огня разума» (`turnPolicy confusion`) — волна 8в.
      { key: 'mindfire', modifiers: { saveDisadvantage: ['intelligence'] } },
      {
        key: 'seizure',
        modifiers: { saveDisadvantage: ['dexterity'], attackDisadvantageAbilities: ['dexterity'] },
      },
      { key: 'slimyDoom', modifiers: { saveDisadvantage: ['constitution'] } },
    ],
  },
  contingency: { selfOnly: true, scripted: true },
  'continual-flame': { light: { bright: 20, dim: 20, on: 'OBJECT' } },
  'control-water': {
    followUps: [{ kind: 'RECAST_AREA', economy: 'ACTION' }],
    zone: {},
    variants: [
      // Кости и спасбросок SRD — водоворота; расступиться и затопить никого не бьют.
      {
        key: 'part',
        override: { saveAbility: null, damage: false },
        zone: { terrainOverride: { from: ['DEEP_WATER', 'SHALLOW_WATER'], to: null } },
      },
      {
        key: 'flood',
        override: { saveAbility: null, damage: false },
        zone: { terrainOverride: { from: ['SHALLOW_WATER'], to: 'DEEP_WATER' } },
      },
      ...(['north', 'east', 'south', 'west'] as const).map((flow) => ({
        key: flow,
        override: { saveAbility: null, damage: false as const },
        zone: { flow, inTerrain: ['DEEP_WATER', 'SHALLOW_WATER'] as const },
      })),
      // Воронка — 50 футов поверху в центре области и только в глубокой воде.
      {
        key: 'whirlpool',
        conditions: ['restrained'],
        override: { area: { shape: 'CYLINDER', size: 25 } },
        zone: {
          inTerrain: ['DEEP_WATER'],
          on: ['ENTER', 'START'],
          conditions: ['restrained'],
          escape: {
            checks: ['strength'],
            economy: 'ACTION',
            skill: 'athletics',
            disadvantage: true,
          },
        },
      },
    ],
  },
  'control-weather': {
    outOfCombat: 'Сотворение 10 минут, перемена погоды за 1d4×10 минут — вне сцены.',
  },
  counterspell: {
    // Объявление заклинания открывает окно до расхода ячеек и разрешения эффектов.
    reaction: true,
  },
  'create-food-and-water': { outOfCombat: 'Еда и вода — быт.', point: true },
  'create-or-destroy-water': {
    areaFeetPerSlot: 5,
    variants: [
      { key: 'destroy', zone: { dispelsFog: true } },
      { key: 'create' },
      { key: 'drain' },
      { key: 'rain' },
    ],
  },
  'create-undead': {
    point: true,
  },
  creation: {
    outOfCombat: 'Сотворение 1 минута, неживой предмет — предметы сцены не моделируются.',
    point: true,
    override: { area: null },
  },
  'dancing-lights': {
    point: true,
    zone: { move: { economy: 'BONUS_ACTION', feet: 60, points: 4 } },
    light: { bright: 0, dim: 10, on: 'ZONE' },
  },
  darkvision: { modifiers: { senses: { darkvision: 60 } } },
  daylight: {
    light: { bright: 60, dim: 60, on: 'OBJECT' },
    zone: { dispelDarkness: { upToLevel: 3 } },
  },
  'death-ward': {
    trigger: [
      { on: 'WOULD_DROP_TO_0', does: 'SET_HP_1', consume: true },
      { on: 'INSTANT_KILL', does: 'NEGATE', consume: true },
    ],
  },
  // Бусина взрывается, когда заклинание кончится; коснуться её и метнуть —
  // ponytail: в бою этого никто не делает, а ввод был бы свой.
  'delayed-blast-fireball': {
    zone: { token: {} },
    delayedDamage: { at: 'SPELL_END', dice: '12d6', perSlot: '1d6', growsAtCasterTurnEnd: '1d6' },
    followUps: [{ kind: 'DETONATE', economy: 'FREE' }],
  },
  demiplane: { seen: 'POINT', point: true, zone: {} },
  'detect-evil-and-good': { outOfCombat: 'Обнаружение — разведка.' },
  'detect-magic': { outOfCombat: 'Обнаружение — разведка.' },
  'detect-poison-and-disease': { outOfCombat: 'Обнаружение — разведка.' },
  'detect-thoughts': {
    selfOnly: true,
    control: true,
  },
  'dimension-door': {
    teleportFeet: 500,
    override: { damage: false },
  },
  'disguise-self': { outOfCombat: 'Иллюзия внешности — общение и проникновение.' },
  // Предметы и творения силы — Р3 и волна 5б (стен силы ещё нет).
  disintegrate: {
    seen: 'TARGET',
    override: { area: null },
    onKill: 'DUST',
  },
  'dispel-evil-and-good': {
    modifiers: {
      incoming: 'DISADVANTAGE',
      incomingFrom: ['celestial', 'elemental', 'fey', 'fiend', 'undead'],
    },
    selfOnly: true,
    override: { saveAbility: null },
  },
  'dispel-magic': { scripted: true },
  divination: { outOfCombat: 'Ответ о ближайших 7 днях — ведущий.' },
  'divine-favor': {
    modifiers: { weaponDamage: { dice: '1d4', type: 'radiant' } },
    selfOnly: true,
    override: { damage: false },
  },
  'divine-word': {
    targets: { base: 20 },
    perceives: ['HEAR'],
    seen: 'TARGET',
    killThreshold: 20,
    planar: 'DIVINE_WORD',
  },
  'dominate-beast': {
    targetFilter: { types: ['beast'], canBeCharmed: true },
    saveAdvIfHostile: true,
    seen: 'TARGET',
    conditions: ['charmed'],
    saveOnDamage: true,
  },
  'dominate-monster': {
    targetFilter: { canBeCharmed: true },
    saveAdvIfHostile: true,
    seen: 'TARGET',
    conditions: ['charmed'],
    saveOnDamage: true,
  },
  'dominate-person': {
    targetFilter: { types: ['humanoid'], canBeCharmed: true },
    saveAdvIfHostile: true,
    seen: 'TARGET',
    conditions: ['charmed'],
    saveOnDamage: true,
  },
  dream: {
    outOfCombat: 'Сотворение 1 минута, цель спит — послание и кошмар вне сцены.',
    override: { damage: false, saveAbility: null },
  },
  druidcraft: { outOfCombat: 'Мелкие природные эффекты — без следствий.', point: true },
  earthquake: {
    seen: 'POINT',
    override: { saveAbility: 'dexterity' },
    conditions: ['prone'],
    // Постройки и их обрушение — Р3; места трещин — по зерну боя (Р10).
    zone: {
      on: ['CASTER_TURN_END'],
      onCast: true,
      ground: true,
      conditions: ['prone'],
      difficult: 2,
      concentrationSave: { ability: 'constitution', on: ['CASTER_TURN_END'] },
      fissures: true,
    },
  },
  'eldritch-blast': { rays: { byCasterLevel: { '1': 1, '5': 2, '11': 3, '17': 4 }, dice: '1d10' } },
  'enhance-ability': {
    targets: { base: 1, perSlot: 1 },
    variants: [
      {
        key: 'bear',
        temporaryHitPoints: { dice: '2d6' },
        modifiers: { checkAdvantage: ['constitution'] },
      },
      { key: 'bull', modifiers: { checkAdvantage: ['strength'] } },
      { key: 'cat', modifiers: { checkAdvantage: ['dexterity'] } },
      { key: 'eagle', modifiers: { checkAdvantage: ['charisma'] } },
      { key: 'fox', modifiers: { checkAdvantage: ['intelligence'] } },
      { key: 'owl', modifiers: { checkAdvantage: ['wisdom'] } },
    ],
  },
  'enlarge-reduce': {
    seen: 'TARGET',
    modifiers: { saveAdvantage: ['strength'] },
    willingAllies: true,
    variants: [
      {
        key: 'enlarge',
        modifiers: {
          checkAdvantage: ['strength'],
          saveAdvantage: ['strength'],
          weaponDamage: { dice: '1d4', type: 'WEAPON' },
        },
      },
      {
        key: 'reduce',
        modifiers: {
          abilityCheckDisadvantage: ['strength'],
          saveDisadvantage: ['strength'],
          weaponDamage: { dice: '-1d4', type: 'WEAPON' },
        },
      },
    ],
  },
  entangle: {
    conditions: ['restrained'],
    zone: { difficult: 2, ground: true, escape: { checks: ['strength'], economy: 'ACTION' } },
    tags: ['impedingPlants'],
  },
  enthrall: {
    seen: 'TARGET',
    // Помеха Внимательности — ко всем, кроме заклинателя (`vsSourceOnly` здесь не нужен:
    // помеху навыка снимает «против наложившего» само чтение).
    modifiers: { checkDisadvantage: ['perception'] },
    perceives: ['HEAR'],
    saveAdvIfHostile: true,
    targetFilter: { canBeCharmed: true },
    endsOn: ['CASTER_INCAPACITATED'],
  },
  etherealness: { modifiers: { mobility: 'ethereal' }, targets: { base: 1, perSlot: 3 } },
  'expeditious-retreat': { bonusDash: true },
  eyebite: {
    seen: 'TARGET',
    conditions: ['frightened'],
    followUps: [{ kind: 'GAZE', economy: 'ACTION', laterTurns: true }],
    override: { range: '60 feet' },
    variants: [
      { key: 'asleep', conditions: ['unconscious'], endsOnDamage: true },
      { key: 'panicked', conditions: ['frightened'] },
      {
        key: 'sickened',
        modifiers: { ownAttacks: 'DISADVANTAGE', allChecksDisadvantage: true },
        repeatSave: true,
      },
    ],
  },
  fabricate: { outOfCombat: 'Сотворение 10 минут, ремесло — быт.', point: true },
  'faerie-fire': {
    modifiers: { incoming: 'ADVANTAGE', incomingNeedsSight: true },
    revealInvisible: true,
    light: { bright: 0, dim: 10, on: 'BEARER' },
  },
  'faithful-hound': {
    seen: 'POINT',
    point: true,
    zone: { token: { autoAttack: 'CASTER_TURN_START', invisible: true } },
  },
  'false-life': {
    temporaryHitPoints: { dice: '1d4', flat: 4, perSlot: 5 },
    selfOnly: true,
    override: { heal: false },
  },
  fear: {
    mindTurn: 'fear',
    conditions: ['frightened'],
    repeatSave: { at: 'END', when: 'NO_LINE_OF_SIGHT' },
  },
  'feather-fall': {
    // Встроенный ответ окна падения (`FEATHER_FALL`), как «Щит».
    targets: { base: 5 },
    reaction: true,
  },
  // Повтор спасброска раз в 30 дней — вне боя.
  feeblemind: {
    seen: 'TARGET',
    damageIgnoresSave: true,
    modifiers: { abilityScores: { intelligence: 1, charisma: 1 }, cannotCast: true },
    effectTags: ['feeblemind'],
  },
  'find-familiar': {
    point: true,
    variants: [{ key: 'celestial' }, { key: 'fey' }, { key: 'fiend' }],
  },
  'find-steed': { point: true, variants: [{ key: 'celestial' }, { key: 'fey' }, { key: 'fiend' }] },
  'find-the-path': { outOfCombat: 'Путь к месту — разведка.' },
  'find-traps': { outOfCombat: 'Обнаружение ловушек — разведка.', selfOnly: true },
  'finger-of-death': { seen: 'TARGET' },
  'fire-bolt': {},
  'fire-shield': {
    modifiers: { resistances: ['cold'] },
    override: { damage: false, area: null },
    light: { bright: 10, dim: 10, on: 'BEARER' },
    variants: [
      {
        key: 'warm',
        modifiers: { resistances: ['cold'] },
        trigger: [{ on: 'HIT_BY_MELEE', withinFeet: 5, does: { damage: '2d8', type: 'fire' } }],
      },
      {
        key: 'chill',
        modifiers: { resistances: ['fire'] },
        trigger: [{ on: 'HIT_BY_MELEE', withinFeet: 5, does: { damage: '2d8', type: 'cold' } }],
      },
    ],
  },
  'fire-storm': {
    multiArea: { count: 10, contiguous: true },
    override: { area: { shape: 'CUBE', size: 10 } },
  },
  'flame-blade': {
    selfOnly: true,
    bearer: 'CASTER',
    // Атака — не при сотворении, а действием потом (`followUps`); поля
    // атаки нужны ей: ближняя атака заклинанием и кости по кругу ячейки.
    override: { attackType: 'MELEE' },
    light: { bright: 10, dim: 10, on: 'BEARER' },
    followUps: [{ kind: 'REPEAT_ATTACK', economy: 'ACTION' }],
  },
  // Справочник SRD API отдаёт размером цилиндра высоту (40), а буква —
  // «10-foot-radius, 40-foot-high cylinder»: столб накрывал всё в 40 футах.
  'flame-strike': {
    override: { damageTypes: ['fire', 'radiant'], area: { shape: 'CYLINDER', size: 10 } },
  },
  'flaming-sphere': {
    override: {
      saveAbility: 'dexterity',
      saveHalfOnSuccess: true,
      area: { shape: 'SPHERE', size: 5 },
    },
    zone: { on: ['END'], move: { economy: 'BONUS_ACTION', feet: 30, ram: true } },
    light: { bright: 20, dim: 20, on: 'ZONE' },
  },
  'flesh-to-stone': {
    seen: 'TARGET',
    conditions: ['restrained'],
    targetFilter: { flesh: true },
    saveTrack: {
      ability: 'constitution',
      successes: 3,
      failures: 3,
      onFailures: { conditions: ['petrified'] },
    },
  },
  'floating-disk': { seen: 'POINT', outOfCombat: 'Диск для груза — быт.', point: true },
  fly: {
    targets: { base: 1, perSlot: 1 },
    modifiers: { speeds: { fly: 60 } },
    falls: 'FLY',
  },
  forbiddance: {
    // 40 000 кв. футов — квадрат 200×200 от точки.
    override: {
      area: { shape: 'CUBE', size: 200 },
      damageAtSlotLevel: {
        '6': '5d10',
        '7': '5d10',
        '8': '5d10',
        '9': '5d10',
      },
      damageType: 'radiant',
    },
    // Пол до 30 футов вверх: летящий выше «Запрет» не задевает.
    zone: {
      on: ['ENTER', 'START'],
      noSave: true,
      noTeleport: { direction: 'IN' },
      heightFeet: 30,
    },
    variants: FORBIDDANCE_VARIANTS,
  },
  forcecage: {
    zone: {
      barrier: { crossing: 'BOTH', holderBound: true, ejectsPartial: true },
      noTeleport: { direction: 'OUT', save: 'charisma' },
    },
    variants: [
      { key: 'cage' },
      {
        key: 'box',
        override: { area: { shape: 'CUBE', size: 10 } },
        zone: {
          barrier: {
            crossing: 'BOTH',
            holderBound: true,
            ejectsPartial: true,
            seals: { attacks: 'BOTH', spells: 'BOTH' },
          },
        },
      },
    ],
  },
  foresight: {
    modifiers: {
      ownAttacks: 'ADVANTAGE',
      incoming: 'DISADVANTAGE',
      saveAdvantage: [
        'strength',
        'dexterity',
        'constitution',
        'intelligence',
        'wisdom',
        'charisma',
      ],
      checkAdvantage: ['ALL'],
      cannotBeSurprised: true,
    },
  },
  'freedom-of-movement': { modifiers: { mobility: 'freedom' } },
  // Шар можно не бросать сразу: держащий метает его на 40 футов, а через
  // минуту он взрывается в руке. Лёд на воде — Р3 (местность не меняется).
  'freezing-sphere': {
    variants: [
      { key: 'throw' },
      { key: 'hold', delayedDamage: { at: 'SPELL_END', dice: '10d6', perSlot: '1d6' } },
    ],
    followUps: [{ kind: 'THROW', economy: 'ACTION', who: 'BEARER', rangeFeet: 40 }],
  },
  'gaseous-form': {
    modifiers: {
      mobility: 'gas',
      speeds: { fly: 10 },
      cannotCast: true,
      saveAdvantage: ['strength', 'dexterity', 'constitution'],
      resistNonmagical: [
        'acid',
        'bludgeoning',
        'cold',
        'fire',
        'force',
        'lightning',
        'necrotic',
        'piercing',
        'poison',
        'psychic',
        'radiant',
        'slashing',
        'thunder',
      ],
    },
  },
  gate: {
    seen: 'POINT',
    point: true,
    zone: {},
  },
  geas: {
    seen: 'TARGET',
    outOfCombat:
      'Срок 30 дней, служба или запрет; урон за неповиновение раз в день — сюжет. Очарование, если оно важно в бою, переносится как эффект персонажа (`characterEffect`).',
  },
  'gentle-repose': { outOfCombat: 'Сохраняет труп — вне боя.' },
  'giant-insect': {
    point: true,
  },
  glibness: { outOfCombat: 'Проверки Харизмы и обман детекторов лжи — общение.' },
  'globe-of-invulnerability': {
    selfOnly: true,
    zone: { spellShield: { maxLevel: 5, perSlotAbove: 1 } },
  },
  'glyph-of-warding': {
    override: {
      area: { shape: 'SPHERE', size: 20 },
      saveAbility: 'dexterity',
      saveHalfOnSuccess: true,
      damageAtSlotLevel: {
        '3': '5d8',
        '4': '6d8',
        '5': '7d8',
        '6': '8d8',
        '7': '9d8',
        '8': '10d8',
        '9': '11d8',
      },
      damageType: 'thunder',
    },
    zone: { on: ['ENTER'], trap: true, hidden: { check: 'investigation' } },
    variants: [
      ...['acid', 'cold', 'fire', 'lightning', 'thunder'].map((type) => ({
        key: type,
        override: { damageType: type },
      })),
      { key: 'spell', override: { damage: false, saveAbility: null } },
    ],
  },
  goodberry: { selfOnly: true, items: { code: 'goodberry', count: 10 } },
  grease: {
    conditions: ['prone'],
    zone: {
      on: ['ENTER', 'END'],
      onCast: true,
      conditions: ['prone'],
      difficult: 2,
      ground: true,
    },
  },
  'greater-invisibility': { conditions: ['invisible'] },
  // Снижение характеристики — «Слабоумие» (метка `feeblemind`).
  'greater-restoration': {
    removes: {
      choose: 1,
      conditions: ['charmed', 'petrified', 'exhaustion'],
      tags: ['curse', 'feeblemind'],
      options: ['maxHpReduction'],
    },
  },
  'guardian-of-faith': {
    seen: 'POINT',
    zone: { on: ['ENTER'], hostileOnly: true, damageCap: 60 },
  },
  'guards-and-wards': {
    outOfCombat:
      'Оборона здания на 24 часа, сотворение 10 минут; боевые части (туман, паутина) ведущий ставит на сцену заготовкой зон соответствующих заклинаний.',
    override: { area: null },
  },
  guidance: { modifiers: { checkDice: '1d4' } },
  'guiding-bolt': {
    modifiers: { incoming: 'ADVANTAGE' },
    consumedOnIncoming: true,
    until: { who: 'CASTER', at: 'END' },
  },
  'gust-of-wind': {
    lineWidthFeet: 10,
    zone: {
      on: ['START'],
      push: { feet: 15, on: ['START'], save: 'strength', direction: 'ALONG_LINE' },
      approachCost: 2,
      disperses: true,
      move: { economy: 'BONUS_ACTION', rotate: true },
    },
  },
  hallow: {
    // Спасброски от дополнительных эффектов — при входе и в начале хода.
    override: { saveAbility: null },
    zone: HALLOW_ZONE,
    variants: [
      {
        key: 'courage',
        zone: {
          guards: [...(HALLOW_ZONE.guards ?? []), { types: ['*'], conditions: ['frightened'] }],
        },
      },
      {
        key: 'fear',
        // Испуг возникает при входе или в начале хода. На цели сотворения его нет.
        override: { saveAbility: 'charisma' },
        zone: { on: ['ENTER', 'START'], conditions: ['frightened'] },
      },
      { key: 'silence', zone: { silence: true } },
      { key: 'darkness', zone: { obscure: 'HEAVY', magicalDarkness: true } },
      // Свет из центра на 60 футов; тьму «ниже круга ячейки» — до 4-го
      // (ponytail: ячейка выше пятой не учитывается).
      {
        key: 'daylight',
        light: { bright: 60, dim: 0, on: 'ZONE' },
        zone: { dispelDarkness: { upToLevel: 4 } },
      },
      { key: 'interference', zone: { noTeleport: {} } },
      { key: 'none' },
      { key: 'tongues' },
      { key: 'rest' },
      ...(['protection', 'vulnerability'] as const).flatMap((kind) =>
        [
          'acid',
          'cold',
          'fire',
          'force',
          'lightning',
          'necrotic',
          'poison',
          'psychic',
          'radiant',
          'thunder',
        ].map(
          (type): SpellVariant => ({
            key: `${kind}-${type}`,
            zone: { on: ['ENTER', 'START'], energy: { type, kind } },
          }),
        ),
      ),
    ],
  },
  'hallucinatory-terrain': {
    outOfCombat:
      'Сотворение 10 минут, иллюзия местности на сутки — обман путников; физически не меняет проходимость.',
  },
  harm: {
    seen: 'TARGET',
    damageFloor: 1,
    maxHpReduction: { onFailOnly: true },
    effectTags: ['disease'],
  },
  haste: {
    seen: 'TARGET',
    modifiers: { acBonus: 2, speedMultiplier: 2, saveAdvantage: ['dexterity'] },
  },
  // «Слабоумие» кончается и «Исцелением» (его текст).
  heal: {
    seen: 'TARGET',
    removesConditions: ['blinded', 'deafened'],
    removes: { tags: ['disease', 'feeblemind'] },
    targetFilter: { excludeTypes: ['construct', 'undead'] },
  },
  'heat-metal': {
    seen: 'TARGET',
    // Урон без броска; спасбросок — после урона, за удержание предмета.
    override: { saveAbility: null },
    targetFilter: { metalGear: true },
    followUps: [{ kind: 'REPEAT_DAMAGE', economy: 'BONUS_ACTION', laterTurns: true }],
    gearSave: {
      ability: 'constitution',
      modifiers: { ownAttacks: 'DISADVANTAGE' },
      until: { who: 'CASTER', at: 'START' },
    },
  },
  // Окно `damagedBy`: цель — нанёсший урон (план w8, §5.2).
  'hellish-rebuke': { reaction: true },
  'heroes-feast': {
    targets: { base: 12 },
    modifiers: { saveAdvantage: ['wisdom'], damageImmunities: ['poison'] },
    conditionImmunities: ['frightened', 'poisoned'],
    removes: { conditions: ['poisoned'], tags: ['disease', 'poison'] },
    removesConditions: ['frightened', 'poisoned'],
    override: { heal: false },
  },
  heroism: {
    removesConditions: ['frightened'],
    temporaryHitPointsEachTurn: { addModifier: true },
    conditionImmunities: ['frightened'],
  },
  'hideous-laughter': {
    seen: 'TARGET',
    conditions: ['prone', 'incapacitated'],
    repeatSave: true,
    saveOnDamage: 'ADVANTAGE',
    modifiers: { cannotStand: true },
    targetFilter: { minInt: 5 },
  },
  'hold-monster': {
    seen: 'TARGET',
    targets: { base: 1, perSlot: 1 },
    conditions: ['paralyzed'],
    repeatSave: true,
    targetFilter: { excludeTypes: ['undead'] },
    targetSpread: { withinFeet: 30, from: 'EACH_OTHER' },
  },
  'hold-person': {
    seen: 'TARGET',
    targets: { base: 1, perSlot: 1 },
    conditions: ['paralyzed'],
    repeatSave: true,
    targetFilter: { types: ['humanoid'] },
    targetSpread: { withinFeet: 30, from: 'EACH_OTHER' },
  },
  'holy-aura': {
    modifiers: {
      saveAdvantage: [
        'strength',
        'dexterity',
        'constitution',
        'intelligence',
        'wisdom',
        'charisma',
      ],
      incoming: 'DISADVANTAGE',
    },
    // Цели — по выбору заклинателя в 30 футах, не область.
    override: { area: null, range: '30 feet' },
    targets: { base: 12 },
    light: { bright: 0, dim: 5, on: 'BEARER' },
    trigger: [
      {
        on: 'HIT_BY_MELEE',
        attackerTypes: ['fiend', 'undead'],
        does: { save: 'constitution', conditions: ['blinded'] },
      },
    ],
  },
  'hypnotic-pattern': {
    targetFilter: { canBeCharmed: true },
    conditions: ['charmed', 'incapacitated'],
    modifiers: { speedMultiplier: 0 },
    override: { area: { shape: 'CUBE', size: 30 } },
    endsOnDamage: true,
  },
  'ice-storm': {
    override: { damageTypes: ['bludgeoning', 'cold'] },
    zone: { difficult: 2, ground: true, lasts: 'CASTER_NEXT_TURN_END' },
  },
  identify: { outOfCombat: 'Свойства предмета — вне боя.' },
  'illusory-script': { outOfCombat: 'Тайнопись — вне боя.' },
  imprisonment: {
    seen: 'TARGET',
    conditions: ['restrained'],
    control: true,
    variants: [
      { key: 'chains', conditions: ['restrained'] },
      { key: 'slumber', conditions: ['unconscious'] },
      { key: 'burial' },
      { key: 'hedged-prison' },
      { key: 'minimus' },
    ],
  },
  'incendiary-cloud': {
    zone: {
      on: ['ENTER', 'END'],
      onCast: true,
      obscure: 'HEAVY',
      move: { economy: 'CASTER_TURN_START', feet: 10, direction: 'AWAY_FROM_CASTER' },
      dispersedBy: 'WIND',
    },
  },
  'insect-plague': {
    zone: { on: ['ENTER', 'END'], onCast: true, obscure: 'LIGHT', difficult: 2 },
  },
  'instant-summons': { outOfCombat: 'Вызов предмета в руку — предметы вне механики.' },
  invisibility: {
    targets: { base: 1, perSlot: 1 },
    conditions: ['invisible'],
    endsWhenBearerAttacks: true,
  },
  'irresistible-dance': {
    targetFilter: { canBeCharmed: true },
    seen: 'TARGET',
    modifiers: {
      speedMultiplier: 0,
      saveDisadvantage: ['dexterity'],
      ownAttacks: 'DISADVANTAGE',
      incoming: 'ADVANTAGE',
    },
  },
  jump: { modifiers: { mobility: 'jump' } },
  knock: { outOfCombat: 'Открывает замок — двери вне механики.', point: true, seen: 'POINT' },
  'legend-lore': { outOfCombat: 'Знание преданий — вне боя.' },
  'lesser-restoration': {
    removes: {
      choose: 1,
      conditions: ['blinded', 'deafened', 'paralyzed', 'poisoned'],
      tags: ['disease'],
    },
  },
  levitate: {
    seen: 'TARGET',
    // Спасбросок Телосложения — только у несогласного.
    override: { saveAbility: 'constitution' },
    willingAllies: true,
    modifiers: { levitating: true },
    falls: 'LEVITATE',
  },
  light: {
    // Спасбросок Ловкости — только у враждебного носителя предмета.
    willingAllies: true,
    light: { bright: 20, dim: 20, on: 'OBJECT' },
  },
  'locate-animals-or-plants': { outOfCombat: 'Поиск — разведка.' },
  'locate-creature': { outOfCombat: 'Поиск — разведка.' },
  'locate-object': { outOfCombat: 'Поиск — разведка.' },
  longstrider: { targets: { base: 1, perSlot: 1 }, modifiers: { speedBonusFeet: 10 } },
  'mage-armor': {
    modifiers: { acBase: 13 },
    targetFilter: { noArmor: true },
    endsOn: ['ARMOR_DONNED'],
  },
  'mage-hand': { outOfCombat: 'Атаковать не может, предметы сцены не моделируются.', point: true },
  'magic-circle': {
    seen: 'POINT',
    override: { saveAbility: null },
    variants: MAGIC_CIRCLE_VARIANTS,
  },
  'magic-jar': {
    control: true,
    notSelf: true,
    seen: 'TARGET',
    targetFilter: { types: ['humanoid'] },
    override: { range: '100 feet' },
  },
  'magic-missile': {
    seen: 'TARGET',
    targets: { base: 3, perSlot: 1 },
    rays: { base: 3, perSlot: 1, dice: '1d4 + 1' },
  },
  'magic-mouth': { outOfCombat: 'Говорящие уста — сюжет.', point: true },
  'magic-weapon': {
    weaponEnchant: { attack: 1, damage: 1, bySlot: { 4: 2, 6: 3 }, magical: true },
  },
  'magnificent-mansion': { outOfCombat: 'Убежище — вне сцены.' },
  'major-image': {
    seen: 'POINT',
    point: true,
    permanentFromSlot: 6,
    override: { area: { shape: 'CUBE', size: 20 } },
    zone: {
      illusion: { physicalReveals: true },
      move: { economy: 'ACTION', withinRange: true },
    },
  },
  'mass-cure-wounds': {
    targets: { base: 6 },
    override: { area: null },
    targetFilter: { excludeTypes: ['undead', 'construct'] },
    targetSpread: { withinFeet: 30, from: 'POINT' },
  },
  'mass-heal': {
    seen: 'TARGET',
    removesConditions: ['blinded', 'deafened'],
    healPool: { total: 700, distribute: 'CASTER' },
    targetFilter: { excludeTypes: ['undead', 'construct'] },
    removes: { tags: ['disease'] },
    targets: { base: 12 },
  },
  'mass-healing-word': {
    seen: 'TARGET',
    targets: { base: 6 },
    targetFilter: { excludeTypes: ['undead', 'construct'] },
  },
  'mass-suggestion': {
    targetFilter: { canBeCharmed: true },
    perceives: ['HEAR'],
    seen: 'TARGET',
    targets: { base: 12 },
    endsOnDamage: 'casterSide',
  },
  maze: {
    seen: 'TARGET',
    planar: 'MAZE',
  },
  'meld-into-stone': {
    point: true,
  },
  mending: { outOfCombat: 'Починка — вне боя.' },
  message: { outOfCombat: 'Шёпот — общение.' },
  'meteor-swarm': {
    seen: 'POINT',
    multiArea: { count: 4 },
    override: { damageTypes: ['fire', 'bludgeoning'] },
  },
  'mind-blank': {
    modifiers: { damageImmunities: ['psychic'] },
    conditionImmunities: ['charmed'],
  },
  'minor-illusion': {
    point: true,
    override: { area: { shape: 'CUBE', size: 5 } },
    zone: { illusion: { physicalReveals: true } },
  },
  'mirage-arcane': { outOfCombat: 'Иллюзия местности на 10 дней — вне сцены.' },
  'mirror-image': {
    bearer: 'CASTER',
    duplicates: { count: 3 },
  },
  mislead: {
    conditions: ['invisible'],
    endsWhenBearerAttacks: true,
    selfOnly: true,
    // Переключение чувств тратит бонусное действие, движение — обычное.
    zone: { double: true, move: { economy: 'ACTION', speedTimes: 2 } },
  },
  'misty-step': { seen: 'POINT', teleportFeet: 30 },
  'modify-memory': {
    targetFilter: { canBeCharmed: true },
    seen: 'TARGET',
    conditions: ['charmed', 'incapacitated'],
    saveAdvIfHostile: true,
    endsOnDamage: true,
    endsOn: ['TARGETED_BY_SPELL'],
  },
  moonbeam: {
    // Тусклый свет на клетках луча; сдвиг действием на 60 фт — не «вход» (Р14).
    zone: { on: ['ENTER', 'START'], move: { economy: 'ACTION', feet: 60 }, heightFeet: 40 },
    light: { bright: 0, dim: 0, on: 'ZONE' },
  },
  'move-earth': {
    outOfCombat: 'Перекройка земли раз в 10 минут — вне боя.',
    point: true,
    override: { area: null },
  },
  nondetection: { outOfCombat: 'Защита от прорицаний — вне боя.' },
  'pass-without-trace': {
    selfOnly: true,
    // Аура 30 футов: союзники в ней получают +10 к Скрытности (читает проверка).
    modifiers: { checkBonus: { stealth: 10 } },
  },
  passwall: {
    seen: 'POINT',
    point: true,
    // Проход шириной в клетку, глубиной 20 футов — от клетки прицела прочь от заклинателя.
    zone: { terrainOverride: { from: ['WALL'], to: null, depthFeet: 20 } },
  },
  'phantasmal-killer': {
    seen: 'TARGET',
    conditions: ['frightened'],
    repeatSave: {
      at: 'START',
      ability: 'wisdom',
      onFail: { damage: '4d10', type: 'psychic', perSlot: '1d10' },
    },
    override: { damage: false },
  },
  'phantom-steed': { point: true },
  'planar-ally': {
    outOfCombat:
      'Сотворение 10 минут, торг о службе — сюжет; пришедший союзник выходит в бой обычным участником.',
    point: true,
  },
  'planar-binding': { outOfCombat: 'Сотворение 1 час — вне боя.' },
  'plane-shift': {
    planar: 'SHIFT',
  },
  'plant-growth': {
    point: true,
    // Вариант «за действие»: заросли сферой 100 фт, шаг вчетверо; восьмичасовой
    // вариант — вне боя. Стены, пропасти, лава и глубокая вода не зарастают.
    override: { area: { shape: 'SPHERE', size: 100 } },
    zone: { difficult: 4, ground: true },
    tags: ['impedingPlants'],
  },
  polymorph: {
    willingAllies: true,
    seen: 'TARGET',
  },
  'power-word-kill': { seen: 'TARGET', killThreshold: 100 },
  'power-word-stun': {
    seen: 'TARGET',
    conditions: ['stunned'],
    repeatSave: 'constitution',
    hpThreshold: 150,
  },
  'prayer-of-healing': {
    seen: 'TARGET',
    targetFilter: { excludeTypes: ['undead', 'construct'] },
    override: { area: null },
    targets: { base: 6 },
  },
  prestidigitation: { outOfCombat: 'Фокусы — без следствий.', point: true },
  'prismatic-spray': {
    saveTrack: {
      ability: 'constitution',
      successes: 3,
      failures: 3,
      onFailures: { conditions: ['petrified'] },
    },
  },
  'prismatic-wall': {
    seen: 'POINT',
    light: { bright: 100, dim: 100, on: 'ZONE' },
    // Индиго: опутан и Телосложение в конце каждого своего хода — три успеха
    // освобождают, три провала — окаменел насовсем (эффект счёта без срока).
    saveTrack: {
      ability: 'constitution',
      successes: 3,
      failures: 3,
      onFailures: { conditions: ['petrified'] },
    },
    zone: {
      beyondAntimagic: true,
      // Стена в 30 футов высотой: летящий выше пролетает над ней.
      heightFeet: 30,
      on: ['ENTER', 'START'],
      noSave: true,
      wall: { lengthFeet: 90, opaque: true, prismatic: true },
    },
    variants: [
      { key: 'line' },
      {
        key: 'sphere',
        zone: { wall: { lengthFeet: 90, ringFeet: 15, opaque: true, prismatic: true } },
      },
    ],
  },
  'private-sanctum': { outOfCombat: 'Охрана помещения на сутки — разведка и защита.' },
  // Пламя в руке светит, пока его не бросят: бросок — атака, и заклинание
  // кончается. Бросить можно сразу, сотворением по цели, или «as an action
  // on a later turn» — не в ход сотворения (ревью 8б, М4).
  'produce-flame': {
    override: { range: '30 feet' },
    bearer: 'CASTER',
    light: { bright: 10, dim: 10, on: 'BEARER' },
    followUps: [{ kind: 'HURL', economy: 'ACTION', endsSpell: true, laterTurns: true }],
  },
  'programmed-illusion': {
    outOfCombat:
      'Иллюзия по условию — заготовка обмана; в бою — та же иллюзия, что и `major-image`, а её восприятие NPC — игра ведущего.',
  },
  'project-image': {
    point: true,
    zone: { double: true, move: { economy: 'ACTION', speedTimes: 2 } },
  },
  'protection-from-energy': {
    modifiers: { resistances: ['fire'] },
    variants: [
      { key: 'acid', modifiers: { resistances: ['acid'] } },
      { key: 'cold', modifiers: { resistances: ['cold'] } },
      { key: 'fire', modifiers: { resistances: ['fire'] } },
      { key: 'lightning', modifiers: { resistances: ['lightning'] } },
      { key: 'thunder', modifiers: { resistances: ['thunder'] } },
    ],
  },
  'protection-from-evil-and-good': {
    modifiers: {
      incoming: 'DISADVANTAGE',
      incomingFrom: ['aberration', 'celestial', 'elemental', 'fey', 'fiend', 'undead'],
      conditionImmunitiesFrom: {
        conditions: ['charmed', 'frightened'],
        sourceTypes: ['aberration', 'celestial', 'elemental', 'fey', 'fiend', 'undead'],
      },
    },
  },
  'protection-from-poison': {
    removes: { choose: 1, conditions: ['poisoned'], tags: ['poison'] },
    modifiers: { resistances: ['poison'], saveAdvantageVs: ['poisoned'] },
  },
  'purify-food-and-drink': { outOfCombat: 'Очищение еды — быт.', point: true },
  'raise-dead': { scripted: true },
  'ray-of-enfeeblement': {
    repeatSave: 'constitution',
    modifiers: { weaponDamageMultiplier: { ability: 'strength', factor: 0.5 } },
  },
  'ray-of-frost': { modifiers: { speedBonusFeet: -10 }, until: { who: 'CASTER', at: 'START' } },
  // Конечности отрастают за 2 минуты — вне боя.
  regenerate: { healEachTurn: { flat: 1 } },
  reincarnate: { outOfCombat: 'Сотворение 1 час — вне боя.' },
  // Проклятые предметы — Р3.
  'remove-curse': { removes: { tags: ['curse'] } },
  'resilient-sphere': {
    modifiers: { enclosed: true, speedMultiplier: 0.5 },
  },
  resistance: { modifiers: { saveDice: '1d4' }, consumedOnSave: true },
  resurrection: { scripted: true },
  'reverse-gravity': { modifiers: { levitating: true } },
  revivify: { revive: { withinRounds: 10, hp: 1 } },
  'rope-trick': {
    point: true,
    zone: {},
  },
  'sacred-flame': { seen: 'TARGET', ignoresCover: true },
  sanctuary: { endsWhenBearerAttacks: true, sanctuary: true },
  'scorching-ray': {
    targets: { base: 3, perSlot: 1 },
    rays: { base: 3, perSlot: 1, dice: '2d6' },
    override: { attackType: 'RANGED' },
  },
  scrying: { outOfCombat: 'Сотворение 10 минут — разведка.' },
  'secret-chest': { outOfCombat: 'Сундук в Эфире — быт.', point: true },
  'see-invisibility': { modifiers: { senses: { seeInvisible: true } } },
  seeming: {
    seen: 'TARGET',
    // Любое число видимых существ в радиусе, в пределах одного запроса CastInput.
    targets: { base: 20 },
    outOfCombat: 'Иллюзорная внешность — проникновение.',
  },
  sending: { outOfCombat: 'Послание вдаль — общение.' },
  sequester: { outOfCombat: 'Сокрытие в подвешенной анимации — вне сцены.' },
  shapechange: {
    selfOnly: true,
    followUps: [{ kind: 'RESHAPE', economy: 'ACTION' }],
  },
  shatter: { saveByType: { disadvantage: 'INORGANIC' } },
  shield: {
    selfOnly: true,
    modifiers: { acBonus: 5, immuneSpells: ['magic-missile'] },
    reaction: true,
    until: { who: 'CASTER', at: 'START' },
  },
  'shield-of-faith': { modifiers: { acBonus: 2 } },
  shillelagh: {
    selfOnly: true,
    weaponEnchant: {
      weapons: ['club', 'quarterstaff'],
      ability: 'SPELLCASTING',
      die: 'd8',
      magical: true,
    },
  },
  'shocking-grasp': {
    modifiers: { noReactions: true },
    advantageIf: { targetArmor: 'METAL' },
    until: { who: 'TARGET', at: 'START' },
  },
  silence: { zone: { silence: true } },
  'silent-image': {
    point: true,
    zone: {
      illusion: { physicalReveals: true },
      move: { economy: 'ACTION', withinRange: true },
    },
  },
  simulacrum: { point: true },
  'sleet-storm': {
    override: { saveAbility: 'dexterity' },
    zone: {
      on: ['ENTER', 'START'],
      conditions: ['prone'],
      obscure: 'HEAVY',
      difficult: 2,
      ground: true,
      concentrationSave: { ability: 'constitution', on: ['ENTER', 'START'] },
    },
  },
  slow: {
    targets: { base: 6 },
    modifiers: {
      speedMultiplier: 0.5,
      acPenalty: 2,
      noReactions: true,
      saveByAbility: { dexterity: -2 },
    },
    repeatSave: true,
    override: { area: null },
  },
  'speak-with-animals': { outOfCombat: 'Разговор со зверями — общение.' },
  'speak-with-dead': { outOfCombat: 'Пять вопросов трупу — разведка.', point: true },
  'speak-with-plants': {
    // Расспросы растений — вне боя; заросли расчищаются или растут, растения
    // «Опутывания» отпускают пленников.
    zone: { releases: ['entangle'] },
    variants: [
      { key: 'clear', zone: { terrainOverride: { from: ['UNDERBRUSH'], to: null } } },
      { key: 'overgrow', zone: { terrainOverride: { from: ['NONE'], to: 'UNDERBRUSH' } } },
    ],
  },
  'spider-climb': { modifiers: { mobility: 'climb' } },
  'spike-growth': {
    zone: {
      difficult: 2,
      ground: true,
      perMove: { dice: '2d4', perFeet: 5, type: 'piercing' },
      hidden: { check: 'perception' },
    },
    tags: ['impedingPlants'],
  },
  'spirit-guardians': {
    override: {
      saveAbility: 'wisdom',
      saveHalfOnSuccess: true,
      damageType: 'radiant',
      damageAtSlotLevel: {
        '3': '3d8',
        '4': '4d8',
        '5': '5d8',
        '6': '6d8',
        '7': '7d8',
        '8': '8d8',
        '9': '9d8',
      },
    },
    zone: {
      on: ['ENTER', 'START'],
      aura: 15,
      hostileOnly: true,
      // «Speed is halved» — смена скорости, а не трудность (пройденное вычитается).
      inside: { speedMultiplier: 0.5, hostileOnly: true },
    },
  },
  'spiritual-weapon': {
    zone: { token: {} },
    followUps: [{ kind: 'TOKEN_ATTACK', economy: 'BONUS_ACTION', moveFeet: 20 }],
  },
  'stone-shape': {
    point: true,
    outOfCombat:
      'Придание формы камню — местность вне боя (при надобности ведущий правит слой местности в редакторе сцены).',
  },
  stoneskin: {
    modifiers: { resistNonmagical: ['bludgeoning', 'piercing', 'slashing'] },
  },
  'storm-of-vengeance': {
    seen: 'POINT',
    // Глухота — у варианта: варианты задают свои состояния, общее теряется.
    conditionRounds: 50,
    // Высота облака (5000 фт) — без высоты: вся сцена «под облаком» (§7 разбора).
    zone: { rounds: STORM_ROUNDS },
    variants: [
      { key: 'gathering', conditions: ['deafened'] },
      {
        key: 'storm',
        internal: true,
        zone: {
          rounds: STORM_ROUNDS,
          obscure: 'HEAVY',
          difficult: 2,
          disperses: true,
          concentrationSave: { ability: 'constitution', dc: 10, on: ['START'] },
        },
      },
    ],
  },
  suggestion: {
    targetFilter: { canBeCharmed: true },
    perceives: ['HEAR'],
    seen: 'TARGET',
    endsOnDamage: 'casterSide',
  },
  sunbeam: {
    conditions: ['blinded'],
    until: { who: 'CASTER', at: 'START' },
    saveByType: { disadvantage: ['undead', 'ooze'] },
    light: { bright: 30, dim: 30, on: 'BEARER' },
    followUps: [{ kind: 'RECAST_AREA', economy: 'ACTION' }],
  },
  sunburst: {
    conditions: ['blinded'],
    repeatSave: true,
    saveByType: { disadvantage: ['undead', 'ooze'] },
    // Мгновенно и без следа: снимает магическую тьму в области.
    zone: { dispelDarkness: 'ALL' },
  },
  symbol: {
    override: { area: { shape: 'CUBE', size: 10 }, saveAbility: 'constitution' },
    zone: { on: ['ENTER', 'END'], trap: true, hidden: { check: 'investigation' } },
    variants: [
      {
        key: 'death',
        override: {
          saveAbility: 'constitution',
          saveHalfOnSuccess: true,
          damageAtSlotLevel: { '7': '10d10', '8': '10d10', '9': '10d10' },
          damageType: 'necrotic',
        },
      },
      {
        key: 'discord',
        override: { saveAbility: 'constitution' },
        modifiers: { ownAttacks: 'DISADVANTAGE', allChecksDisadvantage: true },
        zone: { conditionRounds: 10 },
      },
      { key: 'hopelessness', override: { saveAbility: 'charisma' }, zone: { conditionRounds: 10 } },
      {
        key: 'insanity',
        override: { saveAbility: 'intelligence' },
        conditions: ['incapacitated'],
        zone: { conditions: ['incapacitated'], conditionRounds: 10 },
      },
      // Боль, оглушение, страх — минута; сон — десять минут, и урон будит.
      {
        key: 'pain',
        conditions: ['incapacitated'],
        override: { saveAbility: 'constitution' },
        zone: { conditions: ['incapacitated'], conditionRounds: 10 },
      },
      {
        key: 'sleep',
        conditions: ['unconscious'],
        override: { saveAbility: 'wisdom' },
        zone: { conditions: ['unconscious'], conditionRounds: 100 },
      },
      {
        key: 'stunning',
        conditions: ['stunned'],
        override: { saveAbility: 'wisdom' },
        zone: { conditions: ['stunned'], conditionRounds: 10 },
      },
      {
        key: 'fear',
        conditions: ['frightened'],
        override: { saveAbility: 'wisdom' },
        zone: { conditions: ['frightened'], conditionRounds: 10 },
      },
    ],
  },
  telekinesis: {
    override: { area: null },
    followUps: [{ kind: 'TELEKINESIS', economy: 'ACTION', laterTurns: true }],
    until: { who: 'CASTER', at: 'END' },
    conditions: ['restrained'],
    seen: 'TARGET',
  },
  'telepathic-bond': {
    targets: { base: 8 },
    targetFilter: { minInt: 3 },
    outOfCombat: 'Телепатическая связь — общение (переговоры в бою не механика).',
  },
  teleport: {
    targets: { base: 8 },
    seen: 'TARGET',
    override: { area: null },
  },
  'teleportation-circle': {
    zone: {},
    point: true,
    override: { area: null },
  },
  thaumaturgy: { outOfCombat: 'Знамения — без следствий.', point: true },
  'time-stop': { scripted: true },
  'tiny-hut': {
    zone: {
      barrier: {
        crossing: 'IN',
        insidersPass: true,
        opaqueFromOutside: true,
        seals: { attacks: 'IN', spells: 'BOTH' },
        endsIfHolderLeaves: true,
        fits: { creatures: 9, largest: 'MEDIUM' },
      },
    },
  },
  tongues: { outOfCombat: 'Понимание языков — общение.' },
  'transport-via-plants': { point: true, zone: {} },
  'tree-stride': { scripted: true },
  'true-polymorph': {
    willingAllies: true,
    override: { saveAbility: 'wisdom' },
    seen: 'TARGET',
  },
  'true-resurrection': { scripted: true },
  'true-seeing': { modifiers: { senses: { truesight: 120 } } },
  'true-strike': {
    modifiers: { ownAttacks: 'ADVANTAGE', vsSourceOnly: 'TARGET' },
    consumedOnOwnAttack: true,
    activeFrom: 'CASTER_NEXT_TURN',
    bearer: 'CASTER',
    until: { who: 'CASTER', at: 'END' },
  },
  'unseen-servant': {
    outOfCombat: 'Слуга не атакует, действует с предметами (вне механики) — быт.',
    point: true,
  },
  'vampiric-touch': {
    override: { range: 'Touch' },
    lifesteal: 0.5,
    followUps: [{ kind: 'REPEAT_ATTACK', economy: 'ACTION' }],
  },
  'vicious-mockery': {
    seen: 'TARGET',
    modifiers: { ownAttacks: 'DISADVANTAGE' },
    consumedOnOwnAttack: true,
    // «Need not understand» — язык не проверяется, только слух.
    perceives: ['HEAR'],
    until: { who: 'TARGET', at: 'END' },
  },
  'wall-of-fire': {
    // Горячая сторона бьёт без спасброска — по букве SRD (разбор писал «Лов»).
    zone: {
      on: ['ENTER', 'END'],
      onCast: true,
      noSave: true,
      wall: { lengthFeet: 60, opaque: true, hotSide: { withinFeet: 10, side: 'LEFT' } },
    },
    variants: [
      { key: 'line-left' },
      {
        key: 'line-right',
        zone: {
          wall: { lengthFeet: 60, opaque: true, hotSide: { withinFeet: 10, side: 'RIGHT' } },
        },
      },
      {
        key: 'ring-out',
        zone: {
          wall: {
            lengthFeet: 60,
            ringFeet: 10,
            opaque: true,
            hotSide: { withinFeet: 10, side: 'OUT' },
          },
        },
      },
      {
        key: 'ring-in',
        zone: {
          wall: {
            lengthFeet: 60,
            ringFeet: 10,
            opaque: true,
            hotSide: { withinFeet: 10, side: 'IN' },
          },
        },
      },
    ],
  },
  'wall-of-force': {
    point: true,
    // Неуязвима, не рассеивается; уничтожает её «Распад» — волна 8.
    zone: { wall: { lengthFeet: 100, solid: true, blocksMove: true } },
    variants: [
      { key: 'panels' },
      {
        key: 'dome',
        zone: { wall: { lengthFeet: 100, ringFeet: 10, solid: true, blocksMove: true } },
      },
    ],
  },
  'wall-of-ice': {
    // Холодный воздух прорванной секции — срабатывание на входе, только там.
    zone: { on: ['ENTER'], onCast: true, wall: ICE_WALL },
    variants: [
      { key: 'panels' },
      {
        key: 'dome',
        zone: { on: ['ENTER'], onCast: true, heightFeet: 10, wall: { ...ICE_WALL, ringFeet: 10 } },
      },
      {
        key: 'sphere',
        zone: { on: ['ENTER'], onCast: true, heightFeet: 20, wall: { ...ICE_WALL, ringFeet: 10 } },
      },
    ],
  },
  'wall-of-stone': {
    point: true,
    zone: { beyondAntimagic: true, wall: stonePanels(false, false) },
    variants: [
      { key: 'panels' },
      { key: 'thin', zone: { wall: stonePanels(true, false) } },
      ...(['span', 'thinSpan'] as const).map((key) => ({
        key,
        zone: {
          wall: stonePanels(key === 'thinSpan', true),
          terrainOverride: {
            from: ['CHASM', 'DEEP_WATER', 'SHALLOW_WATER', 'LAVA', 'MUD', 'RUBBLE', 'UNDERBRUSH'],
            to: null,
          },
        },
      })),
    ],
  },
  'wall-of-thorns': {
    zone: {
      on: ['ENTER', 'END'],
      onCast: true,
      damageType: 'slashing',
      difficult: 4,
      wall: { lengthFeet: 60, opaque: true },
    },
    variants: [
      { key: 'line' },
      { key: 'ring', zone: { wall: { lengthFeet: 60, ringFeet: 10, opaque: true } } },
    ],
  },
  'warding-bond': {
    modifiers: {
      acBonus: 1,
      resistances: [
        'acid',
        'bludgeoning',
        'cold',
        'fire',
        'force',
        'lightning',
        'necrotic',
        'piercing',
        'poison',
        'psychic',
        'radiant',
        'slashing',
        'thunder',
      ],
      saveBonus: 1,
    },
    trigger: [{ on: 'BEARER_DAMAGED', does: 'CASTER_TAKES_SAME', whileWithinFeetOfCaster: 60 }],
  },
  'water-breathing': {
    seen: 'TARGET',
    outOfCombat: 'Дыхание под водой — подводной среды на сцене нет (глубокая вода непроходима).',
    targets: { base: 10 },
  },
  'water-walk': { seen: 'TARGET', targets: { base: 10 }, modifiers: { mobility: 'water' } },
  web: {
    override: { saveAbility: 'dexterity' },
    conditions: ['restrained'],
    // Без onCast (разбор §3): при сотворении спасброска нет, только вход и начало хода.
    zone: {
      on: ['ENTER', 'START'],
      conditions: ['restrained'],
      difficult: 2,
      obscure: 'LIGHT',
      escape: { checks: ['strength'], economy: 'ACTION' },
      // Волна 5б: огонь выжигает клетку, начавший ход в огне — 2к4 огня.
      flammable: { dice: '2d4', type: 'fire' },
    },
  },
  weird: {
    conditions: ['frightened'],
    repeatSave: {
      at: 'START',
      ability: 'wisdom',
      onFail: { damage: '4d10', type: 'psychic' },
    },
  },
  'wind-walk': {
    seen: 'TARGET',
    targets: { base: 11 },
    modifiers: {
      mobility: 'wind',
      noReactions: true,
      speeds: { fly: 300 },
      cannotCast: true,
      resistNonmagical: ['bludgeoning', 'piercing', 'slashing'],
    },
  },
  'wind-wall': {
    zone: {
      disperses: true,
      wall: { lengthFeet: 50, blocksFlyingUpTo: 'SMALL', deflects: 'NONMAGICAL_AMMO' },
    },
  },
  wish: { scripted: true },
  'word-of-recall': {
    targets: { base: 5 },
    override: { area: null },
  },
  'zone-of-truth': { outOfCombat: 'Невозможность лгать — допрос и общение.' },
  /*
   * Всё боевое у этих заклинаний считают поля SRD или код службы («Сон» —
   * пул хитов, «Метка охотника» — эффект, «Тьма» и «Туман» — зоны): запись
   * пустая, но есть — тест полноты отличает её от забытой.
   */
  'circle-of-death': {},
  'cure-wounds': { targetFilter: { excludeTypes: ['undead', 'construct'] } },
  darkness: {
    // Тьма — свой слой обзора: дьявольское и истинное зрение её пробивают,
    // а сотворение снимает свет заклинаний до 2-го круга в пересечении.
    zone: { obscure: 'HEAVY', magicalDarkness: true },
  },
  fireball: {},
  'fog-cloud': {
    areaFeetPerSlot: 20,
    // Рассеивает ветер («Порыв ветра»); заменяет прежний список OBSCURING_SPELL_CODES.
    zone: { obscure: 'HEAVY', dispersedBy: 'WIND', fog: true },
  },
  'healing-word': { seen: 'TARGET', targetFilter: { excludeTypes: ['undead', 'construct'] } },
  'hunters-mark': { seen: 'TARGET' },
  'inflict-wounds': {},
  'lightning-bolt': {},
  'poison-spray': { seen: 'TARGET' },
  sleep: { targetFilter: { canBeCharmed: true, excludeTypes: ['undead'] } },
  'spare-the-dying': { targetFilter: { excludeTypes: ['undead', 'construct'] } },
  'stinking-cloud': {
    zone: { on: ['START'], obscure: 'HEAVY', dispersedBy: 'WIND' },
  },
  thunderwave: {},
};
