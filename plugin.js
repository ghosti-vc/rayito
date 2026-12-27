const BASE = "https://rayitofilms.online";
const UA = "RayitoPlusApp/3.0.7 Electron";
const JSON_HDR = { "User-Agent": UA, "Accept": "application/json" };
const RU_HDR = { "User-Agent": UA, "Referer": "https://rumble.com/" };
const TTL = 300000;
let cache = null;
let cacheAt = 0;

function fnv(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
  return h.toString(36);
}
function slug(s) {
  const t = String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._~-]+/g, "_").replace(/^[._~-]+|[._~-]+$/g, "").slice(0, 70);
  return (t || "t") + "-" + fnv(String(s));
}
function mimeDe(u) {
  const p = String(u).split("?")[0].toLowerCase();
  if (p.endsWith(".m3u8")) return "application/vnd.apple.mpegurl";
  if (p.endsWith(".mpd")) return "application/dash+xml";
  return "video/mp4";
}
async function pedir(ruta) {
  const r = await kino.fetch(BASE + ruta, { headers: JSON_HDR, timeoutMs: 15000 });
  if (!r.ok) throw kino.error("unavailable", "HTTP " + r.status);
  return r.json();
}
async function catalogo() {
  if (cache && Date.now() - cacheAt < TTL) return cache;
  const t = await pedir("/pc/generate/movies.json");
  if (!t || !t.verify) throw kino.error("unavailable", "sin verify");
  const pelis = await pedir("/pc/movies.json?verify=" + encodeURIComponent(t.verify));
  let series = {};
  try {
    const t2 = await pedir("/pc/generate/series.json");
    if (t2 && t2.verify) series = await pedir("/pc/series.json?verify=" + encodeURIComponent(t2.verify));
  } catch (e) { series = {}; }
  const items = [];
  for (const k in pelis) {
    const m = pelis[k];
    if (!m || m.type === "banner" || k.indexOf("banner") === 0) continue;
    items.push({ id: slug(k), clave: k, titulo: m.title || k, cat: (m.category || "").toLowerCase(), anio: m.year, nota: m.rating, sin: m.description || "", pos: m.imageUrl, back: m.backgroundImageUrl, url: m.videoUrl || m.downloadUrl || "", tmdb: m.tmdbId });
  }
  const ser = [];
  for (const k in series) {
    const s = series[k];
    if (!s || s.type === "banner") continue;
    ser.push({ id: slug(k), clave: k, titulo: s.title || k, cat: (s.category || "").toLowerCase(), anio: s.year, nota: s.rating, sin: s.description || "", pos: s.imageUrl, back: s.backgroundImageUrl, tmdb: s.tmdbId, temps: s.seasons || {} });
  }
  cache = { items: items, ser: ser };
  cacheAt = Date.now();
  return cache;
}

function aItem(x) {
  const o = { id: x.id, ref: "m:" + encodeURIComponent(x.clave), title: x.titulo, kind: "movie", overview: x.sin || undefined, poster: x.pos || undefined, backdrop: x.back || undefined, year: x.anio || undefined, rating: typeof x.nota === "number" ? x.nota : undefined, genres: x.cat ? [x.cat] : undefined };
  if (x.tmdb) o.ids = { tmdb: x.tmdb };
  return o;
}
function aSerie(x) {
  const o = { id: x.id, ref: "s:" + encodeURIComponent(x.clave), title: x.titulo, kind: "series", overview: x.sin || undefined, poster: x.pos || undefined, backdrop: x.back || undefined, year: x.anio || undefined, rating: typeof x.nota === "number" ? x.nota : undefined, genres: x.cat ? [x.cat] : undefined };
  if (x.tmdb) o.ids = { tmdb: x.tmdb };
  return o;
}
const CATS = [["featured", "Destacadas"], ["action", "Acción"], ["animation", "Animación"], ["romance", "Romance"], ["horror", "Terror"], ["real_events", "Navidad"], ["christian", "Cristianas"]];

