"""Source of the fields shared by Sveltia and the local test editor."""
LANGUAGES = {"fr": "Français", "en": "Anglais", "es": "Espagnol"}

def field(name, label, widget="string", **options):
    return {"name": name, "label": label, "widget": widget, "required": False, **options}

def translations(name, label, multiline=False, required=False, hint=None):
    fields = []
    for code, language in LANGUAGES.items():
        fields.append(field(code, language, "text" if multiline else "string", required=required and code == "fr"))
        if multiline:
            fields.append(field(code + "_file", "Importer un fichier .txt en " + language.lower(), "file", accept=".txt", hint="Facultatif. Le texte saisi plus haut est prioritaire.", media_folder="/content/textes", public_folder="/textes"))
    return field(name, label, "object", required=required, fields=fields,
                 **({"hint": hint} if hint else {}))

def photo(name="photo", label="Photographie", required=False):
    return field(name, label, "object", required=required, fields=[
        field("image", "Choisir une photo sur l’ordinateur", "image", required=required, accept=".jpg,.jpeg,.png,.webp",
              hint="Formats JPEG, PNG ou WebP. Gardez votre original sur votre ordinateur."),
        translations("alt", "Texte alternatif", hint="Facultatif. Décrivez brièvement l’image pour les personnes qui ne la voient pas.")
    ])

def photos(required=False):
    return field("photos", "Photographies", "list", required=required, min=1 if required else 0, max=12,
                 hint="La première photographie est utilisée dans la galerie.", fields=photo(required=True)["fields"], label_singular="Photographie")

def titles():
    return translations("title", "Titre", required=True, hint="Saisissez le titre français. Les traductions sont facultatives.")

SINGLE_PREVIEWS = {"settings": "fr/", "bio": "fr/biographie/", "practice": "fr/demarche/", "contact": "fr/contact/"}
PAGES = {
    "settings": ("Accueil", [
        field("name", "Nom de l’artiste"),
        photo("cover", "Image principale"),
        translations("intro", "Présentation courte", True)]),
    "bio": ("Biographie", [translations("body", "Biographie", True), photos()]),
    "practice": ("Démarche artistique", [translations("body", "Démarche artistique", True), photos()]),
    "contact": ("Contact", [
        field("email", "Adresse e-mail", pattern=[r"^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$", "Saisissez une adresse e-mail valide."]),
        field("links", "Réseaux sociaux", "list", fields=[
            field("label", "Nom du réseau", required=True),
            field("url", "Adresse du lien", required=True, pattern=[r"^https?://\S+$", "Le lien doit commencer par https://."])
        ], label_singular="Lien"),
        translations("body", "Informations complémentaires", True)])
}
WORK_FIELDS = [titles(),
    field("category", "Catégorie", "select", required=True,
          options=[{"label": "Peinture", "value": "painting"}, {"label": "Sculpture", "value": "sculpture"}]),
    photos(True), field("year", "Année", "number", value_type="int", min=0, max=9999),
    translations("material", "Technique ou matériaux"), field("dimensions", "Dimensions", hint="Par exemple, 60 × 45 cm."),
    translations("description", "Description", True), field("order", "Ordre d’affichage", "number", value_type="int", default=0,
                hint="Les valeurs les plus petites s’affichent en premier."),
    field("featured", "Mettre cette œuvre en avant sur l’accueil", "boolean", default=False),
    field("archived", "Masquer cette œuvre", "boolean", default=False)]
EVENT_FIELDS = [titles(),
    field("start", "Date de début", "datetime", required=True, date_format="YYYY-MM-DD", time_format=False, format="YYYY-MM-DD"),
    field("end", "Date de fin", "datetime", date_format="YYYY-MM-DD", time_format=False, format="YYYY-MM-DD", hint="Laissez vide pour un évènement d’une journée."),
    field("venue", "Lieu"), field("city", "Ville"), field("country", "Pays"),
    translations("description", "Description", True), photo("photo", "Photographie ou affiche"),
    field("url", "Lien externe", pattern=[r"^https?://\S+$", "Le lien doit commencer par https://."]),
    field("archived", "Masquer cet évènement", "boolean", default=False)]

def config(repo="", auth="", branch="main", origin=""):
    backend = {"name": "github", "repo": repo or "atelier-demo/contenu", "branch": branch, "auth_methods": ["oauth"], "preview_context": "Cloudflare Pages"}
    if auth:
        backend["base_url"] = auth
    data = {
        "backend": backend, "publish_mode": {"type": "preview", "allow_incomplete_drafts": True},
        "slug": {"encoding": "ascii", "clean_accents": True},
        "media_folder": "content/images", "public_folder": "/media",
        "media_libraries": {"default": {"config": {"max_file_size": 25000000, "slugify_filename": True}}},
        "collections": [
            {"name": "pages", "label": "Pages du site", "files": [
              {"name": key, "label": label, "file": f"content/{key}.json", "format": "json", "fields": fields, "preview_path": SINGLE_PREVIEWS[key]}
              for key, (label, fields) in PAGES.items()]},
            {"name": "oeuvres", "label": "Œuvres", "label_singular": "Œuvre", "folder": "content/oeuvres",
             "create": True, "format": "json", "extension": "json", "identifier_field": "title.fr",
             "slug": "oeuvre-{{slug}}", "summary": "{{title.fr}}", "preview_path": "fr/oeuvres/{{slug}}/", "fields": WORK_FIELDS},
            {"name": "evenements", "label": "Évènements", "label_singular": "Évènement", "folder": "content/evenements",
             "create": True, "format": "json", "extension": "json", "identifier_field": "title.fr",
             "slug": "{{slug}}", "summary": "{{title.fr}}", "preview_path": "fr/evenements/", "fields": EVENT_FIELDS}
        ],
    }
    if origin:
        data["site_url"] = origin
    return data

def demo_schema():
    return {"settings": PAGES["settings"], "bio": PAGES["bio"], "practice": PAGES["practice"],
            "contact": PAGES["contact"], "works": ["Œuvres", WORK_FIELDS], "events": ["Évènements", EVENT_FIELDS]}
