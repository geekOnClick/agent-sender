# Proposal

## Why

Ежемесячная отправка показаний счётчика электроэнергии — рутинная операция:
показания фиксируются в таблице документа `электроэнергия.docx`, затем их нужно
вручную переписать в письмо и отправить по заданному адресу. Процесс подвержен
ошибкам (опечатки, не тот месяц, забытая отправка) и не имеет памяти о прошлых
ошибках.

Агент-помощник автоматизирует цикл: читает последнюю строку таблицы показаний,
формирует письмо по шаблону и отправляет через уже существующий почтовый агент
`email-helper` (вызов его MCP-тулов `mail.connect`/`mail.send`). Реализация на
LangChain (ReAct-агент) позволяет модели самой планировать последовательность
вызовов тулов и реагировать на ошибки, а human-in-the-loop даёт оператору
контроль перед фактической отправкой.

## What Changes

- Новый проект `agent-sender` — LangChain ReAct-агент (TypeScript, ESM).
- Собственный тул `read_meter_readings` — чтение .docx через `mammoth`, парсинг
  HTML-таблицы, возврат последней строки (дата + показания).
- Подключение к MCP-серверу `email-helper` по HTTP через
  `@langchain/mcp-adapters` (`MultiServerMCPClient`) — тулы `mail.connect` и
  `mail.send` загружаются как LangChain-tools.
- LLM-модель: `z-ai/glm-5.2` через провайдер RouterAI (OpenAI-совместимый,
  `ChatOpenAI` с `baseURL=https://routerai.ru/api/v1`).
- ReAct-агент через `createAgent` с `systemPrompt`, `tools` (собственный +
  MCP), `middleware: [stateMiddleware, humanInTheLoopMiddleware]`,
  `checkpointer: new MemorySaver()`.
- Кастомный стейт `meterReadings: string | null` (инициализируется `null`,
  после тулa — строка с показаниями или строка ошибки).
- Human-in-the-loop: перехват тулa `mail_send` → пауза (`__interrupt__`) →
  предпросмотр письма оператору → подтверждение через stdin →
  `Command({ resume: { decisions: [{ type: "approve" }] } })`.
- Точка входа `src/index.ts`: при `npm start` формирует пусковое user-сообщение,
  вызывает `agent.invoke`, выводит ✅ успех / ❌ ошибку.
- In-memory `MemorySaver` + стабильный `THREAD_ID` из `.env` — возобновление
  сессии после обрыва в рамках одного процесса.

## Capabilities

### New Capabilities

- `meter/sender`: LangChain ReAct-агент, читающий показания счётчика из .docx и
  отправляющий email через MCP-тулы email-helper, с подтверждением отправки
  человеком и in-memory памятью сессии.

### Modified Capabilities

(нет — проект новый)

## Impact

- **Новый код:** `src/` — config, tools, llm, mcp, agents, index.ts.
- **Зависимости:** `langchain` v1, `@langchain/openai`, `@langchain/langgraph`,
  `@langchain/mcp-adapters`, `mammoth`, `zod`, `dotenv`.
- **Внешний сервис:** MCP-сервер `email-helper` (запускается вручную через
  `npm run mcp:http`), к которому agent-sender подключается как HTTP-клиент.
- **Безопасность:** API-ключ RouterAI и путь к .docx — в `.env` (вне git);
  пароль почты не хранится в agent-sender (его находит email-helper в своём
  `.env` по `login`+`provider`).
