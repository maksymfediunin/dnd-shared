import { z } from 'zod';
import {
  ABILITY_CODES,
  abilityCodeSchema,
  alignmentSchema,
  classCodeSchema,
  genderSchema,
  levelChoiceTypeSchema,
  WEAPON_PROPERTIES,
} from '../enums/character.js';
import { POINT_BUY_MAX, POINT_BUY_MIN } from '../rules/abilities.js';

const codeSchema = z.string().trim().min(1).max(100);

/**
 * Границы здесь — границы покупки очков, а не всей шкалы: бюджет в
 * 27 очков проверяет сервис движком, но значение вне 8–15 покупкой
 * не набирается вовсе, и ловить его дешевле схемой.
 */
export const abilityScoreSchema = z.number().int().min(POINT_BUY_MIN).max(POINT_BUY_MAX);

export const abilityScoresSchema = z.object(
  Object.fromEntries(ABILITY_CODES.map((code) => [code, abilityScoreSchema])) as Record<
    (typeof ABILITY_CODES)[number],
    typeof abilityScoreSchema
  >,
);

/** Кость урона вида «2d6»: свободная строка приехала бы в боёвку. */
const damageDiceSchema = z.string().regex(/^\d+d\d+$/);

/**
 * Самодельное оружие описывается теми же полями, что и справочное,
 * чтобы движок правил не различал своё и справочное.
 */
export const customWeaponProfileSchema = z.object({
  category: z.enum(['SIMPLE', 'MARTIAL']),
  rangeType: z.enum(['MELEE', 'RANGED']),
  damageDice: damageDiceSchema,
  damageType: z.string().trim().min(1).max(50),
  versatileDice: damageDiceSchema.optional(),
  properties: z.array(z.enum(WEAPON_PROPERTIES)).default([]),
  normalRange: z.number().int().positive().optional(),
  longRange: z.number().int().positive().optional(),
  throwNormalRange: z.number().int().positive().optional(),
  throwLongRange: z.number().int().positive().optional(),
});

export const customArmorProfileSchema = z.object({
  category: z.enum(['LIGHT', 'MEDIUM', 'HEAVY', 'SHIELD']),
  baseAc: z.number().int().min(1).max(30),
  /** null — предела бонуса Ловкости нет; ноль — Ловкость не учитывается. */
  dexBonusCap: z.number().int().min(0).max(10).nullable().default(null),
  strengthRequirement: z.number().int().min(0).max(30).nullable().default(null),
  stealthDisadvantage: z.boolean().default(false),
});

/**
 * Предмет инвентаря: либо справочный код, либо своё название. Пустой
 * предмет без того и другого показать в листе нечем.
 */
export const characterItemInputSchema = z
  .object({
    itemCode: codeSchema.optional(),
    customName: z.string().trim().min(1).max(120).optional(),
    customWeaponProfile: customWeaponProfileSchema.optional(),
    customArmorProfile: customArmorProfileSchema.optional(),
    quantity: z.number().int().min(1).max(9999).default(1),
    isEquipped: z.boolean().default(false),
    slot: z.string().trim().max(50).optional(),
    /**
     * Оговорки защиты монстров (план волны 7, р. 13): магическое оружие и
     * материал — серебро, адамантин. Нет — немагическая сталь.
     */
    isMagical: z.boolean().optional(),
    material: z.enum(['SILVERED', 'ADAMANTINE']).nullable().optional(),
  })
  .refine((item) => Boolean(item.itemCode ?? item.customName), {
    message: 'Нужен код справочного предмета или своё название',
  });

/** Выбор одного из вариантов стартового снаряжения класса. */
export const equipmentChoiceSchema = z.object({
  choiceIndex: z.number().int().min(0),
  optionIndex: z.number().int().min(0),
  /**
   * Конкретные предметы для частей варианта, заданных категорией
   * («любое простое оружие», «два воинских оружия»), по порядку: по
   * одному на каждую единицу категории. Без них сервер по-старому
   * кладёт заглушку с названием категории — у неё нет профиля оружия,
   * и в бою она бесполезна; мастер присылает их всегда.
   */
  itemCodes: z.array(codeSchema).max(4).default([]),
});

/**
 * `.strict()` здесь по той же причине, что у updateMeSchema: без него
 * запрос с полем `level` или `ownerId` прошёл бы проверку, и защита
 * зависела бы от того, не забыл ли сервис отфильтровать поле руками.
 */
