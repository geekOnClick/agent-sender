/**
 * Кастомный стейт агента — поле meterReadings и middleware для его обновления.
 *
 * meterReadings: string | null
 *   - null     — инициализация (показания ещё не читались)
 *   - строка   — успешные показания (дата + значение) либо строка ошибки
 *
 * Обновление происходит в afterModel: после ответа модели ищем в новых сообщениях
 * ToolMessage от тулa read_meter_readings и записываем его content в стейт.
 * Результат тулa остаётся в истории сообщений (модель его видит), а стейт
 * обновляется отдельно — персистится в checkpointer вместе с историей.
 */
import { createMiddleware } from 'langchain';
import { StateSchema } from '@langchain/langgraph';
import { z } from 'zod';

/** Имя собственного тулa чтения показаний (как зарегистрирован в LangChain). */
export const READ_METER_TOOL_NAME = 'read_meter_readings';

/**
 * Схема кастомного поля состояния.
 * Без .default(): инициализация null выполняется явно при invoke.
 * (zod v3 .default() несовместим с SerializableSchema langgraph — нет jsonSchema prop.)
 */
export const MeterStateSchema = new StateSchema({
  meterReadings: z.string().nullable(),
});

/** Тип состояния (расширение AgentState). */
export type MeterAgentState = {
  meterReadings: string | null;
};

/**
 * Проверяет, является ли сообщение ToolMessage от тулa read_meter_readings.
 */
function isMeterReadingToolMessage(msg: {
  type?: string;
  name?: string;
  content?: unknown;
}): boolean {
  return msg.type === 'tool' && msg.name === READ_METER_TOOL_NAME;
}

/** Сериализует content ToolMessage в строку. */
function contentToString(content: unknown): string {
  if (typeof content === 'string') return content;
  return JSON.stringify(content, null, 2);
}

/**
 * Middleware расширения стейта: добавляет поле meterReadings и обновляет его
 * в afterModel — после ответа модели ищем ToolMessage от read_meter_readings
 * среди новых сообщений и записываем его content в стейт.
 *
 * Важно: НЕ используем wrapToolCall с возвратом Command — это заменяло бы
 * ToolMessage на Command, и модель не видела бы результат тулa в истории.
 * afterModel читает уже добавленные в историю ToolMessage и обновляет стейт,
 * не трогая саму историю.
 */
export const stateMiddleware = createMiddleware({
  name: 'MeterState',
  stateSchema: MeterStateSchema,
  afterModel: (state) => {
    // Ищем ToolMessage от read_meter_readings в истории (начиная с конца).
    const messages = state.messages ?? [];
    for (let i = messages.length - 1; i >= 0; i--) {
      const msg = messages[i] as { type?: string; name?: string; content?: unknown };
      if (isMeterReadingToolMessage(msg)) {
        return { meterReadings: contentToString(msg.content) };
      }
    }
    return undefined;
  },
});
