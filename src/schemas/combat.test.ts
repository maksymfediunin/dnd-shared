import { describe, expect, it } from 'vitest';
import {
  abilityInputSchema,
  attackInputSchema,
  availableActionSchema,
  castInputSchema,
  damageInputSchema,
  encounterEventPayloadSchema,
  initiativeInputSchema,
  participantActionsResponseSchema,
  reactionAnswerSchema,
  reactionWindowViewSchema,
  startCombatInputSchema,
} from './combat.js';

describe('attackInputSchema', () => {
  it('принимает атаку оружием персонажа', () => {
    const parsed = attackInputSchema.parse({
      targetId: '11111111-1111-4111-8111-111111111111',
      weaponItemId: 'itm_longsword',
    });

    // Преимущество не указано — значит обычный бросок.
    expect(parsed.advantageMode).toBe('NONE');
  });

  it('принимает атаку действием монстра', () => {
    const parsed = attackInputSchema.parse({
      targetId: '11111111-1111-4111-8111-111111111111',
      monsterActionCode: 'goblin-scimitar',
      advantageMode: 'ADVANTAGE',
    });

    expect(parsed.monsterActionCode).toBe('goblin-scimitar');
  });

  // Хват выбирает бьющий: длинный меч ветерана двумя руками — 1к10, а не 1к8.
  it('принимает хват действия монстра и отвергает выбор роя', () => {
    const base = {
      targetId: '11111111-1111-4111-8111-111111111111',
      monsterActionCode: 'veteran-longsword-action',
    };
    expect(attackInputSchema.parse({ ...base, variant: 'twoHanded' }).variant).toBe('twoHanded');
    // «Рой на половине хитов» решает сервер по хитам, а не бьющий.
    expect(attackInputSchema.safeParse({ ...base, variant: 'bearerBloodied' }).success).toBe(false);
  });

  // Ровно один источник удара: иначе непонятно, чем бьют, и служба
  // выбирала бы за игрока.
  it('отвергает оружие и действие монстра разом', () => {
    const res = attackInputSchema.safeParse({
      targetId: '11111111-1111-4111-8111-111111111111',
      weaponItemId: 'itm_longsword',
      monsterActionCode: 'goblin-scimitar',
    });

    expect(res.success).toBe(false);
  });

  it('отвергает удар ничем', () => {
    const res = attackInputSchema.safeParse({
      targetId: '11111111-1111-4111-8111-111111111111',
    });

    expect(res.success).toBe(false);
  });
});

describe('initiativeInputSchema', () => {
  it('пустое тело — бросок за себя', () => {
    expect(initiativeInputSchema.parse({})).toEqual({});
  });

  // Ведущий вписывает число за отставшего: 1к20 плюс модификатор
  // никогда не выходит за эти границы даже у эльфа-плута.
  it('принимает участника и число от ведущего', () => {
    const parsed = initiativeInputSchema.parse({
      participantId: '11111111-1111-4111-8111-111111111111',
      value: 17,
    });

    expect(parsed.value).toBe(17);
  });

  it('отвергает число вне разумных границ', () => {
    expect(initiativeInputSchema.safeParse({ value: 0 }).success).toBe(false);
    expect(initiativeInputSchema.safeParse({ value: 41 }).success).toBe(false);
  });
});

describe('damageInputSchema', () => {
  it('пустое тело — бросок костей оружия', () => {
    expect(damageInputSchema.parse({})).toEqual({});
  });

  // Ведущему бывает нужно вписать урон руками — поправка, о которой
  // система не знает (сопротивление, половина от площади).
  it('принимает число от ведущего', () => {
    expect(damageInputSchema.parse({ amount: 7 }).amount).toBe(7);
  });

  it('отвергает отрицательный урон', () => {
    expect(damageInputSchema.safeParse({ amount: -1 }).success).toBe(false);
  });
});

