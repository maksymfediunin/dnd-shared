import type { AbilityCode } from '../enums/character.js';
import type { ConditionCode } from '../enums/conditions.js';
import type { AdvantageMode } from '../enums/dice.js';
import type { SizeCategory } from '../enums/size.js';
import { isAlly } from './combat.js';
import { type AdvantageEffect, type ConditionEffects, combineAdvantage } from './conditions.js';
import { SPELL_MECHANICS } from './spell-mechanics.data.js';

/**
 * Механика заклинания сверх машинных полей SRD. Источник даёт кости
 * урона, спасбросок и область — но не то, ради чего половину заклинаний
 * и колдуют: «Щит веры» +2 к КД, «Удержание личности» парализует на
 * провале, «Благословение» прибавляет к4. Без этого заклинание
 * тратило ячейку и оставляло на фишке значок без следствий (просьба со
 * стола 2 октября — «все заклинания должны работать как задумано»).
 *
 * Таблица размечена по тексту описания каждого из 319 заклинаний SRD
 * (`spell-mechanics.data.ts`). Запись сверх таблицы не выдумывает
 * ничего: чего примитивами не выразить, лежит в `gm` словами и
 * остаётся ведущему.
 */
export interface SpellModifiers {
  mobility?: 'alter' | 'ethereal' | 'freedom' | 'gas' | 'jump' | 'climb' | 'water' | 'wind';
  acBonus?: number;
  /** Вычитается из КД («Замедление»). */
  acPenalty?: number;
  /** КД не ниже этого числа («Дубовая кора»). */
  acMinimum?: number;
  /** КД = это + Ловкость, если без доспехов («Доспехи мага»): число считает сервер при сотворении. */
  acBase?: number;
  /** К броскам атаки носителя: «1d4», «-1d4». */
  attackDice?: string;
  /** К спасброскам носителя. */
  saveDice?: string;
  ownAttacks?: AdvantageEffect;
  /** Атаки по носителю. */
  incoming?: AdvantageEffect;
  saveAdvantage?: AbilityCode[];
  saveDisadvantage?: AbilityCode[];
  speedBonusFeet?: number;
  speedMultiplier?: number;
  resistances?: string[];
  /** Плоская прибавка к спасброскам («Охранная связь» +1). */
  saveBonus?: number;
  saveByAbility?: Partial<Record<AbilityCode, number>>;
  /** `incoming` — только от атакующих этих типов существ («Защита от добра и зла»). */
  incomingFrom?: string[];
  /**
   * Прибавка к урону попаданий оружием носителя («Божественное
   * благоволение»); `perSlot` — костей за круг ячейки выше. Вид
   * `WEAPON` — того же вида, что и удар («Увеличение»); кости со знаком
   * минус вычитаются («Уменьшение»).
   */
  weaponDamage?: { dice: string; type: string; perSlot?: number };
  noReactions?: boolean;
  /** Носитель не восстанавливает хиты («Леденящее прикосновение»). */
  noHealing?: boolean;
  /**
   * `ownAttacks` — только против одного существа, а не против всех:
   * `true` — против наложившего («Наложение проклятия»: помеха к атакам
   * по заклинателю), `'TARGET'` — против цели, названной при сотворении
   * («Верный удар»). Без этого проклятый мазал по всем, а «Верный удар»
   * давал преимущество и по случайному гоблину.
   */
  vsSourceOnly?: true | 'TARGET';
  /**
   * Сопротивление только немагическому урону этих видов («Каменная
   * кожа»). Магический — заклинание и оружие с чертой «оружие
   * магическое» (Р9 разбора) — проходит целиком: безусловное
   * `resistances` резало и его.
   */
  resistNonmagical?: string[];
  /** Чувства носителя («Тёмное зрение», «Видение невидимого», «Истинное зрение»). */
  senses?: { darkvision?: number; truesight?: number; seeInvisible?: true };
  /** Скорости сверх ходьбы («Полёт» — 60 футов). */
  speeds?: { fly?: number };
  /** Помеха по носителю не действует на атакующих со слепым или истинным зрением («Размытый образ»). */
  sightOnlyIncoming?: true;
  /** Преимущество по носителю — только у атакующего, который его видит («Огонь фей»). */
  incomingNeedsSight?: true;
  /** Висит в воздухе: по горизонтали не ходит, вверх и вниз — до 20 футов за ход («Левитация»). */
  levitating?: true;
  /**
   * Заключён в сферу силы («Упругая сфера», волна 5б): ничто не проходит
   * ни внутрь, ни наружу — атаки и заклинания туда и оттуда, урон.
   */
  enclosed?: true;
  // Волна 8а (план w8, §3.1): проверки, иммунитеты, урон Силой, лечение.
  /** Преимущество к проверкам этих характеристик носителя; `ALL` — всех («Предвидение»). */
  checkAdvantage?: (AbilityCode | 'ALL')[];
  abilityCheckDisadvantage?: AbilityCode[];
  /**
   * Помеха к проверкам этих навыков, кроме как против наложившего
   * («Порабощение»: Внимательность — ко всем, кроме заклинателя).
   */
  checkDisadvantage?: string[];
  /** Раздор даёт помеху всем проверкам, даже без цели. */
  allChecksDisadvantage?: boolean;
  /** Прибавка к проверкам навыков («Бесследное передвижение» — Скрытность +10). */
  checkBonus?: Record<string, number>;
  /** Кость к одной проверке характеристики («Указание» 1к4); тратится на ней. */
  checkDice?: string;
  /** Состояния не ложатся от существ этих типов («Защита от добра и зла»). */
  conditionImmunitiesFrom?: { conditions: ConditionCode[]; sourceTypes: string[] };
  /** Иммунитет к видам урона («Пустой разум» — психический). */
  damageImmunities?: string[];
  /** Урон оружием, использующим Силу, — множитель («Луч слабости» — вполовину). */
  weaponDamageMultiplier?: { ability: 'strength'; factor: number };
  /** Встать с земли нельзя («Жуткий смех»). */
  cannotStand?: true;
  /** Не бывает застигнут врасплох («Предвидение»). */
  cannotBeSurprised?: true;
  /** Лечение костями — максимумом («Маяк надежды»). */
  healMaximized?: true;
  /** Спасброски от смерти — с преимуществом («Маяк надежды»). */
  deathSaveAdvantage?: true;
  // Волна 8б (план w8, §3.1).
  /** Преимущество спасбросков против этих состояний («Защита от яда» — отравление). */
  saveAdvantageVs?: ConditionCode[];
  /** Характеристики носителя — ровно эти числа («Слабоумие»: Инт и Хар — 1). */
  abilityScores?: Partial<Record<AbilityCode, number>>;
  /** Носитель не колдует («Слабоумие»). */
  cannotCast?: true;
  /** Не получает урона от этих заклинаний («Щит» — «Волшебная стрела»). */
  immuneSpells?: string[];
  /** Уязвим ко всему урону («Зараза», гниль плоти). */
  vulnerableAll?: true;
  /** Помеха атакам, идущим от этих характеристик («Зараза»: припадок — Ловкость). */
  attackDisadvantageAbilities?: AbilityCode[];
}

/**
 * Метка эффекта (р. 18 плана w8): по ней снимают — «Снятие проклятия» все
 * проклятия, «Исцеление» болезни, «Малое восстановление» одну болезнь.
 * Статика записи, а не данные эффекта: старые эффекты получают метку без
 * миграции.
 */
export type EffectTag = 'curse' | 'disease' | 'poison' | 'charm' | 'feeblemind';

/** Виды повтора, пока заклинание держится (р. 2 плана w8; 8в добавит свои). */
export const FOLLOW_UP_KINDS = [
  'GAZE',
  'RESHAPE',
  /** Повторная попытка удержать или переместить существо. */
  'TELEKINESIS',
  /** Атака заклинанием снова («Огненный клинок», «Вампирское прикосновение»). */
  'REPEAT_ATTACK',
  /** Бросок пламени — атака, и заклинание кончается («Сотворение пламени»). */
  'HURL',
  /** Новая область от новой точки («Призыв молнии», «Солнечный луч»). */
  'RECAST_AREA',
  /** Тот же урон той же цели снова («Раскалённый металл»). */
  'REPEAT_DAMAGE',
  /** Фишка заклинания сдвигается и бьёт («Духовное оружие», «Магический меч»). */
  'TOKEN_ATTACK',
  /** Заклинание кончается, отложенный урон приходит («Отсроченный огненный шар»). */
  'DETONATE',
  /** Шар брошен в точку и взрывается там («Ледяная сфера»). */
  'THROW',
] as const;
export type FollowUpKind = (typeof FOLLOW_UP_KINDS)[number];

export interface FollowUp {
  kind: FollowUpKind;
  /** `FREE` — без действия: кончить концентрацию можно когда угодно (PHB). */
  economy: 'ACTION' | 'BONUS_ACTION' | 'FREE';
  /** Кто повторяет: заклинатель (по умолчанию) или держащий («Ледяная сфера»). */
  who?: 'CASTER' | 'BEARER';
  /** Повтор кончает заклинание («Сотворение пламени» брошено). */
  endsSpell?: true;
  /** Фишка заклинания сдвигается перед атакой — не дальше стольких футов. */
  moveFeet?: number;
  /** Дальность повтора, если не дистанция заклинания (шар бросают на 40 футов). */
  rangeFeet?: number;
  /** Только в следующие ходы, не в ход сотворения («Раскалённый металл»). */
  laterTurns?: true;
}

/**
 * Урон потом (р. 17 плана w8): в конце следующего хода цели («Кислотная
 * стрела») или когда заклинание кончится («Отсроченный огненный шар»,
 * удержанная «Ледяная сфера»). Кости — за круг ячейки выше; у бусины ещё и
 * за каждый конец хода заклинателя без взрыва.
 */
export interface DelayedDamage {
  at: 'TARGET_TURN_END' | 'SPELL_END';
  dice: string;
  perSlot?: string;
  /** Вид урона, если не тот, что у заклинания. */
  type?: string;
  /** Только при попадании атакой («Кислотная стрела»: промах — без отложенного). */
  onlyOnHit?: true;
  /** Растёт на столько в конце каждого хода заклинателя. */
  growsAtCasterTurnEnd?: string;
}

/**
 * Счёт спасбросков в конце хода цели («Превращение плоти в камень»,
 * «Зараза»): столько успехов — заклинание кончается, столько провалов —
 * состояния ложатся (`conditions`) или счёт замирает (`LOCK`).
 */
export interface SaveTrack {
  ability: AbilityCode;
  successes: number;
  failures: number;
  onFailures: 'LOCK' | { conditions: ConditionCode[] };
}

