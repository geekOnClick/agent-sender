# Tasks

## 1. SDD — спецификация (propose)

- [x] 1.1 Создать change `openspec/changes/2026-11-29-water-meter-and-multi-recipient/`. Проверка: каталог существует.
- [x] 1.2 Написать `proposal.md` (зачем/что меняется/capabilities/impact). Проверка: файл создан, структура соответствует OpenSpec.
- [x] 1.3 Написать `design.md` (контекст, goals/non-goals, decisions D1–D8, risks). Проверка: файл создан.
- [x] 1.4 Написать `specs/meter/sender/spec.md` (ADDED + MODIFIED требования с сценариями). Проверка: файл создан, SHALL/MUST ключевые слова.
- [x] 1.5 Написать `tasks.md` (декомпозиция с чек-боксами и проверками). Проверка: файл создан.
- [x] 1.6 `openspec validate 2026-11-29-water-meter-and-multi-recipient --strict`. Проверка: exit 0.

## 2. Конфигурация и константы

- [x] 2.1 Обновить `src/config/env.ts`: удалить `RECIPIENT_EMAIL`, `DOCX_PATH`; добавить `DOCX_PATH_ELECTRICITY`, `DOCX_PATH_WATER`, `ELECTRICITY_RECIPIENT_EMAILS`, `WATER_RECIPIENT_EMAILS` (JSON-массивы, zod `z.array(z.string().email())`, непустые). Проверка: tsc компилирует.
- [x] 2.2 Обновить `src/config/constants.ts`: добавить `DOCX_PATH_BY_METER_TYPE` mapping (`electricity`/`water`), `RECIPIENTS_BY_METER_TYPE` mapping; обновить `STARTER_PROMPT_TEMPLATE` для обоих типов. Проверка: tsc компилирует.
- [x] 2.3 Обновить `.env` и `.env.example`: новые переменные с примерами массивов. Проверка: файлы обновлены.
- [x] 2.4 Обновить/расширить `tests/config.test.ts`: валидация новых переменных (успех, пустой массив, невалидный email, отсутствие переменной). Проверка: `npx vitest run tests/config.test.ts` зелёный.

## 3. Тул чтения .docx (параметр meterType)

- [x] 3.1 Обновить `src/tools/read-meter-readings.tool.ts`: добавить обязательный параметр `meterType: z.enum(["electricity", "water"])`, выбор пути по типу из env. Проверка: tsc компилирует.
- [x] 3.2 Обновить `tests/read-meter-readings.test.ts`: тесты для обоих `meterType`, проверка выбора файла. Проверка: `npx vitest run tests/read-meter-readings.test.ts` зелёный.
- [x] 3.3 Smoke-проверка: тул читает реальный `водоканал.docx` → `{ date: "19.11.26", value: "00328" }`. Проверка: вывод совпадает.

## 4. Стейт и middleware

- [x] 4.1 Обновить `src/config/agent-state.ts`: `meterReadings` → `{ electricity: string | null, water: string | null } | null`; `afterModel` записывает результат в ключ по `meterType` из аргументов вызова. Проверка: tsc компилирует.
- [x] 4.2 Обновить инициализацию стейта в `src/index.ts`: `{ electricity: null, water: null }`. Проверка: tsc компилирует.

## 5. System prompt

- [x] 5.1 Обновить `src/skills/system-prompt.ts`: описать оба типа счётчиков, оба файла, оба списка получателей, инструкцию вызвать `read_meter_readings` дважды, `mail.connect` один раз, `mail.send` последовательно с массивом `to`. Проверка: tsc компилирует.

## 6. HITL и точка входа

- [x] 6.1 Обновить `src/cli/hitl.ts`: предпросмотр выводит список адресатов (массив `to`). Проверка: tsc компилирует.
- [x] 6.2 Обновить `src/index.ts`: пусковое сообщение для обоих типов, цикл HITL (два прерывания), итоговый вывод по каждому письму (✅/❌ с получателями и messageId). Проверка: tsc компилирует.

## 7. Тесты и проверки

- [x] 7.1 Обновить интеграционный тест `tests/integration-agent.test.ts`: два типа показаний, два списка получателей, два HITL interrupt/resume. Проверка: `npx vitest run` зелёный.
- [x] 7.2 `npx tsc --noEmit` — без ошибок. Проверка: exit 0.
- [x] 7.3 `npm run lint` — без ошибок. Проверка: exit 0.
- [x] 7.4 `openspec validate 2026-11-29-water-meter-and-multi-recipient --strict`. Проверка: exit 0.

## 8. Документация и archive

- [x] 8.1 Обновить `README.md`: новые переменные .env, пример массивов получателей, описание двух типов счётчиков. Проверка: файл обновлён.
- [x] 8.2 `openspec archive 2026-11-29-water-meter-and-multi-recipient`. Проверка: `openspec list --specs` содержит `meter/sender` с обновлёнными требованиями.
