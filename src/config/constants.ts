/**
 * Константы агента — тема письма, шаблон тела, модель, провайдер, пусковой промпт.
 * Значения зафиксированы ТЗ; не берутся из окружения.
 */

/** Идентификатор модели RouterAI (OpenAI-совместимый провайдер). */
export const AGENT_MODEL = 'z-ai/glm-5.2';

/** Базовый URL API провайдера RouterAI. */
export const ROUTERAI_BASE_URL = 'https://routerai.ru/api/v1';

/** Тема письма с показаниями (фиксированная). */
export const EMAIL_SUBJECT = 'Показания счетчиков 1292';

/**
 * Шаблон тела письма. Плейсхолдеры:
 *  - {{DATE}}    — последняя дата из таблицы показаний
 *  - {{READINGS}} — показания счётчика за последний месяц
 *
 * Подстановка выполняется в системе (тулом/промптом); модель получает готовый шаблон
 * с инструкцией подставить значения.
 */
export const EMAIL_BODY_TEMPLATE =
  'Добрый день, прошу Вас принять показания счетчиков по договору 1292\\1\\1 на {{DATE}} - {{READINGS}}';

/**
 * Шаблон пускового user-сообщения. Плейсхолдер:
 *  - {{RECIPIENT_EMAIL}} — email получателя из окружения
 */
export const STARTER_PROMPT_TEMPLATE =
  'Отправь актуальные показания счётчика электроэнергии за последний месяц на адрес {{RECIPIENT_EMAIL}}';

/** Подставляет значения в шаблон тела письма. */
export function formatEmailBody(date: string, readings: string): string {
  return EMAIL_BODY_TEMPLATE.replace('{{DATE}}', date).replace('{{READINGS}}', readings);
}