/**
 * Срабатывание заклинания на носителе (план w8, §3.1): урон носителю
 * («Связывающий оберег»), попадание вблизи («Огненный щит», «Священная
 * аура»), падение до нуля и мгновенная смерть («Оберег от смерти»).
 */
export type SpellTrigger =
  | {
      on: 'BEARER_DAMAGED';
      does: 'CASTER_TAKES_SAME';
      /** Только пока носитель не дальше стольких футов от заклинателя. */
      whileWithinFeetOfCaster: number;
    }
  | {
      on: 'HIT_BY_MELEE';
      /** Только атакующий не дальше стольких футов («Огненный щит» — 5). */
      withinFeet?: number;
      /** Только от атакующих этих типов («Священная аура» — исчадия и нежить). */
      attackerTypes?: string[];
      does: { damage: string; type: string } | { save: AbilityCode; conditions: ConditionCode[] };
    }
  | { on: 'WOULD_DROP_TO_0'; does: 'SET_HP_1'; consume: true }
  | { on: 'INSTANT_KILL'; does: 'NEGATE'; consume: true };

/** Что из прочего, кроме состояний и меток, снимается на выбор («Высшее восстановление»). */
export type RemoveOption = 'exhaustion' | 'maxHpReduction';

/**
 * Снятие (р. 18 плана w8): `choose: 1` — одно на выбор заклинателя
 * (`CastInput.removeOption`): состояние, `tag:<метка>` или прочее; без
 * `choose` — все эффекты с этими метками разом («Снятие проклятия»).
 */
export interface SpellRemoves {
  choose?: 1;
  conditions?: ConditionCode[];
  tags?: EffectTag[];
  options?: RemoveOption[];
}

/**
 * Оружие, заряженное заклинанием («Дубинка», «Магическое оружие»):
 * магическое (Р9), с прибавкой к атаке и урону или своей костью и
 * заклинательной характеристикой.
 */
export interface WeaponEnchant {
  /** Только эти коды оружия («Дубинка» — дубинка и посох); пусто — любое. */
  weapons?: string[];
  attack?: number;
  damage?: number;
  /** Прибавка по кругу ячейки: «Магическое оружие» +2 с 4-го, +3 с 6-го. */
  bySlot?: Record<number, number>;
  /** Характеристика атаки и урона — заклинательная, а не Сила. */
  ability?: 'SPELLCASTING';
  die?: 'd8';
  magical: true;
}

/** Цели в пределах стольких футов друг от друга, от первой цели или от одной точки. */
export interface TargetSpread {
  withinFeet: number;
  from: 'EACH_OTHER' | 'PRIMARY' | 'POINT';
}

/** Что цель обязана воспринимать: видеть заклинателя, слышать его. */
export type Perceive = 'SEE_CASTER' | 'HEAR';

/**
 * Поводы снятия эффекта без урона (р. 7 плана w8): вред от стороны
 * заклинателя, чужое заклинание по носителю, надетый доспех, недееспособный
 * заклинатель.
 */
export type SpellEndsOn =
  | 'HARMED_BY_CASTER_SIDE'
  | 'TARGETED_BY_SPELL'
  | 'ARMOR_DONNED'
  | 'CASTER_INCAPACITATED';

/**
 * Поправка машинных полей SRD там, где они расходятся с текстом
 * описания: у «Паутины» нет спасброска, у «Божественного
 * благоволения» урон — не удар по цели, а прибавка к оружию. `null` —
 * поля нет вовсе.
 */
export interface SpellFieldOverride {
  attackType?: 'MELEE' | 'RANGED' | null;
  saveAbility?: AbilityCode | null;
  saveHalfOnSuccess?: boolean;
  area?: { shape: 'SPHERE' | 'CUBE' | 'CYLINDER' | 'CONE' | 'LINE'; size: number } | null;
  /** Кости урона SRD — не урон по цели. */
  damage?: false;
  /** Кости лечения SRD — не лечение. */
  heal?: false;
  /** Запись «4d6 + 4d6» — два урона этих видов по порядку. */
  damageTypes?: string[];
  /** Дистанция по тексту, когда SRD пишет «Self», а бьют по другому («Сглаз» — 60 футов). */
  range?: string;
  /** Кости урона по кругу ячейки, которых SRD не несёт («Духовные стражи» — 3к8). */
  damageAtSlotLevel?: Record<string, string>;
  damageType?: string;
  /** Промах атаки — половина урона («Кислотная стрела»). */
  missHalf?: true;
}

/** До начала или конца следующего хода заклинателя или цели. */
export interface SpellUntil {
  who: 'CASTER' | 'TARGET';
  at: 'START' | 'END';
}

/**
 * Повторный спасбросок не по умолчанию «в конце хода, успех снимает»:
 * «Призрачный убийца» и «Кошмар» бросают в НАЧАЛЕ хода цели, и провал
 * бьёт (`onFail`); «Страх» даёт бросок, только если цель заклинателя не
 * видит (`when`). Успех, как и прежде, снимает наложенное.
 */
export interface SpellRepeatSave {
  at: 'START' | 'END';
  /** Пусто — той же характеристикой, что и первый спасбросок. */
  ability?: AbilityCode;
  /** Урон на провале; `perSlot` — костей за каждый круг ячейки выше. */
  onFail?: { damage: string; type: string; perSlot?: string };
  /** Бросок только без линии обзора на заклинателя («Страх»). */
  when?: 'NO_LINE_OF_SIGHT';
}

/** Когда срабатывает зона: вход, начало и конец хода стоящего, начало и конец хода заклинателя. */
export type ZoneTrigger = 'ENTER' | 'START' | 'END' | 'CASTER_TURN_START' | 'CASTER_TURN_END';

export interface LightSpec {
  /** Футы яркого света; тусклый — сверх него, как в SRD. */
  bright: number;
  dim: number;
  /** Клетки зоны, фишка носителя эффекта или предмет (у существа — как носитель, иначе точка). */
  on: 'ZONE' | 'BEARER' | 'OBJECT';
}

/** Статические свойства зоны (план волны 5, §3.1). */
export interface ZoneProps {
  /** Направление течения в клетках «Управления водой». */
  flow?: 'north' | 'east' | 'south' | 'west';
  /** Срабатывания; нет — зона без срабатываний (туман, «Тишина»). */
  on?: readonly ZoneTrigger[];
  /** Срабатывает и при сотворении на тех, кто уже внутри. */
  onCast?: boolean;
  /** Аура — радиус в футах вокруг заклинателя, идёт с ним. */
  aura?: number;
  hostileOnly?: boolean;
  /** Что накладывает на провале — сверх урона. */
  conditions?: ConditionCode[];
  /** Только стоящих на земле (высота 0): «Шипы», «Жир», «Опутывание». */
  ground?: true;
  /**
   * Высота зоны в футах, если её не дают форма и размер области:
   * цилиндр «Лунного луча» — 40 футов при радиусе 5 (ревью 5а, В7).
   */
  heightFeet?: number;
  obscure?: 'LIGHT' | 'HEAVY';
  magicalDarkness?: true;
  silence?: true;
  /** Цена клетки внутри: 2 — труднопроходимо, 4 — «Рост растений». */
  difficult?: 2 | 4;
  /** Пока внутри: скорость вдвое («Духовные стражи»). */
  inside?: { speedMultiplier?: number; hostileOnly?: boolean };
  /** Урон за каждые `perFeet` пути внутри («Шипы»). */
  perMove?: { dice: string; perFeet: number; type: string };
  /** Опутанный этой зоной в начале хода получает урон без броска («Чёрные щупальца»). */
  restrainedTakeDamage?: boolean;
  /** Вырваться — проверка характеристики действием против СЛ заклинания. */
  escape?: {
    checks: readonly AbilityCode[];
    economy?: 'ACTION';
    /** Проверка навыка, а не характеристики («Управление водой» — Атлетика). */
    skill?: 'athletics';
    /** С помехой (пойманный водоворотом). */
    disadvantage?: true;
  };
  /**
   * Концентрирующийся внутри бросает спасбросок концентрации («Ледяная
   * буря»); `dc` — своя сложность («Буря возмездия»: помеха — СЛ 10).
   */
  concentrationSave?: { ability: AbilityCode; dc?: number; on: readonly ZoneTrigger[] };
  /** Двигается: действием, бонусом или сама в начале хода заклинателя. */
  move?: {
    economy: 'ACTION' | 'BONUS_ACTION' | 'CASTER_TURN_START';
    feet?: number;
    direction?: 'ANY' | 'AWAY_FROM_CASTER';
    /** Таран: сдвинутая на существо — спасбросок сразу и встаёт («Пылающая сфера»). */
    ram?: true;
    /** Поворот линии вокруг заклинателя («Порыв ветра»). */
    rotate?: true;
    /** Отдельные точки, а не одна область («Пляшущие огоньки»). */
    points?: number;
    /** Дальность сдвига — столько скоростей держателя (двойник «Обманки» — две). */
    speedTimes?: number;
    /** Сдвиг в любую клетку в пределах дистанции заклинания от заклинателя (иллюзии). */
    withinRange?: true;
  };
  /** Толчок на провале («Порыв ветра»): `on` — когда, `ALONG_LINE` — по линии сотворения. */
  push?: {
    feet: number;
    on?: readonly ZoneTrigger[];
    save?: AbilityCode;
    direction?: 'ALONG_LINE';
  };
  /** Шаг к заклинателю внутри стоит вдвое («Порыв ветра»). */
  approachCost?: 2;
  /** Рассеивается ветром / рассеивает. */
  dispersedBy?: 'WIND';
  disperses?: true;
  /** Снимает магическую тьму: круга не выше `upToLevel` или любую. */
  dispelDarkness?: { upToLevel: number } | 'ALL';
  /** Скрыта от тех, кто не видел сотворения и не нашёл её поиском («Шипы»). */
  hidden?: { check: 'perception' | 'investigation' };
  /** Исчезает, нанеся столько урона («Страж веры»). */
  damageCap?: number;
  /** Держится до конца следующего хода заклинателя («Ледяной шторм»). */
  lasts?: 'CASTER_NEXT_TURN_END';
  /** Вид урона срабатывания, когда он не тот, что при появлении («Стена из шипов» — 5б). */
  damageType?: string;
  // Волна 5б (§11 плана w5): стены, барьеры, иллюзии, ловушки, местность, большие механики.
  /** Срабатывание бьёт без спасброска («Огненная стена» — по букве SRD, «Запрет»). */
  noSave?: true;
  /** Стена из клеток (этап M); ввод — ломаная `cells` или кольцо вокруг `cell`. */
  wall?: WallSpec;
  /** Не пускает существ через свою границу (этап N). */
  barrier?: BarrierSpec;
  /**
   * Пока внутри: состояния от существ этих типов не ложатся и не держат,
   * их атаки по стоящим внутри — с помехой («Магический круг», «Освящение»).
   * `*` — любой тип («Мужество»).
   */
  guards?: readonly {
    types: readonly string[];
    conditions: readonly ConditionCode[];
    incomingDisadvantage?: true;
    /** Вошедшего снимает насовсем, а не только пока он внутри («Освящение»). */
    cures?: true;
  }[];
  /** Зрительная иллюзия (этап O, Р7): заслоняет обзор неразоблачившим. */
  illusion?: { physicalReveals?: true };
  /** Ловушка (этап P): срабатывает на входе один раз и исчезает. */
  trap?: true;
  /**
   * Перекрывает местность своих клеток (решение 4): `to: null` — обычная
   * клетка. `depthFeet` — проход от клетки прицела вглубь, прочь от
   * заклинателя («Проход сквозь стену»), а не область.
   */
  terrainOverride?: { from?: readonly string[]; to: string | null; depthFeet?: number };
  /** Заклинания снаружи не выше круга не действуют внутри («Сфера неуязвимости», Р15). */
  spellShield?: { maxLevel: number; perSlotAbove?: number };
  /** Поле антимагии: внутри магия подавлена (§7 разбора). */
  antimagic?: true;
  /** Поле антимагии её не гасит: камень «Каменной стены» немагический, призма — по тексту. */
  beyondAntimagic?: true;
  /**
   * Телепорт через границу не работает: внутрь (`IN`, «Запрет»), наружу
   * (`OUT`, «Силовая клетка») или везде, включая внутри (нет поля — помехи
   * «Освящения», антимагия). `save` — спасбросок на попытку выйти.
   */
  noTeleport?: { direction?: 'IN' | 'OUT'; save?: AbilityCode; only?: readonly string[] };
  /** Дополнительный эффект «Освящения» на существа внутри. */
  energy?: { type: string; kind: 'protection' | 'vulnerability' };
  /** Срабатывания — только по существам этих типов («Запрет»). */
  typeFilter?: readonly string[];
  /** Следствия по кругам от сотворения, в начале хода заклинателя («Буря возмездия»). */
  rounds?: Readonly<Record<number, ZoneRound>>;
  /** Трещины в начале следующего хода заклинателя («Землетрясение»). */
  fissures?: true;
  /** Туман по тексту — его снимает «Уничтожение воды». */
  fog?: true;
  /** Снимает туман в своих клетках («Сотворение или уничтожение воды»). */
  dispelsFog?: true;
  /** Иллюзорный двойник заклинателя («Обманка»): метка на карте, ходит действием. */
  double?: true;
  /**
   * Горит («Паутина»): клетки, задетые огнём, выгорают, а начавший ход в
   * огне в следующий круг получает эти кости.
   */
  flammable?: { dice: string; type: string };
  /** Отпускает опутанных этими заклинаниями в своих клетках («Разговор с растениями» — «Опутывание»). */
  releases?: readonly string[];
  /** Только клетки этой местности (после поправок зон); нет таких — не сотворить (водоворот). */
  inTerrain?: readonly string[];
  /** Наложенное держится столько раундов своим сроком, а не пока стоит зона («Символ»). */
  conditionRounds?: number;
  /**
   * Фишка заклинания (р. 3 плана w8) — одна точка, а не область: «Духовное
   * оружие», «Магический меч», «Верный пёс», бусина «Отсроченного огненного
   * шара». Бьёт существ в пяти футах от себя; пёс — сам, в начале хода
   * заклинателя. Невидимую знают только заклинатель и его сторона.
   */
  token?: { autoAttack?: 'CASTER_TURN_START'; invisible?: true };
}