export const characterCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    raceCode: codeSchema,
    classCode: classCodeSchema,
    /**
     * Подкласс при создании нужен трём классам, у которых он
     * открывается на первом уровне: жрецу, чародею и колдуну. Без
     * этого поля их домен, происхождение и покровитель недостижимы
     * вовсе — повышение уровня спрашивает только про следующий
     * уровень, а первый уже позади. Остальным девяти поле не нужно:
     * им подкласс достанется на втором или третьем.
     */
    subclassCode: codeSchema.optional(),
    backgroundCode: codeSchema,
    gender: genderSchema,
    alignment: alignmentSchema,
    abilities: abilityScoresSchema,
    skillCodes: z.array(codeSchema).max(20).default([]),
    languageCodes: z.array(codeSchema).max(20).default([]),
    equipmentChoices: z.array(equipmentChoiceSchema).max(20).default([]),
    /**
     * Предметы из категорий снаряжения предыстории по порядку её
     * вариантов: святой символ послушника, инструмент артиста,
     * инструменты ремесленника. Раньше эти варианты терялись целиком.
     */
    backgroundItemCodes: z.array(codeSchema).max(4).default([]),
    spellCodes: z.array(codeSchema).max(50).default([]),
    /**
     * Характеристики, которые игрок выбрал сам, когда раса даёт выбор
     * вместо жёсткой прибавки: у полуэльфа это «+1 к двум на выбор».
     * Без этого поля полуэльф молча получал только +2 к Харизме, а
     * две трети его расовой прибавки терялись.
     */
    chosenAbilityBonuses: z.array(abilityCodeSchema).max(6).default([]),
    /**
     * Выборы, которые даёт раса: два навыка полуэльфа, инструмент
     * дварфа, заговор высшего эльфа, драконий предок дракорождённого.
     * Раньше их не спрашивали вовсе — черты лежали текстом.
     */
    racialChoices: z
      .object({
        skillCodes: z.array(codeSchema).max(4).default([]),
        toolCode: codeSchema.optional(),
        cantripCode: codeSchema.optional(),
        /** Код подчерты — `draconic-ancestry-red` и т.п. */
        ancestry: codeSchema.optional(),
      })
      .strict()
      .default({ skillCodes: [] }),
    /**
     * Выборы внутри классовых умений первого уровня: боевой стиль
     * воина, экспертиза плута, избранный враг следопыта. Умение
     * называется кодом, значение — кодом выбранного варианта.
     */
    featureChoices: z
      .array(z.object({ featureCode: codeSchema, value: codeSchema }))
      .max(20)
      .default([]),
    publicDescription: z.string().max(5000).optional(),
    biography: z.string().max(20000).optional(),
  })
  .strict();

/**
 * Правка меняет только то, что игрок правит руками. Уровень,
 * характеристики и класс сюда не входят: их меняет повышение уровня,
 * а не свободная правка листа. Портрет приходит отдельным маршрутом
 * загрузки файла.
 */
export const characterUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    alignment: alignmentSchema.optional(),
    publicDescription: z.string().max(5000).nullable().optional(),
    biography: z.string().max(20000).nullable().optional(),
    currentHitPoints: z.number().int().min(0).optional(),
    temporaryHitPoints: z.number().int().min(0).optional(),
    hitDiceRemaining: z.number().int().min(0).optional(),
    inspiration: z.boolean().optional(),
    items: z.array(characterItemInputSchema).max(200).optional(),
    preparedSpellCodes: z.array(codeSchema).max(100).optional(),
  })
  .strict();

/**
 * Отдых. Короткий возвращает ресурсы короткого отдыха (ци, второе
 * дыхание, всплеск действий…) и ячейки договора колдуна; долгий — всё:
 * ресурсы, ячейки, хиты и половину костей хитов.
 */
/** Вид урона исчадной стойкости — тот же перечень, что у сопротивлений справочника. */
export const FIENDISH_RESILIENCE_TYPES = [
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
] as const;

/**
 * Что сделано на отдыхе сверх возврата ресурсов (план волны 8, р. 22–25):
 * кости хитов короткого отдыха, ячейки «Магического / Природного
 * восстановления», выбор исчадной стойкости. Без полей — отдых прежний.
 */
const restChoices = {
  /** Сколько костей хитов потратить на коротком отдыхе. */
  hitDice: z.number().int().min(0).max(20).optional(),
  /** Ячейки, возвращаемые умением короткого отдыха: круги по одной ячейке. */
  recoverSlots: z
    .object({
      featureCode: z.string().min(1).max(64),
      levels: z.array(z.number().int().min(1).max(9)).min(1).max(10),
    })
    .optional(),
  fiendishResilienceType: z.enum(FIENDISH_RESILIENCE_TYPES).optional(),
  wishLightActivity: z.literal(true).optional(),
};

export const restSchema = z.object({ kind: z.enum(['SHORT', 'LONG']), ...restChoices }).strict();

/**
 * Отдых загона от ведущего. Без `characterIds` — все персонажи комнаты;
 * со списком — только они: часть отряда стоит в дозоре или ушла вперёд.
 */
export const roomRestSchema = z
  .object({
    kind: z.enum(['SHORT', 'LONG']),
    characterIds: z.array(z.uuid()).min(1).max(50).optional(),
    /**
     * Кости хитов каждого на коротком отдыхе: «Песнь отдыха» лучшего барда
     * комнаты добавляет кость тем, кто потратил хоть одну (р. 22).
     */
    hitDice: z
      .array(z.object({ characterId: z.uuid(), count: z.number().int().min(0).max(20) }))
      .max(50)
      .optional(),
  })
  .strict();

export const levelChoiceSchema = z.object({
  choiceType: levelChoiceTypeSchema,
  choiceValue: z.string().trim().min(1).max(100),
});

export const levelUpSchema = z
  .object({
    choices: z.array(levelChoiceSchema).max(20).default([]),
  })
  .strict();

export type AbilityScoresInput = z.infer<typeof abilityScoresSchema>;
export type CharacterCreateInput = z.infer<typeof characterCreateSchema>;
export type CharacterUpdateInput = z.infer<typeof characterUpdateSchema>;
export type CharacterItemInput = z.infer<typeof characterItemInputSchema>;
export type CustomWeaponProfile = z.infer<typeof customWeaponProfileSchema>;
export type CustomArmorProfile = z.infer<typeof customArmorProfileSchema>;
export type RestInput = z.infer<typeof restSchema>;
export type RoomRestInput = z.infer<typeof roomRestSchema>;

/** Трата (+) или возврат (−) ресурса класса вне боя: ци, ярость, вдохновение. */
export const resourceSpendSchema = z.object({
  delta: z.number().int().min(-100).max(100),
});
export type ResourceSpendInput = z.infer<typeof resourceSpendSchema>;
export type LevelChoiceInput = z.infer<typeof levelChoiceSchema>;
export type LevelUpInput = z.infer<typeof levelUpSchema>;
