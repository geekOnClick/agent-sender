/**
 * Конфигурация окружения — zod-схема + loader.
 * Все переменные читаются из .env (dotenv) и валидируются.
 */
import 'dotenv/config';
import { z } from 'zod';

/** Схема переменных окружения с валидацией. */
const EnvSchema = z.object({
  ROUTERAI_API_KEY: z
    .string()
    .min(1, 'ROUTERAI_API_KEY обязателен (ключ из кабинета RouterAI)'),

  ROUTERAI_BASE_URL: z
    .string()
    .url('ROUTERAI_BASE_URL должен быть валидным URL')
    .default('https://routerai.ru/api/v1'),

  SENDER_LOGIN: z
    .string()
    .min(1, 'SENDER_LOGIN обязателен (логин ящика-отправителя, заведённого в email-helper)'),

  SENDER_PROVIDER: z.enum(['yandex', 'outlook'], {
    message: 'SENDER_PROVIDER должен быть "yandex" или "outlook"',
  }),

  RECIPIENT_EMAIL: z
    .string()
    .email('RECIPIENT_EMAIL должен быть валидным email-адресом'),

  DOCX_PATH: z
    .string()
    .min(1, 'DOCX_PATH обязателен (абсолютный путь к электроэнергия.docx)'),

  EMAIL_HELPER_MCP_URL: z
    .string()
    .url('EMAIL_HELPER_MCP_URL должен быть валидным URL MCP-сервера email-helper')
    .default('http://127.0.0.1:3000/mcp'),

  THREAD_ID: z
    .string()
    .min(1, 'THREAD_ID обязателен (стабильный идентификатор сессии для MemorySaver)')
    .default('meter-sender-thread-1'),
});

/** Валидированный и типизированный объект окружения. */
export type Env = z.infer<typeof EnvSchema>;

/** Загружает и валидирует окружение; выбрасывает понятную ошибку при провале. */
export function loadEnv(): Env {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Ошибка конфигурации окружения (.env):\n${issues}`);
  }
  return parsed.data;
}
