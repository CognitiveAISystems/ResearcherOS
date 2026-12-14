"""Project and report files must resolve inside the intended directory."""
import pytest
from fastapi import HTTPException

from api.routers import knowledge
from koi.adapters.project_install import link_directory


@pytest.mark.parametrize("root_name,folder", [("koi_root", "reports/Метод"), ("repo_root", "docs")])
@pytest.mark.parametrize("resolve,name", [
    (knowledge._resolve_project_asset_path, "фото.png"),
    (knowledge._resolve_project_markdown_path, "отчёт.md"),
])
def test_project_file_paths(tmp_path, monkeypatch, root_name, folder, resolve, name):
    for key in ("koi_root", "repo_root"):
        monkeypatch.setattr(knowledge, key, lambda project, key=key: tmp_path / key)
    path = tmp_path / root_name / folder / name
    path.parent.mkdir(parents=True)
    path.write_bytes(b"test")
    assert resolve("test", f"{folder}/{name}") == path.resolve()
    outside = tmp_path / (root_name + "-other") / name
    outside.parent.mkdir()
    outside.write_bytes(b"other")
    for invalid in (str(outside), f"../{outside.parent.name}/{name}"):
        with pytest.raises(HTTPException):
            resolve("test", invalid)
    link = path.parent / "external"
    link_directory(link, outside.parent)
    with pytest.raises(HTTPException):
        resolve("test", f"{folder}/external/{name}")
