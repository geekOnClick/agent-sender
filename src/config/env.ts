/**
 * Конфигурация окружения — zod-схема + loader.
 * Все переменные читаются из .env (dotenv) и валидируются.
 *
 * Поддерживаются два типа счётчиков:
 *  - electricity (электроэнергия.docx) → DOCX_PATH_ELECTRICITY
 *  - water        (водоканал.docx)      → DOCX_PATH_WATER
 *
 * Получатели указываются JSON-массивами email-адресов:
 *  - ELECTRICITY_RECIPIENT_EMAILS
 *  - WATER_RECIPIENT_EMAILS
 */
import 'dotenv/config';
import { z } from 'zod';

/** Тип счётчика. */
export type MeterType = 'electricity' | 'water';

/**
 * Препроцессор: парсит строку как JSON-массив.
 * .env хранит значения как строки, поэтому JSON-массив приходит строкой.
 */
const emailArray = z.preprocess((val) => {
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      return val;
    }
  }
  return val;
}, z.array(z.string().email()).min(1, 'список получателей не должен быть пустым'));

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

  DOCX_PATH_ELECTRICITY: z
    .string()
    .min(1, 'DOCX_PATH_ELECTRICITY обязателен (абсолютный путь к электроэнергия.docx)'),

  DOCX_PATH_WATER: z
    .string()
    .min(1, 'DOCX_PATH_WATER обязателен (абсолютный путь к водоканал.docx)'),

  ELECTRICITY_RECIPIENT_EMAILS: emailArray,

  WATER_RECIPIENT_EMAILS: emailArray,

  EMAIL_HELPER_MCP_URL: z
    .string()
    .url('EMAIL_HELPER_MCP_URL должен быть валидным URL MCP-сервера email-helper')
    .default('http://127.0.0.1:3002/mcp'),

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
