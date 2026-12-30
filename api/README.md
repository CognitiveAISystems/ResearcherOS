# KOI HTTP API

Тонкий слой над `koi/`. Точка входа: `api.main:app`. Desktop авторизует своё окно автоматически. При запуске через `scripts/koi-serve.sh` браузер запрашивает логин `researcheros` и пароль из `scripts/koi-serve.sh token`. При ручном запуске укажите `RESEARCHOS_LOCAL_TOKEN_FILE` с ключом, созданным через `python -m api.local_access init <путь>`. Прямые запросы к API используют `Authorization: Bearer <ключ>`. `GET /health` доступен на loopback без ключа.

```
api/
  main.py       # FastAPI app, CORS, startup, подключение роутеров
  deps.py       # общие хелперы (get_project, enqueue_sync, …)
  schemas.py    # Pydantic-тела запросов
  routers/
    meta.py       # /health, /meta/node-types
    library.py    # /library/*, /agent/translate-to-english
    programs.py   # /laboratory, /programs/*, /projects/grouped
    projects.py   # /projects/* (дерево, kanban, отчёты)
    knowledge.py  # /projects/{id}/knowledge/*
    paper.py      # /projects/{id}/paper/*
    review.py     # paper-reviews, review-agent, paper-question-agent
    agents.py     # /agent-chat*, /settings*, /agent/backends
    sync.py       # /sync/*
```

Все пути без префикса — совместимость с существующим UI (`web/api.js`).
