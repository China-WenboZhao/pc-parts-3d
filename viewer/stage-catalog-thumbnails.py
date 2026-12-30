"""Stage three-quarter thumbnails for an existing private preview catalog.

Run from the repository root with Pillow installed:
    python3 viewer/stage-catalog-thumbnails.py SITE
"""

import argparse
from io import BytesIO
import json
from pathlib import Path
import re
import tempfile

from PIL import Image


RENDER = "work/renders/views/side-beauty.png"
PREVIEWS = "previews/regenerated"
IMAGE_SOURCE = re.compile(r'(<img\b[^<>]*?\ssrc=")(/previews/regenerated/[^"]+\.webp)(?=")')


def read_json(file):
    return json.loads(file.read_text(encoding="utf-8"))


def write_if_changed(file, content):
    if file.exists() and file.read_bytes() == content:
        return
    with tempfile.NamedTemporaryFile(dir=file.parent, delete=False) as staging:
        temporary = Path(staging.name)
        try:
            staging.write(content)
            staging.close()
            temporary.replace(file)
        finally:
            temporary.unlink(missing_ok=True)


def thumbnail(job, model):
    index = read_json(job / "work/renders/index.json")
    review = read_json(job / "evidence/review.json")["reviews"][-1]
    if (index["modelSha256"] != model or review["modelSha256"] != model
            or review["verdict"] != "ship" or RENDER not in index["views"]):
        raise ValueError(f"{job} needs a three-quarter render of the published review")
    with Image.open(job / RENDER) as source:
        image = source.convert("RGB")
    image.thumbnail((410, 300))
    buffer = BytesIO()
    image.save(buffer, format="WEBP", quality=86)
    return buffer.getvalue()


def stage_thumbnails(site):
    site = site.resolve(strict=True)
    if site == Path.cwd().resolve():
        raise ValueError("Choose a separate preview directory")

    manifest = site / "current-rebuilds.json"
    entries = read_json(manifest)
    replacements, images = {}, {}
    for name, entry in entries.items():
        if not re.fullmatch(r"jobs/[a-z0-9-]+/[a-z0-9-]+", name):
            raise ValueError(f"Invalid catalog job path {name}")
        kind, slug = name.split("/")[1:]
        model = entry["model"]
        if not re.fullmatch(r"[0-9a-f]{64}", model):
            raise ValueError(f"Invalid catalog model digest for {name}")
        url = f"/{PREVIEWS}/{kind}--{slug}-{model[:9]}-side.webp"
        for source in (entry["thumbnail"], url):
            if replacements.setdefault(source, url) != url:
                raise ValueError(f"Thumbnail URL belongs to multiple catalog jobs: {source}")
        images[url] = thumbnail(Path(name), model)
        entry["thumbnail"] = url

    pages = {}
    for name in ("index.html", "regenerated.html"):
        file = site / name
        if name == "regenerated.html" and not file.exists():
            continue
        html = file.read_text(encoding="utf-8")
        seen = {replacements.get(match[2]) for match in IMAGE_SOURCE.finditer(html)}
        if seen != set(images):
            raise ValueError(f"{name} thumbnail URLs do not match the catalog")
        updated = IMAGE_SOURCE.sub(lambda match: match[1] + replacements[match[2]], html)
        pages[file] = updated.encode("utf-8")

    # Install the images before updating the pages. Publish the manifest last so a
    # retry can still match the original URLs in any page that needs updating.
    destination = site / PREVIEWS
    if site not in destination.resolve().parents:
        raise ValueError("Catalog preview directory must stay inside the site")
    destination.mkdir(parents=True, exist_ok=True)
    for url, content in images.items():
        write_if_changed(site / url.lstrip("/"), content)
    for file, html in pages.items():
        write_if_changed(file, html)
    write_if_changed(manifest, (json.dumps(entries, indent=2) + "\n").encode("utf-8"))
    return len(images)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", type=Path)
    args = parser.parse_args()
    print(f"Staged {stage_thumbnails(args.site)} three-quarter catalog thumbnails.")
