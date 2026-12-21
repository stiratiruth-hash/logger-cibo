// Logger cibo -- base: costanti, memoria, foto, coda di invio, lettura dei risultati.
// Script classico: const/function in alto sono visibili anche in app.js (ordine in index.html).
// Ripreso e ridotto da gemeinsam.js di Leone.
"use strict";
const VERSION = 6;
const OWNER = "stiratiruth-hash", REPO = "logger-cibo-dati";
const QK = "lc.coda.v1", TK = "lc.token.v1", SK = "lc.impostazioni.v1", CK = "lc.cache.v1", UK = "lc.usati.v1";
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];

// Protezione doppio tocco: un secondo tocco sullo stesso bottone entro 800 ms viene ignorato
// (da Leone: altrimenti un doppio tocco crea due voci).
document.addEventListener("click", ev => {
  const b = ev.target.closest("button.go"); if (!b) return;
  if (b.classList.contains("sendet")){ ev.stopImmediatePropagation(); ev.preventDefault(); return; }
  b.classList.add("sendet"); setTimeout(() => b.classList.remove("sendet"), 800);
}, true);

// ---------- Memoria ----------
const ls = {
  get(k, d){ try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch(e){ return d; } },
  set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch(e){ return false; } },
  raw(k){ try { return localStorage.getItem(k) || ""; } catch(e){ return ""; } },
  setRaw(k, v){ try { localStorage.setItem(k, v); } catch(e){} },
  del(k){ try { localStorage.removeItem(k); } catch(e){} }
};

// Le foto non vanno nel localStorage (~5 MB): stanno in IndexedDB fino all'invio.
const idb = (() => {
  const mem = new Map(); let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    try {
      const r = indexedDB.open("logger-cibo", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("blobs");
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    } catch(e){ rej(e); }
  }));
  const tx = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction("blobs", mode), req = fn(t.objectStore("blobs"));
      t.oncomplete = () => res(req ? req.result : undefined);
      t.onerror = () => rej(t.error);
    });
  };
  return {
    async put(k, v){ mem.set(k, v); try { await tx("readwrite", s => s.put(v, k)); } catch(e){} },
    async get(k){ if (mem.has(k)) return mem.get(k);
                  try { return await tx("readonly", s => s.get(k)); } catch(e){ return undefined; } },
    async del(k){ mem.delete(k); try { await tx("readwrite", s => s.delete(k)); } catch(e){} }
  };
})();

let queue = ls.get(QK, []);
const saveQ = () => ls.set(QK, queue);

