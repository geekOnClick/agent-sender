# Tasks

## 1. Инициализация проекта и зависимости

- [x] 1.1 Создать `package.json` (type: module, scripts: start/build/test/lint/format). Проверка: `node -e "require('./package.json')"`.
- [x] 1.2 Установить зависимости: `langchain` v1, `@langchain/openai`, `@langchain/langgraph`, `@langchain/mcp-adapters`, `mammoth`, `zod`, `dotenv`. Проверка: импорты резолвятся.
- [x] 1.3 Установить dev-зависимости: `typescript`, `tsx`, `vitest`, `eslint`, `prettier`, `@types/node`. Проверка: `npx tsc --version`, `npx vitest --version`.
- [x] 1.4 Создать `tsconfig.json` (ESM, strict, moduleResolution bundler). Проверка: `npx tsc --noEmit` (без входов — ожидаемо).
- [x] 1.5 Создать `.gitignore`, `.env.example`, `eslint.config.js`, `.prettierrc`. Проверка: файлы существуют.
- [x] 1.6 Инициализировать OpenSpec (`openspec init --tools pi --language ru`). Проверка: `openspec/config.yaml` существует.
- [x] 1.7 Проверить API: `createAgent`, `tool`, `humanInTheLoopMiddleware` из `langchain`; `MemorySaver`, `Command`, `StateSchema` из `@langchain/langgraph`; `ChatOpenAI` из `@langchain/openai`; `MultiServerMCPClient` из `@langchain/mcp-adapters`. Проверка: импорты резолвятся без ошибок.

## 2. SDD — спецификация (propose)

- [x] 2.1 Создать change `openspec/changes/2026-11-29-meter-sender-agent/`. Проверка: каталог существует.
- [x] 2.2 Написать `proposal.md` (зачем/что меняется/capabilities/impact). Проверка: файл создан, структура соответствует OpenSpec.
- [x] 2.3 Написать `design.md` (архитектура, goals/non-goals, decisions D1–D9, risks). Проверка: файл создан.
- [x] 2.4 Написать `specs/meter/sender/spec.md` (требования + сценарии). Проверка: файл создан, SHALL/MUST ключевые слова.
- [x] 2.5 Написать `tasks.md` (декомпозиция с чек-боксами и проверками). Проверка: файл создан.
- [x] 2.6 `openspec validate meter-sender-agent --strict`. Проверка: exit 0.

## 3. Конфигурация, константы, стейт

- [x] 3.1 Создать `src/config/constants.ts`: `EMAIL_SUBJECT`, `EMAIL_BODY_TEMPLATE`, `AGENT_MODEL`, `ROUTERAI_BASE_URL`, `STARTER_PROMPT_TEMPLATE`. Проверка: tsc компилирует.
- [x] 3.2 Создать `src/config/env.ts`: zod-схема (`RECIPIENT_EMAIL`, `SENDER_LOGIN`, `SENDER_PROVIDER`, `DOCX_PATH`, `ROUTERAI_API_KEY`, `EMAIL_HELPER_MCP_URL`, `THREAD_ID`) + loader. Проверка: tsc компилирует.
- [x] 3.3 Создать `src/config/agent-state.ts`: `StateSchema({ meterReadings })` + `stateMiddleware` через `createMiddleware`. Проверка: tsc компилирует.
- [x] 3.4 Тест `tests/config.test.ts`: валидация env (успех/ошибка). Проверка: `npx vitest run tests/config.test.ts` зелёный.

## 4. Тул чтения .docx

- [x] 4.1 Создать `src/tools/read-meter-readings.tool.ts`: LangChain `tool()` с zod-схемой, чтение через `mammoth.convertToHtml`, парсинг HTML-таблицы, возврат последней строки. Ошибки — return-строка. Проверка: tsc компилирует.
- [x] 4.2 Создать `tests/fixtures/` с тестовым .docx (генерация через скрипт или фикс-файл). Проверка: файл существует.
- [x] 4.3 Тест `tests/read-meter-readings.test.ts`: успешное чтение, файл не найден, пустая таблица, строка без двух ячеек. Проверка: `npx vitest run tests/read-meter-readings.test.ts` зелёный.

## 5. LLM-модель и MCP-клиент

- [x] 5.1 Создать `src/llm/model.ts`: инстанс `ChatOpenAI({ configuration: { baseURL }, apiKey, model })`. Проверка: tsc компилирует.
- [x] 5.2 Создать `src/mcp/email-helper-client.ts`: `MultiServerMCPClient` (HTTP), `getTools()`, функция загрузки тулов `mail.connect`/`mail.send`. Проверка: tsc компилирует.
- [x] 5.3 Создать `src/skills/system-prompt.ts`: systemPrompt с инструкциями (цель, тулы, шаблон письма, `confirm:true`, последовательность). Проверка: tsc компилирует.

## 6. Сборка агента и точка входа

- [x] 6.1 Создать `src/agents/create-agent.ts`: `createAgent({ model, tools, systemPrompt, middleware: [stateMiddleware, humanInTheLoopMiddleware], checkpointer })`. Проверка: tsc компилирует.
- [x] 6.2 Создать `src/cli/hitl.ts`: обработка `__interrupt__` (предпросмотр, stdin, `Command({ resume })`). Проверка: tsc компилирует.
- [x] 6.3 Создать `src/index.ts`: `main()` — env, MCP-клиент, агент, пусковое сообщение, `invoke` с thread_id, цикл HITL, ✅/❌ вывод, cleanup. Проверка: tsc компилирует.

## 7. Тесты и проверки

- [x] 7.1 Unit-тесты: docx-reader, env, system-prompt, agent-state. Проверка: `npx vitest run` зелёный.
- [x] 7.2 Интеграционный stub-тест (мок MCP + мок ChatOpenAI): проверка цикла и HITL. Проверка: `npx vitest run` зелёный.
- [x] 7.3 `npx tsc --noEmit` — без ошибок. Проверка: exit 0.
- [x] 7.4 `npm run lint` — без ошибок. Проверка: exit 0.
- [x] 7.5 `openspec validate --strict` — проходит. Проверка: exit 0.

## 8. Документация и archive

- [x] 8.1 Написать `README.md`: назначение, установка, `.env`, запуск (1) MCP email-helper вручную, (2) `npm start`, workflow HITL. Проверка: файл создан.
- [x] 8.2 `openspec archive meter-sender-agent`. Проверка: `openspec list --specs` содержит `meter/sender`.