describe('encounterEventPayloadSchema', () => {
  it('разбирает запись об атаке', () => {
    const parsed = encounterEventPayloadSchema.parse({
      kind: 'ATTACK',
      weaponName: 'Длинный меч',
      notation: '1d20+5',
      results: [14],
      total: 19,
      targetArmorClass: 15,
      outcome: 'HIT',
      isCritical: false,
    });

    expect(parsed).toMatchObject({ kind: 'ATTACK', outcome: 'HIT' });
  });

  it('принимает названия оружия по языкам и отвергает чужой язык', () => {
    const attack = {
      kind: 'ATTACK',
      weaponName: 'Рапіра',
      notation: '1d20+4',
      results: [17],
      total: 21,
      targetArmorClass: 10,
      outcome: 'HIT',
      isCritical: false,
    };
    const names = { ru: 'Рапира', uk: 'Рапіра', en: 'Rapier' };

    expect(encounterEventPayloadSchema.parse({ ...attack, weaponNames: names })).toMatchObject({
      weaponNames: names,
    });
    expect(
      encounterEventPayloadSchema.safeParse({ ...attack, weaponNames: { de: 'Rapier' } }).success,
    ).toBe(false);
  });

  it('хранит расклад бонуса атаки и отвергает незнакомый источник', () => {
    const attack = {
      kind: 'ATTACK',
      weaponName: 'Рапира',
      notation: '1d20+5',
      results: [12],
      total: 17,
      targetArmorClass: 15,
      outcome: 'HIT',
      isCritical: false,
    };
    const attackParts = [
      { source: 'dexterity', value: 3 },
      { source: 'proficiency', value: 2 },
    ];

    expect(encounterEventPayloadSchema.parse({ ...attack, attackParts })).toMatchObject({
      attackParts,
    });
    expect(
      encounterEventPayloadSchema.safeParse({
        ...attack,
        attackParts: [{ source: 'luck', value: 1 }],
      }).success,
    ).toBe(false);
  });

  it('разбирает запись об уроне', () => {
    const parsed = encounterEventPayloadSchema.parse({
      kind: 'DAMAGE',
      notation: '1d8+3',
      results: [5],
      amount: 8,
      damageType: 'slashing',
      temporaryAbsorbed: 0,
      hitPointsLeft: 4,
    });

    expect(parsed).toMatchObject({ kind: 'DAMAGE', amount: 8 });
  });

  // Второй вид урона атаки монстра (адская гончая: + 2к6 огнём) — прибавка
  // без заклинания: подписать её нечем, кроме вида урона.
  it('разбирает прибавку урона без заклинания', () => {
    const parsed = encounterEventPayloadSchema.parse({
      kind: 'DAMAGE',
      notation: '1d8+3',
      results: [5],
      amount: 15,
      damageType: 'piercing',
      spellBonus: [{ notation: '2d6', results: [3, 4], amount: 7, type: 'fire' }],
      temporaryAbsorbed: 0,
      hitPointsLeft: 4,
    });

    expect(parsed).toMatchObject({ spellBonus: [{ amount: 7, type: 'fire' }] });
  });

  // Форма записи зависит от вида события: запись об уроне без числа —
  // это испорченная строка журнала, и показать её нечем.
  it('отвергает запись об уроне без числа', () => {
    const res = encounterEventPayloadSchema.safeParse({
      kind: 'DAMAGE',
      notation: '1d8+3',
      results: [5],
    });

    expect(res.success).toBe(false);
  });

  // Ручной урон ведущего — не бросок: костей не было, и притворяться
  // ими нечем. `amount` при этом может быть больше ста — потолка на
  // кость, — и без пустого `results` эта же запись не читалась бы
  // обратно.
  // `notation` нет вовсе, а не русская подпись вроде «вручную»:
  // приложение трёхъязычное, а переводить строку, уже лежащую в базе,
  // нечем — подпись для ручного урона подбирает фронт по признаку
  // пустого `results`.
  it('разбирает ручной урон без записи броска и больше ста', () => {
    const parsed = encounterEventPayloadSchema.parse({
      kind: 'DAMAGE',
      results: [],
      amount: 150,
      damageType: 'slashing',
      temporaryAbsorbed: 0,
      hitPointsLeft: 0,
    });

    expect(parsed).toMatchObject({ kind: 'DAMAGE', amount: 150, results: [] });
    expect(parsed).not.toHaveProperty('notation');
  });
  // Потолок в двадцать костей ломал журнал сцены на бою: запись
  // ложилась, а `GET /events` на ней отвечал 400 до конца сцены.
  it('разбирает урон больше двадцати костей — дыхание древнего красного дракона', () => {
    const res = encounterEventPayloadSchema.safeParse({
      kind: 'DAMAGE',
      notation: '26d6',
      results: Array.from({ length: 26 }, () => 3),
      amount: 78,
      damageType: 'fire',
      temporaryAbsorbed: 0,
      hitPointsLeft: 0,
    });

    expect(res.success).toBe(true);
  });
  // Ручная правка хитов ведущим — не урон и не лечение, а поправка, и
  // читается она как поправка. До хвоста 22 подъём писался строкой
  // `HEAL`, а снижение не писалось вовсе: у `DAMAGE` обязателен тип
  // урона, которого у правки нет.
  it('разбирает ручное снижение хитов ведущим', () => {
    const parsed = encounterEventPayloadSchema.parse({
      kind: 'HP_ADJUST',
      delta: -7,
      hitPointsLeft: 5,
    });

    expect(parsed).toMatchObject({ kind: 'HP_ADJUST', delta: -7 });
  });
  // Правка, ничего не изменившая, — это не строка журнала, а шум: по
  // журналу разбирают спорный момент, и «ведущий поправил хиты на
  // ноль» в таком разборе не значит ничего.
  it('отвергает правку хитов без изменения', () => {
    const res = encounterEventPayloadSchema.safeParse({
      kind: 'HP_ADJUST',
      delta: 0,
      hitPointsLeft: 5,
    });

    expect(res.success).toBe(false);
  });

  // `HEAL` вернулся волной «в» уже с исполнителем — настоящим лечением
  // заклинанием, а не подъёмом хитов правкой ведущего: подъём правкой
  // так и остаётся `HP_ADJUST` (хвост 22).
  it('разбирает строку о лечении заклинанием', () => {
    const parsed = encounterEventPayloadSchema.parse({
      kind: 'HEAL',
      spellCode: 'cure-wounds',
      notation: '1d8+3',
      results: [5],
      amount: 8,
    });

    expect(parsed).toMatchObject({ kind: 'HEAL', spellCode: 'cure-wounds', amount: 8 });
  });

  it('лечение без заклинания — не строка журнала: правка хитов пишется своим видом', () => {
    const res = encounterEventPayloadSchema.safeParse({
      kind: 'HEAL',
      amount: 4,
      hitPointsLeft: 9,
    });

    expect(res.success).toBe(false);
  });

  it('разбирает сотворение по цели', () => {
    const parsed = encounterEventPayloadSchema.parse({
      kind: 'CAST',
      spellCode: 'cure-wounds',
      slotLevel: 1,
      targetIds: ['11111111-1111-4111-8111-111111111111'],
    });

    expect(parsed).toMatchObject({ kind: 'CAST', slotLevel: 1 });
  });

  // Кантрип ячейки не тратит, и круг у его строки пустой — не ноль:
  // нулевого круга ячеек не бывает вовсе.
  it('сотворение кантрипа идёт без круга ячейки', () => {
    const parsed = encounterEventPayloadSchema.parse({
      kind: 'CAST',
      spellCode: 'fire-bolt',
      slotLevel: null,
      targetIds: ['11111111-1111-4111-8111-111111111111'],
    });

    expect(parsed).toMatchObject({ slotLevel: null });
  });

  // Клетки области кладутся теми же ключами, какие складывает `cellKey`
  // и возвращает `cellsInArea`: подсветка на карте и разбор строки
  // журнала должны видеть одни и те же клетки.
  it('сотворение по площади помнит её клетки', () => {
    const parsed = encounterEventPayloadSchema.parse({
      kind: 'CAST',
      spellCode: 'fireball',
      slotLevel: 3,
      targetIds: [],
      areaCells: ['4:4', '5:4', '4:5'],
    });

    expect(parsed).toMatchObject({ areaCells: ['4:4', '5:4', '4:5'] });
  });

  it('клетка области чужого вида не проходит', () => {
    const res = encounterEventPayloadSchema.safeParse({
      kind: 'CAST',
      spellCode: 'fireball',
      slotLevel: 3,
      targetIds: [],
      areaCells: ['4,4'],
    });

    expect(res.success).toBe(false);
  });

  // Молчание сервера («урона нет») должно быть объяснимо: строка `CAST`
  // несёт причину, по которой машинный расчёт не вышел, хотя машинные
  // поля у заклинания есть.
  it('сотворение помнит причину непосчитанного урона', () => {
    const parsed = encounterEventPayloadSchema.parse({
      kind: 'CAST',
      spellCode: 'sleep',
      slotLevel: 1,
      targetIds: [],
      unresolvedReason: 'NO_DAMAGE_TYPE',
    });

    expect(parsed).toMatchObject({ unresolvedReason: 'NO_DAMAGE_TYPE' });
  });

  // Третьего значения причины нет: цена успеха `other` до сотворения не
  // доживает, импорт схлопывает её в обычное отсутствие эффекта (§5.2
  // дизайна куска 8) — восстанавливать его здесь не входит в задачу.
  it('чужое значение причины не проходит', () => {
    const res = encounterEventPayloadSchema.safeParse({
      kind: 'CAST',
      spellCode: 'sleep',
      slotLevel: 1,
      targetIds: [],
      unresolvedReason: 'OTHER_SUCCESS_COST',
    });

    expect(res.success).toBe(false);
  });

  it('разбирает спасбросок цели против заклинания', () => {
    const parsed = encounterEventPayloadSchema.parse({
      kind: 'SAVE',
      spellCode: 'fireball',
      ability: 'dexterity',
      notation: '1d20+2',
      results: [11],
      total: 13,
      dc: 16,
      outcome: 'FAILURE',
    });

    expect(parsed).toMatchObject({ kind: 'SAVE', dc: 16, outcome: 'FAILURE' });
  });

  // Без сложности по броску нечего разбирать — а разбор спорного
  // момента за столом начинается именно с этой строки (§6 дизайна).
  it('спасбросок без сложности не проходит', () => {
    const res = encounterEventPayloadSchema.safeParse({
      kind: 'SAVE',
      spellCode: 'fireball',
      ability: 'dexterity',
      notation: '1d20+2',
      results: [11],
      total: 13,
      outcome: 'FAILURE',
    });

    expect(res.success).toBe(false);
  });

  it('разбирает удержанную концентрацию со спасброском', () => {
    const parsed = encounterEventPayloadSchema.parse({
      kind: 'CONCENTRATION',
      spellCode: 'hold-person',
      outcome: 'KEPT',
      notation: '1d20+2',
      results: [15],
      total: 17,
      dc: 10,
    });

    expect(parsed).toMatchObject({ kind: 'CONCENTRATION', outcome: 'KEPT', dc: 10 });
  });

  // Концентрация рвётся и без броска — смертью носителя и новым
  // концентрационным заклинанием (§6 дизайна). Записать такому обрыву
  // выдуманный бросок хуже, чем оставить его без броска.
  it('разбирает обрыв концентрации без броска', () => {
    const parsed = encounterEventPayloadSchema.parse({
      kind: 'CONCENTRATION',
      spellCode: 'hold-person',
      outcome: 'BROKEN',
      results: [],
    });

    expect(parsed).toMatchObject({ outcome: 'BROKEN' });
  });

  it('чужой исход концентрации не проходит', () => {
    const res = encounterEventPayloadSchema.safeParse({
      kind: 'CONCENTRATION',
      spellCode: 'hold-person',
      outcome: 'LOST',
      results: [],
    });

    expect(res.success).toBe(false);
  });

  it('разбирает строку о наложенном состоянии', () => {
    const parsed = encounterEventPayloadSchema.parse({
      kind: 'CONDITION',
      code: 'frightened',
      action: 'APPLIED',
      roundsRemaining: 2,
    });

    expect(parsed).toMatchObject({ kind: 'CONDITION', code: 'frightened', action: 'APPLIED' });
  });

  it('строка об истечении срока не требует ни уровня, ни остатка', () => {
    const parsed = encounterEventPayloadSchema.parse({
      kind: 'CONDITION',
      code: 'poisoned',
      action: 'EXPIRED',
    });

    expect(parsed).toMatchObject({ action: 'EXPIRED' });
  });
});

