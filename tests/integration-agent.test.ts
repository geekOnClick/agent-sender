/**
 * Интеграционный тест цикла агента с моком модели и stub MCP-тулами.
 *
 * Проверяет полный ReAct-прогон с двумя типами счётчиков:
 * 1. Модель вызывает read_meter_readings({ meterType: "electricity" }) → реальный тул.
 * 2. Модель вызывает read_meter_readings({ meterType: "water" }) → реальный тул.
 * 3. Модель вызывает mail.connect (stub) → успех.
 * 4. Модель вызывает mail.send для электричества → HITL interrupt.
 * 5. Resume с approve → mail.send возвращает ready:true/messageId.
 * 6. Модель вызывает mail.send для воды → HITL interrupt.
 * 7. Resume с approve → mail.send возвращает ready:true/messageId.
 * 8. Модель финальный текст → агент завершает.
 *
 * Мок модели: FakeToolCallingModel возвращает заранее заданную последовательность
 * AIMessage с tool_calls / финальным текстом.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { AIMessage, type BaseMessage } from '@langchain/core/messages';
import type { CallbackManagerForLLMRun } from '@langchain/core/callbacks/manager';
import { tool } from 'langchain';
import { z } from 'zod';
import { Command, MemorySaver } from '@langchain/langgraph';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAgent, humanInTheLoopMiddleware } from 'langchain';
import { stateMiddleware } from '../src/config/agent-state.js';
import { readMeterReadingsTool } from '../src/tools/read-meter-readings.tool.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(__dirname, 'fixtures');

/** Мок модели: возвращает заранее заданную последовательность ответов. */
class FakeToolCallingModel extends BaseChatModel {
  responses: AIMessage[];
  index = 0;

  constructor(responses: AIMessage[]) {
    super({});
    this.responses = responses;
  }

  _llmType(): string {
    return 'fake-tool-calling';
  }

  /** createAgent требует bindTools — возвращаем this (тулы уже зашиты в ответы). */
  bindTools(): this {
    return this;
  }

  async _generate(
    _messages: BaseMessage[],
    _options: Record<string, unknown>,
    _runManager?: CallbackManagerForLLMRun,
  ): Promise<{ generations: Array<{ text: string; message: AIMessage }> }> {
    const message = this.responses[this.index] ?? this.responses[this.responses.length - 1];
    this.index++;
    return {
      generations: [
        {
          text: typeof message.content === 'string' ? message.content : '',
          message,
        },
      ],
    };
  }
}

/** Stub mail.connect тул — всегда успех. */
const mailConnectStub = tool(
  async () => JSON.stringify({ connected: true, login: 'test@yandex.ru' }),
  {
    name: 'mail.connect',
    description: 'stub mail.connect',
    schema: z.object({ login: z.string(), provider: z.string() }),
  },
);

/** Stub mail.send тул — возвращает success с messageId. */
const mailSendStub = tool(
  async () =>
    JSON.stringify({
      ready: true,
      messageId: 'stub-msg-' + Math.random().toString(36).slice(2, 8),
      recipients: ['recipient@example.com'],
    }),
  {
    name: 'mail.send',
    description: 'stub mail.send',
    schema: z.object({
      login: z.string(),
      mail: z.object({
        to: z.array(z.object({ address: z.string() })),
        subject: z.string(),
        text: z.string(),
      }),
      confirm: z.boolean(),
    }),
  },
);

/** Путь к fixture .docx для теста. */
const electricityDocx = join(fixturesDir, 'valid-meter.docx');
const waterDocx = join(fixturesDir, 'water-meter.docx');