/** Стена (этап M). Все стены — в клетку толщиной: фут и пять футов на сетке неотличимы. */
export interface WallSpec {
  /** Длина ломаной в футах (у панелей — 10 × число панелей). */
  lengthFeet: number;
  /** Кольцо или купол радиусом столько футов вокруг `cell` (ввод — одна клетка). */
  ringFeet?: number;
  /** Гасит обзор и свет. */
  opaque?: true;
  /** Полное укрытие без заслона обзору (сила, лёд). */
  solid?: true;
  /** Укрытие ¾ сквозь стену («Клинковый барьер»). */
  cover?: 'THREE_QUARTERS';
  /** Непроходима. */
  blocksMove?: true;
  /** Летящих не крупнее этого не пропускает («Стена ветра»). */
  blocksFlyingUpTo?: 'TINY' | 'SMALL';
  /** Секции с КД и хитами: длина секции в футах, уязвимость. */
  sections?: { feet: number; ac: number; hp: number; vulnerable?: readonly string[] };
  /** Горячая сторона: срабатывания и на клетках в стольких футах с неё (слева, справа по ходу; внутрь, наружу). */
  hotSide?: { withinFeet: number; side: 'LEFT' | 'RIGHT' | 'IN' | 'OUT' };
  /** Немагические снаряды сквозь стену промахиваются. */
  deflects?: 'NONMAGICAL_AMMO';
  /** Разрушенная секция оставляет холодный воздух: спасбросок на входе. */
  breach?: { ability: AbilityCode; dice: string; perSlot: string; type: string };
  /** Окружённый со всех сторон — Ловкость, успех — выходит реакцией. */
  encloses?: true;
  /** Семь слоёв «Призматической стены» при проходе. */
  prismatic?: true;
}

/** Барьер (этап N): кого не пускает через границу. */
export interface BarrierSpec {
  /** Внутрь, наружу или в обе стороны. */
  crossing: 'IN' | 'OUT' | 'BOTH';
  /** Только существ этих типов (выбор варианта у «Магического круга»). */
  only?: readonly string[];
  /** Всех, кроме этих типов («Оболочка от живого»). */
  except?: readonly string[];
  /** Свободно ходят те, кто был внутри при сотворении («Крошечная хижина»). */
  insidersPass?: true;
  /** Изнутри видно, снаружи — нет. */
  opaqueFromOutside?: true;
  /**
   * Что не проходит сквозь границу, кроме существ: атаки и заклинания
   * снаружи внутрь (`IN`) или в обе стороны (`BOTH`). Ящик «Силовой
   * клетки» — всё в обе стороны; хижина — стрелы внутрь, заклинания — никак.
   */
  seals?: { attacks?: 'IN' | 'BOTH'; spells?: 'IN' | 'BOTH' };
  /** Кончается, если держатель вдавил барьер в того, кого он не пускает. */
  endsIfPressed?: true;
  /** Кончается, когда держатель вышел наружу. */
  endsIfHolderLeaves?: true;
  /** Держателя не пускает тоже: клетка — тюрьма и для заклинателя («Силовая клетка»). */
  holderBound?: true;
  /**
   * Не пускающий не дотянется сквозь неё и рукой: рукопашный удар вплотную
   * через границу невозможен, оружием с досягаемостью — можно («Оболочка от живого»).
   */
  blocksReach?: true;
  /** Стоящих внутри не целиком и не влезающих выталкивает наружу при сотворении. */
  ejectsPartial?: true;
  /**
   * Вмещает не больше стольких существ не крупнее этого, кроме держателя;
   * иначе заклинание впустую («Крошечная хижина»: девять, Средние).
   */
  fits?: { creatures: number; largest: 'TINY' | 'SMALL' | 'MEDIUM' };
}

/** Круг «Бури возмездия»: урон всем внутри или молнии по выбору, затем непогода. */
export interface ZoneRound {
  damage?: { dice: string; type: string };
  bolts?: { count: number; ability: AbilityCode; dice: string; type: string };
  /** С этого круга: трудность, заслонение, нет дальнобойных атак оружием. */
  storm?: true;
}