describe('castInputSchema', () => {
  it('подтверждение возвращения к жизни доступно только до боя для воскрешения', () => {
    const body = {
      spellCode: 'raise-dead',
      targetId: '11111111-1111-4111-8111-111111111111',
      slotLevel: 5,
      preCombat: true,
      revivalConfirmed: true,
    };
    expect(castInputSchema.safeParse(body).success).toBe(true);
    expect(castInputSchema.safeParse({ ...body, preCombat: false }).success).toBe(false);
    expect(castInputSchema.safeParse({ ...body, spellCode: 'foresight' }).success).toBe(false);
    expect(castInputSchema.safeParse({ ...body, revivalConfirmed: false }).success).toBe(false);
  });

  const targetId = '11111111-1111-4111-8111-111111111111';

  it('принимает сотворение по фишке', () => {
    const parsed = castInputSchema.parse({ spellCode: 'cure-wounds', slotLevel: 1, targetId });

    expect(parsed).toMatchObject({ spellCode: 'cure-wounds', slotLevel: 1 });
  });

  it('принимает сотворение по клетке', () => {
    const parsed = castInputSchema.parse({
      spellCode: 'fireball',
      slotLevel: 3,
      cell: { x: 4, y: 7 },
    });

    expect(parsed.cell).toEqual({ x: 4, y: 7 });
  });

  // Ровно одно из двух, как у удара оружием: заклинание бьёт либо по
  // фишке, либо по точке, и выбирать за игрока служба не должна.
  it('отвергает цель и клетку разом', () => {
    const res = castInputSchema.safeParse({
      spellCode: 'fireball',
      slotLevel: 3,
      targetId,
      cell: { x: 4, y: 7 },
    });

    expect(res.success).toBe(false);
  });

  // Повтор держащегося заклинания (волна 8б): взрыв бусины прицела не требует.
  it('повтор без прицела — можно, сотворение — нет', () => {
    expect(
      castInputSchema.safeParse({ spellCode: 'delayed-blast-fireball', followUpKind: 'DETONATE' })
        .success,
    ).toBe(true);
    expect(
      castInputSchema.safeParse({ spellCode: 'delayed-blast-fireball', followUpKind: 'BOOM' })
        .success,
    ).toBe(false);
  });

  it('отвергает сотворение в никуда', () => {
    expect(castInputSchema.safeParse({ spellCode: 'fireball', slotLevel: 3 }).success).toBe(false);
  });

  it('кантрип идёт без круга ячейки', () => {
    const parsed = castInputSchema.parse({ spellCode: 'fire-bolt', targetId });

    expect(parsed.slotLevel).toBeUndefined();
  });

  it('круга ноль и круга десять не бывает', () => {
    expect(
      castInputSchema.safeParse({ spellCode: 'fireball', slotLevel: 0, targetId }).success,
    ).toBe(false);
    expect(
      castInputSchema.safeParse({ spellCode: 'fireball', slotLevel: 10, targetId }).success,
    ).toBe(false);
  });

  it('заклинание без кода не сотворяется', () => {
    expect(castInputSchema.safeParse({ spellCode: '  ', targetId }).success).toBe(false);
  });

  it('выборы при сотворении: состояние, доли запаса, повтор действием', () => {
    const parsed = castInputSchema.parse({
      spellCode: 'mass-heal',
      slotLevel: 9,
      targetIds: [targetId],
      healShares: [{ participantId: targetId, amount: 700 }],
    });
    expect(parsed.healShares).toEqual([{ participantId: targetId, amount: 700 }]);
    expect(
      castInputSchema.parse({
        spellCode: 'lesser-restoration',
        targetId,
        removeCondition: 'poisoned',
      }).removeCondition,
    ).toBe('poisoned');
    expect(
      castInputSchema.safeParse({ spellCode: 'lesser-restoration', targetId, removeCondition: 'x' })
        .success,
    ).toBe(false);
    expect(
      castInputSchema.safeParse({
        spellCode: 'mass-heal',
        targetId,
        healShares: [{ participantId: targetId, amount: -1 }],
      }).success,
    ).toBe(false);
    expect(
      castInputSchema.parse({ spellCode: 'flame-blade', targetId, followUp: true }).followUp,
    ).toBe(true);
  });
});

