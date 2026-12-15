const app = document.querySelector("#app");
const storageKey = "atelier-demonstration-v1";
const initial = { settings:{}, bio:{}, practice:{}, contact:{}, works:[], events:[] };
const clone = value => JSON.parse(JSON.stringify(value));
const fresh = () => ({published:clone(initial),drafts:{}});
let session;
let savedStatus = "";
try { session = JSON.parse(localStorage.getItem(storageKey)) || fresh(); }
catch { session = fresh(); }

let editor = {key:"works", id:""};
let working = null;
let previewData = null;

function persist(next) {
  try { localStorage.setItem(storageKey,JSON.stringify(next)); }
  catch { throw new Error("Le navigateur ne peut pas enregistrer ces données. Libérez de la place ou essayez avec moins de photos."); }
  session = next;
}
function lookup(data,key,id) {
  return Array.isArray(data[key]) ? data[key].find(item=>item.id===id) : data[key];
}
function saveValue(data,key,id,value) {
  if (Array.isArray(data[key])) {
    const i = data[key].findIndex(item=>item.id===id);
    if (i<0) data[key].push({...value,id});
    else data[key][i] = {...value,id};
  } else data[key] = value;
}
function showRoute() {
  const route = location.hash.slice(1).split("/");
  if (route[0]==="admin") {
    document.documentElement.lang="fr";
    document.body.dataset.page="admin";
    document.title="Administration de l’atelier";
    showAdmin();
  } else {
    delete document.body.dataset.page;
    const isPreview = route[0]==="apercu" && previewData;
    const [language,key,id=""] = isPreview ? route.slice(1) : route;
    const locale = Object.hasOwn(copy,language) ? language : "fr";
    const page = Object.hasOwn(paths,key) ? key : "home";
    document.documentElement.lang=locale;
    document.title="Atelier · "+(copy[locale][page]||copy[locale].works);
    app.innerHTML = renderSite(isPreview||session.published,{locale,page,id,demo:true,preview:Boolean(isPreview)});
    bindSite(app);
  }
  window.scrollTo(0,0);
}

function setEditor(key,id="",seed={}) {
  editor = {key,id};
  working = clone(session.drafts[draftKey()] || lookup(session.published,key,id) || seed);
  savedStatus="";
  showAdmin();
}
const draftKey = () => editor.key+"/"+editor.id;
function valueAt(root,path) {
  return path.reduce((value,key)=>value?.[key],root);
}
function setAt(root,path,value) {
  const end = path.at(-1);
  const parent = path.slice(0,-1).reduce((item,key,i)=>(item[key] ??= /^\d+$/.test(path[i+1]) ? [] : {}),root);
  parent[end]=value;
}
function report(message,error=false) {
  savedStatus=message;
  const output = document.querySelector("#edit-status");
  output.textContent=message;
  output.classList.toggle("error",error);
}
const sections = ["works","settings","bio","practice","events","contact"];
const keyOf = (node,key) => node.dataset[key].split(".");
const fieldNodes = (fields,values,prefix=[]) => fields.map(field=>{
  const path = [...prefix,field.name];
  const id = "field-"+path.join("-");
  const ref = esc(path.join("."));
  const value = values?.[field.name] ?? field.default;
  const label = esc(field.label);
  const hint = field.hint ? `<small>${esc(field.hint)}</small>` : "";
  const required = field.required ? " required" : "";
  const attrs = ` id="${id}" data-field="${ref}"${required}`;
  if (field.widget==="object") return `<fieldset><legend>${label}</legend>${hint}${fieldNodes(field.fields,value,path)}</fieldset>`;
  if (field.widget==="list") return `<fieldset><legend>${label}</legend>${hint}${(value||[]).map((item,i)=>`<fieldset class="nested"><legend>${esc(field.label_singular)} ${i+1}</legend>${fieldNodes(field.fields,item,[...path,String(i)])}<button type="button" class="minor" data-remove="${ref}" data-index="${i}">Retirer</button></fieldset>`).join("")}${(value||[]).length<(field.max||Infinity)?`<button type="button" class="outline" data-add="${ref}">Ajouter ${field.label_singular==="Photographie"?"une photographie":"un lien"}</button>`:""}</fieldset>`;
  if (field.widget==="image" || field.widget==="file") {
    if (field.widget==="file") return `<div class="field import-text"><label for="${id}">${label}</label><input type="file" id="${id}" data-text="${ref}" accept=".txt,text/plain"></div>`;
    return `<div class="field"><label for="${id}">${label}</label>${hint}<input type="file" id="${id}" data-image="${ref}" accept="image/jpeg,image/png,image/webp"${required&&!asset(value)?" required":""}>${asset(value)?`<img class="file-thumb" src="${esc(value)}" alt="Photo importée"><button class="minor" type="button" data-clear="${ref}">Retirer la photo</button>`:""}</div>`;
  }
  if (field.widget==="boolean") return `<label class="checkbox"><input type="checkbox"${attrs}${value?" checked":""}> ${label}</label>`;
  let input;
  if (field.widget==="text") input = `<textarea${attrs} rows="4">${esc(value)}</textarea>`;
  else if (field.widget==="select") input = `<select${attrs}><option value="">Choisir</option>${field.options.map(option=>`<option value="${option.value}"${value===option.value?" selected":""}>${option.label}</option>`).join("")}</select>`;
  else {
    const type = ({datetime:"date",number:"number"})[field.widget] || (field.name==="email"?"email":field.name==="url"?"url":"text");
    const bounds = ["min","max"].filter(k=>field[k]!==undefined).map(k=>` ${k}="${field[k]}"`).join("");
    input = `<input type="${type}"${attrs}${bounds} value="${esc(value)}">`;
  }
  return `<div class="field"><label for="${id}">${label}${field.required?" *":""}</label>${hint}${input}</div>`;
}).join("");

