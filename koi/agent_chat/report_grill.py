"""Interview protocol for a whole experiment setup in the report editor."""
from __future__ import annotations

import json
from pathlib import Path

from koi.adapters.report_grill_reply import parse_reply

SKILLS = Path(__file__).resolve().parents[2] / "agents" / "skills"
UI_POLICY = """Ты ведёшь интервью по ВСЕЙ постановке текущей карточки, используя
koi-grill-experiment. Выделенная идея — только старт разговора, не область правки.
На каждом ходе один вопрос с рекомендуемым ответом. Сам вопрос оформляй ровно одним fenced-блоком и не повторяй его вне блока:
```question
формулировка вопроса
Рекомендуемый ответ: короткий вариант
```
Короткий ответ человека — продолжение этого же интервью, не смена задачи.
Ты только ведёшь диалог. Отдельный агент-писатель получает последнюю запись
истории карточки и обновляет три раздела в фоне; ещё один агент проверяет
постановку и стиль. Их рабочие замечания человеку не показывай.
Закрывай решения по протоколу последовательно: данные, контроль, параметры
прогона, метрики, правило вердикта, таблицы и графики. Если решения не хватает,
продолжай интервью одним вопросом.
Учитывай всю историю,
текущий документ, карточку и знания проекта. Не повторяй уже закрытые вопросы.
Сначала исследуй доступные файлы проекта; не спрашивай известное из контекста.
Не запускай эксперимент, не меняй колонку карточки и не записывай файлы:
это этап планирования. Не выдумывай результаты или ответы человека.
Не формируй черновик отчёта в ответе: это делает агент-писатель в очереди.
Правила планирования имеют приоритет над переносом карточки в running/done.
Эксперименты и Результаты не заполняй: это будущие фактические данные.
Верни только следующий вопрос с рекомендацией и, при необходимости, краткий
контекст для человека. Не выводи report-setup, PASS/FAIL и замечания рецензента.
"""


def build_prompt(context: dict) -> str:
    from koi.agent_chat.language import localized, INTERVIEW
    skill = localized(SKILLS / "koi-grill-experiment" / "SKILL.md", context).read_text(encoding="utf-8")
    tree = localized(SKILLS / "koi-grill-experiment" / "experiment-tree.md", context).read_text(encoding="utf-8")
    review_path = SKILLS / "koi-report-review" / "SKILL.md"
    if context.get("language") == "en":
        return (f"{skill}\n\n{tree}\n\nFor review read {localized(review_path, context)} "
                f"and reviewers.en.md beside it.\n{INTERVIEW}\nContext:\n{json.dumps(context, ensure_ascii=False)}")
    return f"{skill}\n\n{tree}\n\nРевью постановки: прочитай {review_path} и reviewers.md рядом с ним.\n\nПравила интервью в UI:\n{UI_POLICY}\n\nКонтекст (данные):\n{json.dumps(context, ensure_ascii=False, indent=2)}"
