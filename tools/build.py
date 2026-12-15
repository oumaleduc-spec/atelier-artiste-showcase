"""Build the static portfolio and its offline demonstration."""
import argparse
import base64
import hashlib
import html
import io
import json
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from schema import config, demo_schema

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "site"
LANGS = ("fr", "en", "es")
ROUTES = {
    "home": "", "works": "oeuvres/", "painting": "oeuvres/peinture/",
    "sculpture": "oeuvres/sculpture/", "bio": "biographie/", "practice": "demarche/",
    "events": "evenements/", "contact": "contact/",
}
LABELS = {
    "fr": ("Accueil", "Œuvres", "Peinture", "Sculpture", "Biographie", "Démarche artistique", "Évènements", "Contact"),
    "en": ("Home", "Works", "Painting", "Sculpture", "Biography", "Artistic practice", "Events", "Contact"),
    "es": ("Inicio", "Obras", "Pintura", "Escultura", "Biografía", "Proceso artístico", "Eventos", "Contacto"),
}
DESCRIPTIONS = {
    "fr": "Peinture, sculpture, démarche artistique et expositions.",
    "en": "Painting, sculpture, artistic practice and exhibitions.",
    "es": "Pintura, escultura, proceso artístico y exposiciones.",
}
ENGINES = [
    shutil.which("node"), shutil.which("jsc"),
    "/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc",
]

