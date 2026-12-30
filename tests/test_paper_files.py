from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from api.main import application as app


@pytest.fixture
def files_api(tmp_path):
    root = tmp_path / "paper"
    with patch("api.routers.paper.parse_project"), patch("api.routers.paper.paper_dir", return_value=root), patch(
        "koi.paper.catalog.paper_dir", return_value=root
    ):
        yield TestClient(app), root


ENDPOINT = "/projects/demo/papers/default/files"


def test_add_materials_before_main_and_preserve_conflicts(files_api):
    client, root = files_api
    assert client.get(ENDPOINT).json() == {"files": [], "folders": []}
    assert not root.exists()
    for folder, parent in [("sections", ""), ("appendix", "sections")]:
        assert client.post(ENDPOINT, data={"name": folder, "folder": parent}).status_code == 201
    data = {"folder": "sections", "name": "intro.tex"}
    upload = {"file": ("intro.tex", b"Original", "text/plain")}
    assert client.post(ENDPOINT, data=data, files=upload).status_code == 201
    assert client.post(ENDPOINT, data=data, files={"file": ("intro.tex", b"New")}).status_code == 409
    assert client.post(ENDPOINT, data={"name": "main.tex"}, files={"file": ("main.tex", b"Draft")}).status_code == 201
    assert client.get(ENDPOINT).json() == {"folders": ["sections", "sections/appendix"], "files": ["main.tex", "sections/intro.tex"]}
    assert client.get(ENDPOINT[:-1], params={"path": "sections/intro.tex"}).text == "Original"


def test_writes_stay_in_the_selected_manuscript(files_api):
    client, root = files_api
    root.mkdir()
    other = root / "other"
    other.mkdir()
    (other / "main.tex").write_text("Separate manuscript")
    (root / "link").symlink_to(other, target_is_directory=True)
    for folder in ["../", "other", "link", "absent"]:
        assert client.post(ENDPOINT, data={"folder": folder, "name": "section"}).status_code == 404
    for name in ["../note", ".git", "nested/figure", "main.tex"]:
        assert client.post(ENDPOINT, data={"name": name}).status_code == 400
    assert client.post(ENDPOINT, data={"name": "paper.json"}, files={"file": ("paper.json", b"{}")}).status_code == 400
    assert client.get(ENDPOINT).json() == {"folders": [], "files": []}

def test_create_paper_tab_and_retry(files_api):
    from uuid import uuid4

    client, root = files_api
    endpoint = "/projects/demo/papers"
    payload = {"title": "Сравнение A & B", "request_id": str(uuid4())}
    response = client.post(endpoint, json=payload)
    assert response.status_code == 201
    slug = response.json()["slug"]
    tex = root / slug / "main.tex"
    assert r"\title{Сравнение A \& B}" in tex.read_text()
    assert r"\usepackage[preprint]{neurips_2025}" in tex.read_text()
    assert (tex.parent / "neurips_2025.sty").stat().st_size > 0
    tex.write_text("User edits")
    assert client.post(endpoint, json=payload).json()["slug"] == slug
    assert tex.read_text() == "User edits"
    other = client.post(endpoint, json={**payload, "request_id": str(uuid4())})
    assert other.status_code == 201
    assert other.json()["slug"] != slug
    assert len(client.get(endpoint).json()["papers"]) == 2
    assert client.post(endpoint, json={**payload, "title": "  "}).status_code == 400