describe('startCombatInputSchema', () => {
  it('пустое тело — обычный бой: старые клиенты шлют POST без тела', () => {
    expect(startCombatInputSchema.parse({})).toEqual({ simplified: false });
  });

  it('упрощённый бой', () => {
    expect(startCombatInputSchema.parse({ simplified: true })).toEqual({ simplified: true });
  });

  it('не булево — отказ', () => {
    expect(startCombatInputSchema.safeParse({ simplified: 'yes' }).success).toBe(false);
  });
});

describe('список доступных действий', () => {
  it('принимает умение с ресурсом и без, отвергает неизвестную причину', () => {
    const rage = {
      kind: 'ABILITY',
      ability: 'RAGE',
      featureCode: 'rage',
      economy: 'BONUS_ACTION',
      resource: { code: 'RAGE', left: 0, max: 2 },
      available: false,
      reason: 'RESOURCE_EXHAUSTED',
    };
    expect(participantActionsResponseSchema.parse({ data: [rage] }).data).toEqual([rage]);
    const end = {
      ...rage,
      ability: 'END_RAGE',
      economy: 'FREE',
      resource: null,
      available: true,
      reason: null,
    };
    expect(availableActionSchema.parse(end)).toEqual(end);
    expect(() => availableActionSchema.parse({ ...rage, reason: 'TIRED' })).toThrow();
  });
});

