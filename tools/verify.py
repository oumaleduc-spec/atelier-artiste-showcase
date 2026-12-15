"""Exercise the production pipeline without modifying editor data."""
from datetime import date, timedelta
from pathlib import Path
import json
import os
import shutil
import tempfile
from unittest.mock import patch

from build import ROOT, build_site
from schema import config

def fixture(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")

def read(path):
    return path.read_text(encoding="utf-8")

def verify():
    with tempfile.TemporaryDirectory() as directory:
        tmp = Path(directory)
        content = tmp / "content"
        shutil.copytree(ROOT / "content", content)
        out = tmp / "build"
        shutil.copy(ROOT/"site/assets/matiere.jpg", content/"images/exemple.jpg")
        (content/"textes/bio.txt").write_text("Biographie importée.\n\nUn second paragraphe.", encoding="utf-8")
        fixture(content/"settings.json", {"name":"Vérification", "cover":{"image":"/media/exemple.jpg"}})
        fixture(content/"bio.json", {"body":{"fr_file":"/textes/bio.txt","es":"Biografía validada."}})
        fixture(content/"practice.json", {"body":{"en":"Artistic practice."}})
        fixture(content/"contact.json", {"email":"exemple@example.org", "links":[{"label":"Site","url":"https://example.org"}]})
        for category,name in [("painting","Peinture test"),("sculpture","Sculpture test")]:
            fixture(content/f"oeuvres/oeuvre-{category}.json", {
                "title":{"fr":name}, "category":category, "photos":[{"image":"/media/exemple.jpg"},{"image":"/media/exemple.jpg"}],
                "featured":True, "description":{"fr":"Description française. <script>alert(1)</script>"}})
        fixture(content/"oeuvres/masquee.json", {"archived":True})
        for label,days in [("Plus tard",30),("Bientôt",5),("Hier",-1),("Autrefois",-50)]:
            start = (date.today()+timedelta(days=days)).isoformat()
            fixture(content/f"evenements/{days}.json", {"title":{"fr":label},"start":start})
        with patch.dict(os.environ, {"CMS_REPO":"test/atelier", "CMS_AUTH_URL":"https://auth.example.org", "SITE_URL":"https://example.org", "SITE_INDEX":"1", "CF_PAGES_BRANCH":"main"}):
            build_site(content,out)
        assert len(list(out.glob("*/**/index.html"))) == 31  # 3 × (8 pages + 2 works) + admin.
        home = read(out/"fr/index.html")
        assert "Peinture test" in home and "Sculpture test" in home
        assert 'hreflang="es"' in home
        assert (out/"sitemap.xml").exists()
        biography = read(out/"en/biographie/index.html")
        assert 'lang="fr"' in biography and "Biographie importée." in biography
        assert "Biografía validada." in read(out/"es/biographie/index.html")
        assert "Artistic practice." in read(out/"en/demarche/index.html")
        assert "mailto:exemple@example.org" in read(out/"fr/contact/index.html")
        for folder,label in [("peinture","Peinture test"),("sculpture","Sculpture test")]:
            assert label in read(out/f"fr/oeuvres/{folder}/index.html")
        work = read(out/"fr/oeuvres/oeuvre-painting/index.html")
        assert work.count("data-photo=") == 2 and work.count("data-slide=") == 2
        assert "&lt;script&gt;alert(1)&lt;/script&gt;" in work
        assert len(list((out/"media").iterdir())) == 2
        events = read(out/"fr/evenements/index.html").split('<script type="application/json"')[0]
        assert events.index("À venir") < events.index("Bientôt") < events.index("Plus tard") < events.index("Archives") < events.index("Hier") < events.index("Autrefois")
        assert "sveltia-cms.js" in read(out/"admin/index.html")
        saved_config = json.loads(read(out/"admin/config.yml"))
        assert saved_config["backend"]["repo"] == "test/atelier"
        assert saved_config["publish_mode"]["type"] == "preview"
        assert config()["collections"][1]["fields"][2]["min"] == 1
        with patch.dict(os.environ, {"SITE_URL":"https://example.org", "SITE_INDEX":"1", "CF_PAGES_BRANCH":"cms/essai"}):
            preview = tmp/"preview"
            build_site(content,preview)
            assert "noindex" in read(preview/"fr/index.html")
            assert not (preview/"sitemap.xml").exists()
        assert not (out/"fr/oeuvres/masquee/index.html").exists()
    print("Galeries, mise en avant, images, traductions, texte importé, évènements, administration et référencement vérifiés.")

if __name__ == "__main__":
    verify()
