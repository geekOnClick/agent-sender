/**
 * Сборка агента — createAgent с моделью, тулами, systemPrompt, middleware, checkpointer.
 */
import { createAgent, humanInTheLoopMiddleware, type HITLRequest } from 'langchain';
import { MemorySaver } from '@langchain/langgraph';
import type { StructuredToolInterface } from '@langchain/core/tools';
import type { ChatOpenAI } from '@langchain/openai';
import { stateMiddleware } from '../config/agent-state.js';
import { MAIL_SEND_TOOL_NAME } from '../mcp/email-helper-client.js';

/** Опции сборки агента. */
export interface CreateAgentOptions {
  model: ChatOpenAI;
  tools: StructuredToolInterface[];
  systemPrompt: string;
}

/** Создаёт ReAct-агента с HITL на туле mail.send и in-memory checkpointer. */
export function createMeterAgent({ model, tools, systemPrompt }: CreateAgentOptions) {
  const checkpointer = new MemorySaver();

  const hitl = humanInTheLoopMiddleware({
    // Перехватываем только тул mail.send (отправку письма). Остальные тулы — авто.
    interruptOn: {
      [MAIL_SEND_TOOL_NAME]: {
        allowedDecisions: ['approve', 'reject'],
        description: 'Подтвердите отправку письма с показаниями счётчика',
      },
    },
  });

  return {
    agent: createAgent({
      model,
      tools,
      systemPrompt,
      middleware: [stateMiddleware, hitl],
      checkpointer,
    }),
    checkpointer,
  };
}

/** re-export типа для обработки interrupt в index.ts. */
export type { HITLRequest };
