"""Keep translations tied to their beta sources and to the requesting turn."""
import hashlib
import json
import re
from pathlib import Path

import yaml

from koi.adapters import agent_chat_queue as queue
from koi.agent_chat.language import localized
from koi.agent_chat.report_grill import SKILLS, build_prompt


def test_skill_translation_coverage():
    sources = json.loads((SKILLS / 'english-sources.json').read_text())
    current = {}
    for path in SKILLS.rglob('*.md'):
        if path.name.endswith('.en.md'):
            continue
        text = path.read_text()
        current[str(path.relative_to(SKILLS))] = hashlib.sha256(text.encode()).hexdigest()
        target = localized(path, {'language': 'en'})
        assert localized(path, {'language': 'ru'}) == path
        assert not re.search('[а-яё]', target.read_text(), re.I), target
        if path.name == 'SKILL.md':
            meta = yaml.safe_load(target.read_text().split('---', 2)[1])
            assert meta['name'] == path.parent.name and meta['description']
        for link in re.findall(r'\]\(([^) ]+\.en\.md)\)', target.read_text()):
            assert (target.parent / link).is_file(), (target, link)
    assert current == sources, 'Review English skills and update the source hashes after changes'


def test_language_is_per_turn(tmp_path, monkeypatch):
    monkeypatch.setattr(queue, 'QUEUE_PATH', tmp_path / 'queue.json')
    en = queue.enqueue_question('demo', 'Пример', language='en')
    ru = queue.enqueue_question('demo', 'Example')
    assert queue.find_item(en['id'])['language'] == 'en'
    assert queue.find_item(ru['id'])['language'] == 'ru'
    assert 'reviewers.en.md' in build_prompt({'language': 'en'})
    assert 'reviewers.md' in build_prompt({})
    assert not re.search('[а-яё]', build_prompt({'language': 'en'}), re.I)


def test_light_only():
    web = Path(__file__).resolve().parents[1] / 'web'
    for base in (web, web / 'variants/light'):
        for page in ('index.html', 'tour.html', 'literature.html'):
            html = (base / page).read_text()
            assert 'data-theme="light"' in html
            assert 'btn-theme' not in html and 'dark' not in html
            assert 'language.js' in html


def test_english_report_sections_and_binding():
    from koi.agent_chat.setup_pipeline import _replace_sections, _setup_would_shrink
    from koi.projects.report_ingest.parsing import parse_run_report
    source = '## Goal\n\n## Experiment setup\n' + 'Old setup ' * 40 + '\n## Tasks\n\n## Results\nИсходные данные\n'
    proposal = {'goal': 'A', 'setup': 'B', 'tasks': '- [ ] C'}
    assert _setup_would_shrink(source, proposal)
    updated = _replace_sections(source, proposal)
    assert '## Goal\n\nA' in updated and '## Цель' not in updated
    assert updated.endswith('## Results\nИсходные данные\n')
    report = """## 0. Binding
| Hypothesis | `c-test` |
| Method / card | `m-test` / `kb-test` |
## 5. Knowledge
### 5.1 Verdict
`c-test` → **open**
### 5.2 Insights
```json
[]
```
"""
    claim = parse_run_report(report)
    assert (claim.cause_id, claim.method_id, claim.card_id) == ('c-test', 'm-test', 'kb-test')