// ---------- Aiuti ----------
const pad = n => String(n).padStart(2, "0");
function isoAus(d){
  const o = -d.getTimezoneOffset(), s = o >= 0 ? "+" : "-", a = Math.abs(o);
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T` +
         `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
         `${s}${pad(Math.floor(a/60))}:${pad(a%60)}`;
}
const nowIso = () => isoAus(new Date());
const giornoDi = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const oggi = () => giornoDi(new Date());
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const b64 = str => {
  const bytes = new TextEncoder().encode(str); let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), c => c.charCodeAt(0)));
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const num = v => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isFinite(n) ? n : 0; };
const tondo = v => Math.round(num(v)).toLocaleString("it-IT");
const uno = v => (Math.round(num(v) * 10) / 10).toLocaleString("it-IT");
function toast(msg, ms = 2200){
  const t = $("#toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("on"), ms);
}
// Domanda come foglio (confirm() su iPhone è brutto)
function chiedi(testo, si = "sì", { pericolo = false } = {}){
  return new Promise(res => {
    const b = document.createElement("div"); b.className = "kc-sheet";
    b.innerHTML = `<div class="card"><h3>${esc(testo)}</h3>
      <button class="go${pericolo ? " bad" : ""}" data-ok type="button">${esc(si)}</button>
      <button class="go sek" data-zu type="button">annulla</button></div>`;
    document.body.appendChild(b);
    b.addEventListener("click", ev => {
      if (ev.target === b || ev.target.closest("[data-zu]")){ b.remove(); res(false); }
      else if (ev.target.closest("[data-ok]")){ b.remove(); res(true); }
    });
  });
}

// ---------- Foto ----------
function bildLaden(file){
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const zeichne = (max, q) => {
        const sc = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        return c.toDataURL("image/jpeg", q);
      };
      // 1800 px: le tabelle nutrizionali devono restare leggibili
      const voll = zeichne(1800, 0.86), thumb = zeichne(200, 0.7);
      URL.revokeObjectURL(url);
      res({ b64: voll.split(",")[1], mime: "image/jpeg", thumb });
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("foto non leggibile")); };
    img.src = url;
  });
}
function fotoSammler(host){
  host.innerHTML = `<div class="grid g2">
      <button class="k" type="button" data-a="cam">📷 Scatta</button>
      <button class="k" type="button" data-a="gal">🖼 Dalla galleria</button></div>
    <input type="file" accept="image/*" capture="environment" hidden data-i="cam">
    <input type="file" accept="image/*" multiple hidden data-i="gal">
    <div class="thumbs"></div>`;
  let fotos = [];
  const th = host.querySelector(".thumbs");
  const zeig = () => {
    th.innerHTML = fotos.map((f, i) =>
      `<div class="thumb"><img src="${f.thumb}" alt=""><button type="button" data-i="${i}" aria-label="Togli foto">×</button></div>`).join("");
    th.querySelectorAll("button").forEach(b => b.onclick = () => { fotos.splice(+b.dataset.i, 1); zeig(); });
  };
  host.querySelectorAll("button[data-a]").forEach(b =>
    b.onclick = () => host.querySelector(`input[data-i=${b.dataset.a}]`).click());
  host.querySelectorAll("input[type=file]").forEach(inp => inp.onchange = async () => {
    for (const f of inp.files){ try { fotos.push(await bildLaden(f)); } catch(e){ toast("Foto non leggibile"); } }
    inp.value = ""; zeig();
  });
  return { get: () => fotos, reset(){ fotos = []; zeig(); } };
}

// ---------- Coda di invio ----------
// Una voce = un file JSON nell'archivio privato. Le foto sono caricate a parte, PRIMA della voce.
async function eintragen(payload, { fotos = [], ts = null, quiet = false } = {}){
  const id = payload.id || newId(), adesso = nowIso();
  ts = ts || adesso;
  const day = ts.slice(0, 10), neu = [], pfade = [];
  for (const [n, f] of fotos.entries()){
    const mid = id + "-f" + n, path = `fotos/${day}/${id}-${n}.jpg`;
    await idb.put(mid, { b64: f.b64 });
    neu.push({ id: mid, ts, logged: adesso, kind: "bin", parent: id, path, sent: false, error: null });
    pfade.push(path);
  }
  const p = { ...payload, id, ts };
  if (pfade.length){ p.fotos = pfade; p.anteprima = fotos[0].thumb; }
  const datei = { ...p }; delete datei.anteprima;
  neu.push({ id, ts, logged: adesso, kind: "json", path: `eintraege/${day}/${ts.slice(11,19).replace(/:/g,"")}-${id}.json`,
             payload: p, datei, sent: false, error: null });
  queue.push(...neu);
  if (!saveQ()) toast("Memoria piena – apri la connessione e aspetta l'invio");
  if (typeof dopoVoce === "function") dopoVoce(p);
  flush();
  if (!quiet) toast("Salvato");
  return p;
}

async function inhalt(e){
  if (e.kind === "bin"){
    const b = await idb.get(e.id);
    if (!b) throw { retryable: false, reason: "foto non più sul telefono" };
    return b.b64;
  }
  return b64(JSON.stringify(e.datei || e.payload, null, 2));
}
const gh = (path, opt = {}) => fetch(`https://api.github.com/repos/${OWNER}/${REPO}/contents/${path}`, {
  ...opt, cache: "no-store",
  headers: { "Authorization": "Bearer " + ls.raw(TK), "Accept": "application/vnd.github+json",
             "Content-Type": "application/json", ...(opt.headers || {}) } });