export async function home() {
  const c = await catalogo();
  const anio = new Date().getFullYear();
  const filas = [];
  const est = c.items.filter(function (m) { return m.anio === anio; }).slice(0, 30);
  if (est.length) filas.push({ id: "estrenos", title: "Estrenos " + anio, genre: "peliculas", items: est.map(aItem) });
  for (const par of CATS) {
    const l = c.items.filter(function (m) { return m.cat === par[0]; }).slice(0, 30);
    if (l.length) filas.push({ id: par[0], title: par[1], ref: "c:" + par[0], genre: "peliculas", items: l.map(aItem) });
  }
  const tod = c.items.slice(0, 30);
  if (tod.length) filas.push({ id: "todas", title: "Todas las películas", ref: "c:todas", genre: "peliculas", items: tod.map(aItem) });
  const sv = c.ser.slice(0, 30);
  if (sv.length) filas.push({ id: "series", title: "Series", ref: "c:series", genre: "series", items: sv.map(aSerie) });
  return filas;
}

export async function browse(ref, cursor) {
  const c = await catalogo();
  const desde = cursor ? (parseInt(cursor, 10) || 0) : 0;
  const p = String(ref).split(":");
  const tipo = p[0];
  const clave = p.slice(1).join(":");
  let l;
  if (tipo === "c" && clave === "series") l = c.ser.map(aSerie);
  else if (tipo === "c" && clave === "todas") l = c.items.map(aItem);
  else if (tipo === "c") l = c.items.filter(function (m) { return m.cat === clave; }).map(aItem);
  else if (tipo === "s") l = c.ser.map(aSerie);
  else l = c.items.map(aItem);
  const trozo = l.slice(desde, desde + 30);
  const out = { items: trozo };
  if (desde + 30 < l.length) out.next = String(desde + 30);
  return out;
}

export async function search(query) {
  const c = await catalogo();
  const q = String((query && query.q) || "").trim().toLowerCase();
  if (!q) return [];
  function casa(s) { return String(s || "").toLowerCase().indexOf(q) !== -1; }
  const p = c.items.filter(function (m) { return casa(m.titulo) || casa(m.sin); }).slice(0, 120).map(aItem);
  const s = c.ser.filter(function (x) { return casa(x.titulo) || casa(x.sin); }).slice(0, 60).map(aSerie);
  return p.concat(s);
}

export async function episodes(ref) {
  const c = await catalogo();
  const clave = decodeURIComponent(String(ref).replace(/^s:/, ""));
  const s = c.ser.find(function (x) { return x.clave === clave; });
  if (!s) throw kino.error("not_found");
  const eps = [];
  const temps = Object.keys(s.temps || {});
  for (const tk of temps) {
    const t = s.temps[tk];
    if (!t) continue;
    const num = Number(t.seasonNumber) || 1;
    const lista = t.episodes || {};
    for (const ek in lista) {
      const e = lista[ek];
      if (!e || !e.videoUrl) continue;
      const n = Number(e.episodeNumber) || eps.length + 1;
      eps.push({ season: num, number: n, title: e.title || ("Episodio " + n), ref: "e:" + encodeURIComponent(s.clave) + ":" + num + ":" + n, still: e.imageUrl || undefined });
    }
  }
  if (!eps.length) throw kino.error("not_found");
  const info = { title: s.titulo, overview: s.sin || undefined, poster: s.pos || undefined, backdrop: s.back || undefined, year: s.anio || undefined, rating: typeof s.nota === "number" ? s.nota : undefined };
  if (s.tmdb) info.ids = { tmdb: s.tmdb };
  return { episodes: eps, series: info };
}

function flujo(u) {
  const headers = u.indexOf("1a-1791.com") !== -1 ? RU_HDR : { "User-Agent": UA };
  return { url: u, mime: mimeDe(u), headers: headers };
}

export async function resolve(ref) {
  const r = String(ref);
  const c = await catalogo();
  if (r.indexOf("m:") === 0) {
    const clave = decodeURIComponent(r.slice(2));
    const m = c.items.find(function (x) { return x.clave === clave; });
    if (!m || !m.url) throw kino.error("not_found");
    return flujo(m.url);
  }
  if (r.indexOf("e:") === 0) {
    const p = r.split(":");
    const clave = decodeURIComponent(p[1]);
    const s = c.ser.find(function (x) { return x.clave === clave; });
    if (!s) throw kino.error("not_found");
    const t = Object.keys(s.temps || {}).map(function (k) { return s.temps[k]; }).find(function (x) { return x && Number(x.seasonNumber) === Number(p[2]); });
    const e = t && t.episodes ? Object.keys(t.episodes).map(function (k) { return t.episodes[k]; }).find(function (x) { return x && Number(x.episodeNumber) === Number(p[3]); }) : null;
    if (!e || !e.videoUrl) throw kino.error("not_found");
    return flujo(e.videoUrl);
  }
  throw kino.error("not_found");
}