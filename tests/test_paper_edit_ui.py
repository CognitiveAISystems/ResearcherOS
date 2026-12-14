from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_beta_paper_editor_uses_article_chat():
    html = (ROOT / "web/index.html").read_text()
    assert 'id="paper-edit-panel"' not in html
    assert 'id="paper-tex-input"' in html
    assert 'data-paper-chat="quote"' in html