export interface SpellMechanic {
  /** Фишек-целей: `base` на своём круге, `perSlot` — за каждый круг ячейки выше. */
  targets?: { base: number; perSlot?: number };
  /** Прибавка к размеру области за каждый круг выше базового. */
  areaFeetPerSlot?: number;
  /**
   * Лучи и дротики: каждый — отдельный бросок своей кости по цели,
   * которую заклинатель выбирает лучу. Число — от круга ячейки или
   * уровня заклинателя («Таинственный взрыв»).
   */
  rays?: { base?: number; perSlot?: number; byCasterLevel?: Record<string, number>; dice: string };
  notSelf?: boolean;
  selfOnly?: boolean;
  override?: SpellFieldOverride;
  /** Ширина линии области в футах («Порыв ветра» — 10); нет — одна клетка. */
  lineWidthFeet?: number;
  /**
   * Накладывается: со спасброском — на провале, с атакой — при
   * попадании, иначе — на каждую цель при сотворении.
   */
  conditions?: ConditionCode[];
  /**
   * Наложенное держится столько раундов своим сроком и переживает
   * заклинание (глухота «Бури возмездия» — 5 минут).
   */
  conditionRounds?: number;
  /** С ячейки этого круга — бессрочно и без концентрации («Большой образ» — с 6-го). */
  permanentFromSlot?: number;
  modifiers?: SpellModifiers;
  /** Эффект ложится на заклинателя, а не на цель («Меткий удар»). */
  bearer?: 'CASTER';
  /**
   * Спасбросок в конце каждого хода цели; успех снимает наложенное.
   * `true` — той же характеристикой, что и первый; иначе — названной.
   * Объект — когда ритм или следствие другие (`SpellRepeatSave`).
   */
  repeatSave?: boolean | AbilityCode | SpellRepeatSave;
  until?: SpellUntil;
  /** Правило, определяющее поведение цели в начале её хода. */
  mindTurn?: 'command' | 'confusion' | 'fear';
  /**
   * Следствие включается не сразу: «Верный удар» даёт преимущество на
   * СЛЕДУЮЩЕМ ходу заклинателя, а в ход сотворения не действует.
   */
  activeFrom?: 'CASTER_NEXT_TURN';
  temporaryHitPoints?: { dice?: string; flat?: number; perSlot?: number; addModifier?: boolean };
  hitPointBonus?: { flat: number; perSlot?: number };
  /** Снимает все эти состояния разом («Массовое исцеление» — слепоту и глухоту). */
  removesConditions?: ConditionCode[];
  /**
   * Снимает одно на выбор заклинателя (`CastInput.removeOption`): состояние,
   * эффект с меткой или прочее («Высшее восстановление» — снижение
   * максимума хитов); без выбора — первое наложенное. Без `choose` — все
   * эффекты с метками разом («Снятие проклятия»). Истощение — на степень.
   */
  removes?: SpellRemoves;
  /**
   * Лечение — общий запас на всех целей, а не каждой своё («Массовое
   * исцеление»: 700 хитов делятся). Делит заклинатель
   * (`CastInput.healShares`), без выбора — поровну, не выше недостающего.
   */
  healPool?: { total: number; distribute: 'CASTER' };
  /**
   * Кто вообще может быть целью: «Очарование личности» — гуманоид,
   * «Дружба с животными» — зверь. Тип не тот — отказ сотворения;
   * `maxInt` выше — заклинание не действует, ячейка потрачена (SRD: «the
   * spell fails»). `excludeTypes` — целью быть может, но не действует
   * («Массовое исцеление»: «no effect on undead or constructs»).
   */
  targetFilter?: {
    types?: string[];
    /** Для послания с животным нужен именно крошечный зверь. */
    size?: SizeCategory;
    maxInt?: number;
    /** Интеллект ниже — не действует («Жуткий смех»: 4 и ниже). */
    minInt?: number;
    excludeTypes?: string[];
    /** Только на существо без доспеха («Доспехи мага») — 422 до ячейки. */
    noArmor?: true;
    /** Не действует на иммунного к очарованию («Порабощение»). */
    canBeCharmed?: true;
    /** Только на существо с металлом — доспехом или оружием («Раскалённый металл») — 422 до ячейки. */
    metalGear?: true;
    /** Не действует на существо из неорганики («Превращение плоти в камень», Р8). */
    flesh?: true;
  };
  /** Цели не дальше друг от друга, от первой или от точки (р. 5 плана w8). */
  targetSpread?: TargetSpread;
  /** Цель должна видеть или слышать заклинателя — иначе «не действует». */
  perceives?: Perceive[];
  /** Первый спасбросок — с преимуществом, если цель сражается со стороной заклинателя (Р1). */
  saveAdvIfHostile?: true;
  /** Чем ещё кончается, кроме урона (`endsOnDamage`). */
  endsOn?: SpellEndsOn[];
  /** Оружие носителя заряжено («Дубинка», «Магическое оружие»). */
  weaponEnchant?: WeaponEnchant;
  /** Атака заклинанием с преимуществом, если цель в металлическом доспехе («Шокирующая хватка»). */
  advantageIf?: { targetArmor: 'METAL' };
  /** По существам этих типов урон — максимум костей («Усыхание» по растениям). */
  maxDamageVs?: string[];
  /** Спасбросок с помехой у существ этих типов или из неорганики («Дребезги», Р8). */
  saveByType?: { disadvantage: string[] | 'INORGANIC' };
  /** Возвращает умершего не раньше стольких раундов назад, с хитами («Возрождение»). */
  revive?: { withinRounds: number; hp: number };
  /** Предметы заклинателю («Целебные ягоды» — десять ягод). */
  items?: { code: string; count: number };
  /**
   * Второе следствие по существам этих типов — своим эффектом и сроком
   * («Холодное прикосновение»: нежить атакует заклинателя с помехой до
   * конца его следующего хода).
   */
  vsTypes?: { types: string[]; modifiers: SpellModifiers; until: SpellUntil };
  /**
   * Заклинание вне боя (§6 разбора, р. 4 плана w8): сотворить в бою можно,
   * если время сотворения боевое, но следствий нет. Строка — причина.
   */
  outOfCombat?: string;
  /**
   * Действия, доступные, пока держится заклинание (р. 2 плана w8): «Огненный
   * клинок» сотворяется бонусом без атаки, а бьют им отдельным действием
   * (`CastInput.followUpKind`; `followUp: true` — первый повтор) — без ячейки,
   * без концентрации и не как сотворение.
   */
  followUps?: FollowUp[];
  /** Урон потом (р. 17 плана w8). */
  delayedDamage?: DelayedDamage;
  /** Счёт спасбросков в конце хода цели. */
  saveTrack?: SaveTrack;
  /** Хиты в начале каждого хода носителя («Регенерация» — 1). */
  healEachTurn?: { flat: number };
  /** Срабатывания на носителе. */
  trigger?: SpellTrigger[];
  /** Метки эффекта — по ним снимают (р. 18 плана w8). */
  /** Отдельная механика управления или чтения мыслей требует эффекта на цели. */
  control?: true;
  effectTags?: EffectTag[];
  /** Урон не опускает хиты цели ниже этого («Вред» — 1). */
  damageFloor?: 1;
  /** Провал спасброска снижает максимум хитов на нанесённый урон («Вред»). */
  maxHpReduction?: { onFailOnly: true };
  /** Доведённый до нуля — прах: мёртв сразу, без спасбросков от смерти («Распад»). */
  onKill?: 'DUST';
  /** Урон проходит целиком и при успехе спасброска («Слабоумие»). */
  damageIgnoresSave?: true;
  /**
   * Держащий раскалённый металл после урона бросает спасбросок: провал с
   * оружием в руке — уронил; иначе (доспех не сбросить, удержал) — помеха до
   * срока («Раскалённый металл»). Помеха — своим эффектом `SPELL_RIDER`.
   */
  gearSave?: { ability: AbilityCode; modifiers: SpellModifiers; until: SpellUntil };
  /** Кончается, когда носитель атакует или колдует («Невидимость», «Святилище»). */
  endsWhenBearerAttacks?: boolean;
  /** Тратится на первой атаке носителя («Меткий удар»). */
  consumedOnOwnAttack?: boolean;
  /** Тратится на первой атаке по носителю («Направляющий снаряд»). */
  consumedOnIncoming?: boolean;
  /** Тратится на первом спасброске носителя («Сопротивление»). */
  consumedOnSave?: boolean;
  /** Заклинатель переносится в клетку в пределах стольких футов. */
  teleportFeet?: number;
  /**
   * Сотворяется в точку, а не в существо: огоньки, рука мага, иллюзия,
   * стена, призыв в свободное место, предмет или труп. Целятся клеткой
   * в пределах дистанции; фишка-цель такому заклинанию ни к чему, и
   * значок на ней врал бы, что заклинание наложено на неё.
   */
  point?: boolean;
  /** Заклинатель лечится на эту долю нанесённого урона («Вампирское прикосновение»). */
  lifesteal?: number;
  /** Действует только на цель с текущими хитами не выше этого («Слово силы: оглушение»). */
  hpThreshold?: number;
  /** Убивает цель с текущими хитами не выше этого («Слово силы: смерть»). */
  killThreshold?: number;
  /** Перенос на другой план. Временный эффект хранится у изгнанной цели. */
  bonusDash?: boolean;
  planar?: 'BLINK' | 'BANISHMENT' | 'MAZE' | 'DIVINE_WORD' | 'SHIFT';
  /** Атакующий носителя проходит спасбросок Мудрости, иначе атака теряется. */
  sanctuary?: boolean;
  /** Сотворяется реакцией — вне своего хода, тратит реакцию. */
  reaction?: boolean;
  /** Эффект считает сервер своим кодом («Цветной шарик» — запас хитов, как у «Сна»). */
  scripted?: boolean;
  /**
   * Кончается, когда носитель получает урон («Гипнотический узор»).
   * `'casterSide'` — только урон от заклинателя или его стороны
   * («Очарование личности»: «you or your companions»); сторона — по
   * `isAlly`, не по виду фишки.
   */
  endsOnDamage?: boolean | 'casterSide';
  /**
   * Получив урон, носитель повторяет спасбросок («Подчинение личности»);
   * `'ADVANTAGE'` — с преимуществом («Жуткий смех Таши»).
   */
  saveOnDamage?: boolean | 'ADVANTAGE';
  /** Временные хиты в начале каждого хода носителя («Героизм»). */
  temporaryHitPointsEachTurn?: { flat?: number; addModifier?: boolean };
  /** Пока держится — эти состояния на носителя не ложатся («Героизм» — испуг). */
  conditionImmunities?: ConditionCode[];
  /**
   * Союзник заклинателя спасброска не бросает — он согласен
   * («Увеличение/уменьшение»: спасбросок только у несогласного).
   */
  willingAllies?: boolean;
  /**
   * Варианты на выбор заклинателя («Защита от энергии» — вид урона,
   * «Сглаз» — сон, паника или тошнота). Выбранный вариант дополняет
   * запись: его поля перекрывают общие. Первый — по умолчанию.
   */
  variants?: SpellVariant[];
  /**
   * Зона на карте («Духовные стражи», «Лунный луч», «Туманное облако»):
   * статические свойства (план волны 5, решение 2). Экземпляр — клетки,
   * СЛ, урон, счётчики — лежит в `data` эффекта `SPELL_AREA`, а свойства
   * читаются отсюда при каждом обращении: старые зоны получают новые
   * свойства без миграции.
   */
  zone?: ZoneProps;
  /** Свет заклинания (решение 28): на клетках зоны, на носителе или на предмете. */
  light?: LightSpec;
  /**
   * «Существо или точку, которую вы видите» (решение 14): цель или клетка
   * вне обзора заклинателя — 422 `TARGET_NOT_SEEN`. Сверено с текстом SRD
   * тестом `spell-sight.test.ts`.
   */
  seen?: 'TARGET' | 'POINT' | 'BOTH';
  /** Подсвеченный не получает выгоды от невидимости («Огонь фей», «Клеймящая кара»). */
  revealInvisible?: true;
  /** Цель не получает выгоды от укрытия («Священное пламя»). */
  ignoresCover?: true;
  /** Метки для предикатов спасброска: растения, мешающие движению (поступь по земле). */
  tags?: readonly 'impedingPlants'[];
  /** Чем кончается для носителя на высоте: падением («Полёт») или плавным спуском («Левитация»). */
  falls?: 'FLY' | 'LEVITATE';
  /**
   * Несколько областей одного сотворения (волна 5б): кубы «Огненной бури»
   * гранью к грани, точки «Метеоритного дождя». Задетый — один раз.
   */
  multiArea?: { count: number; contiguous?: true };
  /** Иллюзорные двойники перенаправляют атаки по носителю («Зеркальный образ»). */
  duplicates?: { count: number };
  /** Что остаётся ведущему, словами. */
  gm?: string;
}

/** Вариант заклинания с выбором: ключ для входа сотворения и следствие. */
export interface SpellVariant {
  key: string;
  conditions?: ConditionCode[];
  modifiers?: SpellModifiers;
  temporaryHitPoints?: SpellMechanic['temporaryHitPoints'];
  /** «Сглаз»: урон будит спящего, но панику и тошноту не снимает. */
  endsOnDamage?: SpellMechanic['endsOnDamage'];
  /** «Сглаз»: от тошноты спасаются в конце хода, от сна и паники — нет. */
  repeatSave?: SpellMechanic['repeatSave'];
  /** Зона варианта — поверх общей (волна 5б: кольцо стены, тип круга, вид символа). */
  zone?: ZoneProps;
  /** Поля SRD варианта — поверх общих (вид урона глифа). */
  override?: SpellFieldOverride;
  /** Свет варианта («Освящение» — дневной свет). */
  light?: LightSpec;
  /** Состояние, в которое зона переходит сама, — сотворить им нельзя («Буря возмездия»). */
  internal?: true;
  /** «Огненный щит»: тёплый жжёт огнём, холодный — холодом. */
  trigger?: SpellMechanic['trigger'];
  /** «Ледяная сфера»: удержанный шар взрывается потом. */
  delayedDamage?: SpellMechanic['delayedDamage'];
}

