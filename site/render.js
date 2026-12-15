const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const clean = value => typeof value === "string" ? value.trim() : "";
const safeLink = value => /^https?:\/\/[^\s]+$/i.test(clean(value)) ? clean(value) : "";
const asset = value => /^\/(media|assets)\/[a-z0-9_./%~-]+$/i.test(clean(value)) || /^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(clean(value)) ? clean(value) : "";
const localized = (value, locale) => clean(value?.[locale]) || clean(value?.fr);
const ordered = items => [...items].sort((a,b) => Number(a.order || 0)-Number(b.order || 0) || a.id.localeCompare(b.id));
const day = (locale, date) => date ? new Intl.DateTimeFormat(locale,{dateStyle:"long",timeZone:"UTC"}).format(new Date(date+"T00:00:00Z")) : "";
const paragraphs = text => esc(text).split(/\n\s*\n/).filter(Boolean).map(p=>"<p>"+p.replaceAll("\n","<br>")+"</p>").join("");
const localBlock = (value, locale, t) => {
  const requested = clean(value?.[locale]);
  if (requested) return paragraphs(requested);
  return clean(value?.fr) ? `<p class="notice">${t.missing}</p><div lang="fr">${paragraphs(value.fr)}</div>` : "";
};
const localTitle = (value, locale) => {
  const lang = clean(value?.[locale]) ? locale : "fr";
  return `<span lang="${lang}">${esc(localized(value,locale))}</span>`;
};
const imagesOf = item => (item.photos || []).filter(p=>asset(p.image));
const todayParis = () => new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris", year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).filter(p=>["year","month","day"].includes(p.type)).reduce((d,p)=>(d[p.type]=p.value,d),{});