describe('ReAct-цикл агента (интеграция с моками, два типа счётчиков)', () => {
  beforeAll(() => {
    process.env.DOCX_PATH_ELECTRICITY = electricityDocx;
    process.env.DOCX_PATH_WATER = waterDocx;
  });

  it(
    'выполняет read(electricity) → read(water) → mail.connect → mail.send(эл-во) → resume → mail.send(вода) → resume → успех',
    async () => {
      const model = new FakeToolCallingModel([
        // 1. Модель вызывает read_meter_readings для обоих типов параллельно.
        new AIMessage({
          content: 'Читаю показания обоих счётчиков.',
          tool_calls: [
            { id: 'call-1', name: 'read_meter_readings', args: { meterType: 'electricity' } },
            { id: 'call-2', name: 'read_meter_readings', args: { meterType: 'water' } },
          ],
        }),
        // 2. Модель вызывает mail.connect.
        new AIMessage({
          content: 'Подключаюсь к ящику.',
          tool_calls: [
            { id: 'call-3', name: 'mail.connect', args: { login: 'test@yandex.ru', provider: 'yandex' } },
          ],
        }),
        // 3. Модель вызывает mail.send для электричества (вызовет HITL interrupt).
        new AIMessage({
          content: 'Отправляю письмо с показаниями электричества.',
          tool_calls: [
            {
              id: 'call-4',
              name: 'mail.send',
              args: {
                login: 'test@yandex.ru',
                mail: {
                  to: [{ address: 'electric@example.com' }],
                  subject: 'Показания счетчиков 1292',
                  text: 'Добрый день, прошу Вас принять показания счетчиков по договору 1292\\1\\1 на 19.11.26 - 07574',
                },
                confirm: true,
              },
            },
          ],
        }),
        // 4. После resume электричества — модель вызывает mail.send для воды.
        new AIMessage({
          content: 'Отправляю письмо с показаниями воды.',
          tool_calls: [
            {
              id: 'call-5',
              name: 'mail.send',
              args: {
                login: 'test@yandex.ru',
                mail: {
                  to: [{ address: 'water1@example.com' }, { address: 'water2@example.com' }],
                  subject: 'Показания счетчиков по договору №118',
                  text: 'Добрый день, показания счетчиков по договору №118 на 19.11.26:\nБусыгина д.45А: 00328',
                },
                confirm: true,
              },
            },
          ],
        }),
        // 5. Финальный ответ модели (после resume воды).
        new AIMessage({
          content:
            '✅ Оба письма успешно отправлены. ' +
            'Электричество: Message-ID stub-msg-elec. Вода: Message-ID stub-msg-water.',
        }),
      ]);

      const hitl = humanInTheLoopMiddleware({
        interruptOn: {
          'mail.send': {
            allowedDecisions: ['approve', 'reject'],
            description: 'Подтвердите отправку',
          },
        },
      });

      const agent = createAgent({
        model,
        tools: [readMeterReadingsTool, mailConnectStub, mailSendStub],
        systemPrompt: 'Ты — агент отправки показаний.',
        middleware: [stateMiddleware, hitl],
        checkpointer: new MemorySaver(),
      });

      const threadConfig = {
        configurable: { thread_id: 'integration-test-2' },
        recursionLimit: 80,
      };

      // Первый invoke — дойдёт до interrupt на mail.send (электричество).
      let result = await agent.invoke(
        {
          messages: [{ role: 'user', content: 'Отправь показания электричества и воды' }],
          meterReadings: { electricity: null, water: null },
        },
        threadConfig,
      );

      // Первый interrupt — на mail.send (электричество).
      expect(result.__interrupt__).toBeDefined();
      expect(result.__interrupt__!.length).toBeGreaterThan(0);

      // Resume #1 — подтверждаем электричество.
      result = await agent.invoke(
        new Command({ resume: { decisions: [{ type: 'approve' as const }] } }),
        threadConfig,
      );

      // Второй interrupt — на mail.send (вода).
      expect(result.__interrupt__).toBeDefined();

      // Resume #2 — подтверждаем воду.
      result = await agent.invoke(
        new Command({ resume: { decisions: [{ type: 'approve' as const }] } }),
        threadConfig,
      );

      // Не должно быть interrupt после второго resume.
      expect(result.__interrupt__).toBeUndefined();

      // Проверяем финальное сообщение.
      const lastMessage = result.messages[result.messages.length - 1];
      expect(typeof lastMessage.content).toBe('string');
      expect(lastMessage.content).toContain('успешно отправлены');

      // Проверяем, что в истории есть два результата mail.send с ready:true.
      const toolMessages = result.messages.filter((m) => m.type === 'tool');
      const sendResults = toolMessages.filter((m) => m.name === 'mail.send');
      expect(sendResults.length).toBe(2);
      for (const sr of sendResults) {
        expect(JSON.stringify(sr.content)).toContain('ready');
      }

      // Проверяем стейт meterReadings — оба ключа должны быть заполнены.
      const state = await agent.getState(threadConfig);
      const stateValues = (state as unknown as {
        values: { meterReadings?: { electricity?: string; water?: string } };
      }).values;
      expect(stateValues.meterReadings).toBeTruthy();
      expect(stateValues.meterReadings?.electricity).toContain('19.11.26');
      expect(stateValues.meterReadings?.electricity).toContain('07574');
      expect(stateValues.meterReadings?.water).toContain('19.11.26');
      expect(stateValues.meterReadings?.water).toContain('00328');
    },
    30000,
  );
});