export function spellMechanic(code: string): SpellMechanic | null {
  return SPELL_MECHANICS[code] ?? null;
}

/**
 * Механика с выбранным вариантом: следствие целиком берётся из варианта
 * — у «Сглаза» тошнота не пугает, хоть паника и пугает. Ключ не назван
 * или не найден — первый вариант: заклинание с выбором без выбора не
 * сотворяют, и молча остаться без следствия хуже.
 */
export function spellMechanicFor(code: string, variant?: string | null): SpellMechanic | null {
  const base = spellMechanic(code);
  if (!base?.variants?.length) return base;
  const chosen = base.variants.find((v) => v.key === variant) ?? base.variants[0];
  if (!chosen) return base;
  const {
    conditions: _c,
    modifiers: _m,
    temporaryHitPoints: _t,
    endsOnDamage: _e,
    repeatSave: _r,
    trigger: _g,
    delayedDamage: _d,
    ...rest
  } = base;
  return {
    ...rest,
    ...(chosen.zone ? { zone: { ...base.zone, ...chosen.zone } } : {}),
    ...(chosen.override ? { override: { ...base.override, ...chosen.override } } : {}),
    ...(chosen.light ? { light: chosen.light } : {}),
    ...(chosen.conditions ? { conditions: chosen.conditions } : {}),
    ...(chosen.modifiers ? { modifiers: chosen.modifiers } : {}),
    ...(chosen.temporaryHitPoints ? { temporaryHitPoints: chosen.temporaryHitPoints } : {}),
    ...(chosen.endsOnDamage !== undefined ? { endsOnDamage: chosen.endsOnDamage } : {}),
    ...(chosen.repeatSave !== undefined ? { repeatSave: chosen.repeatSave } : {}),
    ...(chosen.trigger ? { trigger: chosen.trigger } : {}),
    ...(chosen.delayedDamage ? { delayedDamage: chosen.delayedDamage } : {}),
  };
}

/**
 * Тип существа для фильтра целей: рой («swarm of Tiny beasts») — того же
 * типа, что и его существа. Без этого стая крыс не была бы зверем для
 * «Дружбы с животными».
 */
export function creatureTypeOf(type: string): string {
  const lower = type.trim().toLowerCase();
  return /^swarm of \w+ (\w+?)s$/.exec(lower)?.[1] ?? lower;
}

/**
 * Повторный спасбросок записи одной формой: `true` и код характеристики
 * — прежний ритм «в конце хода», объект — как задан. `null` — повтора нет.
 */
export function repeatSaveOf(mechanic: SpellMechanic | null): SpellRepeatSave | null {
  const repeat = mechanic?.repeatSave;
  if (!repeat) return null;
  if (repeat === true) return { at: 'END' };
  if (typeof repeat === 'string') return { at: 'END', ability: repeat };
  return repeat;
}

/** Ключ выбранного варианта: названный, если он есть у заклинания, иначе первый. */
export function spellVariantKey(code: string, variant?: string | null): string | null {
  const variants = spellMechanic(code)?.variants;
  if (!variants?.length) return null;
  return (variants.find((v) => v.key === variant) ?? variants[0])?.key ?? null;
}

/** Оставляет ли заклинание на цели что-то, что система считает сама. */
export function hasSpellEffect(mechanic: SpellMechanic | null): boolean {
  return (
    mechanic !== null &&
    // Внебоевое следа на фишке не оставляет (р. 4 плана w8).
    mechanic.outOfCombat === undefined &&
    (mechanic.control ||
      mechanic.planar === 'MAZE' ||
      mechanic.planar === 'BLINK' ||
      mechanic.bonusDash ||
      mechanic.mindTurn !== undefined ||
      (mechanic.conditions?.length ?? 0) > 0 ||
      (mechanic.modifiers !== undefined && Object.keys(mechanic.modifiers).length > 0) ||
      mechanic.repeatSave === true ||
      mechanic.repeatSave !== undefined ||
      mechanic.temporaryHitPointsEachTurn !== undefined ||
      (mechanic.conditionImmunities?.length ?? 0) > 0 ||
      // Вариант со следствием на цели («Защита от энергии»); варианты стены,
      // круга, символа (волна 5б) живут в зоне, а вариант, меняющий только
      // сотворение (шар «Ледяной сферы» в руке), — значка на фишке не оставляют.
      (mechanic.variants ?? []).some(
        (v) =>
          (v.conditions?.length ?? 0) > 0 ||
          v.modifiers !== undefined ||
          v.temporaryHitPoints !== undefined ||
          v.endsOnDamage !== undefined ||
          v.repeatSave !== undefined ||
          (v.trigger?.length ?? 0) > 0,
      ) ||
      // «Зеркальный образ»: счёт двойников живёт на заклинателе.
      mechanic.duplicates !== undefined ||
      // «Внушение»: ни состояния, ни поправок — но эффект на цели нужен,
      // иначе снимать уроном нечего.
      mechanic.endsOnDamage !== undefined ||
      // Волна 8б: срабатывания, счёт спасбросков, хиты каждый ход, метки.
      (mechanic.trigger?.length ?? 0) > 0 ||
      // Счёт спасбросков зоны (индиго «Призматической стены») ложится на
      // задетого её слоем, а не на цель сотворения.
      (mechanic.saveTrack !== undefined && mechanic.zone === undefined) ||
      mechanic.healEachTurn !== undefined ||
      (mechanic.effectTags?.length ?? 0) > 0 ||
      // Свет на носителе и подсветка невидимого («Свет» на щите, «Огонь фей»).
      // Свет зоны («Пляшущие огоньки») живёт на клетках, а не на фишке.
      (mechanic.light !== undefined && mechanic.light.on !== 'ZONE') ||
      mechanic.revealInvisible === true ||
      mechanic.weaponEnchant !== undefined ||
      (mechanic.endsOn?.length ?? 0) > 0)
  );
}

/** Изменения срока и концентрации при повышении круга. null оставляет данные справочника. */
export function spellDurationAtSlot(
  code: string,
  slotLevel: number | null,
): { duration: string; concentration: boolean } | null {
  if (slotLevel === null) return null;
  if (code === 'mass-suggestion' && slotLevel >= 7) {
    return {
      duration: slotLevel >= 9 ? '366 days' : slotLevel === 8 ? '30 days' : '10 days',
      concentration: false,
    };
  }
  const permanent = spellMechanic(code)?.permanentFromSlot;
  if (permanent !== undefined && slotLevel >= permanent) {
    return { duration: 'Until dispelled', concentration: false };
  }
  if (code === 'bestow-curse') {
    if (slotLevel >= 9) return { duration: 'Until dispelled', concentration: false };
    if (slotLevel >= 5)
      return { duration: slotLevel >= 7 ? '24 hours' : '8 hours', concentration: false };
    if (slotLevel === 4) return { duration: 'Up to 10 minutes', concentration: true };
  }
  if (code === 'dominate-beast' || code === 'dominate-person' || code === 'dominate-monster') {
    const eightHoursAt = code === 'dominate-beast' ? 7 : code === 'dominate-person' ? 8 : 9;
    if (slotLevel >= eightHoursAt) return { duration: 'Up to 8 hours', concentration: true };
    if (slotLevel === eightHoursAt - 1) return { duration: 'Up to 1 hour', concentration: true };
    if (code !== 'dominate-monster' && slotLevel === eightHoursAt - 2) {
      return { duration: 'Up to 10 minutes', concentration: true };
    }
  }
  return null;
}

/** Размер области на карте и в предпросмотре выбранной ячейки. */
export function spellAreaSizeFeet(
  code: string,
  baseFeet: number | null,
  spellLevel: number,
  slotLevel: number | null,
): number | null {
  if (baseFeet === null) return null;
  const above = Math.max(0, (slotLevel ?? spellLevel) - spellLevel);
  return baseFeet + (spellMechanic(code)?.areaFeetPerSlot ?? 0) * above;
}

/**
 * Сколько фишек можно взять целью. Один — по умолчанию: и у большинства
 * заклинаний цель одна, и область целей не выбирает вовсе.
 */
export function spellTargetLimit(
  code: string,
  spellLevel: number,
  slotLevel: number | null,
): number {
  const targets = spellMechanic(code)?.targets;
  if (!targets) return 1;
  const above = slotLevel === null ? 0 : Math.max(0, slotLevel - spellLevel);
  return targets.base + (targets.perSlot ?? 0) * above;
}

/** Эффект на участнике в том виде, в каком его держат и сервер, и снимок сцены. */
export interface SpellEffectRow {
  code: string;
  spellCode?: string | null;
  data?: unknown;
  /** Кто наложил — для следствий «только против наложившего» (`vsSourceOnly`). */
  sourceId?: string | null;
}

/** Код эффекта заклинания на цели — тот же, что `SPELL_EFFECT` сервера. */
export const SPELL_EFFECT_CODE = 'SPELL';

/**
 * Второе следствие заклинания по типу цели (`vsTypes`) — своим кодом: у
 * эффекта цели ключ «участник, код, источник, заклинание» один, а сроки у
 * двух следствий разные («Холодное прикосновение» на нежити).
 */
export const SPELL_RIDER_CODE = 'SPELL_RIDER';

/**
 * Заклинание держится у заклинателя (р. 2 плана w8): метка повтора, когда
 * сам эффект лежит не на нём («Солнечный луч» слепит других, «Раскалённый
 * металл» жжёт чужой доспех). Своим кодом: поправки заклинания на цели
 * заклинателю не положены. Помнит круг ячейки и несёт свет в руке.
 */
export const SPELL_HELD_CODE = 'SPELL_HELD';

/** Урон потом на цели («Кислотная стрела», р. 17 плана w8). */
export const DELAYED_DAMAGE_CODE = 'DELAYED_DAMAGE';

interface ActiveModifiers {
  spellCode: string;
  modifiers: SpellModifiers;
  /** Против кого действует `ownAttacks` при `vsSourceOnly`; `null` — против всех. */
  onlyAgainst: string | null;
  /** Только в собственный ход носителя («Верный удар» — «on your next turn»). */
  ownTurnOnly: boolean;
}

/**
 * Включилось ли следствие: «Верный удар» (`activeFrom`) спит до
 * следующего хода заклинателя. Ход сотворения виден по сроку: конец
 * этого хода ещё не прошёл, пока `until.skip` не сброшен (`untilData`
 * службы сотворения).
 */
