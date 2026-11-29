/**
 * Интеграционный тест цикла агента с моком модели и stub MCP-тулами.
 *
 * Проверяет полный ReAct-прогон:
 * 1. Модель вызывает read_meter_readings → реальный тул читает fixture .docx.
 * 2. Модель вызывает mail.connect (stub) → успех.
 * 3. Модель вызывает mail.send (stub) → HITL interrupt.
 * 4. Resume с approve → mail.send возвращает ready:true/messageId.
 * 5. Модель финальный текст → агент завершает.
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
  async () => JSON.stringify({ ready: true, messageId: 'stub-msg-123', recipients: ['recipient@example.com'] }),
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
const fixtureDocx = join(fixturesDir, 'valid-meter.docx');

describe('ReAct-цикл агента (интеграция с моками)', () => {
  beforeAll(() => {
    process.env.DOCX_PATH = fixtureDocx;
  });

  it('выполняет read_meter → mail.connect → mail.send(interrupt) → resume → успех', async () => {
    // Задаём последовательность ответов модели.
    const model = new FakeToolCallingModel([
      // 1. Модель вызывает read_meter_readings.
      new AIMessage({
        content: 'Читаю показания счётчика.',
        tool_calls: [
          { id: 'call-1', name: 'read_meter_readings', args: {} },
        ],
      }),
      // 2. Модель вызывает mail.connect.
      new AIMessage({
        content: 'Подключаюсь к ящику.',
        tool_calls: [
          { id: 'call-2', name: 'mail.connect', args: { login: 'test@yandex.ru', provider: 'yandex' } },
        ],
      }),
      // 3. Модель вызывает mail.send (вызовет HITL interrupt).
      new AIMessage({
        content: 'Отправляю письмо.',
        tool_calls: [
          {
            id: 'call-3',
            name: 'mail.send',
            args: {
              login: 'test@yandex.ru',
              mail: {
                to: [{ address: 'recipient@example.com' }],
                subject: 'Показания счетчиков 1292',
                text: 'Добрый день, прошу Вас принять показания счетчиков по договору 1292\\1\\1 на 19.11.26 - 07574',
              },
              confirm: true,
            },
          },
        ],
      }),
      // 4. Финальный ответ модели (после resume).
      new AIMessage({
        content: '✅ Письмо успешно отправлено. Message-ID: stub-msg-123',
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

    const threadConfig = { configurable: { thread_id: 'integration-test-1' }, recursionLimit: 50 };

    // Первый invoke — дойдёт до interrupt на mail.send.
    let result = await agent.invoke(
      {
        messages: [{ role: 'user', content: 'Отправь показания на recipient@example.com' }],
        meterReadings: null,
      },
      threadConfig,
    );

    // Должен быть interrupt на mail.send.
    expect(result.__interrupt__).toBeDefined();
    expect(result.__interrupt__!.length).toBeGreaterThan(0);

    // Возобновляем с approve.
    const resumeResponse = { decisions: [{ type: 'approve' as const }] };
    result = await agent.invoke(new Command({ resume: resumeResponse }), threadConfig);

    // Не должно быть interrupt после resume.
    expect(result.__interrupt__).toBeUndefined();

    // Проверяем финальное сообщение.
    const lastMessage = result.messages[result.messages.length - 1];
    expect(typeof lastMessage.content).toBe('string');
    expect(lastMessage.content).toContain('успешно отправлено');
    expect(lastMessage.content).toContain('stub-msg-123');

    // Проверяем, что в истории есть результат mail.send с ready:true.
    const toolMessages = result.messages.filter((m) => m.type === 'tool');
    const sendResult = toolMessages.find((m) =>
      JSON.stringify(m.content).includes('ready'),
    );
    expect(sendResult).toBeDefined();
    expect(sendResult!).toBeDefined();
    expect(JSON.stringify(sendResult!.content)).toContain('stub-msg-123');

    // Проверяем, что стейт meterReadings обновлён результатом read_meter_readings.
    const state = await agent.getState(threadConfig);
    const stateValues = (state as unknown as { values: { meterReadings?: string } }).values;
    expect(stateValues.meterReadings).toBeTruthy();
    expect(stateValues.meterReadings).toContain('19.11.26');
    expect(stateValues.meterReadings).toContain('07574');
  }, 30000);
});