async function pushOne(e){
  if (!ls.raw(TK)) throw { retryable: false, reason: "manca la chiave" };
  // Limite di tempo: iOS congela la pagina quando si blocca il telefono
  const ab = new AbortController(), uhr = setTimeout(() => ab.abort(), 120000);
  let r;
  try {
    r = await gh(e.path, { method: "PUT", signal: ab.signal,
      body: JSON.stringify({ message: `${e.payload?.type || "foto"} ${e.ts}`, content: await inhalt(e) }) });
  } catch(err){
    if (err.reason) throw err;
    throw { retryable: true, reason: err.name === "AbortError" ? "troppo lento" : "niente rete (lascia l'app aperta)" };
  } finally { clearTimeout(uhr); }
  if (r.status === 201 || r.status === 200) return true;
  let detail = "";
  try { const j = await r.json(); detail = j.message ? ` – ${j.message}` : ""; } catch(_){}
  if (r.status === 422 && /sha|exists/i.test(detail)) return true;   // già presente
  const hinweis = r.status === 404 ? " (archivio non trovato: chiave sbagliata?)"
                : r.status === 403 ? " (la chiave non può scrivere)"
                : r.status === 401 ? " (chiave non valida o scaduta)" : "";
  throw { retryable: r.status >= 500 || r.status === 429, reason: `errore ${r.status}${hinweis}` };
}

let flushing = false;
async function flush(){
  if (flushing || !navigator.onLine || !ls.raw(TK)){ renderSync(); return; }
  flushing = true;
  const versucht = new Set();
  try {
    let offen, stopp = false;
    while (!stopp && (offen = queue.filter(x => !x.sent && !versucht.has(x.id))).length){
      for (const e of offen){
        versucht.add(e.id);
        // la voce parte solo quando tutte le sue foto sono su
        if (e.kind === "json" && queue.some(m => m.parent === e.id && !m.sent)) continue;
        try { await pushOne(e); e.sent = true; e.error = null; }
        catch(err){ e.error = err.reason || err.message || "errore"; if (err.reason === "manca la chiave"){ stopp = true; break; } }
        saveQ(); renderSync();
      }
    }
  } finally { flushing = false; renderSync(); }
}
// Pulizia: voci inviate via dopo 4 giorni, foto dopo 2
async function aufraeumen(){
  const vecchio = e => Date.now() - new Date(e.logged || e.ts).getTime() > (e.kind === "bin" ? 2 : 4) * 864e5;
  for (const e of queue.filter(e => e.sent && e.kind === "bin" && vecchio(e))) await idb.del(e.id);
  queue = queue.filter(e => !(e.sent && vecchio(e)));
  saveQ();
}

// ---------- Leggere i risultati (feedback/ dell'archivio privato) ----------
async function leggi(path){
  if (!ls.raw(TK) || !navigator.onLine) return null;
  try {
    const r = await gh(`${path}?t=${Date.now()}`, { headers: { "Accept": "application/vnd.github.raw+json" } });
    if (!r.ok) return null;
    return await r.json();
  } catch(e){ return null; }
}
// Scrive un file con sha (impostazioni, pulsante "aggiorna")
async function scriviFile(path, obj, msg){
  const alt = await gh(`${path}?t=${Date.now()}`);
  const sha = alt.ok ? (await alt.json()).sha : undefined;
  const r = await gh(path, { method: "PUT", body: JSON.stringify({ message: msg, content: b64(JSON.stringify(obj, null, 1)), sha }) });
  if (!r.ok) throw new Error("errore " + r.status);
  return true;
}
async function abgleichAnstossen(){
  if (!ls.raw(TK) || !navigator.onLine){ toast("Niente rete – riprova dopo"); return false; }
  try { await scriviFile("trigger/pulsante.json", { ts: nowIso() }, "pulsante: aggiorna"); return true; }
  catch(e){ toast("Non sono riuscita ad avviare il calcolo: " + e.message); return false; }
}
