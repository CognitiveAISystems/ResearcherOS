"""Portable report rows and their final, self-contained PNGs."""
import hashlib
import io
import json
import re
from pathlib import Path

from koi import experiments

COLORS = ("#bd2866", "#3469ce", "#ad620c", "#138466", "#8755cb", "#1481a1")
FENCE = re.compile(r"^```experiment[ \t]*\r?\n([^\n]+)\r?\n```[ \t]*(?=\r?$)", re.M)


def series(config, rows):
    if not isinstance(config, dict):
        raise ValueError("Некорректный блок графиков")
    tags, ids, smooth = config.get("metrics"), config.get("runs"), config.get("smoothing", 0)
    if not all(isinstance(a, list) and a and all(isinstance(v, str) and v for v in a)
               for a in (tags, ids)) or len(tags) > 4 or len(ids) > 32:
        raise ValueError("Выберите от 1 до 4 графиков и от 1 до 32 запусков")
    if not isinstance(smooth, (int, float)) or not 0 <= smooth <= .9:
        raise ValueError("Сглаживание должно быть от 0 до 0.9")
    selected = [(r, COLORS[i % len(COLORS)]) for i, r in enumerate(rows) if r["id"] in ids]
    if len(selected) != len(ids):
        raise ValueError("Запуск графика недоступен. Восстановите источник или измените блок отчёта.")
    for tag in tags:
        if not any(r["metrics"].get(tag) for r, _ in selected):
            raise ValueError(f"Нет данных для графика {tag}. Проверьте запуск перед завершением.")
    return selected


def chart_png(config, rows):
    from PIL import Image, ImageDraw, ImageFont
    selected = series(config, rows)
    tags, smooth = config["metrics"], config.get("smoothing", 0)
    width, height = 800, 490 + 34 * len(selected)
    image = Image.new("RGB", (width * len(tags), height), "white")
    draw = ImageDraw.Draw(image)
    font_path = Path(__file__).resolve().parents[1] / "web/fonts/Inter-variable.ttf"
    def font(size):
        return ImageFont.truetype(str(font_path), size) if font_path.exists() else ImageFont.load_default(size=size)
    title, label = font(27), font(21)
    ink = "#343b46"
    def text(x, y, value, face=label, anchor="lm", limit=720):
        value = str(value).replace("\n", " ")[:160]
        while value and draw.textlength(value, font=face) > limit:
            value = value[:-2] + "…"
        draw.text((x, y), value, fill=ink, font=face, anchor=anchor)
    steps = [p[0] for r, _ in selected for tag in tags for p in r["metrics"].get(tag, [])]
    start, stop = min(steps), max(steps)
    for i, tag in enumerate(tags):
        left = i * width
        text(left + 30, 36, tag, title)
        lines = []
        for run, color in selected:
            points = []
            for step, value in run["metrics"].get(tag, []):
                if points:
                    value = smooth * points[-1][1] + (1 - smooth) * value
                points.append((step, value))
            if points:
                lines.append((run["name"], color, points))
        values = [y for _, _, line in lines for _, y in line]
        low, high = min(values), max(values)
        if low == high:
            low, high = low - .5, high + .5
        for tick in range(5):
            y = 386 - 76 * tick
            draw.line((left+115, y, left+752, y), fill="#dce1ea", width=2)
            text(left+105, y, f"{low+(high-low)*tick/4:.4g}", anchor="rm", limit=102)
            if stop-start >= 4 or tick == 0 or (tick == 4 and stop > start):
                step = round(start + (stop-start)*tick/4)
                xpos = left + 115 + 637*(step-start)/max(stop-start, 1)
                text(xpos, 412, f"{step:.5g}", anchor="mm", limit=90)
        text(left+30, 454, f"Шаг обучения     ·     Сглаживание {smooth:g}")
        for j, (name, color, line) in enumerate(lines):
            coords = [(left+115+637*(x-start)/max(stop-start, 1), 386-304*(y-low)/(high-low)) for x,y in line]
            draw.line(coords, fill=color, width=4)
            x, y = coords[-1]
            draw.ellipse((x-5,y-5,x+5,y+5), fill=color)
            y = 493 + 34*j
            draw.ellipse((left+31,y-7,left+45,y+7), fill=color)
            text(left+58, y, name, limit=580)
            text(left+758, y, f"{line[-1][1]:.5g}", anchor="rm", limit=110)
    output = io.BytesIO()
    image.save(output, "PNG")
    return output.getvalue()


def freeze(root, project, before, files):
    """Prepare images and report in the same rollback boundary as the card."""
    if not before:
        return {}
    previous = {c.id: c.column_id for b in before.boards for c in b.cards}
    done = [(b.id, c.id) for b in project.boards for c in b.cards
            if c.column_id == "done" and previous.get(c.id) != "done"]
    index = root / "reports/index.json"
    if not done or not index.is_file():
        return {}
    paths = json.loads(index.read_text(encoding="utf-8"))
    publish = {}
    for board, card in done:
        if card not in paths:
            continue
        path = root / "reports" / paths[card]
        if not path.is_file():
            continue
        if path.is_symlink() or not path.resolve().is_relative_to((root / "reports").resolve()):
            raise ValueError("Недопустимый путь к отчёту")
        raw = path.read_bytes().decode("utf-8")
        if not FENCE.search(raw):
            continue
        rows = experiments.snapshot(project.id)
        assets = []
        def replace(match):
            config = json.loads(match[1])
            png = chart_png(config, rows)
            name = "chart-" + hashlib.sha256(png).hexdigest()[:20] + ".png"
            target = path.parent / "assets" / name
            files[target] = png
            assets.append(target)
            return f"![Графики эксперимента](assets/{name})"
        files[path] = FENCE.sub(replace, raw).encode()
        publish[f"{board}/{card}"] = {p.relative_to(root).as_posix(): hashlib.sha256(files[p]).hexdigest()
                                      for p in [path, *assets]}
    return publish