describe('строка снятия ярости', () => {
  // Перемотка хода восстанавливает ярость с прежним остатком раундов.
  it('несёт остаток раундов', () => {
    const payload = { kind: 'ABILITY', ability: 'END_RAGE', roundsRemaining: 7 };
    expect(encounterEventPayloadSchema.parse(payload)).toEqual(payload);
  });
});

describe('контракт волны 3', () => {
  const uuid = '11111111-1111-4111-8111-111111111111';
  const other = '22222222-2222-4222-8222-222222222222';

  it('ответ волны 2 — умение без ввода — проходит схему списка', () => {
    expect(
      participantActionsResponseSchema.safeParse({
        data: [
          {
            kind: 'ABILITY',
            ability: 'RAGE',
            featureCode: 'rage',
            economy: 'BONUS_ACTION',
            resource: { code: 'RAGE', left: 2, max: 2 },
            available: true,
            reason: null,
          },
        ],
      }).success,
    ).toBe(true);
  });

  it('спасбросок — против заклинания либо умения, ровно одно из двух', () => {
    const save = {
      kind: 'SAVE',
      ability: 'wisdom',
      notation: '1d20',
      results: [9],
      total: 9,
      dc: 13,
      outcome: 'FAILURE',
    };
    expect(encounterEventPayloadSchema.safeParse(save).success).toBe(false);
    expect(
      encounterEventPayloadSchema.safeParse({ ...save, featureCode: 'intimidating-presence' })
        .success,
    ).toBe(true);
    expect(
      encounterEventPayloadSchema.safeParse({
        ...save,
        featureCode: 'intimidating-presence',
        spellCode: 'fear',
      }).success,
    ).toBe(false);
  });

  it('вход действия хода: распределение сохранения жизни и бонусная версия', () => {
    expect(
      abilityInputSchema.safeParse({
        ability: 'PRESERVE_LIFE',
        allocations: [
          { participantId: uuid, amount: 17 },
          { participantId: other, amount: 3 },
        ],
      }).success,
    ).toBe(true);
    expect(abilityInputSchema.safeParse({ ability: 'DASH', economy: 'BONUS_ACTION' }).success).toBe(
      true,
    );
    expect(abilityInputSchema.safeParse({ ability: 'FLY' }).success).toBe(false);
  });

  it('старый вход атаки с bonusAction проходит; путь и безрассудство — новые поля', () => {
    expect(
      attackInputSchema.safeParse({ targetId: uuid, weaponItemId: 'dagger', bonusAction: true })
        .success,
    ).toBe(true);
    expect(
      attackInputSchema.safeParse({
        targetId: uuid,
        weaponItemId: 'unarmed',
        via: 'FLURRY',
        reckless: true,
      }).success,
    ).toBe(true);
    expect(
      attackInputSchema.safeParse({ targetId: uuid, weaponItemId: 'x', via: 'SNEAK' }).success,
    ).toBe(false);
  });
});