function isDormant(mechanic: SpellMechanic, data: unknown): boolean {
  // Перешедшая на поражённого кара («Клеймящая кара») — только свет на нём:
  // его собственным ударам она урона не прибавляет (зерно 8666).
  if ((data as { branded?: unknown } | null)?.branded === true) return true;
  if (mechanic.activeFrom !== 'CASTER_NEXT_TURN') return false;
  const skip = (data as { until?: { skip?: unknown } } | null)?.until?.skip;
  return typeof skip === 'number' && skip > 0;
}

/**
 * Следствия, которые держатся на участнике сейчас. Число, посчитанное
 * при сотворении (КД «Доспехов мага» от Ловкости носителя, кости кары
 * от круга ячейки), лежит в `data` эффекта и перекрывает табличное.
 */
export function activeSpellModifiers(effects: readonly SpellEffectRow[]): ActiveModifiers[] {
  return effects.flatMap((effect) => {
    const rider = effect.code === SPELL_RIDER_CODE;
    if ((effect.code !== SPELL_EFFECT_CODE && !rider) || !effect.spellCode) return [];
    const data = (effect.data ?? null) as {
      acMinimum?: unknown;
      weaponDice?: unknown;
      variant?: unknown;
    } | null;
    const variant = typeof data?.variant === 'string' ? data.variant : null;
    const mechanic = spellMechanicFor(effect.spellCode, variant);
    // Второе следствие по типу цели — со своими поправками; у «Раскалённого
    // металла» — помеха удержавшего.
    const modifiers = rider
      ? (mechanic?.vsTypes?.modifiers ?? mechanic?.gearSave?.modifiers)
      : mechanic?.modifiers;
    if (!mechanic || !modifiers || isDormant(mechanic, effect.data)) return [];
    const computed: SpellModifiers = {};
    if (typeof data?.acMinimum === 'number') computed.acMinimum = data.acMinimum;
    if (typeof data?.weaponDice === 'string' && modifiers.weaponDamage) {
      computed.weaponDamage = { ...modifiers.weaponDamage, dice: data.weaponDice };
    }
    const targetId = (effect.data as { targetId?: unknown } | null)?.targetId;
    const onlyAgainst =
      modifiers.vsSourceOnly === 'TARGET'
        ? typeof targetId === 'string'
          ? targetId
          : ''
        : modifiers.vsSourceOnly
          ? (effect.sourceId ?? '')
          : null;
    return [
      {
        spellCode: effect.spellCode,
        modifiers: { ...modifiers, ...computed },
        onlyAgainst,
        ownTurnOnly: mechanic.activeFrom !== undefined,
      },
    ];
  });
}

/**
 * Тратит ли атака по этой цели эффект «на первую атаку» носителя:
 * спящий («Верный удар» в ход сотворения) не тратится, привязанный к
 * цели — только атакой по ней.
 */
export function spentByOwnAttack(
  effect: SpellEffectRow,
  targetId: string,
  /** Бьёт ли носитель в свой ход — атака при отходе в чужой «Верный удар» не тратит. */
  bearerTurn = true,
): boolean {
  const [active] = activeSpellModifiers([effect]);
  if (active) {
    if (active.ownTurnOnly && !bearerTurn) return false;
    return active.onlyAgainst === null || active.onlyAgainst === targetId;
  }
  // Без поправок атаки (`consumedOnOwnAttack` у прибавки к урону) — не
  // моё дело решать здесь; спящее — не тратится.
  const mechanic = effect.spellCode ? spellMechanic(effect.spellCode) : null;
  return mechanic !== null && !isDormant(mechanic, effect.data);
}

/** Атакующий глазами следствий на носителе: тип существа и видит ли он носителя. */
export interface AttackerView {
  type?: string | null;
  /** Видит ли носителя — «Огонь фей» помогает только видящему. Нет — видит. */
  seesBearer?: boolean;
  /** Слепое или истинное зрение в досягаемости — «Размытый образ» не мешает. */
  nonSightSense?: boolean;
}

/**
 * Следствия заклинаний в форме таблицы состояний — чтобы бросок
 * сводился одним `combineConditions`. `attacker` — тип существа
 * атакующего (строкой, как до волны 5) или его вид целиком: «Защита от
 * добра и зла» мешает не всем, а исчадиям и нежити; «Размытый образ» не
 * мешает слепому и истинному зрению; «Огонь фей» помогает только
 * видящему. Тип не назван — такая помеха не действует.
 */
export function spellConditionEffects(
  effects: readonly SpellEffectRow[],
  attacker?: string | null | AttackerView,
  /**
   * С кем носитель меряется в этом броске: цель его атаки. Следствия
   * «только против наложившего» (`vsSourceOnly`) без неё не действуют.
   */
  againstId?: string | null,
  /** Сейчас ход носителя; не назван — считается, что да. */
  bearerTurn = true,
): ConditionEffects[] {
  const view: AttackerView =
    typeof attacker === 'object' && attacker !== null ? attacker : { type: attacker ?? null };
  const attackerType = view.type ?? null;
  return activeSpellModifiers(effects).map(({ modifiers, onlyAgainst, ownTurnOnly }) => {
    const incomingApplies =
      (modifiers.incomingFrom === undefined ||
        (attackerType != null && modifiers.incomingFrom.includes(attackerType.toLowerCase()))) &&
      !(modifiers.sightOnlyIncoming && view.nonSightSense) &&
      !(modifiers.incomingNeedsSight && view.seesBearer === false);
    const incoming = incomingApplies ? (modifiers.incoming ?? 'NORMAL') : 'NORMAL';
    return {
      cannotAct: false,
      speed: 'NORMAL',
      ownAttacks:
        (onlyAgainst === null || onlyAgainst === againstId) && (!ownTurnOnly || bearerTurn)
          ? (modifiers.ownAttacks ?? 'NORMAL')
          : 'NORMAL',
      incomingNear: incoming,
      incomingFar: incoming,
      meleeAutoCrit: false,
      keepsAwayFromSource: false,
    };
  });
}

/**
 * КД с заклинаниями: прибавки складываются, нижние пороги — берётся
 * больший. Порог применяется к уже сложенному: «Дубовая кора» под
 * «Щитом веры» даёт 18, а не 16 (PHB: «AC can't be less than 16»).
 */
export function armorClassWithEffects(base: number, effects: readonly SpellEffectRow[]): number {
  let bonus = 0;
  let floor = Number.NEGATIVE_INFINITY;
  for (const { modifiers } of activeSpellModifiers(effects)) {
    bonus += (modifiers.acBonus ?? 0) - (modifiers.acPenalty ?? 0);
    if (modifiers.acMinimum !== undefined) floor = Math.max(floor, modifiers.acMinimum);
  }
  return Math.max(base + bonus, floor + bonus, floor);
}

/** Скорость с заклинаниями: прибавки, затем множители («Ускорение» ×2, «Замедление» ×½). */
export function speedWithEffects(speed: number, effects: readonly SpellEffectRow[]): number {
  const active = activeSpellModifiers(effects);
  const freedom = active.some(({ modifiers }) => modifiers.mobility === 'freedom');
  const cloud = active.find(({ modifiers }) => ['gas', 'wind'].includes(modifiers.mobility ?? ''));
  let feet = cloud?.modifiers.speeds?.fly ?? speed;
  let factor = 1;
  for (const { modifiers } of active) {
    feet += Math.max(freedom ? 0 : -Infinity, modifiers.speedBonusFeet ?? 0);
    factor *= Math.max(freedom ? 1 : 0, modifiers.speedMultiplier ?? 1);
  }
  return Math.max(0, Math.floor(feet * factor));
}

/**
 * Сопротивления с заклинаниями. `magical` — урон магический (заклинание
 * или оружие с чертой «оружие магическое», Р9): «Каменная кожа» его не
 * режет.
 */
export function resistancesWithEffects(
  base: readonly string[],
  effects: readonly SpellEffectRow[],
  magical = false,
): string[] {
  const extra = activeSpellModifiers(effects).flatMap(({ modifiers }) => [
    ...(modifiers.resistances ?? []),
    ...(magical ? [] : (modifiers.resistNonmagical ?? [])),
  ]);
  return [...new Set([...base, ...extra])];
}

/** Участник для стороны: id, сторона и признак монстра (`sideOf`). */
type SidedParticipant = Parameters<typeof isAlly>[0];

/**
 * Снимает ли урон эффект заклинания на носителе: «Гипнотический узор» —
 * любой урон, «Очарование личности» (`'casterSide'`) — только урон от
 * заклинателя или его стороны. Бьющий неизвестен (ведущий правит хиты
 * рукой) — сторону он не называет, и такое заклинание держится.
 */
export function endsOnDamageBy(
  effect: SpellEffectRow,
  dealer: SidedParticipant | null,
  caster: SidedParticipant | null,
): boolean {
  if (effect.code !== SPELL_EFFECT_CODE || !effect.spellCode) return false;
  const variant = (effect.data as { variant?: unknown } | null)?.variant;
  const ends = spellMechanicFor(
    effect.spellCode,
    typeof variant === 'string' ? variant : null,
  )?.endsOnDamage;
  if (ends === true) return true;
  return ends === 'casterSide' && dealer !== null && caster !== null && isAlly(dealer, caster);
}

/**
 * Общий запас лечения поровну (`healPool`): каждой цели не больше
 * недостающего, а то, что ей не нужно, делится между остальными — уровень
 * «доливается» до тех пор, пока хватает запаса. Остаток от деления — по
 * одному первым по порядку. Возвращает долю каждой цели.
 */
export function distributeHealPool(
  total: number,
  needs: readonly { id: string; missing: number }[],
): Record<string, number> {
  const missing = (need: { missing: number }) => Math.max(0, need.missing);
  const used = (level: number) =>
    needs.reduce((sum, need) => sum + Math.min(missing(need), level), 0);
  let level = 0;
  let top = Math.max(0, ...needs.map(missing));
  while (level < top) {
    const mid = Math.ceil((level + top) / 2);
    if (used(mid) <= total) level = mid;
    else top = mid - 1;
  }
  let left = total - used(level);
  const shares: Record<string, number> = {};
  for (const need of needs) {
    const extra = left > 0 && missing(need) > level ? 1 : 0;
    left -= extra;
    shares[need.id] = Math.min(missing(need), level) + extra;
  }
  return shares;
}

/**
 * Заклинания воскрешения для «Божественного вмешательства» (р. 24): у
 * «Оживления» и «Воскрешений» время сотворения — час, в бою их творит
 * только божество, и запись у них — пометка вне боя. Здесь — что они
 * делают с мёртвым на сцене: давность (`null` — любая) и хиты.
 */
export const REVIVAL_SPELLS: Readonly<
  Record<string, { withinRounds: number | null; hp: 'ONE' | 'MAX' }>
