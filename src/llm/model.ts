/**
 * LLM-модель — ChatOpenAI, настроенный на провайдер RouterAI (OpenAI-совместимый).
 *
 * RouterAI: base_url=https://routerai.ru/api/v1, model=z-ai/glm-5.2.
 * Используется createAgent как модель ReAct-цикла.
 */
import { ChatOpenAI } from '@langchain/openai';
import { AGENT_MODEL, ROUTERAI_BASE_URL } from '../config/constants.js';

/** Создаёт инстанс модели ChatOpenAI для RouterAI. */
export function createModel(apiKey: string): ChatOpenAI {
  return new ChatOpenAI({
    model: AGENT_MODEL,
    apiKey,
    configuration: {
      baseURL: ROUTERAI_BASE_URL,
    },
  });
}
