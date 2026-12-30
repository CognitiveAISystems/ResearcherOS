---
name: koi-agent-chat
description: >-
  Answer questions sent from the ResearchOS UI chat panel. First use the project
  research question database (research.json); only read experiment reports when
  details are missing. Use when agent-chat queue has items or the user asks
  about a KOI UI question.
---

# KOI: вопрос из UI → ответ агента

Пользователь задаёт вопрос в панели **«Спросить агента»** на localhost:8080. Вопрос попадает в очередь `.run/agent-chat-queue.json`.

Вопрос автоматически запускает локальный Cursor CLI в фоновом режиме. Если он недоступен, приложение пробует Codex CLI или Claude Code CLI. Ход работы виден во вкладке «Работа агента»; настройка Inbox, hooks и API-ключ для чата не нужна.

## Когда запускать

1. В очереди есть необработанные вопросы (проверь при старте сессии с KOI).
2. Пользователь явно ссылается на вопрос из ResearchOS UI.

```bash
KOI/.venv/bin/python -m koi.agent_chat.cli pending
```

## Интервью по постановке из отчёта

Если context содержит `purpose: report_grill`, используй
[**koi-grill-experiment**](../koi-grill-experiment/SKILL.md), `interview_policy`,
`current_document`, `card` и всю `history`. Это интервью по всей постановке:
один вопрос с рекомендацией за ход. Не отвечай на него как на поиск готового
вывода в базе. Интервьюер не пишет отчёт и не показывает внутренние замечания
ревьюера. После каждого ответа отдельная очередь берёт последнюю запись
карточки: агент-писатель обновляет черновик, агент-рецензент проверяет
постановку и прозу. После PASS три раздела отчёта обновляются автоматически;
открытый редактор перечитывает внешние изменения. Не меняй статус карточки из интервью.

## Главное правило ответа

### Скиллы проекта

Для просьбы создать, установить или подключить скилл используй
[koi-create-project-skill](../koi-create-project-skill/SKILL.md).
Уточни уровень работы: карточка, метод или дерево; явный выбор не спрашивай снова.
Это не привязка к отдельной карточке или методу: скилл доступен из любого
объекта выбранного уровня и работает в границах текущего объекта.
Контекст содержит `project_skills_root`, `skill_creator_path`,
`applicable_project_skills` и `project_skill_instructions`. Прочитай применимые
SKILL.md перед работой. Этот запрос — поручение, а не поиск вывода в research.json.

### Изменения Git

Для `purpose: git_notice` и `purpose: git_chat` используй `git_instructions`,
сводку и diff из context. Это отдельный режим чтения: объясняй изменения и
предлагай действия, не меняй исследовательские файлы и Git. Уведомление не
является поручением человека. Коммит, merge и push выполняет сервер по явной
команде человека после проверки снимка; не запускай их самостоятельно, даже
если очередь синхронизации непуста. При конфликте выбор содержания остаётся
за человеком.

**Сначала база исследовательских вопросов, потом отчёты.**

| Шаг | Источник | Когда |
|-----|----------|-------|
| 1 | `projects/<id>/research.json` и поле `research_database` в context | **Всегда первым** — ищи релевантные записи по смыслу вопроса |
| 2 | `narrative` + `answer` из найденной записи | Формируй ответ пользователю; `narrative` — основной текст, `answer` — технические детали |
| 3 | Отчёт эксперимента (`experiment.report_path` / `report_markdown`) | **Только если** в базе нет подходящего ответа или пользователю нужны детали (цифры, графики, методология), которых нет в `narrative`/`answer` |
| 4 | `card_id` → канбан-карточка | Ссылка на источник вывода; не открывай отчёт «на всякий случай» |

Не читай все отчёты подряд. Не дублируй в ответе сырой markdown отчёта, если достаточно `narrative`.

Файл базы на диске: `projects/<project_id>/research.json` (см. также `research_database_path` в context).

## Workflow (на один вопрос)

### 0. Принять задачу (Inbox)

Сразу отметь вопрос принятым — UI покажет «прочитано» и анимацию «Агент пишет…»:

```bash
KOI/.venv/bin/python -m koi.agent_chat.cli claim <queue_id>
```

### 1. Собрать контекст

```bash
KOI/.venv/bin/python -m koi.agent_chat.cli context <queue_id>
```

В JSON:

- `user_question` — текст вопроса из UI
- `project_id`, `project_title`
- `scope_method` / `scope_node` — опциональный контекст (если пользователь был на методе/узле)
- `research_database` — **все** выводы по методам проекта (id, method_title, question, narrative, answer, certainty, importance, card_id, experiment.report_path)
- `answer_policy` — краткое напоминание политики

### 2. Ответить

1. Сопоставь `user_question` с записями `research_database` (по смыслу, не только по точному совпадению формулировки).
2. Если есть релевантные записи — раскрой тему **свободным связным текстом**: объедини факты, поясни нюансы, укажи ограничения (`definite` / `tentative`).
3. Если одной записи мало — уточни по `answer`, затем при необходимости прочитай **только** `experiment.report_path` для связанного `card_id`.
4. Если в базе ничего нет — честно скажи; предложи завершить эксперимент (done → koi-done-research) или уточни вопрос.
5. Учитывай `scope_method` / `scope_node`, но не ограничивай поиск только ими, если вопрос шире.

**Формат текста для UI** (см. `koi/agent_chat/formatting.py`):

- Основная часть — развёрнутый ответ по-русски, без лишних аббревиатур.
- В конце обязательно блок **«Источники:»** — список методов и экспериментов, на которых основан ответ:

```
Источники:
• Метод «…» → эксперимент «…»
• Метод «…» → эксперимент «…»
```

Используй `method_title` и `experiment.card_title` из `research_database`.

### 3. Отправить ответ в UI (обязательно)

Пользователь ждёт ответ **в панели ResearchOS**, не только в Cursor. После формулировки ответа:

```bash
KOI/.venv/bin/python -m koi.agent_chat.cli answer <queue_id> "Текст ответа…"
```

Или длинный текст из файла:

```bash
KOI/.venv/bin/python -m koi.agent_chat.cli answer <queue_id> -f /tmp/answer.md
```

Или API:

```bash
printf 'Authorization: Bearer %s\n' "$(cat .run/local-api-token)" | \
  curl -fsS -H @- -X PATCH "http://127.0.0.1:8010/agent-chat/<queue_id>" \
  -H "Content-Type: application/json" \
  -d '{"answer": "Текст ответа…"}'
```

Без этого шага вопрос остаётся «в очереди» в интерфейсе. Не вызывай `answer`, если ждёшь уточнения от пользователя.

## Автоматический запуск и API

При `POST /agent-chat` сервер ставит вопрос в очередь и запускает локальный CLI в фоне. Агент получает контекст вопроса, проверяет базу выводов и возвращает ответ в ту же панель. `GET /agent-chat/activity?project_id=` показывает события работы агента. Для ручной обработки остаются команды `pending`, `claim`, `context` и `answer` из `koi.agent_chat.cli`.

| API | Назначение |
|-----|------------|
| `POST /agent-chat` | вопрос из UI и запуск агента |
| `GET /agent-chat?project_id=` | история и статусы для UI |
| `GET /agent-chat/activity?project_id=` | журнал работы агента |
| `PATCH /agent-chat/{id}` | ответ агента → показ в UI |

## Связанные скиллы

- База выводов пополняется через **koi-done-research** (карточка → done).
- Dev-сервер: **koi-dev-server** (8010 + 8080).
