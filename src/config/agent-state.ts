/**
 * Кастомный стейт агента — поле meterReadings и middleware для его обновления.
 *
 * meterReadings: { electricity: string | null, water: string | null } | null
 *   - null          — инициализация (верхний уровень)
 *   - { electricity: null, water: null } — стартовое значение при invoke
 *   - После вызова тулa read_meter_readings соответствующий ключ содержит
 *     строку с показаниями (JSON) либо строку ошибки.
 *
 * Обновление происходит в afterModel: после ответа модели ищем ВСЕ ToolMessage
 * от тулa read_meter_readings в истории и записываем их content в стейт по
 * типу счётчика из аргументов вызова (tool_call.args.meterType).
 *
 * Важно: afterModel читает уже добавленные в историю ToolMessage и обновляет
 * стейт, не трогая саму историю (результат тулa остаётся видимым модели).
 * Существующие значения другого типа сохраняются — LangGraph заменяет весь
 * объект meterReadings, поэтому мы возвращаем его целиком с обоими ключами.
 */
import { createMiddleware } from 'langchain';
import { StateSchema } from '@langchain/langgraph';
import { z } from 'zod';

/** Имя собственного тулa чтения показаний (как зарегистрирован в LangChain). */
export const READ_METER_TOOL_NAME = 'read_meter_readings';

/** Тип показаний по обоим счётчикам. */
export interface MeterReadingsState {
  electricity: string | null;
  water: string | null;
}

/**
 * Схема кастомного поля состояния.
 * Без .default(): инициализация выполняется явно при invoke.
 * (zod v3 .default() несовместим с SerializableSchema langgraph — нет jsonSchema prop.)
 */
export const MeterStateSchema = new StateSchema({
  meterReadings: z
    .object({
      electricity: z.string().nullable(),
      water: z.string().nullable(),
    })
    .nullable(),
});

/** Тип состояния (расширение AgentState). */
export type MeterAgentState = {
  meterReadings: MeterReadingsState | null;
};

/** Сериализует content ToolMessage в строку. */
function contentToString(content: unknown): string {
  if (typeof content === 'string') return content;
  return JSON.stringify(content, null, 2);
}

/**
 * Строит маппинг tool_call_id → meterType из всех AIMessage в истории.
 */
function buildCallIdToMeterTypeMap(
  messages: Array<{
    type?: string;
    tool_calls?: Array<{ id?: string; args?: { meterType?: string } }>;
  }>,
): Map<string, 'electricity' | 'water'> {
  const map = new Map<string, 'electricity' | 'water'>();
  for (const msg of messages) {
    if (msg.type === 'ai' && Array.isArray(msg.tool_calls)) {
      for (const call of msg.tool_calls) {
        if (call.id && (call.args?.meterType === 'electricity' || call.args?.meterType === 'water')) {
          map.set(call.id, call.args.meterType);
        }
      }
    }
  }
  return map;
}

/**
 * Middleware расширения стейта: добавляет поле meterReadings и обновляет его
 * в afterModel — после ответа модели ищем ВСЕ ToolMessage от read_meter_readings
 * в истории и записываем их content в соответствующие ключи стейта.
 *
 * Существующие значения сохраняются: начинаем с текущего стейта и обновляем
 * только те ключи, для которых нашли новые ToolMessage.
 */
export const stateMiddleware = createMiddleware({
  name: 'MeterState',
  stateSchema: MeterStateSchema,
  afterModel: (state) => {
    const messages = state.messages ?? [];

    // Текущие значения (сохраняем то, что уже записано).
    const current = state.meterReadings ?? { electricity: null, water: null };
    let changed = false;

    // Маппинг tool_call_id → meterType для поиска типа по ToolMessage.
    const callIdToType = buildCallIdToMeterTypeMap(
      messages as Array<{
        type?: string;
        tool_calls?: Array<{ id?: string; args?: { meterType?: string } }>;
      }>,
    );

    // Проходим по всем сообщениям, ищем ToolMessage от read_meter_readings.
    const updated: MeterReadingsState = {
      electricity: current.electricity,
      water: current.water,
    };

    for (const msg of messages) {
      const m = msg as {
        type?: string;
        name?: string;
        content?: unknown;
        tool_call_id?: string;
      };
      if (m.type === 'tool' && m.name === READ_METER_TOOL_NAME && m.tool_call_id) {
        const meterType = callIdToType.get(m.tool_call_id);
        if (meterType === 'electricity' || meterType === 'water') {
          updated[meterType] = contentToString(m.content);
          changed = true;
        }
      }
    }

    if (changed) {
      return { meterReadings: updated };
    }
    return undefined;
  },
});