> = {
  revivify: { withinRounds: 10, hp: 'ONE' },
  'raise-dead': { withinRounds: null, hp: 'ONE' },
  resurrection: { withinRounds: null, hp: 'MAX' },
  'true-resurrection': { withinRounds: null, hp: 'MAX' },
};

/** Кость прибавки со знаком: «-1d4» вычитается («Порча»). */
export interface SignedDice {
  spellCode: string;
  count: number;
  sides: number;
  sign: 1 | -1;
}

function signedDice(spellCode: string, notation: string): SignedDice | null {
  const match = /^([+-])?\s*(\d+)d(\d+)$/i.exec(notation.trim());
  if (!match) return null;
  return {
    spellCode,
    sign: match[1] === '-' ? -1 : 1,
    count: Number(match[2]),
    sides: Number(match[3]),
  };
}

export function attackDiceFrom(effects: readonly SpellEffectRow[]): SignedDice[] {
  return activeSpellModifiers(effects).flatMap(({ spellCode, modifiers }) => {
    const dice = modifiers.attackDice ? signedDice(spellCode, modifiers.attackDice) : null;
    return dice ? [dice] : [];
  });
}

export function saveDiceFrom(effects: readonly SpellEffectRow[]): SignedDice[] {
  return activeSpellModifiers(effects).flatMap(({ spellCode, modifiers }) => {
    const dice = modifiers.saveDice ? signedDice(spellCode, modifiers.saveDice) : null;
    return dice ? [dice] : [];
  });
}

/** Бросает прибавочные кости и отдаёт их слагаемыми — по одному на заклинание. */
export function rollSignedDice(
  dice: readonly SignedDice[],
  random: (sides: number) => number,
): { spellCode: string; value: number }[] {
  return dice.map((entry) => {
    let sum = 0;
    for (let i = 0; i < entry.count; i += 1) sum += random(entry.sides);
    return { spellCode: entry.spellCode, value: entry.sign * sum };
  });
}

/** Преимущество спасброска этой характеристики от заклинаний — помеха и преимущество гасят друг друга. */
export function saveAdvantageFrom(
  effects: readonly SpellEffectRow[],
  ability: AbilityCode,
): AdvantageMode {
  return combineAdvantage(saveAdvantageSources(effects, ability));
}

/** Источники по одному на заклинание — для сведения вместе с прочими (ярость, правило). */
export function saveAdvantageSources(
  effects: readonly SpellEffectRow[],
  ability: AbilityCode,
): ('ADVANTAGE' | 'DISADVANTAGE')[] {
  return activeSpellModifiers(effects).flatMap(({ modifiers }) => [
    ...(modifiers.saveAdvantage?.includes(ability) ? ['ADVANTAGE' as const] : []),
    ...(modifiers.saveDisadvantage?.includes(ability) ? ['DISADVANTAGE' as const] : []),
  ]);
}

export function weaponDamageFrom(
  effects: readonly SpellEffectRow[],
): { spellCode: string; dice: string; type: string }[] {
  return activeSpellModifiers(effects).flatMap(({ spellCode, modifiers }) =>
    modifiers.weaponDamage ? [{ spellCode, ...modifiers.weaponDamage }] : [],
  );
}

export function blocksReactions(effects: readonly SpellEffectRow[]): boolean {
  return activeSpellModifiers(effects).some(({ modifiers }) => modifiers.noReactions === true);
}

/**
 * Что заклинание делает с носителем — короткими пунктами для статуса
 * («+2 КД», «атаки по нему с преимуществом»). Ключи — для перевода на
 * фронте, а не готовый текст: пакет языков не знает.
 */
export type SpellEffectSummaryItem =
  | { key: 'acBonus' | 'acPenalty' | 'acMinimum' | 'speedBonus' | 'saveBonus'; value: number }
  | { key: 'speedMultiplier'; value: number }
  | { key: 'attackDice' | 'saveDice'; value: string }
  | { key: 'ownAttacks' | 'incoming'; value: AdvantageEffect }
  | { key: 'saveAdvantage' | 'saveDisadvantage'; value: AbilityCode[] }
  | { key: 'resistances' | 'resistNonmagical'; value: string[] }
  | { key: 'weaponDamage'; value: string; type: string }
  | {
      key:
        | 'noReactions'
        | 'noHealing'
        | 'repeatSave'
        | 'repeatSaveStart'
        | 'repeatSaveUnseen'
        | 'endsWhenBearerAttacks';
    };

export function spellEffectSummary(spellCode: string, data?: unknown): SpellEffectSummaryItem[] {
  const variant = (data as { variant?: unknown } | null | undefined)?.variant;
  const mechanic = spellMechanicFor(spellCode, typeof variant === 'string' ? variant : null);
  if (!mechanic) return [];
  const [active] = activeSpellModifiers([{ code: SPELL_EFFECT_CODE, spellCode, data }]);
  const m = active?.modifiers ?? {};
  const items: SpellEffectSummaryItem[] = [];
  if (m.acBonus) items.push({ key: 'acBonus', value: m.acBonus });
  if (m.acPenalty) items.push({ key: 'acPenalty', value: m.acPenalty });
  if (m.acMinimum !== undefined) items.push({ key: 'acMinimum', value: m.acMinimum });
  else if (m.acBase !== undefined) items.push({ key: 'acMinimum', value: m.acBase });
  if (m.attackDice) items.push({ key: 'attackDice', value: m.attackDice });
  if (m.saveDice) items.push({ key: 'saveDice', value: m.saveDice });
  if (m.saveBonus) items.push({ key: 'saveBonus', value: m.saveBonus });
  if (m.ownAttacks && m.ownAttacks !== 'NORMAL')
    items.push({ key: 'ownAttacks', value: m.ownAttacks });
  if (m.incoming && m.incoming !== 'NORMAL') items.push({ key: 'incoming', value: m.incoming });
  if (m.saveAdvantage?.length) items.push({ key: 'saveAdvantage', value: m.saveAdvantage });
  if (m.saveDisadvantage?.length)
    items.push({ key: 'saveDisadvantage', value: m.saveDisadvantage });
  if (m.speedBonusFeet) items.push({ key: 'speedBonus', value: m.speedBonusFeet });
  if (m.speedMultiplier && m.speedMultiplier !== 1) {
    items.push({ key: 'speedMultiplier', value: m.speedMultiplier });
  }
  if (m.resistances?.length) items.push({ key: 'resistances', value: m.resistances });
  if (m.resistNonmagical?.length) {
    items.push({ key: 'resistNonmagical', value: m.resistNonmagical });
  }
  if (m.weaponDamage) {
    items.push({ key: 'weaponDamage', value: m.weaponDamage.dice, type: m.weaponDamage.type });
  }
  if (m.noReactions) items.push({ key: 'noReactions' });
  if (m.noHealing) items.push({ key: 'noHealing' });
  // Ритм повтора виден в подписи: «Призрачный убийца» бросает в начале
  // хода и бьёт на провале, «Страх» — только не видя заклинателя.
  const repeat = repeatSaveOf(mechanic);
  if (repeat) {
    items.push({
      key:
        repeat.at === 'START'
          ? 'repeatSaveStart'
          : repeat.when === 'NO_LINE_OF_SIGHT'
            ? 'repeatSaveUnseen'
            : 'repeatSave',
    });
  }
  if (mechanic.endsWhenBearerAttacks) items.push({ key: 'endsWhenBearerAttacks' });
  return items;
}

/** Чувства от заклинаний на носителе: большее из радиусов, «видит невидимое» — любое. */
export function spellSensesFrom(effects: readonly SpellEffectRow[]): {
  darkvision: number;
  truesight: number;
  seeInvisible: boolean;
} {
  const out = { darkvision: 0, truesight: 0, seeInvisible: false };
  for (const { modifiers } of activeSpellModifiers(effects)) {
    out.darkvision = Math.max(out.darkvision, modifiers.senses?.darkvision ?? 0);
    out.truesight = Math.max(out.truesight, modifiers.senses?.truesight ?? 0);
    out.seeInvisible ||= modifiers.senses?.seeInvisible === true;
  }
  return out;
}

/** Скорость полёта от заклинаний («Полёт»); ноль — не летает. */
export function flySpeedFrom(effects: readonly SpellEffectRow[]): number {
  return Math.max(0, ...activeSpellModifiers(effects).map((m) => m.modifiers.speeds?.fly ?? 0));
}

/** Висит ли носитель «Левитацией». */
export function isLevitating(effects: readonly SpellEffectRow[]): boolean {
  return activeSpellModifiers(effects).some((m) => m.modifiers.levitating === true);
}

/**
 * Свет и подсветка эффекта на носителе. «Клеймящая кара» лежит на
 * заклинателе до удара и светить не должна: её свет — на поражённом,
 * куда эффект переходит с пометкой `data.branded`.
 */
export function bearerLightOf(effect: SpellEffectRow): {
  light: LightSpec | null;
  reveals: boolean;
} {
  if ((effect.code !== SPELL_EFFECT_CODE && effect.code !== SPELL_HELD_CODE) || !effect.spellCode)
    return { light: null, reveals: false };
  const variant = (effect.data as { variant?: unknown } | null)?.variant;
  const mechanic = spellMechanicFor(effect.spellCode, typeof variant === 'string' ? variant : null);
  if (!mechanic) return { light: null, reveals: false };
  const branded = (effect.data as { branded?: unknown } | null)?.branded === true;
  if (mechanic.consumedOnOwnAttack && !branded) return { light: null, reveals: false };
  // Свет в руке заклинателя («Солнечный луч») несёт метка держания, а не
  // ослеплённые лучом: иначе светились бы они.
  if (heldOnCaster(mechanic) !== (effect.code === SPELL_HELD_CODE)) {
    return { light: null, reveals: false };
  }
  return {
    light: mechanic.light && mechanic.light.on !== 'ZONE' ? mechanic.light : null,
    reveals: mechanic.revealInvisible === true,
  };
}

/**
 * Нужна ли заклинанию метка держания на заклинателе (`SPELL_HELD`): у него
 * есть повторы, а сам эффект ложится не на заклинателя.
 */
export function heldOnCaster(mechanic: SpellMechanic | null): boolean {
  return (mechanic?.followUps?.length ?? 0) > 0 && mechanic?.bearer !== 'CASTER';
}

/** Плоская прибавка к спасброскам от заклинаний. */
export function saveBonusFrom(effects: readonly SpellEffectRow[], ability?: AbilityCode): number {
  return activeSpellModifiers(effects).reduce(
    (sum, { modifiers }) =>
      sum + (modifiers.saveBonus ?? 0) + (ability ? (modifiers.saveByAbility?.[ability] ?? 0) : 0),
    0,
  );
}

export function blocksHealing(effects: readonly SpellEffectRow[]): boolean {
  return activeSpellModifiers(effects).some(({ modifiers }) => modifiers.noHealing === true);
}

