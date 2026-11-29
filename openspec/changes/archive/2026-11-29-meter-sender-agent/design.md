# Design

## Context

Агент-помощник `agent-sender` автоматизирует ежемесячную отправку показаний
счётчика электроэнергии. Показания хранятся в таблице документа
`электроэнергия.docx` (левый столбец — дата `ДД.ММ.ГГ`, правый — показания).
Отправка email делегируется внешнему агенту `email-helper` через его MCP-тулы
(агент-отправитель не имеет прямого доступа к SMTP/IMAP). Реализация — LangChain
ReAct-агент: модель `z-ai/glm-5.2` (RouterAI) сама планирует последовательность
вызовов тулов, реагирует на ошибки, а перед отправкой письма запрашивает
подтверждение человека.

## Goals / Non-Goals

### Goals

- LangChain ReAct-агент через `createAgent` (модель, тулы, systemPrompt,
  middleware, checkpointer).
- Собственный тул `read_meter_readings` — чтение .docx, парсинг таблицы, возврат
  последней строки.
- Подключение к MCP-серверу `email-helper` по HTTP, загрузка тулов
  `mail.connect`/`mail.send` как LangChain-tools.
- Кастомный стейт `meterReadings: string | null` через `stateMiddleware`.
- Human-in-the-loop: подтверждение отправки письма человеком (предпросмотр →
  approve/reject).
- In-memory `MemorySaver` + стабильный `THREAD_ID` — возобновление сессии.
- Запуск по `npm start` → пусковое сообщение → `invoke` → ✅/❌ в консоль.

### Non-Goals

- Прямая работа с IMAP/SMTP (делегировано email-helper).
- Persistent checkpointer (in-memory достаточно; переживание рестарта процесса
  — вне scope).
- CLI/REPL-интерфейс (агент однозадачный: один прогон на `npm start`).
- Отправка произвольных писем (только показания по фиксированному шаблону).

## Decisions

### D1: LangChain v1 как основа

Используем `langchain` v1 (`createAgent`, `tool`, `humanInTheLoopMiddleware`),
`@langchain/openai` (`ChatOpenAI`), `@langchain/langgraph` (`MemorySaver`,
`Command`, `StateSchema`), `@langchain/mcp-adapters` (`MultiServerMCPClient`).
Версии v1.x — последние стабильные, совместимы между собой (peer-deps).

### D2: RouterAI через ChatOpenAI с baseURL

RouterAI — OpenAI-совместимый (`https://routerai.ru/api/v1`, модель
`z-ai/glm-5.2`). Подключаем через `ChatOpenAI({ configuration: { baseURL },
apiKey, model })` — стандартный способ для OpenAI-совместимых провайдеров.

### D3: Собственный тул чтения .docx через mammoth

`mammoth.convertToHtml({ path })` → HTML с `<table>`. Парсим через `DOMParser`
(доступен в Node ≥ 20 без polyfill) или regex-fallback. Берём последний `<tr>`,
первая `<td>` — дата, вторая — показания. Ошибки (файл не найден, нет таблицы,
пустая таблица) возвращаем строкой-описанием (не throw) — LLM реагирует.

### D4: MCP email-helper по HTTP

`MultiServerMCPClient({ emailHelper: { transport: "http", url } })` →
`getTools()` возвращает `mail_connect`, `mail_send` и др. как LangChain-tools.
HTTP-транспорт: сервер запускается вручную (`npm run mcp:http` в email-helper),
agent-sender подключается к `EMAIL_HELPER_MCP_URL` из `.env`.

### D5: ReAct-цикл управляется моделью

Какой тул вызвать и в каком порядке — решает LLM. Код не хардкодит
последовательность. Пусковое user-сообщение: «Отправь актуальные показания
счётчика электроэнергии за последний месяц на адрес <RECIPIENT_EMAIL>».
systemPrompt описывает цель, доступные тулы, шаблон письма, требование
`confirm:true` в `mail.send`.

### D6: Кастомный стейт через stateMiddleware

`StateSchema({ meterReadings: z.string().nullable().default(null) })` →
`createMiddleware({ name, stateSchema })`. Поле `meterReadings` инициализируется
`null`; тул `read_meter_readings` может обновить стейт (строка с показаниями или
строка ошибки) через `beforeModel`/возврат из тулa. Стейт персистится в
checkpointer вместе с историей.

### D7: Human-in-the-loop через humanInTheLoopMiddleware

`humanInTheLoopMiddleware({ interruptOn: { mail_send: { allowAccept: true,
allowEdit: false, allowRespond: true } } })`. Перед вызовом `mail_send` агент
ставится на паузу (`__interrupt__`). `index.ts` печатает предпросмотр письма
(кому/тема/тело из `actionRequest.args`), читает ответ оператора из stdin
(y/n/edit), возобновляет через `Command({ resume: { decisions: [...] } })`.
Требует checkpointer + thread_id (есть).

### D8: In-memory MemorySaver + стабильный THREAD_ID

`new MemorySaver()` хранит историю в оперативной памяти процесса. Стабильный
`THREAD_ID` из `.env` — при обрыве сессии (в рамках процесса) повторный `invoke`
с тем же `thread_id` продолжит диалог с памятью о предыдущих шагах/ошибках.
Переживание рестарта процесса — вне scope (Non-Goal).

### D9: Обработка результата в index.ts

После завершения `invoke` (без `__interrupt__`) читаем последнее сообщение
истории. Если `tool_calls` привели к `mail_send` с `ready:true` → ✅ успех
(messageId). Если в истории есть ошибки тулов → ❌ логируем. Финальный текстовый
ответ модели также выводится.

## Risks / Trade-offs

- **Модель может не вызвать тулы корректно** — митигируется systemPrompt с
  чёткими инструкциями и zod-схемами тулов.
- **MCP-сервер не запущен** — `getTools()` падает при старте; выводим понятную
  ошибку с подсказкой запустить `npm run mcp:http` в email-helper.
- **In-memory память теряется при рестарте** — принято (Non-Goal); для
  production нужен persistent checkpointer.
- **HITL-пауза блокирует процесс** — ожидаемо (однозадачный агент); оператор
  отвечает через stdin.