function renderSite(data, state) {
  const {locale,page,id,demo,preview} = state;
  const t = copy[locale];
  const name = clean(data.settings.name) || "Atelier";
  const href = (key, item="") => {
    const keyPath = paths[key] + (key==="detail" ? encodeURIComponent(item)+"/" : "");
    return demo ? (preview?"#apercu/":"#")+[locale,key,item].filter(Boolean).join("/") : "/"+locale+"/"+keyPath;
  };
  const nav = ["home","works","bio","practice","events","contact"];
  const selected = ["painting","sculpture","detail"].includes(page) ? "works" : page;
  const current = key => key===selected ? ' aria-current="page"' : "";
  const languages = Object.keys(copy).map(lang=>`<a href="${hrefFor(lang)}" title="${localeNames[lang]}" hreflang="${lang}" lang="${lang}"${lang===locale?' aria-current="true"':''}>${lang.toUpperCase()}</a>`).join("");
  function hrefFor(lang) {
    return demo ? href(page,id).replace(/^(#(?:apercu\/)?)../,"$1"+lang) : "/"+lang+"/"+paths[page]+(page==="detail" ? encodeURIComponent(id)+"/" : "");
  }
  const navLinks = nav.map(key=>`<a href="${href(key)}"${current(key)}>${t[key]}</a>`).join("");
  const artworks = ordered(data.works.filter(item=>!item.archived));
  const events = data.events.filter(item=>!item.archived && item.start);
  const art = artworks.find(item=>item.id===id);
  const adminLink = demo ? "#admin" : "/admin/";
  const image = (photo, alt="", eager=false) => {
    const source = asset(photo?.image);
    if (!source) return "";
    const srcset = asset(photo.small) ? ` srcset="${esc(photo.small)} ${Number(photo.smallWidth)||640}w, ${esc(source)} ${Number(photo.width)||1600}w" sizes="(max-width: 720px) 90vw, 55vw"` : "";
    const size = photo.width && photo.height ? ` width="${Number(photo.width)}" height="${Number(photo.height)}"` : "";
    return `<img src="${esc(source)}" alt="${esc(localized(photo.alt,locale) || alt)}"${srcset}${size}${eager?' fetchpriority="high"':' loading="lazy"'} decoding="async">`;
  };
  const media = (photo, alt="", eager=false) => photo?.image ? image(photo,alt,eager) : "";
  const artStyle = kind => `<div class="art-surface ${kind}" aria-hidden="true"></div>`;
  const featuredCard = kind => {
    const candidates = artworks.filter(w=>w.category===kind);
    const entry = candidates.find(w=>w.featured && imagesOf(w).length) || candidates.find(w=>imagesOf(w).length);
    return `<a class="collection-card ${kind}" href="${href(kind)}"><div class="collection-image">${entry ? media(imagesOf(entry)[0],localized(entry.title,locale)) : artStyle(kind)}</div><span>${t[kind]}<span aria-hidden="true" class="link-mark"></span></span></a>`;
  };
  const collections = () => `<div class="collections">${featuredCard("painting")}${featuredCard("sculpture")}</div>`;
  const workCards = list => list.map(w=>`<article><a class="art-card" href="${href("detail",w.id)}"><div class="artwork-image">${media(imagesOf(w)[0],localized(w.title,locale))||artStyle(w.category)}</div><h2>${localTitle(w.title,locale)}</h2>${w.year?`<p class="quiet">${esc(w.year)}</p>`:""}</a></article>`).join("");
  const galleryNav = () => `<nav class="tabs" aria-label="${t.galleryIntro}">${["works","painting","sculpture"].map(k=>`<a href="${href(k)}"${k===page?' aria-current="page"':''}>${k==="works"?t.viewAll:t[k]}</a>`).join("")}</nav>`;
  const heading = (title, overline="") => `<div class="page-heading">${overline?`<p class="eyebrow">${overline}</p>`:""}<h1>${title}</h1></div>`;
  const empty = label => `<p class="empty">${label}</p>`;
  const photoButtons = (photos,title) => photos.map((photo,i)=>`<button class="image-button" type="button" data-photo="${i}" aria-label="${t.openImage} ${i+1}">${image({...photo,small:i===0?photo.small:""},title,i===0)}</button>`).join("");
  const lightbox = (photos,title) => !photos.length ? "" : `<dialog class="lightbox" aria-label="${t.image}"><div class="light-controls"><button data-close type="button">${t.close}</button></div><div class="light-image">${photos.map((p,i)=>`<img data-slide="${i}" src="${esc(asset(p.image))}" loading="lazy" alt="${esc(localized(p.alt,locale)||title)}" hidden>`).join("")}</div><div class="light-controls light-navigation"${photos.length===1?" hidden":""}><button data-prev type="button">${t.prev}</button><span data-counter aria-live="polite"></span><button data-next type="button">${t.next}</button></div></dialog>`;
  function main() {
    if (page==="home") {
      const cover = data.settings.cover;
      const featured = workCards(artworks.filter(w=>w.featured));
      return `<section class="hero wrap"><div class="hero-text"><p class="eyebrow">${t.role}</p><h1>${data.settings.name ? esc(name) : `Atelier<span class="hero-dot">.</span>`}</h1><div class="hero-intro">${localBlock(data.settings.intro,locale,t)}</div><a class="primary" href="${href("works")}">${t.viewWorks}</a></div><div class="hero-visual"><div class="hero-image">${cover?.image?media(cover,"",true):artStyle("cover")}</div><div class="hero-caption"><span class="caption-line"></span>${t.subtitle}</div></div></section><section class="collection-section wrap"><div class="section-heading"><h2>${t.workHeading}</h2><a class="text-link" href="${href("works")}">${t.viewAll}</a></div>${featured?`<div class="work-grid">${featured}</div>`:collections()}</section>`;
    }
    if (page==="works") return `<section class="wrap page">${heading(t.workHeading)}${galleryNav()}${collections()}</section>`;
    if (page==="painting" || page==="sculpture") {
      const cards = workCards(artworks.filter(w=>w.category===page));
      return `<section class="wrap page">${heading(t[page],t.workHeading)}${galleryNav()}${cards?`<div class="work-grid">${cards}</div>`:empty(t.emptyWorks)}</section>`;
    }
    if (page==="detail") {
      if (!art) return `<section class="wrap page">${heading(t.notFound)}<a class="text-link" href="${href("works")}">${t.backGallery}</a></section>`;
      const photos = imagesOf(art);
      const details = [art.year,localized(art.material,locale),art.dimensions].filter(Boolean).map(esc).join(" · ");
      return `<section class="wrap page detail"><a class="text-link" href="${href(art.category)}">${t.backGallery}</a><div class="detail-grid"><div class="detail-photos">${photoButtons(photos,localized(art.title,locale))}${lightbox(photos,localized(art.title,locale))}</div><div>${heading(localTitle(art.title,locale),t[art.category])}${details?`<p class="quiet">${details}</p>`:""}<div class="prose">${localBlock(art.description,locale,t)}</div></div></div></section>`;
    }
    if (page==="bio" || page==="practice") {
      const pageContent = data[page];
      const photos = imagesOf(pageContent);
      return `<section class="wrap page">${heading(page==="practice"?t.about:t.bio)}<div class="editorial${photos.length?" has-photos":""}"><div class="prose">${localBlock(pageContent.body,locale,t)||empty(t.emptyText)}</div>${photos.length?`<div class="detail-photos">${photoButtons(photos,t[page])}${lightbox(photos,t[page])}</div>`:""}</div></section>`;
    }
    if (page==="events") {
      const paris = todayParis();
      const today = paris.year+"-"+paris.month+"-"+paris.day;
      const upcoming = events.filter(e=>(e.end||e.start)>=today).sort((a,b)=>a.start.localeCompare(b.start));
      const past = events.filter(e=>(e.end||e.start)<today).sort((a,b)=>(b.end||b.start).localeCompare(a.end||a.start));
      const list = (entries, label) => entries.map(e=>{
        const dates = day(locale,e.start)+(e.end && e.end!==e.start?" – "+day(locale,e.end):"");
        return `<article class="event"><div><p class="eyebrow">${esc(dates)}</p><h3>${localTitle(e.title,locale)}</h3><p class="quiet">${[e.venue,e.city,e.country].filter(Boolean).map(esc).join(" · ")}</p><div class="prose">${localBlock(e.description,locale,t)}</div>${safeLink(e.url)?`<a class="text-link" href="${esc(safeLink(e.url))}">${t.eventLink}</a>`:""}</div>${media(e.photo,localized(e.title,locale))}</article>`;
      }).join("") || empty(label);
      return `<section class="wrap page">${heading(t.events)}<div class="event-list"><section><h2>${t.upcoming}</h2>${list(upcoming,t.emptyUpcoming)}</section><section><h2>${t.past}</h2>${list(past,t.emptyPast)}</section></div></section>`;
    }
    const email = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(clean(data.contact.email)) ? clean(data.contact.email) : "";
    const social = (data.contact.links||[]).filter(link=>safeLink(link.url)&&clean(link.label));
    const contactText = localBlock(data.contact.body,locale,t);
    return `<section class="wrap page">${heading(t.contact)}<div class="editorial contact-content"><div class="prose">${contactText}${email?`<p><a class="contact-email" href="mailto:${esc(encodeURIComponent(email).replace("%40","@"))}">${esc(email)}</a></p>`:""}${social.length?`<ul class="social">${social.map(l=>`<li><a class="text-link" href="${esc(safeLink(l.url))}">${esc(l.label)}</a></li>`).join("")}</ul>`:""}${!email&&!social.length&&!contactText?empty(t.emptyContact):""}</div></div></section>`;
  }
  return `<a class="skip" href="#site-main" data-skip>${t.skip}</a><header class="masthead"><div class="wrap head-inner"><a class="wordmark" href="${href("home")}"><span class="seal" aria-hidden="true"></span><span>${esc(name)}</span></a><nav class="top-nav" aria-label="${t.nav}">${navLinks}</nav><nav class="languages" aria-label="${t.language}">${languages}</nav><details class="mobile-nav"><summary>${t.menu}</summary><nav aria-label="${t.nav}">${navLinks}</nav></details></div></header>${demo?`<div class="demo-ribbon"><div class="wrap"><span>${preview?t.preview:t.demo}</span><a href="${adminLink}">${preview?t.backAdmin:t.tryAdmin}</a></div></div>`:""}<main tabindex="-1" id="site-main">${main()}</main><footer class="footer"><div class="wrap"><a class="wordmark" href="${href("home")}"><span class="seal" aria-hidden="true"></span>${esc(name)}</a><span>${t.copyright}</span><a href="${adminLink}">${demo?t.tryAdmin:t.admin}</a></div></footer>`;
}
