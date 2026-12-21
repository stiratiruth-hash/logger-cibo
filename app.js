// Logger cibo -- diario del giorno, aggiunta, etichette, voce singola, impostazioni.
"use strict";

// ---------- Impostazioni ----------
// Valori di partenza = quelli dell'app "Diario cibo" (20/12/2026)
const MIEI = { kcal: 1400, prot: 90, ca: 1200, cena: 450 };
const DEF = { ...MIEI, cal: 305, peso: 52, alt: 158, eta: 53, att: "1.375", profilo: "miei" };
let imp = { ...DEF, ...ls.get(SK, {}) };

// ---------- Dati dal server (cache locale per aprire subito anche senza rete) ----------
let cache = ls.get(CK, { prodotti: {}, stato: {}, oura: {}, giorni: {} });
const salvaCache = () => { if (!ls.set(CK, cache)){ cache.giorni = {}; ls.set(CK, cache); } };
let cur = oggi(), segueOggi = true;

// Integratori di Ruth (20/12/2026). kcal/protein solo dove contano (collagene in polvere: 12 g = 10 g collagene + 200 mg magnesio)
const INTEGRATORI = [
// (20/12 sera: per ora solo la capsula della sera; la mattina il magnesio arriva dal collagene)
  { k: "mg_s", nome: "Magnesio", quando: "sera", dose: "200 mg" },
  { k: "collagene", nome: "Collagene + magnesio", dose: "1 misurino (12 g)", kcal: 40, protein: 9 },
  { k: "omega3", nome: "Omega-3", dose: "1 capsula" },
  { k: "d3k2", nome: "Vitamina D + K2", gocce: [3, 4, 5] },
  { k: "q10", nome: "Coenzima Q10", dose: "200 mg" },
  { k: "creatina", nome: "Creatina", dose: "3 g" },
];

// Misure (20/12/2026): peso scritto a mano + 5 circonferenze
const MISURE = [["peso", "Peso", "kg"], ["vita", "Vita", "cm"], ["fianchi", "Fianchi", "cm"],
                ["pancia", "Pancia (all'ombelico)", "cm"], ["coscia", "Coscia", "cm"], ["braccio", "Braccio", "cm"]];

const PASTI = ["colazione", "spuntino", "pranzo", "merenda", "cena"];
const NOME_PASTO = { colazione: "Colazione", spuntino: "Spuntino", pranzo: "Pranzo", merenda: "Merenda", cena: "Cena" };
function pastoDaOra(d = new Date()){
  const m = d.getHours() * 60 + d.getMinutes();
  return m < 660 ? "colazione" : m < 750 ? "spuntino" : m < 990 ? "pranzo" : m < 1170 ? "merenda" : "cena";
}
const etichettaGiorno = g => {
  if (g === oggi()) return "Oggi";
  const d = new Date(g + "T12:00:00"), ieri = new Date(); ieri.setDate(ieri.getDate() - 1);
  if (g === giornoDi(ieri)) return "Ieri";
  return d.toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" });
};
const spostaGiorno = (g, n) => { const d = new Date(g + "T12:00:00"); d.setDate(d.getDate() + n); return giornoDi(d); };
// ora della voce: se guardi un giorno passato, la voce va su quel giorno con l'ora di adesso
function tsPerGiorno(g){
  if (g === oggi()) return nowIso();
  const d = new Date(), [y, m, dd] = g.split("-").map(Number);
  d.setFullYear(y, m - 1, dd);
  return isoAus(d);
}

// ---------- Calcolo locale (voci non ancora elaborate dal server) ----------
const VALORI = ["kcal", "protein", "kh", "fett", "ballaststoffe", "ca"];
function daProdotto(pid, g){
  const p = cache.prodotti[pid]; if (!p) return null;
  const o = {};
  VALORI.forEach(k => o[k] = p[k] == null ? null : Math.round(p[k] * g) / 100);
  return o;
}
const scala = (v, f) => { const o = { ...v }; VALORI.forEach(k => { if (o[k] != null) o[k] = Math.round(o[k] * f * 10) / 10; }); return o; };

// Nuovi grammi per ogni ingrediente (null = uguale, 0 = tolto) -> voce ricalcolata dai valori di ogni ingrediente
function conIngredienti(v, grammi){
  const det = [], t = { kcal: 0, protein: 0, kh: 0, fett: 0, ballaststoffe: 0, ca: 0 };
  let tot = 0;
  v.dettaglio.forEach((d, i) => {
    const g = grammi[i] == null ? d.g : num(grammi[i]);
    if (!(g > 0)) return;
    const f = d.g > 0 ? g / d.g : 1, nd = { ...d, g };
    ["kcal", "protein", "kh", "fett", "ballaststoffe", "ca"].forEach(k => { if (d[k] != null) nd[k] = d[k] * f; });
    det.push(nd); tot += g;
    Object.keys(t).forEach(k => t[k] += num(nd[k]));
  });
  return { ...t, dettaglio: det, quantita: Math.round(tot * 10) / 10 };
}