describe('окно реакции (волна 4)', () => {
  const id = '00000000-0000-4000-8000-000000000001';

  it('снимок окна: фаза броска без исхода, ответчики с вариантами', () => {
    const view = reactionWindowViewSchema.parse({
      id,
      event: 'attackRolled',
      expiresAt: '2026-10-16T12:00:00.000Z',
      actorParticipantId: id,
      subjectIds: [id],
      roll: { results: [14], total: 20 },
      responders: [
        {
          participantId: id,
          options: [
            {
              ability: 'CUTTING_WORDS',
              featureCode: 'cutting-words',
              economy: 'REACTION',
              resource: { code: 'BARDIC_INSPIRATION', left: 2 },
            },
          ],
          answered: false,
        },
      ],
    });
    expect(view.responders[0]?.options[0]?.ability).toBe('CUTTING_WORDS');
  });

  it('ответ: вариант или null — «пропустить»', () => {
    expect(reactionAnswerSchema.parse({ participantId: id, ability: null }).ability).toBeNull();
    expect(() => reactionAnswerSchema.parse({ participantId: id, ability: 'FIREBALL' })).toThrow();
  });

  it('список действий: вид REACTION с окном', () => {
    const entry = availableActionSchema.parse({
      kind: 'REACTION',
      ability: 'SHIELD',
      windowId: id,
      featureCode: null,
      economy: 'REACTION',
      available: true,
      reason: null,
    });
    expect(entry.kind).toBe('REACTION');
  });

  it('журнал: строка REACTION и отметки ответов у броска', () => {
    expect(
      encounterEventPayloadSchema.parse({
        kind: 'REACTION',
        ability: 'UNCANNY_DODGE',
        featureCode: 'uncanny-dodge',
        value: 8,
      }).kind,
    ).toBe('REACTION');
    const save = encounterEventPayloadSchema.parse({
      kind: 'SAVE',
      featureCode: 'x',
      ability: 'wisdom',
      notation: '1d20',
      results: [9],
      total: 9,
      dc: 15,
      outcome: 'FAILURE',
      adjustments: [{ ability: 'INSPIRATION_DIE', participantId: id, value: 4 }],
      rerolled: 1,
      immune: true,
    });
    expect(save.kind === 'SAVE' && save.immune).toBe(true);
  });
});

describe('волна 5: журнал и действия', () => {
  it('сдвиг зоны — с id зоны и клетками; урон падения и укрытие атаки — в журнале', () => {
    expect(
      abilityInputSchema.safeParse({
        ability: 'MOVE_ZONE',
        zoneId: '00000000-0000-4000-8000-000000000001',
        cells: [{ x: 1, y: 1 }],
      }).success,
    ).toBe(true);
    expect(
      encounterEventPayloadSchema.safeParse({
        kind: 'DAMAGE',
        notation: '3d6',
        results: [2, 3, 4],
        amount: 9,
        damageType: 'bludgeoning',
        temporaryAbsorbed: 0,
        hitPointsLeft: 3,
        cause: 'FALL',
      }).success,
    ).toBe(true);
  });
});