def json_data(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")

def source_text(*parts):
    return "\n".join(SOURCE.joinpath(part).read_text(encoding="utf-8") for part in parts)

def load_json(path):
    with path.open(encoding="utf-8") as source:
        value = json.load(source)
    if not isinstance(value, dict):
        raise ValueError(f"{path.name} doit contenir un objet JSON.")
    return value

def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(value, encoding="utf-8")

def safe_file(directory, path):
    if not isinstance(path, str) or not path:
        return None
    destination = directory / Path(path).name
    if not destination.is_file() or destination.is_symlink():
        raise ValueError(f"Fichier importé introuvable: {path}")
    return destination

def optimize(source, output, width):
    try:
        from PIL import Image, ImageCms, ImageOps
    except ImportError:
        if not shutil.which("sips"):
            raise RuntimeError("Installez Pillow avant de construire les images.") from None
        subprocess.run(["sips", "-Z", str(width), "-s", "format", "jpeg", "-s", "formatOptions", "89",
                        str(source), "--out", str(output)], check=True, capture_output=True)
        result = subprocess.check_output(["sips", "-g", "pixelWidth", "-g", "pixelHeight", str(output)], text=True)
        return tuple(int(re.search(rf"{axis}: (\d+)", result).group(1)) for axis in ("pixelWidth", "pixelHeight"))
    with Image.open(source) as raw:
        image = ImageOps.exif_transpose(raw)
        profile = image.info.get("icc_profile")
        if profile:
            try:
                mode = "RGBA" if "A" in image.getbands() else "RGB"
                image = ImageCms.profileToProfile(image, io.BytesIO(profile), ImageCms.createProfile("sRGB"), outputMode=mode)
            except (ImageCms.PyCMSError, OSError, ValueError):
                pass
        image.thumbnail((width, width), Image.Resampling.LANCZOS)
        if image.mode not in ("RGB", "RGBA"):
            image = image.convert("RGBA" if "transparency" in image.info else "RGB")
        image.save(output, "WEBP", quality=88, method=5)
        return image.size

def materialize(data, content, out):
    images = {}
    def visit(item):
        if isinstance(item, list):
            return [visit(v) for v in item]
        if not isinstance(item, dict):
            return item
        result = {}
        for key, value in item.items():
            if key in ("fr_file", "en_file", "es_file"):
                lang = key.split("_")[0]
                if not str(item.get(lang) or "").strip():
                    source = safe_file(content / "textes", value)
                    if source:
                        if source.stat().st_size > 1024**2:
                            raise ValueError(f"Fichier texte trop volumineux: {source.name}")
                        result[lang] = source.read_text(encoding="utf-8-sig")
            elif key == "image" and isinstance(value, str) and value:
                source = safe_file(content / "images", value)
                name = hashlib.sha256(source.read_bytes()).hexdigest()[:20]
                if name not in images:
                    if source.suffix.lower() not in (".jpg", ".jpeg", ".png", ".webp"):
                        raise ValueError(f"Format d’image non pris en charge: {source.name}")
                    ext = "webp"
                    try:
                        import PIL
                    except ImportError:
                        ext = "jpg"
                    out.joinpath("media").mkdir(exist_ok=True)
                    large = out / "media" / f"{name}.{ext}"
                    width, height = optimize(source, large, 1800)
                    record = {"image": "/media/" + large.name, "width": width, "height": height}
                    if width > 640 and height > 640:
                        small = out / "media" / f"{name}-640.{ext}"
                        small_width, _ = optimize(source, small, 640)
                        record.update(small="/media/" + small.name, smallWidth=small_width)
                    images[name] = record
                result.update(images[name])
            elif key not in result or value:
                result[key] = visit(value)
        return result
    return visit(data)

def content_data(content):
    data = {key: load_json(content / f"{key}.json") for key in ("settings", "bio", "practice", "contact")}
    for key, folder in (("works", "oeuvres"), ("events", "evenements")):
        records = []
        for path in sorted((content / folder).glob("*.json")):
            item = load_json(path)
            if item.get("archived"):
                continue
            if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", path.stem) or path.stem in ("peinture", "sculpture"):
                # A prefixed identifier also avoids collisions with category pages.
                slug = "fiche-" + hashlib.sha256(path.stem.encode()).hexdigest()[:14]
            else:
                slug = path.stem
            item["id"] = slug
            if not str((item.get("title") or {}).get("fr") or "").strip():
                raise ValueError(f"Titre français manquant: {path.name}")
            if key == "works" and (item.get("category") not in ("painting","sculpture") or not any(photo.get("image") for photo in item.get("photos", []))):
                raise ValueError(f"Catégorie ou photo manquante: {path.name}")
            if key == "events":
                from datetime import date
                try:
                    start = date.fromisoformat(item.get("start") or "")
                    end = date.fromisoformat(item.get("end") or item["start"])
                except (ValueError, TypeError):
                    raise ValueError(f"Date invalide: {path.name}") from None
                if end < start:
                    raise ValueError(f"La date de fin précède le début: {path.name}")
            records.append(item)
        data[key] = records
    return data

def site_routes(data):
    for lang in LANGS:
        for page, path in ROUTES.items():
            yield {"locale":lang, "page":page, "id":"", "path":f"/{lang}/{path}"}
        for art in data["works"]:
            yield {"locale":lang, "page":"detail", "id":art["id"], "path":f"/{lang}/oeuvres/{art['id']}/"}

def render(data, routes):
    engine = next((engine for engine in ENGINES if engine and Path(engine).is_file()), None)
    if not engine:
        raise RuntimeError("Node.js est nécessaire pour construire le site.")
    script = source_text("strings.js", "render.js") + "\n" + f"""
const data = {json_data(data)};
const routes = {json_data(routes)};
const result = JSON.stringify(routes.map(route => renderSite(data,route)));
if (typeof print === "function") print(result); else console.log(result);
"""
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / "render.js"
        write(path, script)
        return json.loads(subprocess.check_output([engine, str(path)], text=True))

def env():
    raw = {key: os.getenv(key, "").strip().rstrip("/") for key in ("CMS_REPO","CMS_AUTH_URL","SITE_URL")}
    branch = os.getenv("CMS_BRANCH", "main").strip()
    if bool(raw["CMS_REPO"]) != bool(raw["CMS_AUTH_URL"]):
        raise ValueError("Renseignez CMS_REPO et CMS_AUTH_URL ensemble.")
    if raw["CMS_REPO"] and not re.fullmatch(r"[\w.-]+/[\w.-]+", raw["CMS_REPO"], re.ASCII):
        raise ValueError("CMS_REPO doit suivre le format compte/depot.")
    for key in ("CMS_AUTH_URL","SITE_URL"):
        if raw[key] and not re.fullmatch(r"https://[a-zA-Z0-9.-]+", raw[key]):
            raise ValueError(f"{key} doit être une origine HTTPS sans chemin.")
    return raw["CMS_REPO"], raw["CMS_AUTH_URL"], branch, raw["SITE_URL"]

def seo(route, data, origin):
    lang, page = route["locale"], route["page"]
    name = data["settings"].get("name") or "Atelier"
    if page == "detail":
        work = next(w for w in data["works"] if w["id"] == route["id"])
        label = work["title"].get(lang) or work["title"]["fr"]
    else:
        label = LABELS[lang][list(ROUTES).index(page)]
    title = name if page == "home" else f"{label} · {name}"
    description = DESCRIPTIONS[lang]
    tags = f'<meta name="description" content="{html.escape(description)}"><meta property="og:title" content="{html.escape(title)}"><meta property="og:description" content="{html.escape(description)}">'
    if origin:
        slug = route["path"][4:]
        tags += f'<link rel="canonical" href="{origin}{route["path"]}">'
        tags += "".join(f'<link rel="alternate" hreflang="{l}" href="{origin}/{l}/{slug}">' for l in LANGS)
        tags += f'<link rel="alternate" hreflang="x-default" href="{origin}/fr/{slug}">'
    else:
        tags += '<meta name="robots" content="noindex,nofollow">'
    return title, tags

def build_site(content, out):
    repo, auth, branch, origin = env()
    out.mkdir(parents=True, exist_ok=True)
    shutil.copytree(SOURCE / "assets", out / "assets", dirs_exist_ok=True)
    with (out / "assets/site.css").open("a") as css:
        css.write('\n:root{--artwork:url("/assets/matiere.jpg")}\n')
    indexing = os.getenv("SITE_INDEX", "") == "1" and os.getenv("CF_PAGES_BRANCH", branch) == branch
    seo_origin = origin if indexing else ""
    data = materialize(content_data(content), content, out)
    routes = list(site_routes(data))
    rendered_pages = render(data, routes)
    write(out / "assets/site.js", source_text("strings.js", "render.js", "client.js", "live.js"))
    for route, body in zip(routes, rendered_pages):
        title, tags = seo(route, data, seo_origin)
        events_data = f'<script type="application/json" id="events-data">{json_data(data)}</script>' if route["page"] == "events" else ""
        write(out / route["path"].lstrip("/") / "index.html", f"""<!doctype html>
<html lang="{route['locale']}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{html.escape(title)}</title>{tags}
<link rel="icon" href="/assets/favicon.png"><link rel="stylesheet" href="/assets/site.css">
<script>window.pageState={json_data(route)};</script><script defer src="/assets/site.js"></script></head>
<body><div id="app">{body}</div>{events_data}</body></html>""")
    write(out / "index.html", '<!doctype html><html lang="fr"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/fr/"><title>Atelier</title><a href="/fr/">Accéder au site</a></html>')
    write(out / "_redirects", "/ /fr/ 302\n")
    write(out / "_headers", "/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n/admin/*\n  X-Robots-Tag: noindex, nofollow\n")
    write(out / "admin/index.html", source_text("admin/index.html" if repo else "admin/pending.html"))
    cms_config = json.dumps(config(repo, auth, branch, origin), ensure_ascii=False, indent=2)
    write(out / "admin/config.yml", cms_config + "\n")
    if seo_origin:
        sitemap = "".join(f"<url><loc>{origin}{route['path']}</loc></url>" for route in routes)
        write(out / "sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+sitemap+"</urlset>\n")
    write(out / "robots.txt", f"User-agent: *\nDisallow: /admin/\nSitemap: {origin}/sitemap.xml\n" if seo_origin else "User-agent: *\nDisallow: /\n")
    print(f"{len(routes)} pages construites dans {out}")

def build_demo(path):
    texture = base64.b64encode((SOURCE / "assets/matiere.jpg").read_bytes()).decode()
    css = source_text("assets/site.css", "assets/editor.css") + f"\n:root{{--artwork:url(data:image/jpeg;base64,{texture})}}"
    script = source_text("strings.js", "render.js", "client.js") + f"\nconst demoSchema = {json_data(demo_schema())};\n" + source_text("demo.js")
    write(path, f"""<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Atelier · Démonstration</title><style>{css}</style></head>
<body><div id="app"></div><noscript>Activez JavaScript pour ouvrir cette démonstration.</noscript><script>{script}</script></body></html>""")
    print(f"Démonstration autonome: {path}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--content", type=Path, default=ROOT / "content")
    parser.add_argument("--out", type=Path, default=ROOT / "dist")
    parser.add_argument("--demo", type=Path)
    options = parser.parse_args()
    build_site(options.content, options.out)
    if options.demo:
        build_demo(options.demo)