function vociDelGiorno(g){
  const srv = cache.giorni[g] || { voci: [] };
  const fatti = new Set(cache.stato.fatti || []);
  let voci = (srv.voci || []).map(v => ({ ...v }));
  const locali = queue.filter(e => e.kind === "json" && !fatti.has(e.id)).map(e => e.payload).sort((a, b) => a.ts < b.ts ? -1 : 1);
  const tutteLeVoci = () => Object.values(cache.giorni).flatMap(x => x.voci || []);
  for (const p of locali){
    const giornoP = p.ts.slice(0, 10);
    const gia = voci.find(v => v.id === p.id);
    if (gia){ if (p.anteprima && !gia.anteprima) gia.anteprima = p.anteprima; continue; }
    if (p.type === "cibo" && giornoP === g){
      const pr = cache.prodotti[p.prodotto];
      const v = daProdotto(p.prodotto, p.grammi) || {};
      voci.push({ id: p.id, ts: p.ts, tipo: "cibo", pasto: p.pasto, nome: pr ? pr.name : "Prodotto", quantita: p.grammi,
                  unita: pr && pr.einheit === "100ml" ? "ml" : "g", prodotto: p.prodotto, stato: "locale", ...v });
    } else if (p.type === "stima" && giornoP === g){
      voci.push({ id: p.id, ts: p.ts, tipo: "stima", pasto: p.pasto, nome: (p.testo || "Foto del piatto").slice(0, 60),
                  stato: "attesa", anteprima: p.anteprima, kcal: null });
    } else if (p.type === "ripeti" && giornoP === g){
      const rif = tutteLeVoci().find(v => v.id === p.ref);
      if (rif) voci.push({ ...rif, id: p.id, ts: p.ts, pasto: p.pasto, stato: "locale" });
    } else if (p.type === "acqua" && giornoP === g){
      voci.push({ id: p.id, ts: p.ts, tipo: "acqua", quantita: p.ml, unita: "ml", ca: Math.round(p.ml * p.ca_l / 1000), stato: "locale" });
    } else if (p.type === "integratore" && giornoP === g){
      voci.push({ id: p.id, ts: p.ts, tipo: "integratore", nome: p.nome, chiave: p.k, dose: p.dose,
                  kcal: p.kcal || 0, protein: p.protein || 0, stato: "locale" });
    } else if (p.type === "modifica"){
      const i = voci.findIndex(v => v.id === p.ref);
      if (i < 0) continue;
      const v = voci[i];
      if (Array.isArray(p.ingredienti) && v.dettaglio){
        Object.assign(v, conIngredienti(v, p.ingredienti));
      } else if (p.grammi != null && v.quantita){
        const f = p.grammi / v.quantita;
        Object.assign(v, scala(v, f), { quantita: p.grammi });
      }
      if (p.pasto) v.pasto = p.pasto;
      if (p.giorno && p.giorno !== g) voci.splice(i, 1);
    } else if (p.type === "correzione"){
      const v = voci.find(v => v.id === p.ref);
      if (v) v.correzione = "attesa";
    } else if (p.type === "cancella"){
      voci = voci.filter(v => v.id !== p.ref);
    }
  }
  // la miniatura della foto resta sul telefono finché la voce è in coda (4 giorni)
  const ant = {};
  queue.forEach(e => { if (e.kind === "json" && e.payload.anteprima) ant[e.id] = e.payload.anteprima; });
  voci.forEach(v => { if (!v.anteprima && ant[v.id]) v.anteprima = ant[v.id]; });
  return { voci, micro: srv.micro || {}, stand: srv.stand };
}
function totali(voci){
  const t = { kcal: 0, protein: 0, kh: 0, fett: 0, ballaststoffe: 0, ca: 0, acqua: 0, caAcqua: 0, attesa: 0 };
  for (const v of voci){
    if (v.tipo === "acqua"){ t.acqua += num(v.quantita); t.caAcqua += num(v.ca); t.ca += num(v.ca); continue; }
    if (v.stato === "attesa" || v.stato === "errore"){ t.attesa++; continue; }
    VALORI.forEach(k => t[k] += num(v[k]));
  }
  return t;
}
function obiettivo(g){
  let kcal = num(imp.kcal), bonus = 0;
  const og = (cache.oura.giorni || {})[g];
  if (imp.profilo === "miei" && og && og.passi > 8000) bonus = Math.min(200, Math.floor((og.passi - 8000) / 5000) * 100);
  return { kcal: kcal + bonus, bonus, passi: og ? og.passi : null };
}