function activeRecords(key) {
  const items = new Map(session.published[key].map(item=>[item.id,{item,published:true}]));
  Object.entries(session.drafts).filter(([draft])=>draft.startsWith(key+"/")).forEach(([draft,item])=>{
    const id=draft.slice(key.length+1);
    items.set(id,{item:{...item,id},published:items.has(id),draft:true});
  });
  return [...items.values()];
}

function showAdmin() {
  const {key,id} = editor;
  const list = ["works","events"].includes(key);
  const [label,fields] = demoSchema[key];
  const itemKind = key==="works" ? (working?.category==="sculpture"?"Sculpture":"Peinture") : "Évènement";
  const records = list ? activeRecords(key) : [];
  const isOpen = !list || Boolean(id);
  if (isOpen && !working) working = clone(session.drafts[draftKey()] || lookup(session.published,key,id) || {});
  const menu = sections.map(k=>`<button type="button" data-section="${k}"${k===key?' aria-current="page"':''}>${demoSchema[k][0]}</button>`).join("");
  const entries = records.map(({item,published,draft})=>`<button type="button" class="record" data-record="${esc(item.id)}"><strong>${esc(item.title?.fr)||"Sans titre"}</strong><span>${draft?"Brouillon":published?"Publié dans la démo":""}${item.archived?" · Masqué":""}</span></button>`).join("");
  const listContent = `<div class="panel"><div class="edit-actions">${key==="works"?'<button class="primary" data-new="painting">Ajouter une peinture</button><button class="outline" data-new="sculpture">Ajouter une sculpture</button>':'<button class="primary" data-new="event">Ajouter un évènement</button>'}</div><div class="records">${entries||"<p>Aucune fiche pour le moment.</p>"}</div></div>`;
  const form = isOpen ? `<form class="panel" id="edit-form">${list?`<div class="edit-heading"><h2>${itemKind}</h2><button type="button" class="minor" data-section="${key}">Retour à la liste</button></div>`:""}<div class="edit-actions top-actions"><button type="button" class="outline" data-command="save">Enregistrer le brouillon</button><button type="button" class="outline" data-command="preview">Prévisualiser</button><button class="primary" type="submit">Publier dans la démo</button>${(list&&records.some(r=>r.item.id===id))?'<button type="button" class="minor" data-command="delete">Supprimer</button>':""}</div><p id="edit-status" role="status">${esc(savedStatus)}</p>${fieldNodes(fields,working)}<p class="quiet">Les champs signalés par un astérisque sont obligatoires pour publier.</p></form>` : listContent;
  app.innerHTML = `<header class="masthead"><div class="head-inner wrap"><a class="wordmark" href="#fr/home"><span class="seal" aria-hidden="true"></span>Atelier</a><a class="text-link" href="#fr/home">Voir le site</a></div></header><main class="wrap editor"><div class="editor-intro"><p class="eyebrow">Version de démonstration</p><h1>Administration</h1><p>Les ajouts d’essai restent dans ce navigateur. Vous pouvez utiliser une photo de votre ordinateur pour tester le parcours.</p></div><div class="editor-grid"><nav class="editor-menu" aria-label="Sections à modifier">${menu}</nav><div class="editor-main"><h2 class="admin-section">${label}</h2>${form}</div></div></main>`;
  app.querySelectorAll("[data-section]").forEach(button=>button.addEventListener("click",()=>setEditor(button.dataset.section)));
  app.querySelectorAll("[data-record]").forEach(button=>button.addEventListener("click",()=>setEditor(key,button.dataset.record)));
  app.querySelectorAll("[data-new]").forEach(button=>button.addEventListener("click",()=>{
    const kind=button.dataset.new;
    const newId = "essai-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,7);
    setEditor(key,newId,kind==="event"?{}:{category:kind,photos:[{}],order:0});
  }));
  app.querySelectorAll("[data-field]").forEach(input=>input.addEventListener("input",()=>{
    const value = input.type==="checkbox" ? input.checked : input.type==="number" ? (input.value===""?"":Number(input.value)) : input.value;
    setAt(working,keyOf(input,"field"),value);
  }));
  app.querySelectorAll("[data-add]").forEach(button=>button.addEventListener("click",()=>{
    const path = keyOf(button,"add");
    const listValue = valueAt(working,path)||[];
    setAt(working,path,[...listValue,{}]);
    showAdmin();
  }));
  app.querySelectorAll("[data-remove]").forEach(button=>button.addEventListener("click",()=>{
    if (!confirm("Retirer cet élément de la fiche ?")) return;
    valueAt(working,keyOf(button,"remove")).splice(Number(button.dataset.index),1);
    showAdmin();
  }));
  app.querySelectorAll("[data-clear]").forEach(button=>button.addEventListener("click",()=>{
    setAt(working,keyOf(button,"clear"),"");
    showAdmin();
  }));
  const formNode = app.querySelector("#edit-form");
  if (!formNode) return;
  formNode.addEventListener("submit",event=>{event.preventDefault();runCommand("publish");});
  formNode.querySelectorAll("[data-command]").forEach(button=>button.addEventListener("click",()=>runCommand(button.dataset.command)));
  formNode.querySelectorAll("[data-image]").forEach(input=>input.addEventListener("change",()=>importFile(input,"image")));
  formNode.querySelectorAll("[data-text]").forEach(input=>input.addEventListener("change",()=>importFile(input,"text")));
}
async function importFile(input,kind) {
  const file = input.files[0];
  if (!file) return;
  const current = working;
  const path = keyOf(input,kind);
  try {
    if (kind==="image") {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Choisissez une photo JPEG, PNG ou WebP.");
      if (file.size>25*1024*1024) throw new Error("Cette photo dépasse 25 Mo.");
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      const ratio = Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
      canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
      canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);
      bitmap.close();
      setAt(current,path,canvas.toDataURL("image/webp",.84));
    } else {
      if (!/\.txt$/i.test(file.name) || file.size>1024*1024) throw new Error("Choisissez un fichier .txt de moins de 1 Mo.");
      path[path.length-1]=path.at(-1).replace(/_file$/,"");
      setAt(current,path,await file.text());
    }
    if (current===working) { showAdmin(); report(kind==="image"?"Photo ajoutée à la fiche.":"Texte importé dans le champ."); }
  } catch(error) {
    if (current===working) report(error.message||"Le fichier n’a pas pu être lu.",true);
  }
}
function runCommand(command) {
  const {key,id}=editor;
  const updated = clone(session);
  try {
    if (command==="delete") {
      if (!confirm("Supprimer cette fiche de la démonstration ?")) return;
      updated.published[key]=updated.published[key].filter(item=>item.id!==id);
      delete updated.drafts[draftKey()];
      persist(updated);
      setEditor(key);
      return;
    }
    if (command!=="save") {
      if (!document.querySelector("#edit-form").reportValidity()) return;
      if (key==="works" && !(working.photos||[]).some(photo=>asset(photo.image))) throw new Error("Ajoutez au moins une photographie.");
      if (key==="events" && working.end && working.end<working.start) throw new Error("La date de fin doit être égale ou postérieure à la date de début.");
    }
    if (command==="save") {
      updated.drafts[draftKey()]=clone(working);
      persist(updated);
      report("Brouillon enregistré. Il est visible seulement dans l’administration.");
    }
    if (command==="preview") {
      previewData = clone(session.published);
      saveValue(previewData,key,id,clone(working));
      let route=({settings:"home",works:"detail/"+id,events:"events"})[key]||key;
      if (working.archived && key==="works") route=working.category;
      location.hash="apercu/fr/"+route;
    }
    if (command==="publish") {
      saveValue(updated.published,key,id,clone(working));
      delete updated.drafts[draftKey()];
      persist(updated);
      report("Modification publiée dans la démonstration. Ouvrez « Voir le site » pour la consulter.");
    }
  } catch(error) { report(error.message,true); }
}
window.addEventListener("hashchange",showRoute);
showRoute();
