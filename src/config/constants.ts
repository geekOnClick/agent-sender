/**
 * Константы агента — темы и шаблоны писем по типу счётчика, модель, провайдер,
 * пусковой промпт. Значения зафиксированы ТЗ; не берутся из окружения.
 */
import type { MeterType, Env } from './env.js';

/** Идентификатор модели RouterAI (OpenAI-совместимый провайдер). */
export const AGENT_MODEL = 'z-ai/glm-5.2';

/** Базовый URL API провайдера RouterAI. */
export const ROUTERAI_BASE_URL = 'https://routerai.ru/api/v1';

/**
 * Темы писем по типу счётчика.
 * - electricity: «Показания счетчиков 1292»
 * - water:       «Показания счетчиков по договору №118»
 */
export const EMAIL_SUBJECT_BY_METER_TYPE: Record<MeterType, string> = {
  electricity: 'Показания счетчиков 1292',
  water: 'Показания счетчиков по договору №118',
};

/**
 * Шаблоны тела письма по типу счётчика.
 * Плейсхолдеры:
 *  - {{DATE}}     — последняя дата из таблицы показаний
 *  - {{READINGS}} — показания счётчика за последний месяц
 *
 * electricity: общий шаблон договора 1292.
 * water:       отдельный шаблон договора №118 с указанием адреса «Бусыгина д.45А».
 */
export const EMAIL_BODY_TEMPLATE_BY_METER_TYPE: Record<MeterType, string> = {
  electricity:
    'Добрый день, прошу Вас принять показания счетчиков по договору 1292\\1\\1 на {{DATE}} - {{READINGS}}',
  water:
    'Добрый день, показания счетчиков по договору №118 на {{DATE}}:\nБусыгина д.45А: {{READINGS}}',
};

/**
 * Алиас темы электричества — для обратной совместимости с существующими импортами.
 */
export const EMAIL_SUBJECT = EMAIL_SUBJECT_BY_METER_TYPE.electricity;

/**
 * Алиас шаблона тела электричества — для обратной совместимости.
 */
export const EMAIL_BODY_TEMPLATE = EMAIL_BODY_TEMPLATE_BY_METER_TYPE.electricity;

/**
 * Пусковое user-сообщение (общее для обоих типов счётчиков).
 * Плейсхолдеры:
 *  - {{ELECTRICITY_RECIPIENTS}} — список адресов для электричества
 *  - {{WATER_RECIPIENTS}}       — список адресов для воды
 */
export const STARTER_PROMPT_TEMPLATE =
  'Отправь актуальные показания счётчиков за последний месяц: ' +
  'электроэнергии на адреса {{ELECTRICITY_RECIPIENTS}} ' +
  'и воды на адреса {{WATER_RECIPIENTS}}. ' +
  'Письма одинаковые по шаблону, но с разными показаниями и получателями.';

/**
 * Подставляет значения в шаблон тела письма для указанного типа счётчика.
 */
export function formatEmailBody(type: MeterType, date: string, readings: string): string {
  return EMAIL_BODY_TEMPLATE_BY_METER_TYPE[type]
    .replace('{{DATE}}', date)
    .replace('{{READINGS}}', readings);
}

/**
 * Маппинг типа счётчика → путь к .docx (из окружения).
 */
export function docxPathByMeterType(env: Env, type: MeterType): string {
  return type === 'electricity' ? env.DOCX_PATH_ELECTRICITY : env.DOCX_PATH_WATER;
}

/**
 * Маппинг типа счётчика → список получателей (из окружения).
 */
export function recipientsByMeterType(env: Env, type: MeterType): string[] {
  return type === 'electricity' ? env.ELECTRICITY_RECIPIENT_EMAILS : env.WATER_RECIPIENT_EMAILS;
}

/** Человекочитаемое название типа счётчика для вывода. */
export function meterTypeLabel(type: MeterType): string {
  return type === 'electricity' ? 'электроэнергия' : 'вода';
}