// ---------- Disegno del diario ----------
function barra(val, max, cls = ""){
  const pc = max > 0 ? Math.min(100, val / max * 100) : 0;
  return `<div class="barra ${cls}${val > max * 1.05 && cls === "" ? " oltre" : ""}"><i style="width:${pc}%"></i></div>`;
}
function render(){
  $("#g-txt").textContent = etichettaGiorno(cur);
  $("#g-data").value = cur;
  $("#g-dopo").disabled = cur >= oggi();
  const { voci, micro, stand } = vociDelGiorno(cur);
  const t = totali(voci), ob = obiettivo(cur);
  const resta = ob.kcal - t.kcal;

  // Oura
  const o = cache.oura || {}, og = (o.giorni || {})[cur];
  let ouraHtml = "";
  if (o.stato === "ok" || og){
    if (cur === oggi()){
      ouraHtml = o.media7 ? `<span>Consumo <small>(provvisorio, media 7 giorni)</small></span><b>ca. ${tondo(o.media7)} kcal</b>` : "";
    } else if (og && og.pieno){
      ouraHtml = `<span>Consumate secondo Oura</span><b>ca. ${tondo(og.kcal)} kcal</b>`;
    } else if (og){
      ouraHtml = `<span>Oura <small>(anello poco indossato)</small></span><b>ca. ${tondo(og.kcal)} kcal</b>`;
    }
  }
  $("#riepilogo").innerHTML = `
    <div class="rp-top">
      <div class="rp-kcal">${tondo(t.kcal)} <small>/ ${tondo(ob.kcal)} kcal</small></div>
      <div class="rp-resta">${resta >= 0 ? `restano <b>${tondo(resta)}</b>` : `<b>${tondo(-resta)}</b> in più`}
        ${ob.bonus ? `<br><small>+${ob.bonus} per i passi</small>` : ""}</div>
    </div>
    ${barra(t.kcal, ob.kcal)}
    <div class="rp-riga"><span>Proteine</span><b>${tondo(t.protein)} / ${tondo(imp.prot)} g</b></div>
    ${barra(t.protein, num(imp.prot), "prot")}
    <div class="rp-riga"><span>Calcio <small>(con l'acqua)</small></span><b>${tondo(t.ca)} / ${tondo(imp.ca)} mg</b></div>
    ${barra(t.ca, num(imp.ca), "ca")}
    <div class="rp-mini"><span>Carboidrati ${tondo(t.kh)} g</span><span>Grassi ${tondo(t.fett)} g</span><span>Fibre ${tondo(t.ballaststoffe)} g</span>
      ${ob.passi != null ? `<span>Passi ${tondo(ob.passi)}</span>` : ""}</div>
    ${t.attesa ? `<p class="hint">${t.attesa === 1 ? "1 voce" : t.attesa + " voci"} ancora in stima: non sono nel totale.</p>` : ""}
    ${ouraHtml ? `<div class="rp-oura">${ouraHtml}</div>` : ""}`;

  // Avvisi
  const avv = [...(cache.stato.avvisi || [])];
  if (o.stato && o.stato !== "ok" && o.messaggio) avv.push(o.messaggio);
  if (!ls.raw(TK)) avv.unshift("Manca la chiave di accesso: tocca ⚙︎ in alto a destra.");
  $("#avvisi").innerHTML = avv.map(a => `<div class="avviso">${esc(a)}</div>`).join("");

  // Acqua
  $("#acqua-ml").textContent = `${tondo(t.acqua)} ml`;
  $("#acqua-ca").textContent = t.caAcqua ? `· ${tondo(t.caAcqua)} mg calcio` : "";

  disegnaIntegratori(voci);
  disegnaMisureCard();

  // Pasti
  const perPasto = {};
  voci.filter(v => v.tipo !== "acqua" && v.tipo !== "integratore").forEach(v => (perPasto[v.pasto || "spuntino"] ||= []).push(v));
  $("#pasti").innerHTML = PASTI.filter(p => perPasto[p]).map(p => {
    const vs = perPasto[p].sort((a, b) => a.ts < b.ts ? -1 : 1);
    const k = vs.reduce((s, v) => s + num(v.kcal), 0);
    const cenaOltre = p === "cena" && k > num(imp.cena);
    return `<div class="card pasto-card"><div class="pasto-kopf"><span>${NOME_PASTO[p]}</span>
        <small class="${cenaOltre ? "oltre" : ""}">${tondo(k)} kcal${p === "cena" ? ` / max ${tondo(imp.cena)}` : ""}</small></div>
      ${vs.map(rigaVoce).join("")}</div>`;
  }).join("") || `<div class="card"><p class="hint" style="margin:0">Ancora niente. Tocca <b>＋ Mangiato</b> qui sotto.</p></div>`;
  $$("#pasti .riga").forEach(b => b.onclick = () => apriVoce(b.dataset.id));

  // Etichette (ultimi 3 giorni)
  const limite = spostaGiorno(oggi(), -3);
  const fattiE = new Set((cache.stato.etichette || []).map(e => e.id));
  const etich = [...queue.filter(e => e.kind === "json" && e.payload.type === "etichetta" && !fattiE.has(e.id))
                   .map(e => ({ id: e.id, ts: e.ts, stato: "attesa", nome: e.payload.nome, anteprima: e.payload.anteprima })),
                 ...(cache.stato.etichette || [])].filter(e => e.ts.slice(0, 10) >= limite);
  $("#etichette").innerHTML = etich.length ? `<div class="card pasto-card"><div class="pasto-kopf"><span>Etichette</span><small>non contano come mangiato</small></div>
    ${etich.map(e => `<div class="riga ${e.stato === "ok" ? "" : e.stato === "attesa" ? "attesa" : "errore"}">
      ${e.anteprima ? `<img src="${e.anteprima}" alt="">` : ""}
      <span class="n"><b>${esc(e.nome || "Etichetta")}</b><small>${
        e.stato === "ok" ? "✓ prodotto creato" : e.stato === "attesa" ? "⏳ Claude la sta leggendo…" : "⚠️ " + esc(e.messaggio || "non riuscita: rifai la foto")}</small></span></div>`).join("")}</div>` : "";

  // Nutrienti
  $("#nutrienti-in").innerHTML = disegnaMicro(micro);
  $("#stand").textContent = stand ? `Conti aggiornati alle ${new Date(stand).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}` : "";
}
function disegnaIntegratori(voci){
  const presi = {};
  voci.filter(v => v.tipo === "integratore").forEach(v => { presi[v.chiave] = v; });
  const n = INTEGRATORI.filter(i => presi[i.k]).length;
  const ora = v => v.ts.slice(11, 16);
  $("#int-conta").textContent = `${n} / ${INTEGRATORI.length}`;
  $("#int-lista").innerHTML = INTEGRATORI.map(i => {
    const v = presi[i.k];
    const titolo = `<span class="n"><b>${esc(i.nome)}${i.quando ? ` <small>${i.quando}</small>` : ""}</b>`;
    if (i.gocce && !v) return `<div class="riga int-riga">${titolo}<small>gocce di oggi:</small></span>
      <span class="int-gocce">${i.gocce.map(g => `<button class="chip" type="button" data-k="${i.k}" data-g="${g}">${g}</button>`).join("")}</span></div>`;
    const sotto = v ? `${esc(v.dose || "")} · preso alle ${ora(v)}` : esc(i.dose) + (i.kcal ? ` · ${i.kcal} kcal, ${i.protein} g prot` : "");
    return `<button type="button" class="riga int-riga${v ? " preso" : ""}" data-k="${i.k}">${titolo}<small>${sotto}</small></span>
      <span class="int-segno">${v ? "✓" : "○"}</span></button>`;
  }).join("");
  $$("#int-lista button[data-k]").forEach(b => b.onclick = () => toccaIntegratore(b.dataset.k, b.dataset.g ? +b.dataset.g : null, presi[b.dataset.k]));
}
async function toccaIntegratore(k, gocce, preso){
  const i = INTEGRATORI.find(x => x.k === k); if (!i) return;
  if (preso){
    if (!await chiedi(`Togliere "${i.nome}${i.quando ? " " + i.quando : ""}" da questo giorno?`, "Togli")) return;
    await eintragen({ type: "cancella", ref: preso.id }, { quiet: true });
    toast("Tolto"); return;
  }
  const p = { type: "integratore", k, nome: i.nome + (i.quando ? " " + i.quando : ""), dose: gocce ? `${gocce} gocce` : i.dose };
  if (gocce) p.gocce = gocce;
  if (i.kcal){ p.kcal = i.kcal; p.protein = i.protein; }
  await eintragen(p, { ts: tsPerGiorno(cur), quiet: true });
  toast(`✓ ${p.nome}`);
}
// ---------- Misure ----------
// storico = misure dal server + quelle ancora in coda sul telefono; una riga per giorno, l'ultima vince
function storicoMisure(){
  const per = {};
  (cache.misure || []).forEach(r => per[r.giorno] = { ...r });
  const fatti = new Set(cache.stato.fatti || []);
  queue.filter(e => e.kind === "json" && e.payload.type === "misure" && !fatti.has(e.id)).map(e => e.payload)
    .sort((a, b) => a.ts < b.ts ? -1 : 1).forEach(p => {
      const g = p.ts.slice(0, 10), r = per[g] ||= { giorno: g };
      MISURE.forEach(([k]) => { if (p[k] != null) r[k] = p[k]; });
    });
  return Object.values(per).sort((a, b) => a.giorno < b.giorno ? 1 : -1);
}
const giornoCorto = g => new Date(g + "T12:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "2-digit" });
function differenza(st, k, un){
  const conK = st.filter(r => r[k] != null);
  if (conK.length < 2) return "";
  const d = Math.round((conK[0][k] - conK[conK.length - 1][k]) * 10) / 10;
  return d === 0 ? " <small>= inizio</small>" : ` <small>${d > 0 ? "+" : "−"}${uno(Math.abs(d))} ${un} dall'inizio</small>`;
}
function disegnaMisureCard(){
  const st = storicoMisure(), u = st[0];
  $("#misure-card").innerHTML = `<div class="pasto-kopf"><span>📏 Misure</span><small>${u ? "ultime: " + giornoCorto(u.giorno) : ""}</small></div>
    ${u ? `<div class="nt">${MISURE.map(([k, nome, un]) => {
      const r = st.find(x => x[k] != null);
      return r ? `<span>${nome}</span><span>${uno(r[k])} ${un}${differenza(st, k, un)}</span>` : "";
    }).join("")}</div>` : `<p class="hint" style="margin:0">Ancora nessuna misura.</p>`}
    <button class="go sek" id="apri-misure" type="button">${u ? "Nuove misure" : "Scrivi le misure"}</button>`;
  $("#apri-misure").onclick = apriMisure;
}
function apriMisure(){
  const st = storicoMisure();
  $("#m-giorno").value = cur;
  $("#m-campi").innerHTML = MISURE.map(([k, nome, un]) => {
    const r = st.find(x => x[k] != null);
    return `<label>${nome} <span><input data-k="${k}" inputmode="decimal" autocomplete="off" placeholder="${r ? uno(r[k]) : ""}"> ${un}</span></label>`;
  }).join("");
  $("#m-storico").innerHTML = st.length ? `<div class="m-tab"><span></span>${MISURE.map(([, nome]) => `<b>${nome.split(" ")[0]}</b>`).join("")}
    ${st.slice(0, 12).map(r => `<span>${giornoCorto(r.giorno)}</span>${MISURE.map(([k]) => `<span>${r[k] != null ? uno(r[k]) : "–"}</span>`).join("")}`).join("")}</div>`
    : `<p class="hint">Qui vedrai le misure di ogni volta.</p>`;
  apriBlatt("misure");
}
$("#m-salva").onclick = async () => {
  const p = { type: "misure" };
  $$("#m-campi input").forEach(inp => { const v = num(inp.value); if (v > 0) p[inp.dataset.k] = v; });
  if (Object.keys(p).length === 1){ toast("Scrivi almeno una misura"); return; }
  const g = $("#m-giorno").value || cur;
  await eintragen(p, { ts: tsPerGiorno(g), quiet: true });
  // il peso nuovo vale anche per le proteine dei profili Deficit/Crescita
  if (p.peso && g >= (imp.peso_giorno || "")){
    imp = { ...imp, peso: p.peso, peso_giorno: g }; ls.set(SK, imp);
    if (ls.raw(TK)) scriviFile("impostazioni.json", imp, "impostazioni").catch(() => {});
  }
  chiudiBlatt("misure"); render(); toast("Misure salvate");
};

function rigaVoce(v){
  const q = v.quantita ? `${uno(v.quantita)} ${v.unita || "g"}` : "";
  let destra, sotto = q;
  if (v.stato === "attesa"){ destra = `…<small>in stima</small>`; sotto = "⏳ Claude sta stimando"; }
  else if (v.stato === "errore"){ destra = `?`; sotto = "⚠️ " + (v.nota || "stima non riuscita"); }
  else destra = `${tondo(v.kcal)}<small>${uno(v.protein)} g prot · ${tondo(v.ca)} mg Ca</small>`;
  if (v.correzione === "attesa") sotto = "⏳ Claude sta correggendo";
  else if (v.correzione === "errore") sotto = "⚠️ correzione non riuscita: riprova con altre parole";
  return `<button type="button" class="riga ${v.stato === "attesa" ? "attesa" : v.stato === "errore" ? "errore" : ""}" data-id="${esc(v.id)}">
    ${v.anteprima ? `<img src="${v.anteprima}" alt="">` : ""}
    <span class="n"><b>${esc(v.nome)}</b><small>${esc(sotto)}</small></span><span class="v">${destra}</span></button>`;
}
const MICRO = [["ca", "Calcio", "mg"], ["d", "Vitamina D", "µg"], ["k1", "Vitamina K", "µg"], ["mg", "Magnesio", "mg"],
  ["k", "Potassio", "mg"], ["na", "Sodio", "mg"], ["fe", "Ferro", "mg"], ["zn", "Zinco", "mg"], ["b12", "Vitamina B12", "µg"],
  ["folati", "Folati", "µg"], ["c", "Vitamina C", "mg"], ["omega3", "Omega-3 (EPA+DHA)", "mg"], ["ballaststoffe", "Fibre", "g"]];
function disegnaMicro(m){
  if (!m || !Object.keys(m).length) return `<p class="hint">Compaiono quando Claude ha elaborato le voci del giorno.</p>`;
  return `<div class="nt">${MICRO.filter(([k]) => m[k]).map(([k, nome, u]) => {
    const x = m[k], ref = x.ref || 0, max = x.max;
    const testo = max ? `${uno(x.v)} ${u} <small>(max ${max})</small>` : `${uno(x.v)} / ${ref} ${u}`;
    return `<span>${nome}${x.mancanti ? ` <small>(${x.mancanti} senza dato)</small>` : ""}</span><span>${testo}</span>
      ${barra(x.v, max || ref, max ? (x.v > max ? "" : "") : "ca")}`;
  }).join("")}</div><p class="hint">Riferimenti LARN per donna 50–59 anni. Un giorno sotto non è un problema: conta la media.</p>`;
}

// ---------- Caricare dal server ----------
let caricando = false;
async function carica(){
  if (caricando || !ls.raw(TK)) return;
  caricando = true;
  try {
    const [stato, prodotti, oura, giorno, misure] = await Promise.all([
      leggi("feedback/stato.json"), leggi("feedback/prodotti.json"), leggi("feedback/oura.json"),
      leggi(`feedback/giorni/${cur}.json`), leggi("feedback/misure.json")]);
    if (misure) cache.misure = misure.misure || [];
    if (stato) cache.stato = stato;
    if (prodotti) cache.prodotti = prodotti.prodotti || {};
    if (oura) cache.oura = oura;
    if (giorno) cache.giorni[cur] = giorno;
    // tieni in memoria solo gli ultimi 10 giorni
    const lim = spostaGiorno(oggi(), -10);
    Object.keys(cache.giorni).forEach(g => { if (g < lim && g !== cur) delete cache.giorni[g]; });
    salvaCache(); render();
  } finally { caricando = false; }
}
// Dopo un invio il server ha bisogno di 1-3 minuti: ricontrolla ogni 30 s finché qualcosa è in attesa
let poll = 0;
function controllaPresto(){
  clearTimeout(poll);
  poll = setTimeout(async () => {
    await carica();
    const fatti = new Set(cache.stato.fatti || []);
    const aperte = queue.some(e => e.kind === "json" && !fatti.has(e.id) && Date.now() - new Date(e.logged).getTime() < 15 * 60000);
    const inStima = (cache.giorni[cur]?.voci || []).some(v => v.stato === "attesa" || v.correzione === "attesa");
    if (aperte || inStima) controllaPresto();
  }, 30000);
}
function dopoVoce(){ render(); controllaPresto(); }

// ---------- Fogli ----------
function apriBlatt(id){ $("#" + id).hidden = false; document.body.classList.add("blatt-offen"); }
function chiudiBlatt(id){ $("#" + id).hidden = true; if (!$$(".blatt").some(b => !b.hidden)) document.body.classList.remove("blatt-offen"); }
$$(".blatt").forEach(b => {
  b.addEventListener("click", ev => { if (ev.target === b || ev.target.closest("[data-chiudi]")) chiudiBlatt(b.id); });
});
function segSet(sel, key, val){ $$(sel + " > button").forEach(x => x.setAttribute("aria-pressed", String(x.dataset[key] === val))); }
function segGet(sel, key){ const b = $$(sel + " > button").find(x => x.getAttribute("aria-pressed") === "true"); return b ? b.dataset[key] : null; }
function segOn(sel, key, fn){ $$(sel + " > button").forEach(b => b.addEventListener("click", () => { segSet(sel, key, b.dataset[key]); fn && fn(b.dataset[key]); })); }
segOn("#pasto", "p"); segOn("#v-pasto", "p"); segOn("#t-unita", "u");

// ---------- + Mangiato ----------
let scelto = null, listaTipo = "recenti";
const fotoPiatto = fotoSammler($("#t-fotos"));
function plusVista(v){
  $("#plus-lista").hidden = v !== "lista"; $("#plus-knoepfe").hidden = v !== "lista";
  $("#box-prodotto").hidden = v !== "prodotto"; $("#box-testo").hidden = v !== "testo";
  $("#plus-indietro").hidden = v === "lista";
  $("#plus-titolo").textContent = v === "lista" ? "Cosa hai mangiato?" : v === "prodotto" ? "Quanto?" : "Descrivi o fotografa";
}
$("#apri-plus").onclick = () => {
  segSet("#pasto", "p", cur === oggi() ? pastoDaOra() : "pranzo");
  $("#cerca").value = ""; plusVista("lista"); disegnaLista(); apriBlatt("plus");
};
$("#plus-indietro").onclick = () => plusVista("lista");
segOn("#lista-tipo", "r", r => { listaTipo = r; disegnaLista(); });
$("#cerca").oninput = disegnaLista;
function disegnaLista(){
  const q = $("#cerca").value.trim().toLowerCase();
  let items = Object.entries(cache.prodotti).map(([id, p]) => ({ id, ...p }));
  if (q){
    const parole = q.split(/\s+/);
    items = items.filter(p => parole.every(w => `${p.name} ${p.marke || ""}`.toLowerCase().includes(w)));
  } else if (listaTipo === "recenti") items = items.filter(p => p.ultimo).sort((a, b) => a.ultimo < b.ultimo ? 1 : -1);
  else if (listaTipo === "frequenti") items = items.filter(p => p.n).sort((a, b) => b.n - a.n);
  if (!q && listaTipo === "tutti") items.sort((a, b) => a.name.localeCompare(b.name, "it"));
  items = items.slice(0, 60);
  const vuoto = !Object.keys(cache.prodotti).length
    ? "La lista è ancora vuota. Fotografa le etichette dei prodotti che usi spesso (bottone 🏷️ Etichetta), oppure usa <b>Scrivi</b> o <b>Foto del piatto</b> qui sotto."
    : q ? "Nessun prodotto trovato. Usa <b>Scrivi</b> qui sotto." : listaTipo === "tutti" ? "" : "Ancora niente qui: guarda in <b>Tutti</b>.";
  $("#lista").innerHTML = items.map(p => `<button type="button" class="riga" data-id="${esc(p.id)}">
      <span class="n"><b>${esc(p.name)}</b><small>${esc(p.marke || (p.status === "piatto" ? "piatto" : ""))}</small></span>
      <span class="v">${tondo(p.kcal)}<small>kcal / 100 ${p.einheit === "100ml" ? "ml" : "g"}</small></span></button>`).join("")
    || `<p class="hint">${vuoto}</p>`;
  $$("#lista .riga").forEach(b => b.onclick = () => scegliProdotto(b.dataset.id));
}
function scegliProdotto(pid){
  const p = cache.prodotti[pid]; if (!p) return;
  scelto = pid;
  const u = p.einheit === "100ml" ? "ml" : "g";
  $("#p-nome").textContent = p.name + (p.marke ? ` · ${p.marke}` : "");
  $("#p-100").textContent = `Per 100 ${u}: ${tondo(p.kcal)} kcal · ${uno(p.protein)} g proteine · ${p.ca == null ? "calcio ?" : tondo(p.ca) + " mg calcio"}`;
  $("#p-unita").textContent = u;
  const start = p.g_ultimo || p.porzione_g || 100;
  $("#p-g").value = String(start).replace(".", ",");
  const quick = [...new Set([p.porzione_g, p.g_ultimo, 30, 50, 100, 150, 200].filter(Boolean))].slice(0, 6);
  $("#p-quick").innerHTML = quick.map(g => `<button class="chip" type="button" data-g="${g}">${uno(g)} ${u}${g === p.porzione_g ? " (porzione)" : ""}</button>`).join("");
  $$("#p-quick .chip").forEach(b => b.onclick = () => { $("#p-g").value = b.dataset.g; aggiornaProdotto(); });
  plusVista("prodotto"); aggiornaProdotto();
}
function aggiornaProdotto(){
  const g = num($("#p-g").value), v = daProdotto(scelto, g);
  $("#p-out").textContent = v && g ? `${tondo(v.kcal)} kcal · ${uno(v.protein)} g proteine · ${v.ca == null ? "calcio ?" : tondo(v.ca) + " mg calcio"}` : "—";
}
$("#p-g").oninput = aggiornaProdotto;
$("#p-invia").onclick = async () => {
  const g = num($("#p-g").value);
  if (!scelto || g <= 0){ toast("Scrivi la quantità"); return; }
  await eintragen({ type: "cibo", pasto: segGet("#pasto", "p"), prodotto: scelto, grammi: g }, { ts: tsPerGiorno(cur) });
  chiudiBlatt("plus");
};
$$("#plus-knoepfe [data-box]").forEach(b => b.onclick = () => {
  plusVista("testo"); fotoPiatto.reset(); $("#t-testo").value = ""; $("#t-g").value = ""; segSet("#t-unita", "u", "g");
  if (b.dataset.box === "foto") $("#t-fotos [data-a=cam]").click(); else $("#t-testo").focus();
});
$("#t-invia").onclick = async () => {
  let testo = $("#t-testo").value.trim();
  const fotos = fotoPiatto.get(), q = num($("#t-g").value), u = segGet("#t-unita", "u") || "g";
  if (!testo && !fotos.length){ toast("Scrivi qualcosa o aggiungi una foto"); return; }
  // la quantità scritta da Ruth va nel testo per Claude: così non la indovina
  const extra = q > 0 ? { quantita: q, unita: u } : {};
  if (q > 0) testo = `${testo || "Piatto della foto"} — quantità: ${uno(q)} ${u}`;
  await eintragen({ type: "stima", pasto: segGet("#pasto", "p"), testo, ...extra }, { fotos, ts: tsPerGiorno(cur) });
  fotoPiatto.reset(); chiudiBlatt("plus");
};

// ---------- Acqua ----------
$$(".acqua-btn [data-ml]").forEach(b => b.onclick = () =>
  eintragen({ type: "acqua", ml: +b.dataset.ml, ca_l: num(imp.cal) }, { ts: tsPerGiorno(cur), quiet: true }).then(() => toast(`+${b.dataset.ml} ml d'acqua`)));

// ---------- Etichetta ----------
const fotoEtichetta = fotoSammler($("#e-fotos"));
let etichetteOggi = 0;
$("#apri-etichetta").onclick = () => { fotoEtichetta.reset(); $("#e-nome").value = ""; $("#e-conta").textContent = ""; apriBlatt("etichetta"); };
$("#e-invia").onclick = async () => {
  const fotos = fotoEtichetta.get();
  if (!fotos.length){ toast("Prima fai almeno una foto"); return; }
  await eintragen({ type: "etichetta", nome: $("#e-nome").value.trim() }, { fotos, quiet: true });
  etichetteOggi++;
  fotoEtichetta.reset(); $("#e-nome").value = "";
  $("#e-conta").textContent = `✓ Inviata (${etichetteOggi} in questa sessione). Puoi fotografare subito la prossima, oppure chiudere con ×.`;
  toast("Etichetta inviata");
};

// ---------- Una voce ----------
let voceAperta = null;
function apriVoce(id){
  const v = vociDelGiorno(cur).voci.find(x => x.id === id); if (!v) return;
  voceAperta = v;
  $("#v-titolo").textContent = v.nome;
  const conValori = (v.dettaglio || []).length > 0 && v.dettaglio.every(d => d.protein !== undefined);
  const det = conValori ? "" : (v.dettaglio || []).map(d => `<li>${esc(d.nome)} <small>${uno(d.g)} g · ${tondo(d.kcal)} kcal</small></li>`).join("");
  $("#v-info").innerHTML = v.stato === "attesa" ? `<p class="hint">⏳ Claude sta ancora stimando questa voce.</p>`
    : v.stato === "errore" ? `<p class="avviso">${esc(v.nota || "Stima non riuscita.")} Puoi cancellarla e riprovare con più dettagli.</p>`
    : `${v.correzione === "attesa" ? `<p class="hint">⏳ Claude sta correggendo questa voce: tra poco i numeri cambiano.</p>` : ""}<p id="v-tot"><b>${tondo(v.kcal)} kcal</b> · ${uno(v.protein)} g proteine · ${uno(v.kh)} g carboidrati · ${uno(v.fett)} g grassi · ${v.ca == null ? "calcio ?" : tondo(v.ca) + " mg calcio"}</p>
       ${det ? `<ul class="log">${det}</ul>` : ""}${v.nota ? `<p class="hint">${esc(v.nota)}</p>` : ""}`;
  const puoModificare = v.stato !== "attesa" && v.stato !== "errore" && v.quantita;
  $("#v-modifica").hidden = !puoModificare;
  if (puoModificare){
    $("#v-q").value = String(Math.round(v.quantita * 10) / 10).replace(".", ",");
    $("#v-q-unita").textContent = v.unita || "g";
    $("#v-q-lab").textContent = v.tipo === "stima" ? "Quantità (tutto il piatto)" : "Quantità";
    segSet("#v-pasto", "p", v.pasto); $("#v-giorno").value = cur;
  }
  $("#v-ingr-box").hidden = !(puoModificare && conValori);
  $("#v-ingr").innerHTML = conValori ? v.dettaglio.map((d, i) => `<label class="ingr"><span>${esc(d.nome)}<small></small></span>
      <input type="text" inputmode="decimal" autocomplete="off" data-i="${i}" value="${String(Math.round(d.g * 10) / 10).replace(".", ",")}"><i>g</i></label>`).join("") : "";
  $$("#v-ingr input").forEach(inp => inp.oninput = () => aggiornaIngr("ingr"));
  $("#v-q").oninput = conValori ? () => aggiornaIngr("tot") : null;
  if (conValori && puoModificare) aggiornaIngr();
  $("#v-corr-box").hidden = v.stato === "attesa" || v.stato === "errore" || v.tipo === "acqua";
  $("#v-corr").value = "";
  $("#v-ancora").hidden = !puoModificare;
  apriBlatt("voce");
}
// grammi scritti negli ingredienti (o quantità totale cambiata: tutti in proporzione) -> totali in alto
function grammiIngr(){ return $$("#v-ingr input").map(inp => num(inp.value)); }
function aggiornaIngr(da){
  const v = voceAperta; if (!v || !v.dettaglio) return;
  if (da === "tot"){
    const q = num($("#v-q").value), base = v.dettaglio.reduce((a, d) => a + d.g, 0);
    if (q > 0 && base > 0) $$("#v-ingr input").forEach((inp, i) => inp.value = String(Math.round(v.dettaglio[i].g * q / base * 10) / 10).replace(".", ","));
  }
  const gg = grammiIngr(), n = conIngredienti(v, gg);
  if (da === "ingr") $("#v-q").value = String(n.quantita).replace(".", ",");
  $$("#v-ingr .ingr").forEach((r, i) => {
    const d = v.dettaglio[i], g = gg[i], f = d.g > 0 ? g / d.g : 0;
    r.querySelector("small").textContent = g > 0 ? `${tondo(d.kcal * f)} kcal · ${uno(num(d.protein) * f)} g prot` + (d.ca != null ? ` · ${tondo(d.ca * f)} mg Ca` : "") : "tolto";
  });
  $("#v-tot").innerHTML = `<b>${tondo(n.kcal)} kcal</b> · ${uno(n.protein)} g proteine · ${uno(n.kh)} g carboidrati · ${uno(n.fett)} g grassi · ${tondo(n.ca)} mg calcio`;
}
$("#v-corr-invia").onclick = async () => {
  const t = $("#v-corr").value.trim();
  if (!t){ toast("Scrivi prima cosa deve correggere Claude"); return; }
  await eintragen({ type: "correzione", ref: voceAperta.id, testo: t });
  chiudiBlatt("voce");
  toast("Mandato a Claude: tra 1–2 minuti i numeri cambiano");
};
$("#v-salva").onclick = async () => {
  const v = voceAperta, q = num($("#v-q").value), pasto = segGet("#v-pasto", "p"), giorno = $("#v-giorno").value;
  const m = { type: "modifica", ref: v.id };
  const ingr = $("#v-ingr-box").hidden ? null : grammiIngr();
  if (ingr && ingr.some((g, i) => Math.abs(g - v.dettaglio[i].g) > 0.05)) m.ingredienti = ingr;
  else if (q > 0 && Math.abs(q - v.quantita) > 0.01) m.grammi = q;
  if (pasto && pasto !== v.pasto) m.pasto = pasto;
  if (giorno && giorno !== cur) m.giorno = giorno;
  if (Object.keys(m).length === 2){ chiudiBlatt("voce"); return; }
  await eintragen(m);
  chiudiBlatt("voce");
};
$("#v-cancella").onclick = async () => {
  if (!await chiedi(`Cancellare "${voceAperta.nome}"?`, "Cancella", { pericolo: true })) return;
  await eintragen({ type: "cancella", ref: voceAperta.id });
  chiudiBlatt("voce");
};
$("#v-ancora").onclick = async () => {
  const v = voceAperta;
  if (v.tipo === "cibo" && v.prodotto) await eintragen({ type: "cibo", pasto: pastoDaOra(), prodotto: v.prodotto, grammi: v.quantita });
  else await eintragen({ type: "ripeti", pasto: pastoDaOra(), ref: v.id });
  chiudiBlatt("voce");
  if (cur !== oggi()){ cur = oggi(); segueOggi = true; render(); carica(); }
};

// ---------- Giorni ----------
$("#g-prima").onclick = () => { cur = spostaGiorno(cur, -1); segueOggi = false; render(); carica(); };
$("#g-dopo").onclick = () => { if (cur < oggi()){ cur = spostaGiorno(cur, 1); segueOggi = cur === oggi(); render(); carica(); } };
$("#g-data").onchange = () => { const v = $("#g-data").value; if (v && v <= oggi()){ cur = v; segueOggi = v === oggi(); render(); carica(); } };

// ---------- Invio / stato ----------
function renderSync(){
  const offen = queue.filter(e => !e.sent), err = offen.filter(e => e.error);
  const s = $("#sync");
  s.classList.toggle("attesa", offen.length > 0 && !err.length);
  s.classList.toggle("errore", err.length > 0);
  $("#syncTxt").textContent = !ls.raw(TK) ? "senza chiave" : offen.length ? `${offen.length} da inviare` : "tutto inviato";
  const info = !ls.raw(TK) ? "Manca la chiave: inseriscila nelle impostazioni."
    : offen.length ? `${offen.length} ancora da inviare${err.length ? ` · ultimo errore: ${err[0].error}` : ""}` : "Tutto inviato.";
  $("#q-info").textContent = info; $("#q-info2").textContent = info;
  const nomi = { cibo: "Cibo", stima: "Da stimare", etichetta: "Etichetta", acqua: "Acqua", modifica: "Modifica", cancella: "Cancellazione", ripeti: "Di nuovo", integratore: "Integratore", misure: "Misure", correzione: "Correzione" };
  $("#log").innerHTML = queue.filter(e => e.kind === "json").slice(-25).reverse().map(e =>
    `<li><span>${nomi[e.payload.type] || e.payload.type} <small>${e.ts.slice(11, 16)} · ${etichettaGiorno(e.ts.slice(0, 10))}</small></span>
      <span>${e.sent ? "✓" : e.error ? `<span class="err">${esc(e.error)}</span>` : "…"}</span></li>`).join("") || "<li>Niente.</li>";
  if (typeof render === "function" && document.readyState !== "loading") { /* il diario si aggiorna da sé */ }
}
$("#sync").onclick = () => { renderSync(); apriBlatt("sync-blatt"); };
$("#flush").onclick = $("#flush2").onclick = () => { flush(); toast("Invio…"); };
$("#ricalcola").onclick = async () => { if (await abgleichAnstossen()){ toast("Calcolo avviato: 1–2 minuti"); controllaPresto(); } };

// ---------- Impostazioni ----------
function riempiImpostazioni(){
  [["kcal", "#s-kcal"], ["prot", "#s-prot"], ["ca", "#s-ca"], ["cena", "#s-cena"], ["cal", "#s-cal"],
   ["peso", "#s-peso"], ["alt", "#s-alt"], ["eta", "#s-eta"]].forEach(([k, s]) => $(s).value = String(imp[k] ?? "").replace(".", ","));
  segSet("#profili", "p", imp.profilo); segSet("#s-att", "f", String(imp.att));
  $("#tok-st").textContent = ls.raw(TK) ? "✓ Chiave salvata." : "";
  infoProfilo();
}
function mantenimento(){
  const media = num((cache.oura || {}).media7);
  if (media > 0) return { kcal: media, da: `quanto consumi in media secondo Oura (ultimi 7 giorni pieni): ca. ${tondo(media)} kcal` };
  const peso = num($("#s-peso").value) || imp.peso, alt = num($("#s-alt").value) || imp.alt, eta = num($("#s-eta").value) || imp.eta;
  const f = num(segGet("#s-att", "f") || imp.att) || 1.375;
  const k = (10 * peso + 6.25 * alt - 5 * eta - 161) * f;   // Mifflin-St Jeor, formula per donna
  return { kcal: k, da: `stima con peso, altezza, età e movimento (Oura non disponibile): ca. ${tondo(k)} kcal` };
}
const dieci = v => Math.round(v / 10) * 10;
function valoriProfilo(p){
  const peso = num($("#s-peso").value) || imp.peso;
  if (p === "miei") return { ...MIEI };
  const m = mantenimento().kcal;
  const kcal = p === "mant" ? dieci(m) : p === "deficit" ? Math.max(1200, dieci(m - 300)) : dieci(m + 200);
  return { kcal, prot: Math.round((p === "mant" ? 1.5 : 1.8) * peso), ca: 1200, cena: dieci(kcal * 0.32) };
}
function infoProfilo(){
  const p = segGet("#profili", "p") || "miei";
  $("#profilo-info").textContent = p === "miei"
    ? "I valori di partenza (gli stessi dell'altra app): 1.400 kcal, 90 g di proteine, 1.200 mg di calcio, cena massimo 450 kcal."
    : `Mantenimento = ${mantenimento().da}. ${p === "deficit" ? "Deficit: 300 kcal in meno, mai sotto 1.200; proteine 1,8 g per kg." : p === "crescita" ? "Crescita: 200 kcal in più; proteine 1,8 g per kg." : "Proteine 1,5 g per kg."} Puoi sempre cambiare i numeri a mano.`;
}
segOn("#profili", "p", p => {
  const v = valoriProfilo(p);
  $("#s-kcal").value = v.kcal; $("#s-prot").value = v.prot; $("#s-ca").value = v.ca; $("#s-cena").value = v.cena;
  infoProfilo();
});
segOn("#s-att", "f", () => infoProfilo());
$("#s-salva").onclick = async () => {
  imp = { kcal: num($("#s-kcal").value) || DEF.kcal, prot: num($("#s-prot").value) || DEF.prot, ca: num($("#s-ca").value) || DEF.ca,
          cena: num($("#s-cena").value) || DEF.cena, cal: num($("#s-cal").value), peso: num($("#s-peso").value) || DEF.peso,
          alt: num($("#s-alt").value) || DEF.alt, eta: num($("#s-eta").value) || DEF.eta,
          att: segGet("#s-att", "f") || DEF.att, profilo: segGet("#profili", "p") || "miei", salvato: nowIso() };
  ls.set(SK, imp); render(); toast("Salvato");
  // copia nell'archivio privato: così non si perde se reinstalli l'icona
  if (ls.raw(TK)) scriviFile("impostazioni.json", imp, "impostazioni").catch(() => {});
};
$("#tok-salva").onclick = async () => {
  const t = $("#tok").value.trim();
  if (!/^(github_pat_|ghp_)/.test(t)){ toast("Non sembra una chiave GitHub (inizia con github_pat_)"); return; }
  ls.setRaw(TK, t); $("#tok").value = "";
  const r = await gh(`feedback/stato.json?t=${Date.now()}`).catch(() => null);
  if (r && (r.ok || r.status === 404)){
    const prova = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}`, { headers: { Authorization: "Bearer " + t } }).catch(() => null);
    toast(prova && prova.ok ? "Chiave salvata e funzionante ✓" : "Chiave salvata, ma non vede l'archivio");
  } else toast("Chiave salvata, ma GitHub risponde " + (r ? r.status : "niente"));
  riempiImpostazioni(); renderSync(); flush(); carica(); caricaImpostazioni();
};
async function caricaImpostazioni(){
  if (ls.get(SK, null)) return;              // ci sono già sul telefono
  const s = await leggi("impostazioni.json");
  if (s && s.kcal){ imp = { ...DEF, ...s }; ls.set(SK, imp); render(); }
}
function mostraImpostazioni(si){
  $("#s-diario").hidden = si; $("#s-impostazioni").hidden = !si;
  document.body.classList.toggle("impostazioni", si);
  if (si) riempiImpostazioni();
  $("#inhalt").scrollTop = 0;
}
$("#zahnrad").onclick = () => mostraImpostazioni($("#s-impostazioni").hidden);
$("#s-chiudi").onclick = () => mostraImpostazioni(false);


// ---------- Nutrizionista (v7, 21/12/2026) ----------
// La domanda va in chat/domande/<id>.json; il workflow "chat" risponde in feedback/chat.json (1–2 minuti).
const CHK = "lc.chat.v1";
let chatLoc = ls.get(CHK, { attesa: [], srv: [], letto: "" });   // attesa: domande non ancora risposte
let chatT = null, chatLeggendo = null;
const chatSalva = () => ls.set(CHK, chatLoc);
const BENVENUTO = "Ciao Ruth 🌿 Sono qui per te. Chiedimi cosa mangiare, come stai andando oggi, " +
  "oppure raccontami come ti senti: guardo il tuo diario e ti rispondo con calma, in un paio di minuti.";

function chatFormato(t){
  return esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/^\s*[-•]\s+/gm, "• ").replace(/\n/g, "<br>");
}
function oraDi(ts){ return ts ? ts.slice(11, 16) : ""; }
function chatRender(){
  const lista = $("#chat-lista"); if (!lista) return;
  const fatte = new Set(chatLoc.srv.map(m => m.id));
  chatLoc.attesa = chatLoc.attesa.filter(d => !fatte.has(d.id));
  let h = `<div class="bolla lei">${chatFormato(BENVENUTO)}</div>`;
  for (const m of chatLoc.srv.slice(-30)){
    h += `<div class="bolla io">${esc(m.domanda)}<small>${oraDi(m.ts)}</small></div>`;
    h += `<div class="bolla lei${m.errore ? " err" : ""}">${chatFormato(m.risposta || "")}
      <small>${oraDi(m.ts_risposta)}</small>
      ${m.errore ? "" : `<button class="leggi" type="button" data-id="${esc(m.id)}">${chatLeggendo === m.id ? "⏹ basta" : "🔊 leggimela"}</button>`}</div>`;
  }
  for (const d of chatLoc.attesa){
    h += `<div class="bolla io">${esc(d.testo)}<small>${oraDi(d.ts)}${d.inviata ? "" : " · in invio…"}</small></div>`;
    const tanto = Date.now() - new Date(d.ts).getTime() > 6 * 60000;
    h += `<div class="bolla lei pensa">${d.inviata ? "<i></i><i></i><i></i>" : "Appena c'è rete la mando."}
      ${tanto ? "<small>Ci sto mettendo più del solito, resta qui: arrivo.</small>" : ""}</div>`;
  }
  lista.innerHTML = h;
  lista.scrollTop = lista.scrollHeight;
  lista.querySelectorAll(".leggi").forEach(b => b.onclick = () => chatLeggi(b.dataset.id));
}
function chatLeggi(id){
  if (!("speechSynthesis" in window)){ toast("Questo telefono non sa leggere ad alta voce"); return; }
  speechSynthesis.cancel();
  if (chatLeggendo === id){ chatLeggendo = null; chatRender(); return; }
  const m = chatLoc.srv.find(x => x.id === id); if (!m) return;
  const u = new SpeechSynthesisUtterance(m.risposta.replace(/\*\*/g, "").replace(/^\s*[-•]\s+/gm, ""));
  u.lang = "it-IT";
  const voce = speechSynthesis.getVoices().find(v => v.lang && v.lang.startsWith("it"));
  if (voce) u.voice = voce;
  u.onend = u.onerror = () => { chatLeggendo = null; chatRender(); };
  chatLeggendo = id; speechSynthesis.speak(u); chatRender();
}
async function chatManda(d){
  if (!ls.raw(TK) || !navigator.onLine) return false;
  try {
    const r = await gh(`chat/domande/${d.id}.json`, { method: "PUT",
      body: JSON.stringify({ message: "domanda " + d.ts, content: b64(JSON.stringify({ id: d.id, ts: d.ts, testo: d.testo }, null, 1)) }) });
    return r.ok || r.status === 422;
  } catch(e){ return false; }
}
async function chatInvia(){
  const testo = $("#chat-testo").value.trim();
  if (!testo){ $("#chat-testo").focus(); return; }
  if (!ls.raw(TK)){ toast("Manca la chiave (⚙︎ Impostazioni)"); return; }
  const d = { id: newId(), ts: nowIso(), testo, inviata: false };
  chatLoc.attesa.push(d); chatSalva();
  $("#chat-testo").value = ""; $("#chat-testo").blur();
  chatRender();
  d.inviata = await chatManda(d); chatSalva(); chatRender();
  if (!d.inviata) toast("Niente rete: la mando appena posso");
  chatControlla(20000);
}
async function chatControlla(dopo = 0){
  clearTimeout(chatT);
  if (dopo){ chatT = setTimeout(() => chatControlla(), dopo); return; }
  // prima rimanda le domande rimaste sul telefono
  for (const d of chatLoc.attesa.filter(x => !x.inviata)){ d.inviata = await chatManda(d); chatSalva(); }
  const j = await leggi("feedback/chat.json");
  if (j && Array.isArray(j.messaggi)){
    const prima = chatLoc.srv.length ? chatLoc.srv[chatLoc.srv.length - 1].id : "";
    chatLoc.srv = j.messaggi;
    const ultima = j.messaggi.length ? j.messaggi[j.messaggi.length - 1].id : "";
    const aperta = !$("#chat").hidden;
    if (ultima && ultima !== prima && aperta) chatLoc.letto = ultima;
    if (ultima && ultima !== prima && !aperta) toast("🌿 La nutrizionista ti ha risposto", 4000);
    chatSalva();
  }
  chatPunto(); chatRender();
  if (chatLoc.attesa.length && !document.hidden) chatT = setTimeout(() => chatControlla(), 15000);
}
function chatPunto(){
  const ultima = chatLoc.srv.length ? chatLoc.srv[chatLoc.srv.length - 1].id : "";
  $("#chat-punto").hidden = !(ultima && ultima !== chatLoc.letto);
}
$("#apri-chat").onclick = () => {
  apriBlatt("chat");
  if (chatLoc.srv.length) chatLoc.letto = chatLoc.srv[chatLoc.srv.length - 1].id;
  chatSalva(); chatPunto(); chatRender(); chatControlla();
};
$("#chat-invia").onclick = chatInvia;
$$("#chat-idee .chip").forEach(b => b.onclick = () => {
  const t = $("#chat-testo"); t.value = b.textContent.trim(); t.focus();
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && chatLoc.attesa.length) chatControlla(); });
chatPunto();
if (chatLoc.attesa.length) chatControlla();

// ---------- Aggiornamento dell'app (icona sulla schermata Home) ----------
let updZuletzt = 0;
async function updatePruefen(){
  if (Date.now() - updZuletzt < 60000) return;
  updZuletzt = Date.now();
  try {
    const r = await fetch(`index.html?t=${Date.now()}`, { cache: "no-store" });
    const m = r.ok && (await r.text()).match(/<small>v(\d+)<\/small>/);
    const neu = m ? +m[1] : 0;
    if (!(neu > VERSION)) return;
    let versucht = null; try { versucht = sessionStorage.getItem("lc.update"); } catch(e){}
    if (versucht === String(neu)) return;
    const ae = document.activeElement;
    if (document.body.classList.contains("blatt-offen") || (ae && /^(INPUT|TEXTAREA)$/.test(ae.tagName))){
      toast(`C'è la versione ${neu}: si carica alla prossima apertura`); return;
    }
    try { sessionStorage.setItem("lc.update", String(neu)); } catch(e){}
    location.replace(location.pathname + `?v=${neu}`);
  } catch(e){}
}

// ---------- Avvio ----------
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  if (segueOggi && cur !== oggi()) cur = oggi();
  updatePruefen(); flush(); carica();
});
window.addEventListener("online", () => { flush(); carica(); });
aufraeumen().then(() => { render(); renderSync(); flush(); carica(); caricaImpostazioni(); updatePruefen(); });
setInterval(() => { if (!document.hidden) carica(); }, 5 * 60000);