/**
 * Поля SRD с поправкой по тексту описания (`SpellMechanic.override`).
 * Сервер и лист персонажа спрашивают разрешение заклинания через неё,
 * а не через сырые поля: иначе «Божественное благоволение» снова било
 * бы цель костями своей прибавки.
 */
export function withSpellOverride<
  T extends {
    code?: string;
    attackType: string | null;
    saveAbility: string | null;
    damageAtSlotLevel: unknown;
    damageAtLevel: unknown;
    healAtSlotLevel: unknown;
    variant?: string | null;
  },
>(spell: T): T {
  const override = spell.code ? spellMechanicFor(spell.code, spell.variant)?.override : undefined;
  if (!override) return spell;
  const next = { ...spell } as T & {
    saveHalfOnSuccess?: boolean;
    areaShape?: string | null;
    areaSizeFeet?: number | null;
  };
  if (override.attackType !== undefined) next.attackType = override.attackType;
  if (override.saveAbility !== undefined) next.saveAbility = override.saveAbility;
  if (override.saveHalfOnSuccess !== undefined) next.saveHalfOnSuccess = override.saveHalfOnSuccess;
  if (override.damage === false) {
    next.damageAtSlotLevel = null;
    next.damageAtLevel = null;
  }
  if (override.heal === false) next.healAtSlotLevel = null;
  if (override.damageAtSlotLevel) next.damageAtSlotLevel = override.damageAtSlotLevel;
  if (override.damageType && 'damageType' in spell) {
    (next as { damageType?: string }).damageType = override.damageType;
  }
  if (override.range !== undefined && 'range' in spell)
    (next as { range?: string }).range = override.range;
  if (override.area !== undefined && 'areaShape' in spell) {
    next.areaShape = override.area?.shape ?? null;
    next.areaSizeFeet = override.area?.size ?? null;
  }
  return next;
}

/**
 * Сколько лучей у заклинания с лучами; `null` — лучей нет. У
 * «Таинственного взрыва» число растёт уровнем заклинателя, у
 * «Волшебной стрелы» и «Палящего луча» — кругом ячейки.
 */
export function spellRayCount(
  code: string,
  spellLevel: number,
  slotLevel: number | null,
  casterLevel: number,
): number | null {
  const rays = spellMechanic(code)?.rays;
  if (!rays) return null;
  if (rays.byCasterLevel) {
    let count = 1;
    for (const [level, value] of Object.entries(rays.byCasterLevel)) {
      if (casterLevel >= Number(level)) count = Math.max(count, value);
    }
    return count;
  }
  const above = slotLevel === null ? 0 : Math.max(0, slotLevel - spellLevel);
  return (rays.base ?? 1) + (rays.perSlot ?? 0) * above;
}

/**
 * Запись «4d6 + 4d6» по видам урона (`override.damageTypes`):
 * «Удар пламени» — огонь и излучение. `null` — запись не делится на
 * столько частей, сколько видов названо.
 */
export function splitDamageByType(
  notation: string,
  types: readonly string[],
): { dice: string; type: string }[] | null {
  const parts = notation.split('+').map((part) => part.trim());
  if (parts.length !== types.length || !parts.every((part) => /^\d+d\d+$/i.test(part))) return null;
  return parts.map((dice, index) => ({ dice, type: types[index] as string }));
}

/** Кости прибавки к урону оружием на этом круге: база плюс `perSlot` за круг выше. */
export function weaponDiceAtSlot(
  weaponDamage: NonNullable<SpellModifiers['weaponDamage']>,
  spellLevel: number,
  slotLevel: number | null,
): string {
  const match = /^(\d+)d(\d+)$/i.exec(weaponDamage.dice.trim());
  if (!match || !weaponDamage.perSlot || slotLevel === null) return weaponDamage.dice;
  const count = Number(match[1]) + weaponDamage.perSlot * Math.max(0, slotLevel - spellLevel);
  return `${count}d${match[2]}`;
}

/** Иммунитеты к урону от заклинаний на носителе («Пустой разум»). */
export function damageImmunitiesFrom(effects: readonly SpellEffectRow[]): string[] {
  return [
    ...new Set(
      activeSpellModifiers(effects).flatMap(({ modifiers }) => modifiers.damageImmunities ?? []),
    ),
  ];
}

/** Есть ли на носителе поправка-признак (`healMaximized`, `cannotStand`…). */
export function spellFlagOn(
  effects: readonly SpellEffectRow[],
  flag: 'healMaximized' | 'deathSaveAdvantage' | 'cannotStand' | 'cannotBeSurprised' | 'cannotCast',
): boolean {
  return activeSpellModifiers(effects).some(({ modifiers }) => modifiers[flag] === true);
}

/** Преимущество спасброска против этих состояний («Защита от яда» — отравление). */
export function saveAdvantageVsConditions(
  effects: readonly SpellEffectRow[],
  conditions: readonly ConditionCode[],
): boolean {
  return activeSpellModifiers(effects).some(({ modifiers }) =>
    (modifiers.saveAdvantageVs ?? []).some((code) => conditions.includes(code)),
  );
}

/** «Щит» против «Волшебной стрелы»: урона от этого заклинания носитель не получает. */
export function immuneToSpell(effects: readonly SpellEffectRow[], spellCode: string): boolean {
  return activeSpellModifiers(effects).some(({ modifiers }) =>
    (modifiers.immuneSpells ?? []).includes(spellCode),
  );
}

/** Помеха атакам носителя, идущим от этой характеристики («Зараза»). */
export function attackDisadvantageFor(
  effects: readonly SpellEffectRow[],
  ability: AbilityCode | null | undefined,
): boolean {
  if (!ability) return false;
  return activeSpellModifiers(effects).some(({ modifiers }) =>
    (modifiers.attackDisadvantageAbilities ?? []).includes(ability),
  );
}

/** Уязвим ко всему урону («Зараза», гниль плоти). */
export function vulnerableToAll(effects: readonly SpellEffectRow[]): boolean {
  return activeSpellModifiers(effects).some(({ modifiers }) => modifiers.vulnerableAll === true);
}

/** Множитель урона оружием Силой («Луч слабости» — ½); 1 — поправки нет. */
export function strengthDamageFactor(effects: readonly SpellEffectRow[]): number {
  return activeSpellModifiers(effects).reduce(
    (factor, { modifiers }) => factor * (modifiers.weaponDamageMultiplier?.factor ?? 1),
    1,
  );
}

/**
 * Состояния, которые не ложатся на носителя от существа этого типа
 * («Защита от добра и зла»: очарование и испуг от нежити и прочих).
 * Тип источника неизвестен — защита не срабатывает.
 */
export function conditionImmunitiesFromSpells(
  effects: readonly SpellEffectRow[],
  sourceType: string | null | undefined,
): ConditionCode[] {
  if (!sourceType) return [];
  const type = creatureTypeOf(sourceType);
  return activeSpellModifiers(effects).flatMap(({ modifiers }) =>
    modifiers.conditionImmunitiesFrom?.sourceTypes.includes(type)
      ? modifiers.conditionImmunitiesFrom.conditions
      : [],
  );
}

/** Проверка навыка или характеристики носителя глазами заклинаний на нём. */
export interface SpellCheckMods {
  advantage: ('ADVANTAGE' | 'DISADVANTAGE')[];
  /** Плоские прибавки — слагаемым на заклинание. */
  bonus: { spellCode: string; value: number }[];
  /** Кости к проверке («Указание»): тратят свой эффект. */
  dice: { spellCode: string; dice: string; effectIndex: number }[];
}

/**
 * Поправки проверки от заклинаний на носителе (§3.1 плана w8):
 * преимущество по характеристике, помеха навыка «против всех, кроме
 * наложившего» (`againstId` — на кого смотрят), прибавка навыка, кость.
 */
export function spellCheckMods(
  effects: readonly SpellEffectRow[],
  check: { ability: AbilityCode; skill?: string | null; againstId?: string | null },
): SpellCheckMods {
  const out: SpellCheckMods = { advantage: [], bonus: [], dice: [] };
  effects.forEach((effect, effectIndex) => {
    const [active] = activeSpellModifiers([effect]);
    if (!active) return;
    const m = active.modifiers;
    if (m.allChecksDisadvantage || m.abilityCheckDisadvantage?.includes(check.ability))
      out.advantage.push('DISADVANTAGE');
    if (m.checkAdvantage?.some((code) => code === 'ALL' || code === check.ability)) {
      out.advantage.push('ADVANTAGE');
    }
    // «Порабощение»: помеха — к проверке против кого-то, кроме заклинателя;
    // проверка без того, на кого смотрят, помехи не получает.
    if (
      check.skill &&
      m.checkDisadvantage?.includes(check.skill) &&
      check.againstId != null &&
      check.againstId !== effect.sourceId
    ) {
      out.advantage.push('DISADVANTAGE');
    }
    const bonus = check.skill ? m.checkBonus?.[check.skill] : undefined;
    if (bonus) out.bonus.push({ spellCode: active.spellCode, value: bonus });
    if (m.checkDice) out.dice.push({ spellCode: active.spellCode, dice: m.checkDice, effectIndex });
  });
  return out;
}

/** Подготовленные эффекты, которые руна умеет автономно разрешить
 * при входе. Предметы и атаки с отдельным броском сюда не входят. */
export const GLYPH_STORED_SPELLS: readonly string[] = [
  'fireball',
  'shatter',
  'circle-of-death',
  'flame-strike',
  'sacred-flame',
  'poison-spray',
  'finger-of-death',
  'hold-person',
  'hold-monster',
  'blindness-deafness',
  'hideous-laughter',
  'haste',
  'invisibility',
  'greater-invisibility',
  'shield-of-faith',
  'protection-from-evil-and-good',
  'fly',
  'jump',
  'longstrider',
  'barkskin',
  'spider-climb',
  'freedom-of-movement',
];

/** После провала спасброска действует ровно одна ступень. Смерть разбирает killThreshold. */
export function divineWordConditions(
  hp: number,
): { codes: ConditionCode[]; rounds: number } | null {
  if (hp <= 20 || hp > 50) return null;
  if (hp <= 30) return { codes: ['deafened', 'blinded', 'stunned'], rounds: 600 };
  if (hp <= 40) return { codes: ['deafened', 'blinded'], rounds: 100 };
  return { codes: ['deafened'], rounds: 10 };
}

/** Уже выбранное поведение, общее для всех клиентов до конца хода. */
export interface MindTurn {
  kind:
    | 'halt'
    | 'grovel'
    | 'drop'
    | 'flee'
    | 'approach'
    | 'other'
    | 'fear'
    | 'wander'
    | 'idle'
    | 'strike'
    | 'normal';
  roll?: number;
  direction?: number;
  targetId?: string;
}
