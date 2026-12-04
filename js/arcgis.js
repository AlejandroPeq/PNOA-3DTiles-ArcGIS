/* ==========================================================================
   3D Tiles PNOA · Mallas realistas de ciudades (OGC 3D Tiles)
   ArcGIS Maps SDK for JavaScript 5.2 · IntegratedMesh3DTilesLayer
   ========================================================================== */

const [
  Map,
  IntegratedMesh3DTilesLayer,
  GroupLayer,
  FeatureLayer,
  Graphic,
  Point,
  Camera,
  reactiveUtils,
  WebScene,
  Portal,
  esriConfig,
  OAuthInfo,
  esriId,
  ViewshedAnalysis,
  locator,
  Basemap,
  Layer,
  IntegratedMeshLayer,
  GraphicsLayer,
  esriRequest
] = await $arcgis.import([
  "@arcgis/core/Map.js",
  "@arcgis/core/layers/IntegratedMesh3DTilesLayer.js",
  "@arcgis/core/layers/GroupLayer.js",
  "@arcgis/core/layers/FeatureLayer.js",
  "@arcgis/core/Graphic.js",
  "@arcgis/core/geometry/Point.js",
  "@arcgis/core/Camera.js",
  "@arcgis/core/core/reactiveUtils.js",
  "@arcgis/core/WebScene.js",
  "@arcgis/core/portal/Portal.js",
  "@arcgis/core/config.js",
  "@arcgis/core/identity/OAuthInfo.js",
  "@arcgis/core/identity/IdentityManager.js",
  "@arcgis/core/analysis/ViewshedAnalysis.js",
  "@arcgis/core/rest/locator.js",
  "@arcgis/core/Basemap.js",
  "@arcgis/core/layers/Layer.js",
  "@arcgis/core/layers/IntegratedMeshLayer.js",
  "@arcgis/core/layers/GraphicsLayer.js",
  "@arcgis/core/request.js"
]);

/* Provincias (2 primeros dígitos del código INE) → [provincia, comunidad autónoma] */
const PROVINCES = {
  "01": ["Araba/Álava", "País Vasco"], "02": ["Albacete", "Castilla-La Mancha"],
  "03": ["Alicante/Alacant", "Comunitat Valenciana"], "04": ["Almería", "Andalucía"],
  "05": ["Ávila", "Castilla y León"], "06": ["Badajoz", "Extremadura"],
  "07": ["Illes Balears", "Illes Balears"], "08": ["Barcelona", "Cataluña"],
  "09": ["Burgos", "Castilla y León"], "10": ["Cáceres", "Extremadura"],
  "11": ["Cádiz", "Andalucía"], "12": ["Castellón/Castelló", "Comunitat Valenciana"],
  "13": ["Ciudad Real", "Castilla-La Mancha"], "14": ["Córdoba", "Andalucía"],
  "15": ["A Coruña", "Galicia"], "16": ["Cuenca", "Castilla-La Mancha"],
  "17": ["Girona", "Cataluña"], "18": ["Granada", "Andalucía"],
  "19": ["Guadalajara", "Castilla-La Mancha"], "20": ["Gipuzkoa", "País Vasco"],
  "21": ["Huelva", "Andalucía"], "22": ["Huesca", "Aragón"], "23": ["Jaén", "Andalucía"],
  "24": ["León", "Castilla y León"], "25": ["Lleida", "Cataluña"], "26": ["La Rioja", "La Rioja"],
  "27": ["Lugo", "Galicia"], "28": ["Madrid", "Comunidad de Madrid"], "29": ["Málaga", "Andalucía"],
  "30": ["Murcia", "Región de Murcia"], "31": ["Navarra", "Comunidad Foral de Navarra"],
  "32": ["Ourense", "Galicia"], "33": ["Asturias", "Principado de Asturias"],
  "34": ["Palencia", "Castilla y León"], "35": ["Las Palmas", "Canarias"],
  "36": ["Pontevedra", "Galicia"], "37": ["Salamanca", "Castilla y León"],
  "38": ["Santa Cruz de Tenerife", "Canarias"], "39": ["Cantabria", "Cantabria"],
  "40": ["Segovia", "Castilla y León"], "41": ["Sevilla", "Andalucía"],
  "42": ["Soria", "Castilla y León"], "43": ["Tarragona", "Cataluña"], "44": ["Teruel", "Aragón"],
  "45": ["Toledo", "Castilla-La Mancha"], "46": ["Valencia/València", "Comunitat Valenciana"],
  "47": ["Valladolid", "Castilla y León"], "48": ["Bizkaia", "País Vasco"],
  "49": ["Zamora", "Castilla y León"], "50": ["Zaragoza", "Aragón"],
  "51": ["Ceuta", "Ceuta"], "52": ["Melilla", "Melilla"]
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

/* --------------------------------------------------------------------------
   Configuración
   -------------------------------------------------------------------------- */
async function fetchJson(url, what) {
  const r = await fetch(url, { cache: url.startsWith("http") ? "default" : "no-cache" });
  if (!r.ok) throw new Error(`No se pudo cargar ${what} (${r.status})`);
  return r.json();
}
const conf = await fetchJson("js/conf.json", "conf.json");
const params = new URLSearchParams(location.search);

/* --------------------------------------------------------------------------
   Geodesia: ECEF → geográficas y ondulación del geoide (rejilla EGM96)
   -------------------------------------------------------------------------- */
function ecefToGeodetic(x, y, z) {
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const e2 = f * (2 - f);
  const b = a * (1 - f);
  const ep2 = (a * a - b * b) / (b * b);
  const p = Math.hypot(x, y);
  const th = Math.atan2(z * a, p * b);
  const lat = Math.atan2(z + ep2 * b * Math.sin(th) ** 3, p - e2 * a * Math.cos(th) ** 3);
  const N = a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2);
  return {
    longitude: (Math.atan2(y, x) * 180) / Math.PI,
    latitude: (lat * 180) / Math.PI,
    height: p / Math.cos(lat) - N
  };
}

let geoidGrid = null;
function geoidHeight(lon, lat) {
  const g = geoidGrid;
  if (!g) return null;
  const x = (lon - g.lon0) / g.step;
  const y = (lat - g.lat0) / g.step;
  const j = Math.floor(x);
  const i = Math.floor(y);
  if (i < 0 || j < 0 || i >= g.nlat - 1 || j >= g.nlon - 1) return null;
  const fx = x - j;
  const fy = y - i;
  const v = g.values;
  return (
    v[i][j] * (1 - fx) * (1 - fy) + v[i][j + 1] * fx * (1 - fy) +
    v[i + 1][j] * (1 - fx) * fy + v[i + 1][j + 1] * fx * fy
  );
}

/* --------------------------------------------------------------------------
   Catálogo de ciudades: se construye leyendo el tileset raíz del servicio.
   Cada hijo del raíz apunta (content.uri) al tileset externo de una ciudad.
   -------------------------------------------------------------------------- */
function boundingCenterAndRadius(bv) {
  if (bv.box) {
    const [cx, cy, cz, ...axes] = bv.box;
    const radius = Math.max(...[0, 3, 6].map((k) => Math.hypot(axes[k], axes[k + 1], axes[k + 2])));
    return { ...ecefToGeodetic(cx, cy, cz), radius };
  }
  if (bv.sphere) {
    const [cx, cy, cz, r] = bv.sphere;
    return { ...ecefToGeodetic(cx, cy, cz), radius: r };
  }
  if (bv.region) {
    const [w, s, e, n, minH, maxH] = bv.region;
    const deg = 180 / Math.PI;
    const lat = ((s + n) / 2) * deg;
    const radius = (Math.max(e - w, n - s) * 6371000 * Math.max(Math.cos(lat / deg), 0.2)) / 2;
    return { longitude: ((w + e) / 2) * deg, latitude: lat, height: (minH + maxH) / 2, radius };
  }
  return null;
}

async function loadCatalog() {
  const root = await fetchJson(conf.service.rootTileset, "el tileset raíz del servicio");
  const names = conf.catalog?.names ?? {};
  const out = [];
  const visit = (node) => {
    const uri = node.content?.uri ?? node.content?.url;
    if (uri && /\.json(\?|$)/i.test(uri)) {
      const url = new URL(uri, conf.service.rootTileset).href;
      const id = url.split("/").filter(Boolean).at(-2); // carpeta de la ciudad
      const geo = boundingCenterAndRadius(node.boundingVolume ?? {});
      if (geo) {
        // Convención de nombre: <CCAA>_<AÑO>_<INE>_<SUFIJO>, p. ej. AND_2025_41091_SEV
        const m = /^([A-Z]+)_(\d{4})_(\d{5})_(.+)$/.exec(id);
        const ine = m?.[3] ?? "";
        const [province, region] = PROVINCES[ine.slice(0, 2)] ?? ["", m?.[1] ?? "Otras"];
        const geoid = geoidHeight(geo.longitude, geo.latitude);
        out.push({
          id,
          url,
          name: names[id] ?? (m ? `${m[4]} (INE ${ine})` : id),
          region,
          province,
          ine,
          year: m ? Number(m[2]) : null,
          center: [geo.longitude, geo.latitude],
          z: geo.height - (geoid ?? 0),
          extentRadius: geo.radius,
          geoid
        });
      }
      return; // no se desciende al tileset externo
    }
    (node.children ?? []).forEach(visit);
  };
  visit(root.root);
  out.sort((a, b) => a.region.localeCompare(b.region, "es") || a.name.localeCompare(b.name, "es"));
  return out;
}

const geoidUrl = conf.service.geoidGrid;
if (geoidUrl) {
  geoidGrid = await fetchJson(geoidUrl, "la rejilla del geoide").catch((err) => {
    console.warn(err);
    return null;
  });
}

let cities = [];
try {
  cities = await loadCatalog();
} catch (err) {
  console.error(err);
  // showAlert aún no está definido: se avisa más abajo
  cities.error = err;
}

const allCities = [...cities];

/* Modo selectivo (pruebas de rendimiento): cargar sólo algunas ciudades.
   conf.service.onlyCities = ["AND_2025_41091_SEV"]  ·  o en la URL: ?ciudades=ID1,ID2
   Se aceptan ids completos o sólo el código INE (p. ej. 41091). */
const onlyParam = params.get("ciudades") ?? params.get("ciudad");
const onlyCities = (onlyParam ? onlyParam.split(",") : conf.service.onlyCities ?? [])
  .map((s) => s.trim())
  .filter(Boolean);
let selectiveMode = onlyCities.length > 0 && !cities.error;
if (selectiveMode) {
  const wanted = (c) => onlyCities.some((k) => k === c.id || k === c.ine);
  const subset = cities.filter(wanted);
  if (subset.length) {
    cities = subset;
  } else {
    console.warn("onlyCities no coincide con ninguna ciudad del servicio:", onlyCities);
  }
}
const cityById = new globalThis.Map(cities.map((c) => [c.id, c]));

/* --------------------------------------------------------------------------
   Utilidades UI
   -------------------------------------------------------------------------- */
function showAlert(title, message, kind = "danger") {
  const alert = $("#alert");
  alert.kind = kind;
  $("#alert-title").textContent = title;
  $("#alert-message").textContent = message;
  alert.open = true;
}

if (cities.error) {
  showAlert("No se pudo leer el catálogo de ciudades", cities.error.message ?? String(cities.error));
}

function fmt(n, d = 1) {
  return Number(n).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });
}

/* --------------------------------------------------------------------------
   Escena de la organización (WebScene) o escena propia
   Si se configura una WebScene, las mallas PNOA se añaden como complemento a
   sus capas, mapa base, terreno y vista inicial.
   La URL admite ?webscene=<itemId>&portal=<url> para sobrescribir conf.json.
   -------------------------------------------------------------------------- */
const wsConf = {
  portalUrl: "https://www.arcgis.com",
  useSceneBasemap: true,
  useSceneGround: true,
  useSceneViewpoint: true,
  useSceneEnvironment: true,
  ...conf.webScene,
  ...(params.get("webscene") ? { itemId: params.get("webscene") } : {}),
  ...(params.get("portal") ? { portalUrl: params.get("portal") } : {})
};
const portalUrl = wsConf.portalUrl.replace(/\/+$/, "");

/* --------------------------------------------------------------------------
   Sesión ArcGIS (OAuth 2.0). Se registra siempre, con o sin WebScene: permite
   acceder a contenido de la organización, como el mapa base Google 3D.
   -------------------------------------------------------------------------- */
const SHARING = `${portalUrl}/sharing`;
const oauthAppId = conf.auth?.oauthAppId || wsConf.oauthAppId || "";
esriConfig.portalUrl = portalUrl;
if (wsConf.apiKey) esriConfig.apiKey = wsConf.apiKey;
if (oauthAppId) {
  // flujo por redirección (PKCE): al volver del portal, checkSignInStatus recoge el código
  esriId.registerOAuthInfos([new OAuthInfo({ appId: oauthAppId, portalUrl, popup: false, flowType: "auto" })]);
}
await esriId.checkSignInStatus(SHARING).catch(() => null);
// Vuelta del portal tras iniciar sesión: limpia los parámetros OAuth y recupera la ciudad que se estaba viendo
{
  const back = sessionStorage.getItem("pnoa-return");
  if (back != null) sessionStorage.removeItem("pnoa-return");
  const u = new URL(location.href);
  const hadOAuth = ["code", "state", "error", "error_description"].some((k) => u.searchParams.has(k)) || /access_token=/.test(u.hash);
  if (hadOAuth || back) {
    for (const k of ["code", "state", "error", "error_description"]) u.searchParams.delete(k);
    if (/access_token=|error=/.test(u.hash)) u.hash = "";
    if (back && !u.hash) u.hash = back;
    history.replaceState(null, "", u);
  }
}

let map;
let webScene = null;

if (wsConf.itemId) {
  const candidate = new WebScene({
    portalItem: { id: wsConf.itemId, portal: new Portal({ url: portalUrl }) }
  });
  try {
    await candidate.load();
    webScene = candidate;
    map = webScene;
  } catch (err) {
    console.error(err);
    showAlert(
      "No se pudo cargar la escena de la organización",
      `${err?.message ?? err}. Se muestra la escena por defecto.`
    );
  }
}

if (!map) {
  map = new Map({ basemap: conf.scene.basemap, ground: conf.scene.ground });
} else {
  if (!wsConf.useSceneBasemap || !map.basemap) map.basemap = conf.scene.basemap;
  if (!wsConf.useSceneGround) map.ground = conf.scene.ground;
}

if (!webScene || !wsConf.useSceneGround) {
  map.ground.opacity = conf.scene.groundOpacity ?? 1;
  map.ground.navigationConstraint = { type: conf.scene.navigateUnderground ? "none" : "stay-above" };
}

/* --------------------------------------------------------------------------
   Mallas 3D (3D Tiles)
   -------------------------------------------------------------------------- */
const meshCopyright = conf.app.attribution;
/* Corrección vertical: el servicio PNOA guarda alturas ortométricas en ECEF, pero 3D Tiles
   las declara elipsoidales y el SDK les resta la ondulación del geoide. Se compensa con
   elevationInfo.offset = N (EGM96) en el centro de cada ciudad. */
const withGeoid = cities.filter((c) => c.geoid != null);
const meanGeoid = withGeoid.length ? withGeoid.reduce((s, c) => s + c.geoid, 0) / withGeoid.length : 0;
function elevationInfoFor(city) {
  const h = conf.service.heightOffset;
  const offset = h === "geoid" ? (city?.geoid ?? meanGeoid) : Number(h) || 0;
  return offset ? { mode: "absolute-height", offset } : null;
}
let meshLayer;

// En modo selectivo siempre una capa por ciudad (el tileset raíz arrastraría todas)
if (conf.service.loadMode === "perCity" || selectiveMode) {
  // Una capa por ciudad: útil para activar / desactivar ciudades individualmente
  meshLayer = new GroupLayer({
    title: conf.service.layerTitle,
    visibilityMode: "independent",
    layers: cities.map(
      (c) =>
        new IntegratedMesh3DTilesLayer({
          id: c.id,
          title: c.name,
          url: c.url,
          copyright: meshCopyright,
          elevationInfo: elevationInfoFor(c)
        })
    )
  });
} else {
  // Tileset raíz: todas las ciudades en una sola capa (tilesets externos)
  meshLayer = new IntegratedMesh3DTilesLayer({
    title: conf.service.layerTitle,
    url: conf.service.rootTileset,
    copyright: meshCopyright,
    elevationInfo: elevationInfoFor(null)
  });
}
map.add(meshLayer);


/* --------------------------------------------------------------------------
   Escena
   -------------------------------------------------------------------------- */
const sceneEl = $("#scene");
const ic = conf.scene.initialCamera;
const sceneCamera = webScene && wsConf.useSceneViewpoint ? webScene.initialViewProperties?.viewpoint?.camera : null;
const initialCamera =
  sceneCamera?.clone() ??
  new Camera({
    position: { ...ic.position, spatialReference: { wkid: 4326 } },
    heading: ic.heading,
    tilt: ic.tilt
  });

/* Móvil: experiencia ligera (calidad baja, sin sombras ni herramientas de análisis) */
const isMobile = matchMedia("(max-width: 720px), (pointer: coarse) and (max-width: 1024px)").matches;
document.body.classList.toggle("mobile", isMobile);
sceneEl.qualityProfile = isMobile ? "low" : "high";
sceneEl.map = map;
sceneEl.camera = initialCamera;
await sceneEl.viewOnReady();
// Sin contorno de foco al pulsar la escena (el estilo del SDK vive dentro del shadow DOM del componente)
function noFocusRing(el) {
  const root = el.shadowRoot;
  if (!root || root.querySelector("style[data-pnoa-nofocus]")) return;
  const st = document.createElement("style");
  st.dataset.pnoaNofocus = "";
  st.textContent = `.esri-view-surface:focus, .esri-view-surface:focus-visible { outline: none !important; }
    .esri-view-surface:focus::after, .esri-view-surface:focus-visible::after,
    .esri-view-surface--inset-outline:focus::after, .esri-view-surface--inset-outline:focus-visible::after { outline: none !important; box-shadow: none !important; border: none !important; }`;
  root.append(st);
}
noFocusRing(sceneEl);
const view = sceneEl.view;

if (!webScene || !wsConf.useSceneEnvironment) {
  view.environment.lighting.directShadowsEnabled = !!conf.scene.shadows;
  view.environment.atmosphereEnabled = conf.scene.atmosphere !== false;
}
if (isMobile) {
  view.environment.lighting.directShadowsEnabled = false;
  view.environment.starsEnabled = false;
}
// Móvil: botón «Más» del dock con una hoja de herramientas (se cierra al elegir o al tocar fuera)
{
  const more = $("#more-sheet");
  const btn = $("#btn-more");
  const setMore = (open) => {
    more.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    btn.classList.toggle("active", open);
  };
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    setMore(more.hidden);
  });
  more.addEventListener("click", (e) => e.target.closest("button") && setMore(false));
  addEventListener("pointerdown", (e) => !more.hidden && !e.target.closest("#more-sheet, #btn-more") && setMore(false));
}
// Las capas de la escena de la organización conservan sus ventanas emergentes
view.popupEnabled = !!webScene;

// Los 3D Tiles sólo se dibujan en escenas globales (WGS84 / Web Mercator)
if (webScene && view.viewingMode !== "global") {
  showAlert(
    "Escena local no compatible",
    "La escena de la organización es local (proyectada): las mallas 3D Tiles requieren una escena global.",
    "warning"
  );
}

const meshLayers = meshLayer.type === "group" ? meshLayer.layers.toArray() : [meshLayer];
const failed = [];
await Promise.allSettled(
  meshLayers.map((l) =>
    l.load().catch((err) => {
      console.error(l.title, err);
      failed.push(l.title);
    })
  )
);
if (failed.length) {
  showAlert("Error al cargar 3D Tiles", `No se pudieron cargar: ${failed.join(", ")}`);
}

/* ==========================================================================
   Navegación a ciudades
   ========================================================================== */
let currentCity = null;

function cityTarget(city) {
  const cv = conf.scene.cityView;
  const scale = Math.min(cv.maxScale, Math.max(cv.minScale, city.extentRadius * cv.scaleFactor));
  return {
    center: new Point({ longitude: city.center[0], latitude: city.center[1], z: city.z }),
    scale,
    tilt: cv.tilt,
    heading: cv.heading
  };
}

/* Cabecera y barra de estado: ubicación actual */
function setLocation(city) {
  const name = city?.name ?? (selectiveMode ? "Selección" : "España");
  const detail = city
    ? [city.province, city.region].filter((v, i, a) => v && a.indexOf(v) === i).join(" · ")
    : `${cities.length} ${cities.length === 1 ? "ciudad" : "ciudades"} en 3D`;
  $("#hdr-city-name").textContent = name;
  $("#hdr-city-detail").textContent = detail;
  const pill = $("#hdr-location");
  pill.classList.remove("flash");
  void pill.offsetWidth; // reinicia la animación
  pill.classList.add("flash");
  for (const li of $$("#city-list .list-item")) li.classList.toggle("active", li.dataset.id === city?.id);
}

async function flyToCity(id, { animate = true } = {}) {
  const city = cityById.get(id);
  if (!city) return;
  currentCity = city;
  setLocation(city);
  history.replaceState(null, "", `${location.search}#ciudad=${encodeURIComponent(city.id)}`);
  if (isMobile) openSide(null);
  try {
    await view.goTo(cityTarget(city), { animate, duration: isMobile ? 2500 : 3500, easing: "in-out-expo" });
  } catch (e) {
    if (e?.name !== "AbortError") console.warn(e);
  }
}

/* ==========================================================================
   Panel izquierdo (listados)
   ========================================================================== */
const SIDES = {
  cities: { kicker: "Catálogo 3D Tiles", title: "Ciudades" },
  timeline: { kicker: "Servicio 3D Tiles", title: "Cronología de actualizaciones" },
  news: { kicker: "Actualidad PNOA", title: "Noticias del servicio" },
  info: { kicker: "Acerca de", title: "Información" }
};
let sideOpen = null;
let timelineBuilt = false;

function openSide(name) {
  const side = $("#side");
  if (!name || sideOpen === name) {
    side.hidden = true;
    sideOpen = null;
  } else {
    sideOpen = name;
    side.hidden = false;
    // en móvil, un solo panel a la vez
    if (isMobile) [...windows.keys()].forEach(closeWindow);
    $("#side-kicker").textContent = SIDES[name].kicker;
    $("#side-title").textContent = SIDES[name].title;
    for (const s of $$("[data-side]")) s.hidden = s.dataset.side !== name;
    if (name === "news") markNewsRead();
    if (name === "fbstats") globalThis.fbStatsRender?.();
    if (name === "compare") globalThis.renderSpecs?.();
    if (name === "timeline" && !timelineBuilt) {
      timelineBuilt = true;
      buildTimeline($("#timeline-body"));
    }
  }
  for (const b of $$("[data-side-open]")) b.classList.toggle("active", b.dataset.sideOpen === sideOpen);
  layoutChanged();
  // la cronología gobierna el modo evolución (al abrirla vuelve a mostrarse su panel)
  if (sideOpen === "timeline") globalThis.evoHudReset?.();
  globalThis.evoSync?.();
}
$$("[data-side-open]").forEach((b) => b.addEventListener("click", () => openSide(b.dataset.sideOpen)));
$("#side-close").addEventListener("click", () => openSide(null));
// Ampliar el panel: un único nivel y vuelta al ancho normal
$("#side-expand").addEventListener("click", () => {
  const wide = $("#side").classList.toggle("wide");
  const b = $("#side-expand");
  b.setAttribute("aria-pressed", String(wide));
  b.title = wide ? "Volver al ancho normal" : "Ampliar panel";
  b.querySelector("calcite-icon").icon = wide ? "chevrons-left" : "chevrons-right";
  setTimeout(layoutChanged, 260);
});

/* La interfaz flota sobre la escena: se ajusta el padding de la vista y se centra el dock */
function layoutChanged() {
  const hdr = $("#app-header").offsetHeight;
  const sideW = sideOpen && innerWidth > 720 ? $("#side").offsetWidth : 0;
  const bottom = $("#dock").offsetHeight + 40;
  const sceneBEl = $("#scene-b");
  if (document.body.classList.contains("cmp-split") && sceneBEl) {
    // Lado a lado: dos vistas de igual tamaño a la derecha del panel, con la misma cámara
    const half = (innerWidth - sideW) / 2;
    Object.assign(sceneEl.style, { left: `${sideW}px`, width: `${half}px` });
    Object.assign(sceneBEl.style, { left: `${sideW + half}px`, width: `${half}px` });
    document.body.style.setProperty("--cmp-left", `${sideW}px`);
    document.body.style.setProperty("--cmp-half", `${half}px`);
    view.padding = { top: hdr, left: 0, bottom };
    if (sceneBEl.view) sceneBEl.view.padding = { top: hdr, left: 0, bottom };
  } else {
    Object.assign(sceneEl.style, { left: "", width: "" });
    view.padding = { top: hdr, left: sideW, bottom };
  }
  $("#dock").style.left = sideW ? `calc(${sideW}px + (100vw - ${sideW}px) / 2)` : "50%";
  document.body.style.setProperty("--side-gap", `${sideW}px`);
}
addEventListener("resize", layoutChanged);

/* Lista de ciudades */
let cityDates = null; // última actualización y estado de cada malla (se rellenan al leer el servicio)
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
function buildCityList() {
  const list = $("#city-list");
  const q = norm($("#city-filter").value.trim());
  list.innerHTML = "";
  let region = null;
  const shown = cities.filter((c) => !q || norm(`${c.name} ${c.province} ${c.region} ${c.ine} ${c.id}`).includes(q));
  for (const c of shown) {
    if (c.region !== region) {
      region = c.region;
      const g = document.createElement("li");
      g.className = "list-group";
      g.textContent = `${region} · ${shown.filter((x) => x.region === region).length}`;
      list.append(g);
    }
    const li = document.createElement("li");
    li.className = "list-item" + (currentCity?.id === c.id ? " active" : "");
    li.dataset.id = c.id;
    li.setAttribute("role", "option");
    li.tabIndex = 0;
    li.innerHTML = `<b></b><small></small><span class="go"><calcite-icon icon="plane" scale="s"></calcite-icon></span>`;
    li.querySelector("b").textContent = c.name;
    const info = cityDates?.get(c.id);
    li.querySelector("small").textContent = [
      c.province,
      c.ine && `INE ${c.ine}`,
      info?.updated ? `act. ${fmtDate(info.updated)}` : c.year
    ]
      .filter(Boolean)
      .join(" · ");
    if (info && !info.ok) {
      const bdg = document.createElement("i");
      bdg.className = "tl-badge err";
      bdg.textContent = "sin servicio";
      bdg.title = statusText(info);
      li.querySelector("b").append(" ", bdg);
    }
    li.addEventListener("click", () => flyToCity(c.id));
    li.addEventListener("keydown", (e) => e.key === "Enter" && flyToCity(c.id));
    list.append(li);
  }
  if (!shown.length) {
    const li = document.createElement("li");
    li.className = "side-foot";
    li.textContent = "Ninguna ciudad coincide con el filtro.";
    list.append(li);
  }
}
$("#city-filter").addEventListener("input", buildCityList);
buildCityList();

/* ==========================================================================
   Capas y escena
   ========================================================================== */
// Ventana "Capas": dos pestañas, mapas base (filtrables) y capas de la escena
function buildLayers(body) {
  body.innerHTML = `
    <div class="tabs" role="tablist">
      <button role="tab" class="tab on" data-tab="basemaps" aria-selected="true" type="button">Mapas base</button>
      <button role="tab" class="tab" data-tab="layers" aria-selected="false" type="button">Capas</button>
    </div>
    <div class="tab-panel" data-panel="basemaps">
      <div class="tab-tools">
        <div class="search-box mini"><calcite-icon icon="filter" scale="s"></calcite-icon>
          <input type="search" data-a="bm-filter" placeholder="Filtrar mapas base…" autocomplete="off" /></div>
      </div>
      <!-- el componente del SDK sólo aporta el catálogo del portal; se pinta una cuadrícula propia -->
      <arcgis-basemap-gallery reference-element="scene" class="bm-source" aria-hidden="true"></arcgis-basemap-gallery>
      <div class="bm-grid-wrap" data-a="bm-grid"><p class="muted tab-empty">Cargando mapas base…</p></div>
      <p class="muted tab-empty" data-a="bm-empty" hidden>Ningún mapa base coincide con el filtro.</p>
    </div>
    <div class="tab-panel" data-panel="layers" hidden>
      <p class="bm-group lyr-h">Capas de la escena</p>
      <arcgis-layer-list reference-element="scene" drag-enabled visibility-appearance="checkbox"></arcgis-layer-list>
      <p class="bm-group lyr-h">Capas del mapa base<span data-a="bm-title"></span></p>
      <arcgis-basemap-layer-list reference-element="scene" visibility-appearance="checkbox"></arcgis-basemap-layer-list>
      <p class="lyr-note">Los edificios 3D de los mapas base se cargan apagados: actívalos aquí si los necesitas.</p>
    </div>`;
  for (const t of body.querySelectorAll(".tab"))
    t.addEventListener("click", () => {
      for (const o of body.querySelectorAll(".tab")) {
        o.classList.toggle("on", o === t);
        o.setAttribute("aria-selected", String(o === t));
      }
      for (const p of body.querySelectorAll(".tab-panel")) p.hidden = p.dataset.panel !== t.dataset.tab;
    });
  // Galería en cuadrícula: catálogo del portal (vía el componente), agrupado en 3D y 2D, con filtro
  const gallery = body.querySelector("arcgis-basemap-gallery");
  const grid = body.querySelector('[data-a="bm-grid"]');
  const input = body.querySelector('[data-a="bm-filter"]');
  const norm = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const titleOf = (bm) => bm.portalItem?.title ?? bm.title;
  const is3D = (bm) => bm.portalItem?.type === "Web Scene" || /-3d$/.test(bm.id ?? "") || !!bm.baseLayers?.some?.((l) => l.type === "scene");
  const isActive = (bm) => {
    const cur = map.basemap;
    if (!cur) return false;
    if (cur === bm || (cur.portalItem?.id && cur.portalItem.id === bm.portalItem?.id)) return true;
    return norm(cur.title) === norm(titleOf(bm)) && is3D(cur) === is3D(bm);
  };
  let all = [];
  const render = () => {
    const q = norm(input.value.trim());
    const shown = all.filter((bm) => !q || norm(titleOf(bm)).includes(q));
    body.querySelector('[data-a="bm-empty"]').hidden = shown.length > 0 || !all.length;
    const card = (bm) => {
      const i = all.indexOf(bm);
      const thumb = bm.thumbnailUrl ?? bm.portalItem?.thumbnailUrl ?? "";
      const on = isActive(bm);
      return `<button type="button" class="bm-card${on ? " on" : ""}" data-i="${i}" title="${esc(titleOf(bm))}" aria-pressed="${on}">
        <span class="bm-thumb" style="background-image:url('${esc(thumb)}')">${is3D(bm) ? '<i class="bm-3d">3D</i>' : ""}</span>
        <span class="bm-name">${esc(titleOf(bm))}</span></button>`;
    };
    const group = (label, list) => (list.length ? `<p class="bm-group">${label}<span>${list.length}</span></p><div class="bm-grid">${list.map(card).join("")}</div>` : "");
    grid.innerHTML = group("Mapas base 3D", shown.filter(is3D)) + group("Mapas base 2D", shown.filter((x) => !is3D(x)));
  };
  grid.addEventListener("click", (e) => {
    const b = e.target.closest(".bm-card");
    if (!b) return;
    map.basemap = all[+b.dataset.i];
    render();
  });
  let timer = null;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(render, 120);
  });
  const handles = [];
  (async () => {
    await gallery.componentOnReady();
    await reactiveUtils.whenOnce(() => gallery.source?.state === "ready");
    const sync = () => {
      all = gallery.source.basemaps.toArray();
      render();
    };
    sync();
    handles.push(reactiveUtils.watch(() => gallery.source?.basemaps?.length, sync));
    handles.push(reactiveUtils.watch(() => map.basemap, render));
    handles.push(
      reactiveUtils.watch(
        () => map.basemap?.title,
        (t) => (body.querySelector('[data-a="bm-title"]').textContent = t ?? ""),
        { initial: true }
      )
    );
  })().catch((err) => {
    console.warn("Galería de mapas base", err);
    grid.innerHTML = `<p class="notice err">No se pudo cargar la galería de mapas base.</p>`;
  });
  return () => {
    clearTimeout(timer);
    handles.forEach((h) => h.remove());
  };
}

/* ==========================================================================
   Ventanas flotantes (arrastrables)
   ========================================================================== */
const windows = new globalThis.Map();
let zTop = 22;

function focusWindow(w) {
  for (const x of $$(".fw")) x.classList.remove("focused");
  w.classList.add("focused");
  w.style.zIndex = ++zTop;
}

function openWindow(key, { kicker, title, wide = false, build }) {
  // interfaz limpia: una sola ventana flotante a la vez
  if (isMobile && sideOpen) openSide(null);
  for (const k of [...windows.keys()]) if (k !== key) closeWindow(k);
  if (windows.has(key)) {
    const w = windows.get(key).el;
    w.classList.remove("min");
    focusWindow(w);
    return w;
  }
  const w = document.createElement("section");
  w.className = `fw${wide ? " wide" : ""}`;
  w.setAttribute("role", "dialog");
  w.setAttribute("aria-label", title);
  w.innerHTML = `
    <header class="fw-head">
      <span class="fw-grip" aria-hidden="true"></span>
      <span class="fw-titles"><span class="fw-kicker"></span><span class="fw-title"></span></span>
      <button class="icon-btn" data-act="min" type="button" title="Minimizar"><calcite-icon icon="minus" scale="s"></calcite-icon></button>
      <button class="icon-btn" data-act="close" type="button" title="Cerrar"><calcite-icon icon="x" scale="s"></calcite-icon></button>
    </header>
    <div class="fw-body"></div>`;
  w.querySelector(".fw-kicker").textContent = kicker;
  w.querySelector(".fw-title").textContent = title;
  $("#windows").append(w);

  // Posición inicial: en cascada a la derecha, bajo la cabecera
  const n = windows.size;
  w.style.left = `${Math.max(8, innerWidth - w.offsetWidth - 78 - n * 30)}px`;
  w.style.top = `${$("#app-header").offsetHeight + 16 + n * 30}px`;

  const cleanup = build(w.querySelector(".fw-body"), w);
  windows.set(key, { el: w, cleanup });
  focusWindow(w);
  syncToolButtons();

  w.addEventListener("pointerdown", () => focusWindow(w));
  w.querySelector('[data-act="close"]').addEventListener("click", () => closeWindow(key));
  w.querySelector('[data-act="min"]').addEventListener("click", () => w.classList.toggle("min"));

  // Arrastre por la barra de título
  const head = w.querySelector(".fw-head");
  head.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    const r = w.getBoundingClientRect();
    const dx = e.clientX - r.left;
    const dy = e.clientY - r.top;
    head.setPointerCapture(e.pointerId);
    const move = (ev) => {
      w.style.left = `${Math.min(Math.max(ev.clientX - dx, 0), innerWidth - 60)}px`;
      w.style.top = `${Math.min(Math.max(ev.clientY - dy, 0), innerHeight - 40)}px`;
    };
    const up = () => {
      head.removeEventListener("pointermove", move);
      head.removeEventListener("pointerup", up);
    };
    head.addEventListener("pointermove", move);
    head.addEventListener("pointerup", up);
  });
  return w;
}

function closeWindow(key) {
  const entry = windows.get(key);
  if (!entry) return;
  try {
    entry.cleanup?.();
  } catch (e) {
    console.warn(e);
  }
  entry.el.remove();
  windows.delete(key);
  syncToolButtons();
}

// Herramientas que dibujan sobre la escena (las que borra "Limpiar")
const SCENE_TOOLS = new Set(["distance", "area", "volume", "profile", "los", "viewshed", "slice", "shadow"]);
function syncToolButtons() {
  for (const b of $$("[data-tool]")) b.classList.toggle("active", windows.has(b.dataset.tool));
  // la herramienta padre se ilumina si alguna de sus hijas está abierta
  for (const p of $$("[data-tray]")) {
    const any = $$(`[data-tray-panel="${p.dataset.tray}"] [data-tool]`).some((b) => windows.has(b.dataset.tool));
    p.classList.toggle("active", any);
  }
  // "Limpiar" sólo aparece cuando hay análisis o mediciones dibujados en la escena
  const onScene = [...windows.keys()].filter((k) => SCENE_TOOLS.has(k));
  $("#btn-clear").hidden = !onScene.length;
  $("#clear-count").textContent = onScene.length > 1 ? onScene.length : "";
}

/* ==========================================================================
   Herramientas de medición y análisis
   ========================================================================== */
const TOOLS = {
  distance: { kicker: "Medición 3D", title: "Distancia", tag: "arcgis-direct-line-measurement-3d" },
  area: { kicker: "Medición 3D", title: "Área", tag: "arcgis-area-measurement-3d" },
  volume: { kicker: "Medición 3D", title: "Volumen", tag: "arcgis-volume-measurement" },
  profile: {
    kicker: "Medición 3D",
    title: "Perfil de elevación",
    tag: "arcgis-elevation-profile",
    wide: true,
    // perfil "scene": muestrea todo lo que se ve en la escena (mallas 3D incluidas); "ground", sólo el terreno
    setup: async (el) => {
      const [LineScene, LineGround] = await $arcgis.import([
        "@arcgis/core/analysis/ElevationProfile/ElevationProfileLineScene.js",
        "@arcgis/core/analysis/ElevationProfile/ElevationProfileLineGround.js"
      ]);
      await el.componentOnReady();
      el.analysis.profiles.removeAll();
      el.analysis.profiles.addMany([
        new LineScene({ title: "Edificios y terreno (malla 3D)", color: "#2ee6c8" }),
        new LineGround({ title: "Terreno", color: "#e9d2a6" })
      ]);
    }
  },
  los: { kicker: "Análisis 3D", title: "Línea de visión", tag: "arcgis-line-of-sight" },
  slice: { kicker: "Análisis 3D", title: "Corte", tag: "arcgis-slice" },
  daylight: { kicker: "Entorno", title: "Sol y sombras", tag: "arcgis-daylight", attrs: { "date-or-season": "date", "play-speed-multiplier": "2" } },
  shadow: { kicker: "Entorno", title: "Proyección de sombras", tag: "arcgis-shadow-cast" },
  weather: { kicker: "Entorno", title: "Meteorología", tag: "arcgis-weather" },
  viewshed: { kicker: "Análisis 3D", title: "Cuenca visual", build: buildViewshed },
  layers: { kicker: "Escena", title: "Mapas base y capas", build: (b) => buildLayers(b) },
  feedback: { kicker: "Tu opinión", title: "Enviar feedback", build: buildFeedback },
  capture: { kicker: "Captura", title: "Imagen de la escena", wide: true, build: (b) => buildCapture(b) }
};

function openTool(key, { toggle = true } = {}) {
  if (windows.has(key) && toggle) return closeWindow(key);
  const t = TOOLS[key];
  openWindow(key, {
    kicker: t.kicker,
    title: t.title,
    wide: t.wide,
    build:
      t.build ??
      ((body) => {
        const el = document.createElement(t.tag);
        el.setAttribute("reference-element", "scene");
        for (const [k, v] of Object.entries(t.attrs ?? {})) el.setAttribute(k, v);
        if (t.props) Object.assign(el, t.props);
        body.append(el);
        t.setup?.(el).catch((err) => console.warn(`[${key}]`, err));
        // al quitar el componente del DOM se destruye y retira su análisis de la vista
        return () => el.remove();
      })
  });
}

$$("[data-tool]").forEach((b) =>
  b.addEventListener("click", () => {
    openTool(b.dataset.tool);
    closeTrays();
  })
);
$("#btn-clear").addEventListener("click", () => [...windows.keys()].filter((k) => SCENE_TOOLS.has(k)).forEach(closeWindow));
$("#btn-feedback-top").addEventListener("click", () => openTool("feedback", { toggle: false }));

/* Herramienta padre: abre su bandeja de herramientas */
function closeTrays(except) {
  for (const p of $$("[data-tray-panel]")) if (p.dataset.trayPanel !== except) p.hidden = true;
  for (const b of $$("[data-tray]")) if (b.dataset.tray !== except) b.setAttribute("aria-expanded", "false");
}
$$("[data-tray]").forEach((b) =>
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    const panel = $(`[data-tray-panel="${b.dataset.tray}"]`);
    closeTrays(b.dataset.tray);
    panel.hidden = !panel.hidden;
    b.setAttribute("aria-expanded", String(!panel.hidden));
  })
);
addEventListener("pointerdown", (e) => {
  if (!e.target.closest(".dock-parent") && $("#tour").hidden) closeTrays();
});
addEventListener("keydown", (e) => e.key === "Escape" && closeTrays());

/* Cuenca visual (ViewshedAnalysis del núcleo) */
function buildViewshed(body) {
  const analysis = new ViewshedAnalysis();
  view.analyses.add(analysis);
  let abort = null;
  body.innerHTML = `
    <div class="fw-pad">
      <p>Pulsa <b>Nueva cuenca visual</b>, haz clic en la escena para situar el observador y otro clic para fijar la dirección.
        Verde: visible · rojo: oculto.</p>
      <p>Al fijarla queda en edición. Para modificarla después, pulsa <b>Editar</b> en el listado y arrastra los
        manipuladores para mover el observador, girar la mirada o ampliar la distancia y la apertura del campo de visión.</p>
      <div class="btn-row">
        <button class="btn btn-solid" data-a="new" type="button">Nueva cuenca visual</button>
        <button class="btn" data-a="clear" type="button">Borrar</button>
      </div>
      <p class="muted" data-a="count">0 cuencas visuales</p>
      <ul class="vs-list" data-a="list"></ul>
    </div>`;
  // Listado de cuencas: cada una se puede seleccionar para editarla o eliminar
  const list = body.querySelector('[data-a="list"]');
  const renderList = async () => {
    const n = analysis.viewsheds.length;
    body.querySelector('[data-a="count"]').textContent = `${n} ${n === 1 ? "cuenca visual" : "cuencas visuales"}`;
    const av = await avPromise;
    list.innerHTML = analysis.viewsheds
      .toArray()
      .map((v, i) => `<li class="${av.selectedViewshed === v ? "sel" : ""}"><span>Cuenca ${i + 1} · ${Math.round(v.farDistance)} m · ${Math.round(v.horizontalFieldOfView)}°</span>
        <button class="btn" data-edit="${i}" type="button">${av.selectedViewshed === v ? "Editando" : "Editar"}</button>
        <button class="btn" data-del="${i}" type="button" aria-label="Eliminar cuenca ${i + 1}">✕</button></li>`)
      .join("");
  };
  list.addEventListener("click", async (e) => {
    const av = await avPromise;
    const b = e.target.closest("button");
    if (!b) return;
    const v = analysis.viewsheds.at(Number(b.dataset.edit ?? b.dataset.del));
    if (b.dataset.del != null) analysis.viewsheds.remove(v);
    else av.selectedViewshed = v;
    renderList();
  });
  analysis.viewsheds.on("change", renderList);
  // Vista del análisis interactiva: las cuencas se seleccionan con un clic y se editan
  // (posición, dirección, distancia y apertura) con los manipuladores en la escena
  const avPromise = view.whenAnalysisView(analysis).then((av) => {
    av.interactive = true;
    reactiveUtils.watch(() => [av.selectedViewshed, av.selectedViewshed?.farDistance, av.selectedViewshed?.horizontalFieldOfView], renderList);
    return av;
  });
  body.querySelector('[data-a="new"]').addEventListener("click", async () => {
    abort?.abort();
    abort = new AbortController();
    const av = await avPromise;
    const signal = abort.signal;
    const before = analysis.viewsheds.length;
    // createViewsheds encadena cuencas sin fin: tras fijar observador (1.er clic, que la crea)
    // y dirección (2.º clic) de UNA, se termina la creación y queda seleccionada para editarla.
    // La herramienta de creación consume el evento click de la vista: se escuchan los punteros.
    let down = null;
    const onDown = (e) => (down = { x: e.clientX, y: e.clientY, n: analysis.viewsheds.length });
    const onUp = (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return; // arrastre = navegación
      if (down.n <= before) return; // este clic ha situado el observador
      setTimeout(() => {
        if (signal.aborted) return;
        abort.abort();
        av.selectedViewshed = analysis.viewsheds.at(-1);
      }, 50);
    };
    sceneEl.addEventListener("pointerdown", onDown, true);
    sceneEl.addEventListener("pointerup", onUp, true);
    signal.addEventListener("abort", () => {
      sceneEl.removeEventListener("pointerdown", onDown, true);
      sceneEl.removeEventListener("pointerup", onUp, true);
    });
    av.createViewsheds(signal).catch(() => {});
  });
  body.querySelector('[data-a="clear"]').addEventListener("click", () => {
    abort?.abort();
    analysis.viewsheds.removeAll();
  });
  return () => {
    abort?.abort();
    view.analyses.remove(analysis);
  };
}

/* ==========================================================================
   Fechas y estado del servicio (sin procesos externos: sólo lo que dice el servidor)
   · Última actualización: fecha de modificación (Last-Modified) del tileset de cada
     ciudad. Es lo único que publica el servidor: no hay fecha de alta.
   · Estado: el tileset de la ciudad responde correctamente (HTTP 2xx) o no.
   ========================================================================== */
let datesPromise = null;
function loadServiceDates() {
  datesPromise ??= (async () => {
    const checked = new Date();
    const all = await Promise.all(
      allCities.map(async (c) => {
        try {
          const r = await fetch(c.url, { method: "HEAD", cache: "no-cache" });
          const lm = r.headers.get("last-modified");
          const d = lm ? new Date(lm) : null;
          return { city: c, updated: d && !isNaN(d) ? d : null, ok: r.ok, code: r.status };
        } catch {
          return { city: c, updated: null, ok: false, code: 0 };
        }
      })
    );
    const rows = all.filter((r) => r.updated).sort((a, b) => a.updated - b.updated);
    const byId = new globalThis.Map(all.map((r) => [r.city.id, r]));
    const failing = all.filter((r) => !r.ok);
    return { rows, byId, failing, total: all.length, checked };
  })();
  return datesPromise;
}
const statusText = (r) => (r.ok ? "Se sirve correctamente" : r.code ? `El tileset responde con error HTTP ${r.code}` : "El tileset no responde");

/* Cobertura municipal: municipios distintos (código INE) con malla frente al total de
   municipios de España, por comunidad autónoma y por provincia (límites municipales del
   IGN). Los códigos 53xxx de la capa son territorios compartidos (comunidades de
   pastos, condominios), no municipios: se excluyen (total = 8.132, como el INE). */
const NUTS2 = {
  ES11: "Galicia", ES12: "Principado de Asturias", ES13: "Cantabria", ES21: "País Vasco", ES22: "Comunidad Foral de Navarra",
  ES23: "La Rioja", ES24: "Aragón", ES30: "Comunidad de Madrid", ES41: "Castilla y León", ES42: "Castilla-La Mancha",
  ES43: "Extremadura", ES51: "Cataluña", ES52: "Comunitat Valenciana", ES53: "Illes Balears", ES61: "Andalucía",
  ES62: "Región de Murcia", ES63: "Ciudad de Ceuta", ES64: "Ciudad de Melilla", ES70: "Canarias"
};
const muniUrl = () => conf.evolution?.municipalitiesUrl ?? "https://services1.arcgis.com/nCKYwcSONQTkPA4K/arcgis/rest/services/muni/FeatureServer/0";
const MUNI_WHERE = "NATLEVNAME='Municipio' AND codine NOT LIKE '53%'";
let muniPromise = null;
function loadMuniStats() {
  muniPromise ??= (async () => {
    const q = (params) => fetch(`${muniUrl()}/query`, { method: "POST", body: new URLSearchParams({ f: "json", ...params }) }).then((r) => r.json());
    const count = JSON.stringify([{ statisticType: "count", onStatisticField: "OBJECTID", outStatisticFieldName: "n" }]);
    const codes = [...new Set(allCities.map((c) => c.ine).filter(Boolean))];
    const [byRegion, byProv, served] = await Promise.all([
      q({ where: MUNI_WHERE, outStatistics: count, groupByFieldsForStatistics: "CODNUT2" }),
      q({ where: MUNI_WHERE, outStatistics: count, groupByFieldsForStatistics: "SUBSTRING(codine,1,2)" }),
      codes.length ? q({ where: `codine IN (${codes.map((c) => `'${c}'`).join(",")})`, outFields: "codine,CODNUT2", returnGeometry: "false" }) : { features: [] }
    ]);
    if (byRegion.error || byProv.error) throw new Error((byRegion.error ?? byProv.error).message);
    const regions = (byRegion.features ?? []).map((f) => ({ code: f.attributes.CODNUT2, name: NUTS2[f.attributes.CODNUT2] ?? f.attributes.CODNUT2, total: f.attributes.n, served: 0, meshes: 0 }));
    const provField = byProv.fields?.find((f) => f.name !== "n")?.name ?? "EXPR_1";
    const provinces = (byProv.features ?? []).map((f) => {
      const code = f.attributes[provField];
      return { code, name: PROVINCES[code]?.[0] ?? code, region: PROVINCES[code]?.[1] ?? "", total: f.attributes.n, served: 0, meshes: 0 };
    });
    const regByCode = new globalThis.Map(regions.map((g) => [g.code, g]));
    const provByCode = new globalThis.Map(provinces.map((g) => [g.code, g]));
    const regionOfIne = new globalThis.Map();
    for (const f of served.features ?? []) {
      regionOfIne.set(f.attributes.codine, f.attributes.CODNUT2);
      const g = regByCode.get(f.attributes.CODNUT2);
      if (g) g.served++;
      const p = provByCode.get(f.attributes.codine.slice(0, 2));
      if (p) p.served++;
    }
    // mallas (una ciudad puede tener varias en un mismo municipio)
    for (const c of allCities) {
      if (!c.ine) continue;
      const g = regByCode.get(regionOfIne.get(c.ine));
      if (g) g.meshes++;
      const p = provByCode.get(c.ine.slice(0, 2));
      if (p) p.meshes++;
    }
    const total = regions.reduce((a, g) => a + g.total, 0);
    return { total, served: regionOfIne.size, regions, provinces };
  })();
  muniPromise.catch(() => (muniPromise = null));
  return muniPromise;
}
const fmtPct = (part, total) => {
  const p = total ? (part / total) * 100 : 0;
  return p.toLocaleString("es-ES", { minimumFractionDigits: p < 10 ? 2 : 1, maximumFractionDigits: p < 10 ? 2 : 1 });
};
const fmtInt = (n) => n.toLocaleString("es-ES");

const fmtDate = (d, opts = { day: "numeric", month: "short", year: "numeric" }) => d.toLocaleDateString("es-ES", opts);
const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const capFirst = (t) => t.replace(/^./, (c) => c.toUpperCase());
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const hhmm = (d) => d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });

/* ==========================================================================
   Cronología: mallas servidas según la fecha de su última actualización
   ========================================================================== */
function buildTimeline(body) {
  body.innerHTML = `<div class="tl"><p class="muted">Consultando el servicio…</p></div>`;
  const tip = document.createElement("div");
  tip.className = "tl-tip";
  tip.hidden = true;
  document.body.append(tip);

  loadServiceDates().then(({ rows, failing, total, checked }) => {
    const root = body.querySelector(".tl");
    if (!rows.length) {
      root.innerHTML = `<p class="notice err">No se pudieron leer las fechas del servicio.</p>`;
      return;
    }
    // Meses desde la actualización más antigua hasta hoy
    const months = [];
    const d = new Date(rows[0].updated.getFullYear(), rows[0].updated.getMonth(), 1);
    for (const end = new Date(); d <= end; d.setMonth(d.getMonth() + 1)) months.push({ key: monthKey(d), date: new Date(d), items: [] });
    const byKey = Object.fromEntries(months.map((m) => [m.key, m]));
    for (const r of rows) byKey[monthKey(r.updated)]?.items.push(r);
    let acc = 0;
    for (const m of months) m.cum = acc += m.items.length;
    const last = rows.at(-1);
    const muniCount = new Set(rows.map((r) => r.city.ine).filter(Boolean)).size;
    const recent = rows.filter((r) => Date.now() - r.updated < 90 * 864e5).length;

    root.innerHTML = `
      <div class="tl-kpis">
        <div><b>${rows.length}</b><span>mallas servidas</span></div>
        <div data-a="muni-kpi"><b>${muniCount}</b><span>municipios con malla</span></div>
        <div title="${esc(last.city.name)}"><b>${fmtDate(last.updated, { day: "numeric", month: "short" })}</b><span>última actualización</span></div>
        <div class="tl-status ${failing.length ? "bad" : "ok"}" title="Comprobado a las ${hhmm(checked)}"><b><i></i>${total - failing.length}<small>/${total}</small></b><span>se sirven bien</span></div>
      </div>
      <button class="tl-hero" type="button" data-a="play3d">
        <svg class="tl-hero-spark" aria-hidden="true"></svg>
        <span class="tl-hero-txt">
          <span class="tl-hero-kicker">Experiencia 3D</span>
          <span class="tl-hero-title">Evolución del servicio</span>
          <span class="tl-hero-sub">${rows.length} mallas · ${recent} actualizadas en 90 días</span>
        </span>
        <span class="tl-hero-play"><calcite-icon icon="play" scale="m"></calcite-icon></span>
      </button>
      <div class="tl-tabs" role="tablist" aria-label="Detalle de la cronología">
        <button role="tab" type="button" data-tab="month" aria-selected="true">Evolución</button>
        <button role="tab" type="button" data-tab="regions" aria-selected="false">Cobertura</button>
        <button role="tab" type="button" data-tab="list" aria-selected="false">Ciudades</button>
      </div>
      <section class="tl-pane" data-pane="month" role="tabpanel">
        <p class="tl-chart-title">Mallas por mes de su última actualización</p>
        <svg class="tl-bars" role="img" aria-label="Mallas servidas por mes de su última actualización"></svg>
        <p class="tl-chart-title" style="margin-top:10px">Mallas servidas · acumulado por fecha de su versión actual</p>
        <svg class="tl-cum" role="img" aria-label="Acumulado de mallas servidas por fecha de su versión actual"></svg>
        <div class="btn-row"><span class="muted tl-hint">Pulsa un mes para ver sus ciudades</span><span class="spacer"></span><button class="link" type="button" data-a="table">Ver como tabla</button></div>
        <div data-a="detail"></div>
        <p class="tl-note">Cada malla cuenta en el mes de su <b>última actualización</b> (fecha de modificación de su <em>tileset</em> en el servidor del IGN).
          El servidor no publica la fecha de alta: si una malla se republica, pasa al mes de su nueva versión.</p>
      </section>
      <section class="tl-pane" data-pane="regions" role="tabpanel" hidden>
        <div class="tl-cov" data-a="cov"><p class="muted">Consultando los municipios de España…</p></div>
      </section>
      <section class="tl-pane" data-pane="list" role="tabpanel" hidden>
        <div class="tl-health ${failing.length ? "bad" : "ok"}"><i></i><span>${
          failing.length
            ? `<b>${plural(failing.length, "malla no se sirve", "mallas no se sirven")} correctamente</b>: ${failing.map((r) => `${esc(r.city.name)} (${r.code ? `HTTP ${r.code}` : "sin respuesta"})`).join(", ")}`
            : `<b>Las ${total} mallas se sirven correctamente</b>`
        } · comprobado a las ${hhmm(checked)}</span></div>
        <div class="tl-all">${[...months]
          .reverse()
          .filter((m) => m.items.length)
          .map(
            (m, k) => `<details class="tl-month" data-i="${months.indexOf(m)}"${k === 0 ? " open" : ""}>
              <summary><h4>${capFirst(fmtDate(m.date, { month: "long", year: "numeric" }))}<span>${plural(m.items.length, "malla", "mallas")}</span></h4></summary>
              <ul class="tl-list">${[...m.items]
                .reverse()
                .map(
                  (r) => `<li data-id="${esc(r.city.id)}"><span>${esc(r.city.name)}<em>${esc(r.city.province ?? "")}${
                    r.ok ? "" : ` <i class="tl-badge err" title="${statusText(r)}">sin servicio</i>`
                  }</em></span><small>act. ${fmtDate(r.updated)}</small></li>`
                )
                .join("")}</ul></details>`
          )
          .join("")}</div>
        <p class="tl-note"><b>Última actualización</b>: fecha de modificación del <em>tileset</em> de cada ciudad en el servidor del IGN.
          <b>Estado</b>: el <em>tileset</em> responde correctamente al abrir esta página.</p>
      </section>`;

    // Pestañas
    const tabs = [...root.querySelectorAll(".tl-tabs [data-tab]")];
    const showTab = (name) => {
      for (const t of tabs) t.setAttribute("aria-selected", String(t.dataset.tab === name));
      for (const p of root.querySelectorAll(".tl-pane")) p.hidden = p.dataset.pane !== name;
    };
    for (const t of tabs) t.addEventListener("click", () => { tip.hidden = true; showTab(t.dataset.tab); });

    // Mini gráfico del acumulado en la tarjeta de la evolución
    {
      const sw = 120, sh = 44;
      const sp = months.map((m, i) => [(i / Math.max(months.length - 1, 1)) * sw, sh - 3 - (m.cum / rows.length) * (sh - 8)]);
      const sl = sp.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
      const sv = root.querySelector(".tl-hero-spark");
      sv.setAttribute("viewBox", `0 0 ${sw} ${sh}`);
      sv.setAttribute("preserveAspectRatio", "none");
      sv.innerHTML = `<path class="a" d="${sl}L${sw},${sh}L0,${sh}Z"/><path class="l" d="${sl}"/>`;
    }

    // Gráficos al ancho real del panel (se redibujan al ampliar o reducir): el texto no se deforma
    const s1 = root.querySelector(".tl-bars");
    const s2 = root.querySelector(".tl-cum");
    let selected = null;
    let lastW = 0;
    const drawCharts = () => {
    const W = Math.round(s1.getBoundingClientRect().width);
    if (!W || W === lastW) return;
    lastW = W;
    const padL = 26;
    const padR = 6;
    const cw = (W - padL - padR) / months.length;
    const x = (i) => padL + i * cw;
    // eje en dos filas: inicial del mes y, debajo, el año al empezar (y en cada enero)
    const monthLabel = (m) => fmtDate(m.date, { month: "narrow" }).toUpperCase();
    const yearLabel = (m, i) => (i === 0 || m.date.getMonth() === 0 ? String(m.date.getFullYear()) : "");

    // Barras por mes (una sola serie: el título la nombra, sin leyenda)
    const H1 = 190;
    const maxN = Math.max(...months.map((m) => m.items.length), 1);
    const base1 = H1 - 32;
    const y1 = (v) => base1 - (v / maxN) * (base1 - 14);
    const ticks = [...new Set([0, Math.ceil(maxN / 2), maxN])];
    let svg = `<g class="grid">${ticks
      .map((t) => `<line x1="${padL}" x2="${W - padR}" y1="${y1(t)}" y2="${y1(t)}"/><text x="${padL - 6}" y="${y1(t) + 3}" text-anchor="end">${t}</text>`)
      .join("")}</g>`;
    months.forEach((m, i) => {
      const bw = Math.max(cw - 6, 2);
      const bx = x(i) + (cw - bw) / 2;
      const n = m.items.length;
      svg += `<g class="col" data-i="${i}">
        <rect class="bar-bg" x="${x(i)}" y="4" width="${cw}" height="${base1 - 4}"/>
        ${n ? `<rect class="bar" x="${bx}" y="${y1(n)}" width="${bw}" height="${base1 - y1(n)}"/>` : ""}
        ${n ? `<text class="val" x="${bx + bw / 2}" y="${y1(n) - 4}" text-anchor="middle">${n}</text>` : ""}
        <text x="${x(i) + cw / 2}" y="${H1 - 17}" text-anchor="middle">${monthLabel(m)}</text>
        ${yearLabel(m, i) ? `<text class="yr" x="${x(i) + 1}" y="${H1 - 3}">${yearLabel(m, i)}</text><line class="yr-tick" x1="${x(i)}" x2="${x(i)}" y1="${base1}" y2="${H1 - 12}"/>` : ""}
        <rect class="bar-hit" x="${x(i)}" y="0" width="${cw}" height="${H1}"/>
      </g>`;
    });
    s1.setAttribute("viewBox", `0 0 ${W} ${H1}`);
    s1.innerHTML = svg;

    // Acumulado (línea con área)
    const H2 = 140;
    const base2 = H2 - 18;
    const y2 = (v) => base2 - (v / rows.length) * (base2 - 8);
    const pts = months.map((m, i) => [x(i) + cw / 2, y2(m.cum)]);
    const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
    const area = `${line}L${pts.at(-1)[0]},${base2}L${pts[0][0]},${base2}Z`;
    s2.setAttribute("viewBox", `0 0 ${W} ${H2}`);
    s2.innerHTML = `
      <g class="grid">${[0, rows.length]
        .map((t) => `<line x1="${padL}" x2="${W - padR}" y1="${y2(t)}" y2="${y2(t)}"/><text x="${padL - 6}" y="${y2(t) + 3}" text-anchor="end">${t}</text>`)
        .join("")}</g>
      <path class="cum-area" d="${area}"/><path class="cum" d="${line}"/>
      <circle class="cum-dot" cx="${pts.at(-1)[0]}" cy="${pts.at(-1)[1]}" r="4.5"/>
      <text class="val" x="${pts.at(-1)[0] - 8}" y="${pts.at(-1)[1] - 8}" text-anchor="end">${rows.length}</text>
      ${months.map((m, i) => `<rect class="bar-hit" data-i="${i}" x="${x(i)}" y="0" width="${cw}" height="${H2}"/>`).join("")}`;
    for (const g of s1.querySelectorAll(".col")) g.classList.toggle("sel", +g.dataset.i === selected);
    };
    drawCharts();
    new ResizeObserver(drawCharts).observe(s1);

    // Interacción: tooltip al pasar y detalle al hacer clic
    const showTip = (i, ev) => {
      const m = months[i];
      tip.hidden = false;
      tip.innerHTML = `<b>${fmtDate(m.date, { month: "long", year: "numeric" })}</b>${plural(m.items.length, "malla actualizada", "mallas actualizadas")} · acumulado ${m.cum}${
        m.items.length ? `<br><span class="muted">${m.items.map((r) => esc(r.city.name)).join(", ")}</span>` : ""
      }`;
      tip.style.left = `${Math.min(ev.clientX + 14, innerWidth - 270)}px`;
      tip.style.top = `${ev.clientY + 14}px`;
      for (const g of s1.querySelectorAll(".col")) g.classList.toggle("hover", +g.dataset.i === i);
    };
    const hideTip = () => {
      tip.hidden = true;
      for (const g of s1.querySelectorAll(".col")) g.classList.remove("hover");
    };
    const detail = root.querySelector('[data-a="detail"]');
    // Clic en un mes: resalta y lleva a su grupo en el listado
    const showDetail = (i) => {
      selected = selected === i ? null : i;
      for (const g of s1.querySelectorAll(".col")) g.classList.toggle("sel", +g.dataset.i === selected);
      for (const sec of root.querySelectorAll(".tl-month")) sec.classList.toggle("sel", +sec.dataset.i === selected);
      if (selected != null && months[selected].items.length) {
        showTab("list");
        const sec = root.querySelector(`.tl-month[data-i="${selected}"]`);
        if (sec) {
          sec.open = true;
          sec.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }
    };
    for (const li of root.querySelectorAll(".tl-all li")) li.addEventListener("click", () => openCity(li.dataset.id));
    const hitIdx = (ev) => {
      const h = ev.target.closest?.(".bar-hit");
      return h ? +(h.dataset.i ?? h.parentNode.dataset.i) : null;
    };
    for (const sv of [s1, s2]) {
      sv.addEventListener("pointermove", (ev) => (hitIdx(ev) == null ? hideTip() : showTip(hitIdx(ev), ev)));
      sv.addEventListener("pointerleave", hideTip);
      sv.addEventListener("click", (ev) => hitIdx(ev) != null && showDetail(hitIdx(ev)));
    }
    renderCoverage(root).catch((err) => {
      console.warn("Cobertura municipal", err);
      root.querySelector('[data-a="cov"]').innerHTML = `<p class="notice err">No se pudo consultar el total de municipios de España.</p>`;
    });
    root.querySelector('[data-a="play3d"]').addEventListener("click", () => {
      if (isMobile) return openSide(null);
      covState.played = true; // evita el arranque automático duplicado
      covState.hudClosed = false;
      view.goTo(SPAIN_CAM(), { duration: 1500 })
        .catch(() => {})
        .then(() => covPlay(true));
    });
    root.querySelector('[data-a="table"]').addEventListener("click", (e) => {
      const showing = detail.dataset.table === "1";
      detail.dataset.table = showing ? "" : "1";
      e.target.textContent = showing ? "Ver como tabla" : "Ocultar tabla";
      detail.innerHTML = showing
        ? ""
        : `<table><thead><tr><th>Mes</th><th>Mallas</th><th>Acumulado</th></tr></thead><tbody>${months
            .map((m) => `<tr><td>${fmtDate(m.date, { month: "long", year: "numeric" })}</td><td>${m.items.length}</td><td>${m.cum}</td></tr>`)
            .join("")}</tbody></table>`;
    });
  });
  return () => tip.remove();
}

/* Cronología → Cobertura: municipios con malla frente al total, comparando comunidades y
   provincias entre sí (sin metas ni previsiones: sólo lo publicado) */
async function renderCoverage(root) {
  const s = await loadMuniStats();
  const kpi = root.querySelector('[data-a="muni-kpi"]');
  if (kpi) kpi.innerHTML = `<b>${fmtPct(s.served, s.total)}<small>%</small></b><span>de los municipios</span>`;
  const byShare = (a, b) => b.served / b.total - a.served / a.total || b.meshes - a.meshes || a.name.localeCompare(b.name, "es");
  const regions = [...s.regions].sort(byShare);
  const provinces = [...s.provinces].sort(byShare);
  const regOn = regions.filter((g) => g.served);
  const provOn = provinces.filter((g) => g.served);
  // barras: proporción de municipios con malla, relativa a la mayor de su grupo (rótulo con el valor real)
  const rowsHtml = (list) => {
    const max = Math.max(...list.map((g) => g.served / g.total), 1e-9);
    return list
      .map(
        (g) => `<div class="reg-row${g.served ? "" : " off"}" title="${esc(g.name)}: ${g.served} de ${fmtInt(g.total)} municipios con malla (${fmtPct(g.served, g.total)} %) · ${plural(g.meshes, "malla", "mallas")}">
          <span class="reg-name">${esc(g.name)}</span>
          <span class="reg-bar" style="--w:100%"><i style="width:${(((g.served / g.total) / max) * 100).toFixed(1)}%"></i></span>
          <span class="reg-val">${g.served ? `${fmtPct(g.served, g.total)}<small> %</small>` : "—"}</span></div>`
      )
      .join("");
  };
  root.querySelector('[data-a="cov"]').innerHTML = `
    <div class="cov-kpi"><b>${fmtPct(s.served, s.total)}<small>%</small></b>
      <span><strong>${fmtInt(s.served)}</strong> de los <strong>${fmtInt(s.total)}</strong> municipios de España tienen al menos una malla 3D servida</span></div>
    <div class="cov-facts">
      <div><b>${provOn.length}<small>/${provinces.length}</small></b><span>provincias con malla</span></div>
      <div><b>${regOn.length}<small>/${regions.length}</small></b><span>comunidades y ciudades autónomas</span></div>
    </div>
    <p class="tl-chart-title" style="margin-top:16px">Comunidades · % de sus municipios con malla</p>
    <div class="tl-regions">${rowsHtml(regions)}</div>
    <p class="tl-chart-title" style="margin-top:16px">Provincias con malla · % de sus municipios</p>
    <div class="tl-regions">${rowsHtml(provOn)}</div>
    <details class="cov-more"><summary>Ver las ${provinces.length} provincias</summary><div class="tl-regions">${rowsHtml(provinces)}</div></details>
    <p class="tl-note">Barras relativas al valor más alto de cada gráfico; el porcentaje es el real. Total de municipios: límites municipales del IGN (Living Atlas),
      sin los territorios compartidos. Se cuentan municipios distintos por código INE: varias mallas de un mismo municipio cuentan una vez.</p>`;
}

// Lista de ciudades con la fecha de su última actualización y su estado
loadServiceDates()
  .then(({ byId }) => {
    cityDates = byId;
    buildCityList();
  })
  .catch((err) => console.warn("Fechas del servicio", err));

/* Abre una ciudad aunque no esté cargada (modo selectivo): el robot pregunta si se cargan todas */
function openCity(id) {
  if (cityById.has(id)) return flyToCity(id);
  const c = allCities.find((x) => x.id === id);
  if (!c) return;
  meshNote({
    mood: "info",
    title: `${esc(c.name)} no está cargada`,
    html: `Estás en <strong>modo selectivo</strong>: sólo se cargan ${plural(cities.length, "malla", "mallas")}. ¿Cargo todas las mallas del servicio y vuelo a ${esc(c.name)}?`,
    autoClose: false,
    actions: [
      { label: "Cargar todas y volar", run: () => exitSelective().then(() => flyToCity(id)) },
      { label: "Sólo esta ciudad", run: () => (location.href = `arcgis_scene.html?ciudades=${encodeURIComponent(id)}`) }
    ]
  });
}

/* Salir del modo selectivo sin recargar: se añaden las capas del resto de ciudades */
async function exitSelective() {
  if (!selectiveMode || meshLayer.type !== "group") return;
  const have = new Set(cities.map((c) => c.id));
  const rest = allCities.filter((c) => !have.has(c.id));
  const layers = rest.map(
    (c) => new IntegratedMesh3DTilesLayer({ id: c.id, title: c.name, url: c.url, copyright: meshCopyright, elevationInfo: elevationInfoFor(c) })
  );
  meshLayer.addMany(layers);
  meshLayers.push(...layers);
  for (const c of rest) cityById.set(c.id, c);
  cities = [...allCities];
  selectiveMode = false;
  const u = new URL(location.href);
  u.searchParams.delete("ciudades");
  u.searchParams.delete("ciudad");
  history.replaceState(null, "", u);
  $("#hdr-mode").hidden = true;
  document.querySelector(".robot-chip")?.remove();
  setLocation(currentCity);
  buildCityList();
  const bad = [];
  await Promise.allSettled(layers.map((l) => l.load().catch(() => bad.push(l.title))));
  meshNote({
    mood: "happy",
    title: "¡Listo, ya ves todo el servicio!",
    html: `Se cargan las <strong>${cities.length}</strong> mallas 3D.${bad.length ? ` No se pudieron cargar: ${bad.map(esc).join(", ")}.` : ""}`,
    actions: [{ label: "Entendido" }, { label: "Ver ciudades", run: showCities }]
  });
}

/* ==========================================================================
   Noticias del servicio: una entrada por cada ciudad publicada
   ========================================================================== */
const newsConf = { freshDays: 30, ...conf.news };
let newsItems = [];
const NEWS_READ_KEY = "pnoa3d.newsRead";

async function loadNews() {
  const { rows } = await loadServiceDates();
  newsItems = rows
    .map((r) => {
      const c = r.city;
      const where = [c.province, c.region].filter((v, i, a) => v && a.indexOf(v) === i).join(", ");
      return { date: r.updated, title: `Malla 3D: ${c.name}`, source: "Última actualización", summary: `${where} · vuelo ${c.year ?? "—"}. Versión actual del tileset (OGC 3D Tiles).`, cityId: c.id };
    })
    .sort((a, b) => b.date - a.date);
  renderNews();
}

const isFresh = (n) => Date.now() - n.date < newsConf.freshDays * 864e5;
function renderNews() {
  const list = $("#news-list");
  list.innerHTML = "";
  for (const n of newsItems) {
    const li = document.createElement("li");
    li.className = `service${isFresh(n) ? " fresh" : ""}`;
    li.innerHTML = `<div class="news-meta"><time class="news-date"></time><span class="news-src"></span>${isFresh(n) ? '<span class="news-tag">Nuevo</span>' : ""}</div><h4><button type="button" title="Volar a la ciudad"></button></h4><p></p>`;
    li.querySelector("time").textContent = fmtDate(n.date);
    li.querySelector("time").dateTime = n.date.toISOString();
    li.querySelector(".news-src").textContent = n.source;
    const b = li.querySelector("h4 button");
    b.textContent = n.title;
    b.addEventListener("click", () => openCity(n.cityId));
    li.querySelector("p").textContent = n.summary;
    list.append(li);
  }
  if (!newsItems.length) list.innerHTML = `<li><p>No se pudieron leer las fechas del servicio.</p></li>`;
  $("#news-foot").textContent = `${plural(newsItems.length, "malla", "mallas")} · ordenadas por la fecha de su última actualización (modificación del tileset en el servidor del IGN).`;
  // insignia: novedades no leídas
  const read = Number(localStorage.getItem(NEWS_READ_KEY) ?? 0);
  const unread = newsItems.filter((n) => isFresh(n) && n.date > read).length;
  $("#news-badge").hidden = !unread || sideOpen === "news";
  $("#news-badge").textContent = unread;
}
/* Tilo avisa de las mallas actualizadas en las dos últimas semanas (una vez por novedad) y abre Noticias */
const NEWS_TILO_KEY = "pnoa3d.newsTilo";
function tiloNews(now = Date.now()) {
  const recent = newsItems.filter((n) => now - n.date < 14 * 864e5 && n.date <= now);
  if (!recent.length || isMobile) return;
  const newest = Math.max(...recent.map((n) => +n.date));
  if (Number(localStorage.getItem(NEWS_TILO_KEY) ?? 0) >= newest) return;
  // espera a que no haya guía ni otro aviso del robot en pantalla
  if (!$("#tour").hidden || document.querySelector(".mesh-note")) return setTimeout(() => tiloNews(now), 4000);
  localStorage.setItem(NEWS_TILO_KEY, String(newest));
  const names = recent.map((n) => esc(n.title.replace(/^Malla 3D: /, "")));
  meshNote({
    mood: "happy",
    title: "¡Hay novedades en el servicio!",
    html: `${recent.length === 1 ? "Se ha actualizado <strong>1 malla</strong>" : `Se han actualizado <strong>${recent.length} mallas</strong>`} en las dos últimas semanas: ${names.length > 4 ? `${names.slice(0, 4).join(", ")} y ${names.length - 4} más` : names.join(", ")}.`,
    autoClose: false,
    actions: [{ label: "Ver noticias", run: () => sideOpen !== "news" && openSide("news") }, { label: "Luego" }]
  });
}
function markNewsRead() {
  localStorage.setItem(NEWS_READ_KEY, String(Date.now()));
  $("#news-badge").hidden = true;
}
loadNews()
  .then(() => setTimeout(tiloNews, 3500))
  .catch((err) => console.warn("Noticias", err));

/* ==========================================================================
   Feedback rápido → vista de capa de entidades en ArcGIS
   ========================================================================== */
const fbConf = { portalUrl: "https://www.arcgis.com", layerIndex: 0, fields: {}, categories: ["Sugerencia", "Error", "Otro"], ...conf.feedback };
let fbLayerPromise = null;

function feedbackLayer() {
  if (!fbConf.layerItemId && !fbConf.layerUrl) return null;
  fbLayerPromise ??= (async () => {
    const layer = fbConf.layerItemId
      ? new FeatureLayer({ portalItem: { id: fbConf.layerItemId, portal: new Portal({ url: fbConf.portalUrl }) }, layerId: fbConf.layerIndex })
      : new FeatureLayer({ url: fbConf.layerUrl });
    await layer.load();
    return layer;
  })();
  fbLayerPromise.catch(() => (fbLayerPromise = null));
  return fbLayerPromise;
}

/* Caras de agente robótico para la valoración: de triste (1) a contento (5) */
const RATE_LABELS = ["Muy mala", "Mejorable", "Normal", "Buena", "¡Excelente!"];
const RATE_COLORS = ["#e5484d", "#f0883e", "#d4b13f", "#4cc38a", "#2ee6c8"];
function robotFace(v) {
  const k = (v - 3) * 2.6;
  const eyes =
    v === 5
      ? `<path d="M12.5 21q2.5-3.4 5 0M22.5 21q2.5-3.4 5 0"/>`
      : `<circle cx="15" cy="20" r="2" class="f"/><circle cx="25" cy="20" r="2" class="f"/>` +
        (v === 1 ? `<path d="M11.5 15.5l5.5 1.8M28.5 15.5l-5.5 1.8"/>` : v === 2 ? `<path d="M12 16.5h5M23 16.5h5"/>` : "");
  const extra = v === 1 ? `<path d="M27 23.5q1.2 2 0 3q-1.2-1 0-3z" class="f tear"/>` : v >= 4 ? `<circle cx="11" cy="25" r="1.6" class="f blush"/><circle cx="29" cy="25" r="1.6" class="f blush"/>` : "";
  return `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 9V5"/><circle cx="20" cy="3.6" r="1.8" class="f"/>
    <rect x="6" y="9" width="28" height="24" rx="7"/><path d="M6 18H3.5v7H6M34 18h2.5v7H34"/>
    ${eyes}<path d="M14 27.5Q20 ${(27.5 + k).toFixed(1)} 26 27.5"/>${extra}</svg>`;
}

/* Robot que agradece la opinión (saluda con el brazo) */
function robotHero() {
  return `<svg class="fb-robot" viewBox="0 0 160 150" aria-hidden="true">
    <g class="hearts"><path d="M128 34c-3-6-12-4-11 3 1 5 11 10 11 10s10-5 11-10c1-7-8-9-11-3z"/><path d="M24 50c-2-4-9-3-8 2 .6 4 8 7 8 7s7-3 8-7c1-5-6-6-8-2z"/></g>
    <g class="bot">
      <path class="st" d="M80 20v-9"/><circle class="fl acc" cx="80" cy="8" r="4"/>
      <rect class="st face" x="48" y="20" width="64" height="50" rx="15"/>
      <path class="st" d="M48 38h-6v16h6M112 38h6v16h-6"/>
      <path class="st" d="M62 45q5-7 10 0M88 45q5-7 10 0"/>
      <path class="st" d="M66 55q14 12 28 0"/>
      <circle class="fl blush" cx="58" cy="56" r="3.5"/><circle class="fl blush" cx="102" cy="56" r="3.5"/>
      <rect class="st face" x="58" y="76" width="44" height="42" rx="10"/>
      <circle class="fl acc" cx="80" cy="92" r="5"/><path class="st" d="M70 106h20"/>
      <path class="st" d="M58 86l-14 18"/>
      <g class="wave"><path class="st" d="M102 86l14-20"/><circle class="st" cx="118" cy="62" r="5"/></g>
      <path class="st" d="M68 118v14M92 118v14"/>
    </g>
  </svg>`;
}
const FB_SENT_KEY = "pnoa-fb-sent";
const FB_SNOOZE_KEY = "pnoa-fb-snooze";

function buildFeedback(body) {
  const configured = !!(fbConf.layerItemId || fbConf.layerUrl);
  const state = { category: fbConf.categories[0], rating: null };
  body.innerHTML = `
    <div class="fw-pad">
      ${configured ? "" : `<div class="notice">Formulario de prueba: indica en <code>conf.json</code> → <code>feedback.layerItemId</code> el id de la vista de la capa de ArcGIS para recibir las opiniones.</div>`}
      <span class="fb-label">Tipo</span>
      <div class="fb-cats"></div>
      <span class="fb-label">Valoración de la experiencia</span>
      <div class="fb-rate" role="radiogroup" aria-label="Valoración de 1 a 5">${[1, 2, 3, 4, 5]
        .map((v) => `<button type="button" role="radio" aria-checked="false" data-v="${v}" title="${RATE_LABELS[v - 1]}" style="--rc:${RATE_COLORS[v - 1]}">${robotFace(v)}<span>${v}</span></button>`)
        .join("")}</div>
      <span class="fb-label">Comentario</span>
      <textarea class="field" maxlength="1000" placeholder="¿Qué has visto? ¿Qué mejorarías?"></textarea>
      <div data-a="msg"></div>
      <div class="btn-row"><span class="spacer"></span><button class="btn btn-sand" type="button" data-a="send">Enviar</button></div>
    </div>
    <div class="fb-thanks" hidden>
      ${robotHero()}
      <h3>¡Gracias por tu opinión!</h3>
      <p>La hemos recibido y nos ayuda a mejorar <b>3D Tiles PNOA</b>. Si se te ocurre algo más, aquí estamos.</p>
      <div class="fb-thanks-actions">
        <button class="btn btn-sand" type="button" data-a="again">Enviar otra opinión</button>
        <button class="link" type="button" data-a="close">Cerrar</button>
      </div>
    </div>`;
  const cats = body.querySelector(".fb-cats");
  for (const c of fbConf.categories) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = c;
    b.classList.toggle("on", c === state.category);
    b.addEventListener("click", () => {
      state.category = c;
      for (const x of cats.children) x.classList.toggle("on", x === b);
    });
    cats.append(b);
  }
  for (const b of body.querySelectorAll(".fb-rate button")) {
    b.addEventListener("click", () => {
      state.rating = +b.dataset.v;
      for (const x of body.querySelectorAll(".fb-rate button")) {
        x.classList.toggle("on", x === b);
        x.setAttribute("aria-checked", String(x === b));
      }
    });
  }
  const msg = body.querySelector('[data-a="msg"]');
  const send = body.querySelector('[data-a="send"]');
  body.querySelector('.fb-thanks [data-a="close"]').addEventListener("click", () => closeWindow("feedback"));
  body.querySelector('.fb-thanks [data-a="again"]').addEventListener("click", () => {
    state.category = fbConf.categories[0];
    state.rating = null;
    for (const x of cats.children) x.classList.toggle("on", x.textContent === state.category);
    for (const x of body.querySelectorAll(".fb-rate button")) {
      x.classList.remove("on");
      x.setAttribute("aria-checked", "false");
    }
    body.querySelector("textarea").value = "";
    body.querySelector(".fb-thanks").hidden = true;
    body.querySelector(".fw-pad").hidden = false;
    body.querySelector("textarea").focus();
  });
  const notice = (cls, text) => {
    msg.innerHTML = "";
    const d = document.createElement("div");
    d.className = `notice ${cls}`;
    d.textContent = text;
    msg.append(d);
  };
  send.addEventListener("click", async () => {
    const comment = body.querySelector("textarea").value.trim();
    if (!comment && !state.rating) return notice("err", "Escribe un comentario o elige una valoración.");
    const layerP = feedbackLayer();
    if (!layerP) return notice("", "Sin capa configurada: no se ha enviado. Añade feedback.layerItemId en conf.json.");
    send.disabled = true;
    notice("ok", "Enviando…");
    try {
      const layer = await layerP;
      const cam = view.camera;
      const values = {
        category: state.category,
        rating: state.rating,
        comment,
        city: currentCity?.name ?? null,
        cityId: currentCity?.id ?? null,
        camera: JSON.stringify({
          lon: +cam.position.longitude.toFixed(6),
          lat: +cam.position.latitude.toFixed(6),
          z: Math.round(cam.position.z),
          heading: Math.round(cam.heading),
          tilt: Math.round(cam.tilt)
        }),
        userAgent: navigator.userAgent
      };
      const attributes = {};
      for (const [key, fieldName] of Object.entries(fbConf.fields)) {
        if (key.startsWith("_")) continue;
        const field = layer.fields.find((f) => f.name.toLowerCase() === String(fieldName).toLowerCase());
        if (!field || values[key] == null) continue;
        let v = values[key];
        if (field.type === "string" && field.length) v = String(v).slice(0, field.length);
        attributes[field.name] = v;
      }
      // el punto es el centro de la vista en el momento del envío
      const geometry = layer.geometryType === "point" ? view.center : undefined;
      const res = await layer.applyEdits({ addFeatures: [new Graphic({ geometry, attributes })] });
      const err = res.addFeatureResults?.[0]?.error;
      if (err) throw err;
      localStorage.setItem(FB_SENT_KEY, String(Date.now()));
      msg.innerHTML = "";
      body.querySelector(".fw-pad").hidden = true;
      body.querySelector(".fb-thanks").hidden = false;
    } catch (e) {
      console.error(e);
      notice("err", `No se pudo enviar: ${e?.message ?? e}`);
    } finally {
      send.disabled = false;
    }
  });
}

/* ==========================================================================
   Buscador de la cabecera (propio): ciudades PNOA + geocodificador de ArcGIS
   ========================================================================== */
// Geocodificador mundial de ArcGIS (uso anónimo; geocode-api.arcgis.com exige token)
const GEOCODER = "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer";
const searchInput = $("#search-input");
const searchList = $("#search-results");
let searchItems = [];
let searchActive = -1;
let searchSeq = 0;

function renderSearch() {
  searchList.innerHTML = "";
  let group = null;
  searchItems.forEach((it, i) => {
    if (it.group !== group) {
      group = it.group;
      const g = document.createElement("li");
      g.className = "sr-group";
      g.textContent = group;
      searchList.append(g);
    }
    const li = document.createElement("li");
    li.className = `sr-item${i === searchActive ? " active" : ""}`;
    li.setAttribute("role", "option");
    li.innerHTML = `<calcite-icon scale="s"></calcite-icon><span></span><small></small>`;
    li.querySelector("calcite-icon").icon = it.city ? "urban-model" : "pin-tear";
    li.querySelector("span").textContent = it.label;
    li.querySelector("small").textContent = it.detail ?? "";
    li.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      chooseSearch(i);
    });
    searchList.append(li);
  });
  searchList.hidden = !searchItems.length;
  $("#hdr-search").classList.toggle("open", !searchList.hidden);
}

async function runSearch() {
  const q = searchInput.value.trim();
  const seq = ++searchSeq;
  searchActive = -1;
  if (!q) {
    searchItems = [];
    return renderSearch();
  }
  const nq = norm(q);
  const local = allCities
    .filter((c) => norm(`${c.name} ${c.province} ${c.region} ${c.ine}`).includes(nq))
    .slice(0, 6)
    .map((c) => ({ group: "Ciudades 3D Tiles PNOA", label: c.name, detail: [c.province, c.region].filter((v, i, a) => v && a.indexOf(v) === i).join(" · "), city: c }));
  searchItems = local;
  renderSearch();
  if (q.length < 3) return;
  try {
    const r = await locator.suggestLocations(GEOCODER, { text: q, maxSuggestions: 5, countryCode: "ESP", location: view.center });
    if (seq !== searchSeq) return;
    searchItems = [...local, ...r.map((sg) => ({ group: "Lugares", label: sg.text, magicKey: sg.magicKey }))];
    renderSearch();
  } catch (e) {
    console.warn("Geocodificador no disponible", e);
  }
}

async function chooseSearch(i) {
  const it = searchItems[i];
  if (!it) return;
  searchInput.value = it.label;
  searchItems = [];
  renderSearch();
  searchInput.blur();
  if (it.city) {
    document.querySelector(".mesh-note")?.remove();
    if (!cityById.has(it.city.id)) return openCity(it.city.id); // el robot ofrece cargar todas
    await flyToCity(it.city.id);
    return noteMeshHere(it.city);
  }
  try {
    const [cand] = await locator.addressToLocations(GEOCODER, { address: { SingleLine: it.label }, magicKey: it.magicKey, maxLocations: 1, outFields: ["Type"] });
    if (cand) {
      await view.goTo({ target: cand.location, scale: 4000, tilt: 60 }, { duration: 2500 }).catch(() => {});
      checkMeshCoverage(cand, it.label);
    }
  } catch (e) {
    showAlert("No se encontró el lugar", e?.message ?? String(e), "warning");
  }
}

/* Sin mallas en la zona buscada: aviso con el robot decepcionado y la malla más cercana */
const EARTH_M = 6371000;
const distM = (lon1, lat1, lon2, lat2) => {
  const r = Math.PI / 180;
  const x = (lon2 - lon1) * r * Math.cos(((lat1 + lat2) / 2) * r);
  return Math.hypot(x, (lat2 - lat1) * r) * EARTH_M;
};
function robotSad() {
  return `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 9V5"/><circle cx="20" cy="3.6" r="1.8" class="f"/>
    <rect x="6" y="9" width="28" height="24" rx="7"/><path d="M6 18H3.5v7H6M34 18h2.5v7H34"/>
    <path d="M11.5 17.6l5-2M28.5 17.6l-5-2"/><circle cx="15" cy="21" r="1.8" class="f"/><circle cx="25" cy="21" r="1.8" class="f"/>
    <path d="M14 29Q20 24.5 26 29"/><path d="M27.2 24q1.2 2 0 3q-1.2-1 0-3z" class="f tear"/></svg>`;
}
/* Aviso del robot tras una búsqueda: triste si no hay malla, contento si se llega a una */
const ROBOT_FACE = { sad: () => robotSad(), happy: () => robotFace(5), info: () => robotFace(4) };
function meshNote({ mood, title, html, actions, autoClose = true, onClose = null }) {
  document.querySelector(".mesh-note")?.remove();
  const n = document.createElement("aside");
  n.className = `fb-nudge mesh-note ${mood}`;
  n.setAttribute("role", "status");
  n.innerHTML = `<span class="fb-nudge-face ${mood}">${ROBOT_FACE[mood]()}</span>
    <div class="mesh-note-txt"><span class="robot-kicker">Tilo · copiloto 3D</span><b>${title}</b><p>${html}</p></div>
    <button class="icon-btn" type="button" data-a="x" aria-label="Cerrar"><calcite-icon icon="x" scale="s"></calcite-icon></button>
    <div class="mesh-note-actions">${actions.map((a, i) => `<button class="btn${i === 0 ? (mood === "happy" ? " btn-solid" : " btn-sand") : ""}" type="button" data-i="${i}">${a.label}</button>`).join("")}</div>`;
  document.body.append(n);
  const close = (ran = false) => {
    if (n.classList.contains("out")) return;
    n.classList.add("out");
    setTimeout(() => n.remove(), 420);
    if (!ran) onClose?.();
  };
  n.querySelector('[data-a="x"]').addEventListener("click", () => close());
  n.querySelectorAll(".mesh-note-actions .btn").forEach((b) =>
    b.addEventListener("click", () => {
      const a = actions[+b.dataset.i];
      close(!!a.run);
      a.run?.();
    })
  );
  if (autoClose) {
    const timer = setTimeout(() => n.isConnected && close(), 15000);
    n.addEventListener("pointerenter", () => clearTimeout(timer), { once: true });
  }
}
const showCities = () => sideOpen !== "cities" && openSide("cities");
async function noteMeshHere(city) {
  const info = await loadServiceDates()
    .then(({ byId }) => byId.get(city.id))
    .catch(() => null);
  const where = [city.province, city.region].filter((v, i, a) => v && a.indexOf(v) === i).join(", ");
  meshNote({
    mood: "happy",
    title: `¡Estás sobre la malla de ${esc(city.name)}!`,
    html: `${esc(where)}${city.year ? ` · vuelo ${city.year}` : ""}.<br>${
      info?.updated
        ? `El PNOA la incluyó o actualizó por última vez el <strong>${fmtDate(info.updated, { day: "numeric", month: "long", year: "numeric" })}</strong>.`
        : "No se pudo leer la fecha de su última actualización."
    }`,
    actions: [{ label: "Explorar" }, { label: "Ver ciudades", run: showCities }]
  });
}
function checkMeshCoverage(cand, label) {
  const loc = cand.location;
  const lon = loc.longitude ?? loc.x;
  const lat = loc.latitude ?? loc.y;
  // extensión del resultado (o 1,5 km alrededor si es un punto) frente a la esfera de cada malla
  const ex = cand.extent?.spatialReference?.isGeographic ? cand.extent : null;
  const box = ex ? [ex.xmin, ex.ymin, ex.xmax, ex.ymax] : [lon, lat, lon, lat];
  const pad = ex ? 0 : 1500;
  const near = allCities
    .map((c) => {
      const cx = Math.min(Math.max(c.center[0], box[0]), box[2]);
      const cy = Math.min(Math.max(c.center[1], box[1]), box[3]);
      return { c, d: distM(c.center[0], c.center[1], cx, cy) - c.extentRadius - pad, km: distM(lon, lat, ...c.center) / 1000 };
    })
    .sort((a, b) => a.d - b.d);
  if (!near.length) return;
  if (near[0].d <= 0) {
    // hay malla: la más cercana al punto buscado entre las que tocan la zona
    const hit = near.filter((x) => x.d <= 0).sort((a, b) => a.km - b.km)[0];
    return noteMeshHere(hit.c);
  }
  const best = near[0];
  meshNote({
    mood: "sad",
    title: "Aquí no hay ninguna malla 3D",
    html: `En la extensión de <em>${esc(label)}</em> no existe ninguna malla del servicio. La más cercana es <strong>${esc(best.c.name)}</strong>, a unos ${fmtInt(Math.max(1, Math.round(best.km)))} km.`,
    actions: [{ label: "Ir a la más cercana", run: () => openCity(best.c.id) }, { label: "Ver ciudades", run: showCities }]
  });
}

let searchTimer = null;
searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(runSearch, 180);
});
searchInput.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    if (!searchItems.length) return;
    searchActive = (searchActive + (e.key === "ArrowDown" ? 1 : -1) + searchItems.length) % searchItems.length;
    renderSearch();
  } else if (e.key === "Enter") {
    e.preventDefault();
    chooseSearch(searchActive >= 0 ? searchActive : 0);
  } else if (e.key === "Escape") {
    searchItems = [];
    renderSearch();
  }
});
searchInput.addEventListener("blur", () => setTimeout(() => ((searchItems = []), renderSearch()), 120));
searchInput.addEventListener("focus", () => searchInput.value && runSearch());

/* ==========================================================================
   Captura
   ========================================================================== */
/* Captura con el formato de la aplicación: cabecera con logo y título, texto del usuario,
   ubicación, fecha y atribución de los datos */
const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#46c8f0"/><stop offset=".55" stop-color="#2ee6c8"/><stop offset="1" stop-color="#e9d2a6"/></linearGradient></defs><path d="M24 4 42 14v20L24 44 6 34V14Z" fill="rgba(46,230,200,.08)" stroke="url(#g)" stroke-width="2"/><path d="M15 33V22l5-3v14m4 2V14l6 3.5V35m4-3V24l4 2v6" fill="none" stroke="url(#g)" stroke-width="2.2" stroke-linecap="square"/><rect x="25.4" y="9.4" width="3.2" height="3.2" fill="#e9d2a6"/></svg>`;
const loadImg = (src) =>
  new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = src;
  });
function wrapText(ctx, text, maxW) {
  const lines = [];
  for (const para of String(text).split("\n")) {
    let line = "";
    for (const w of para.split(/\s+/)) {
      const t = line ? `${line} ${w}` : w;
      if (ctx.measureText(t).width > maxW && line) {
        lines.push(line);
        line = w;
      } else line = t;
    }
    lines.push(line);
  }
  return lines;
}
async function composeCapture({ title, note }) {
  const shot = await view.takeScreenshot({ format: "png" });
  const img = await loadImg(shot.dataUrl);
  const logo = await loadImg(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(LOGO_SVG)}`);
  const W = img.width;
  const k = Math.max(1, W / 1600);
  const HEAD = Math.round(110 * k);
  const ctx0 = document.createElement("canvas").getContext("2d");
  ctx0.font = `${16 * k}px Outfit, Segoe UI, sans-serif`;
  const noteLines = note ? wrapText(ctx0, note, W - 64 * k).slice(0, 6) : [];
  const NOTE_H = noteLines.length ? Math.round((noteLines.length * 24 + 34) * k) : 0;
  const FOOT = Math.round(40 * k);
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = HEAD + img.height + NOTE_H + FOOT;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#101022";
  ctx.fillRect(0, 0, cv.width, cv.height);
  // cabecera
  ctx.drawImage(logo, 32 * k, (HEAD - 56 * k) / 2, 56 * k, 56 * k);
  ctx.fillStyle = "#2ee6c8";
  ctx.font = `600 ${11 * k}px JetBrains Mono, Consolas, monospace`;
  ctx.fillText("EXPERIENCIA CIUDADES DIGITALES", 104 * k, HEAD / 2 - 14 * k);
  ctx.font = `${30 * k}px Outfit, Segoe UI, sans-serif`;
  ctx.fillStyle = "#eef2ff";
  ctx.fillText("3D Tiles", 104 * k, HEAD / 2 + 22 * k);
  const tw = ctx.measureText("3D Tiles ").width;
  const grad = ctx.createLinearGradient(104 * k + tw, 0, 104 * k + tw + 90 * k, 0);
  grad.addColorStop(0, "#2ee6c8");
  grad.addColorStop(1, "#e9d2a6");
  ctx.fillStyle = grad;
  ctx.font = `700 ${30 * k}px Outfit, Segoe UI, sans-serif`;
  ctx.fillText("PNOA", 104 * k + tw, HEAD / 2 + 22 * k);
  // título del usuario y lugar/fecha a la derecha
  ctx.textAlign = "right";
  ctx.fillStyle = "#eef2ff";
  ctx.font = `600 ${24 * k}px Outfit, Segoe UI, sans-serif`;
  ctx.fillText(title || currentCity?.name || "España", W - 32 * k, HEAD / 2 + 2 * k);
  ctx.fillStyle = "#b7c0dc";
  ctx.font = `${12 * k}px JetBrains Mono, Consolas, monospace`;
  const place = [currentCity?.name, currentCity?.province, currentCity?.region].filter((v, i, a) => v && a.indexOf(v) === i).join(" · ") || "España";
  ctx.fillText(`${place.toUpperCase()} · ${new Date().toLocaleString("es-ES", { dateStyle: "long", timeStyle: "short" })}`, W - 32 * k, HEAD / 2 + 26 * k);
  ctx.textAlign = "left";
  ctx.fillStyle = "#2ee6c8";
  ctx.fillRect(0, HEAD - 2 * k, W, 2 * k);
  // escena
  ctx.drawImage(img, 0, HEAD);
  // nota del usuario
  let y = HEAD + img.height;
  if (noteLines.length) {
    ctx.fillStyle = "#17172e";
    ctx.fillRect(0, y, W, NOTE_H);
    ctx.fillStyle = "#e9d2a6";
    ctx.fillRect(32 * k, y + 16 * k, 3 * k, NOTE_H - 32 * k);
    ctx.fillStyle = "#eef2ff";
    ctx.font = `${16 * k}px Outfit, Segoe UI, sans-serif`;
    noteLines.forEach((l, i) => ctx.fillText(l, 48 * k, y + (34 + i * 24) * k));
    y += NOTE_H;
  }
  // pie: sólo la atribución de los datos (sin autor ni copyright)
  ctx.fillStyle = "#7d87a8";
  ctx.font = `${11 * k}px JetBrains Mono, Consolas, monospace`;
  ctx.fillText(conf.app.attribution, 32 * k, y + 25 * k);
  return cv;
}
function buildCapture(body) {
  body.innerHTML = `
    <div class="fw-pad cap">
      <label class="col"><span class="mono">Título</span>
        <input class="field" data-a="title" maxlength="60" placeholder="${esc(currentCity?.name ?? "España")}" /></label>
      <label class="col"><span class="mono">Texto (opcional)</span>
        <textarea class="field" data-a="note" maxlength="400" placeholder="Añade una nota que aparecerá bajo la imagen…"></textarea></label>
      <div class="cap-preview" data-a="preview"><p class="muted">Vista previa…</p></div>
      <div class="btn-row">
        <button class="btn" data-a="refresh" type="button">Actualizar vista previa</button>
        <span class="spacer"></span>
        <button class="btn btn-solid" data-a="download" type="button">Descargar PNG</button>
      </div>
    </div>`;
  const val = (a) => body.querySelector(`[data-a="${a}"]`).value.trim();
  let timer = null;
  const preview = async () => {
    const cv = await composeCapture({ title: val("title"), note: val("note") });
    cv.className = "cap-canvas";
    body.querySelector('[data-a="preview"]').replaceChildren(cv);
    return cv;
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(preview, 450);
  };
  body.querySelector('[data-a="title"]').addEventListener("input", schedule);
  body.querySelector('[data-a="note"]').addEventListener("input", schedule);
  body.querySelector('[data-a="refresh"]').addEventListener("click", preview);
  body.querySelector('[data-a="download"]').addEventListener("click", async () => {
    const cv = await preview();
    const a = document.createElement("a");
    a.href = cv.toDataURL("image/png");
    a.download = `3dtiles-pnoa_${currentCity?.id ?? "espana"}_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`;
    a.click();
  });
  preview();
  return () => clearTimeout(timer);
}
$("#btn-screenshot")?.addEventListener("click", () => openTool("capture"));

/* ==========================================================================
   Barra de estado y telemetría
   ========================================================================== */
// view.toMap intersecta mallas y terreno (las IntegratedMesh3DTilesLayer no devuelven resultados en hitTest)
let pendingMove = null;
view.on("pointer-move", (ev) => {
  const scheduled = pendingMove !== null;
  pendingMove = { x: ev.x, y: ev.y };
  if (scheduled) return;
  requestAnimationFrame(() => {
    const p = view.toMap(pendingMove);
    pendingMove = null;
    if (!p) return;
    $("#st-cursor").textContent = `Lon ${fmt(p.longitude, 5)}, Lat ${fmt(p.latitude, 5)}`;
    $("#st-height").textContent = `Z ${fmt(p.z ?? 0)} m`;
  });
});

reactiveUtils.watch(
  () => view.camera?.position?.z,
  (z) => {
    if (z == null) return;
    const txt = z > 10000 ? `${fmt(z / 1000)} km` : `${fmt(z, 0)} m`;
    $("#st-camera").textContent = `Cámara ${txt}`;
  },
  { initial: true }
);
let loaderTimer = null;
reactiveUtils.watch(
  () => view.updating,
  (u) => {
    clearTimeout(loaderTimer);
    loaderTimer = setTimeout(() => ($("#st-loader").hidden = !u), u ? 700 : 600);
  },
  { initial: true }
);

/* ==========================================================================
   Guía visual
   ========================================================================== */
/* Ilustraciones animadas de cada paso de la guía (SVG + CSS) */
const svgA = (inner) => `<svg viewBox="0 0 360 128" preserveAspectRatio="xMidYMid meet">${inner}</svg>`;
// Cara pequeña del robot dentro de otra ilustración SVG
const miniFace = (svg, x, y, size, cls) => svg.replace("<svg ", `<svg class="ta-mini ${cls}" x="${x}" y="${y}" width="${size}" height="${size}" `);
const TOUR_ANIMS = {
  // Tilo, el robot copiloto: saluda, se presenta y enseña sus tres caras
  copilot: `<svg viewBox="0 0 360 128" preserveAspectRatio="xMidYMid meet" class="ta-copilot">
    <defs><clipPath id="ta-type-clip"><rect class="ta-type" x="138" y="18" width="206" height="30"/></clipPath></defs>
    <ellipse class="ta-shadow" cx="68" cy="118" rx="26" ry="4"/>
    <g class="ta-bot">
      <path class="ta-r" d="M68 26v-9"/><circle class="ta-r-acc ta-antenna" cx="68" cy="13" r="3.4"/>
      <rect class="ta-r ta-r-face" x="40" y="26" width="56" height="42" rx="13"/>
      <path class="ta-r" d="M40 40h-5v13h5M96 40h5v13h-5"/>
      <g class="ta-eyes"><path class="ta-r" d="M52 46q4-6 8 0M76 46q4-6 8 0"/></g>
      <path class="ta-r" d="M57 55q11 9 22 0"/>
      <circle class="ta-r-blush" cx="49" cy="56" r="3"/><circle class="ta-r-blush" cx="87" cy="56" r="3"/>
      <rect class="ta-r ta-r-face" x="50" y="72" width="36" height="32" rx="9"/>
      <circle class="ta-r-acc ta-core" cx="68" cy="86" r="4"/><path class="ta-r" d="M60 97h16"/>
      <path class="ta-r" d="M50 80l-10 14"/>
      <g class="ta-arm"><path class="ta-r" d="M86 80l12-16"/><circle class="ta-r" cx="100" cy="60" r="4"/></g>
      <path class="ta-r" d="M60 104v10M76 104v10"/>
    </g>
    <path class="ta-bubble" d="M134 14h210a4 4 0 0 1 4 4v28a4 4 0 0 1-4 4H134a4 4 0 0 1-4-4v-8l-14 2l14-12v-10a4 4 0 0 1 4-4z"/>
    <g clip-path="url(#ta-type-clip)"><text class="ta-say" x="142" y="36">¡Hola! Soy Tilo, tu copiloto 3D</text></g>
    ${[
      [134, "sad", "Sin malla", robotSad()],
      [211, "happy", "¡Malla!", robotFace(5)],
      [288, "info", "Te aviso", robotFace(4)]
    ]
      .map(
        ([x, cls, txt, face], i) => `<g class="ta-chip d${i + 2}">
          <rect class="ta-chip-bg ${cls}" x="${x}" y="64" width="64" height="44" rx="6"/>
          ${miniFace(face, x + 21, 68, 22, cls)}
          <text class="ta-chip-t" x="${x + 32}" y="102" text-anchor="middle">${txt}</text></g>`
      )
      .join("")}
  </svg>`,
  welcome: svgA(`
    <line class="ta-dim" x1="30" y1="110" x2="330" y2="110"/>
    ${[[70, 34, "ta-fill-i", 1], [102, 58, "ta-fill", 2], [134, 42, "ta-fill-i", 3], [166, 86, "ta-fill", 0], [198, 50, "ta-fill-s", 4], [230, 66, "ta-fill-i", 5], [262, 30, "ta-fill", 6]]
      .map(([x, h, c, d]) => `<rect class="${c} ta-grow d${d}" x="${x}" y="${110 - h}" width="24" height="${h}"/>`)
      .join("")}
    <rect class="ta-dot-s ta-pulse" x="175" y="17" width="6" height="6"/>
    <rect class="ta-dot-s" x="175" y="17" width="6" height="6"/>`),
  search: svgA(`
    <rect class="ta-stroke" x="40" y="26" width="280" height="32"/>
    <rect class="ta-stroke" x="52" y="35" width="11" height="11"/><line class="ta-stroke" x1="62" y1="45" x2="68" y2="51"/>
    <clipPath id="ta-clip"><rect class="ta-type" x="80" y="30" width="0" height="24"/></clipPath>
    <text class="ta-text" x="82" y="47" clip-path="url(#ta-clip)" style="font-size:13px">Sevilla</text>
    <rect class="ta-dot ta-blink" x="152" y="35" width="1.5" height="15"/>
    <g class="ta-pop"><rect class="ta-fill-s" x="40" y="66" width="280" height="30"/>
      <rect class="ta-dot-s" x="52" y="77" width="8" height="8"/>
      <text class="ta-text" x="70" y="85">Sevilla · Andalucía</text><text class="ta-label" x="224" y="85">3D Tiles PNOA</text></g>
    <path class="ta-sand ta-drop" d="M300 108 l-5 -9 a6 6 0 1 1 10 0 z"/>`),
  location: svgA(`
    <rect class="ta-stroke" x="40" y="30" width="64" height="64"/>
    <g class="ta-spin"><line class="ta-stroke" x1="72" y1="62" x2="72" y2="30"/><rect x="40" y="30" width="64" height="64" fill="transparent"/></g>
    <rect class="ta-dot" x="69" y="59" width="6" height="6"/>
    <text class="ta-label" x="130" y="36">Ubicación</text>
    <text class="ta-text" x="130" y="64">Granada</text>
    <text class="ta-label" x="130" y="86">Andalucía · 3D Tiles PNOA</text>`),
  // Catálogo: filtro que se escribe, lista por comunidad, una ciudad resaltada y vuelo hasta ella
  cities: svgA(`
    <rect class="ta-fill-i" x="34" y="10" width="132" height="108"/>
    <rect class="ta-dim" x="42" y="18" width="116" height="16" style="fill:none"/>
    <text class="ta-text ta-cat-type" x="48" y="30">Málaga</text><rect class="ta-dot-s ta-blink" x="96" y="21" width="2" height="10"/>
    <text class="ta-label" x="42" y="48">Andalucía · 3</text>
    ${[0, 1, 2].map((i) => `<rect class="${i === 1 ? "ta-fill ta-pop" : "ta-dim"}" x="42" y="${54 + i * 20}" width="116" height="16" style="${i === 1 ? "" : "fill:none"}"/>
      <rect class="ta-dot${i === 1 ? "-s" : ""}" x="48" y="${60 + i * 20}" width="4" height="4"/><line class="ta-dim" x1="58" x2="${118 - i * 14}" y1="${62 + i * 20}" y2="${62 + i * 20}"/>`).join("")}
    <text class="ta-text" x="146" y="31" style="fill:var(--sand)">»</text>
    <path class="ta-sand ta-draw d2" d="M160 82 Q230 10 300 70" style="fill:none;stroke-width:2;stroke-dasharray:4 4"/>
    <g class="ta-pop d3"><path class="ta-fill" d="M282 96 l10 -16 l12 4 l12 -6 l8 18 l-14 8 l-20 -2 z"/><rect class="ta-dot-s" x="297" y="66" width="7" height="7"/></g>
    <line class="ta-dim" x1="190" y1="112" x2="340" y2="112"/>`),
  measure: svgA(`
    <polygon class="ta-fill-i ta-pop" points="60,100 300,40 320,104 120,116"/>
    <line class="ta-sand ta-draw" x1="60" y1="100" x2="300" y2="40" style="stroke-width:2"/>
    <rect class="ta-dot-s" x="56" y="96" width="8" height="8"/><rect class="ta-dot-s ta-pop" x="296" y="36" width="8" height="8"/>
    <g class="ta-pop"><rect x="146" y="46" width="72" height="20" fill="#0a0f2a" stroke="var(--sand)"/>
      <text class="ta-text" x="154" y="60">248,6 m</text></g>`),
  analysis: svgA(`
    <line class="ta-dim" x1="20" y1="110" x2="340" y2="110"/>
    <rect class="ta-fill-i" x="168" y="56" width="40" height="54"/>
    <path class="ta-shadow" d="M168 110 h40 l0 0 l-40 0 z" style="fill:rgba(5,8,22,.6)"/>
    <rect class="ta-dot-s ta-sun" x="0" y="0" width="12" height="12"/>
    <rect class="ta-dot" x="36" y="88" width="9" height="9"/>
    <line class="ta-ray-ok" x1="40" y1="92" x2="320" y2="40"/>
    <line class="ta-ray-ko" x1="40" y1="92" x2="168" y2="96"/>
    <rect class="ta-dot ta-pop" x="316" y="36" width="8" height="8"/>`),
  data: svgA(`
    <line class="ta-dim" x1="40" y1="108" x2="320" y2="108"/>
    ${[12, 30, 46, 18, 8, 26, 34, 60].map((h, i) => `<rect class="ta-fill ta-grow d${i % 7}" x="${52 + i * 34}" y="${108 - h}" width="20" height="${h}"/>`).join("")}
    <path class="ta-sand ta-draw" d="M62 98 L96 90 L130 76 L164 70 L198 66 L232 56 L266 44 L300 18" style="stroke-width:2"/>
    <rect class="ta-dot-s ta-pop" x="296" y="14" width="8" height="8"/>`),
  // Feedback: tipo, valoración con las caras de Tilo, comentario y enviado
  feedback: `<svg viewBox="0 0 360 128" preserveAspectRatio="xMidYMid meet" class="ta-copilot ta-fb">
    ${["General", "Error en la malla", "Sugerencia"].map((t, i) => `<g><rect class="ta-chip-bg ${i === 0 ? "happy" : "info"}" x="${[22, 88, 206][i]}" y="10" width="${[60, 112, 84][i]}" height="18" rx="3"/><text class="ta-chip-t" x="${[52, 144, 248][i]}" y="22" text-anchor="middle">${t}</text></g>`).join("")}
    ${[1, 2, 3, 4, 5].map((v, i) => `<g class="ta-fb-face${v === 5 ? " on" : ""}"><rect class="ta-chip-bg ${v === 5 ? "happy" : ""}" x="${22 + i * 46}" y="38" width="38" height="38" rx="5"/>${miniFace(robotFace(v), 29 + i * 46, 44, 24, v === 5 ? "happy" : "mute")}</g>`).join("")}
    <rect class="ta-chip-bg info" x="22" y="86" width="222" height="30" rx="3"/>
    <text class="ta-chip-t ta-fb-type" x="30" y="105" style="text-transform:none;letter-spacing:.04em">Me encanta ver Málaga en 3D…</text>
    <g class="ta-chip d3"><rect class="ta-chip-bg happy" x="258" y="44" width="86" height="72" rx="6"/>${miniFace(robotFace(5), 287, 52, 28, "happy")}
      <text class="ta-chip-t" x="301" y="98" text-anchor="middle">Enviada</text><text class="ta-chip-t" x="301" y="108" text-anchor="middle">¡gracias!</text></g>
  </svg>`,
  navigate: svgA(`
    <g transform="translate(70 18)">
      <rect class="ta-stroke" x="0" y="0" width="56" height="88"/>
      <line class="ta-stroke" x1="0" y1="38" x2="56" y2="38"/><line class="ta-stroke" x1="28" y1="0" x2="28" y2="38"/>
      <rect class="ta-btn-l" x="1" y="1" width="26" height="36" fill="transparent"/>
      <rect class="ta-btn-r" x="29" y="1" width="26" height="36" fill="transparent"/>
      <rect class="ta-wheel" x="24" y="8" width="8" height="16" fill="transparent" stroke="var(--sand)"/>
    </g>
    <g transform="translate(170 40)">
      <g class="ta-cap-1"><text class="ta-text" x="0" y="0">Izquierdo</text><text class="ta-label" x="0" y="18">Desplazar</text>
        <path class="ta-sand ta-pan" d="M0 38 h60 m-8 -6 l8 6 l-8 6"/></g>
      <g class="ta-cap-2"><text class="ta-text" x="0" y="0">Derecho</text><text class="ta-label" x="0" y="18">Rotar e inclinar</text>
        <rect class="ta-sand ta-spin" x="10" y="28" width="24" height="24"/></g>
      <g class="ta-cap-3"><text class="ta-text" x="0" y="0">Rueda</text><text class="ta-label" x="0" y="18">Acercar y alejar</text>
        <rect class="ta-sand ta-pulse" x="16" y="34" width="14" height="14"/></g>
    </g>`),
  evolution: svgA(`
    <line class="ta-dim" x1="20" y1="112" x2="340" y2="112"/>
    <path class="ta-fill ta-pop" d="M50 94 l24 -8 l18 8 l-6 12 l-28 4 z"/>
    <path class="ta-fill ta-pop d2" d="M140 64 l18 -6 l14 10 l-8 10 l-20 -2 z"/>
    <path class="ta-fill ta-pop d4" d="M206 96 l22 -4 l12 10 l-14 8 l-18 -4 z"/>
    <path class="ta-sand ta-draw" d="M72 96 Q110 30 156 66" style="fill:none;stroke-width:2"/>
    <path class="ta-sand ta-draw d3" d="M156 66 Q196 40 222 98" style="fill:none;stroke-width:2"/>
    <rect class="ta-fill-s ta-grow d4" x="220" y="40" width="4" height="58"/>`),
  layers: svgA(`
    <rect class="ta-fill-s" x="36" y="20" width="84" height="18"/><rect class="ta-stroke" x="120" y="20" width="84" height="18"/>
    <text class="ta-label" x="46" y="33">Mapas base</text><text class="ta-label" x="146" y="33">Capas</text>
    ${[0, 1, 2, 3].map((i) => `<rect class="${i === 1 ? "ta-sand" : "ta-fill-i"} ta-fade" x="${36 + i * 42}" y="48" width="36" height="28"/>`).join("")}
    <path class="ta-fill-i ta-hop" d="M240 96 l46 -14 l46 14 l-46 14 z"/>
    <path class="ta-fill ta-hop d2" d="M240 78 l46 -14 l46 14 l-46 14 z"/>
    <path class="ta-fill-s ta-pop d3" d="M240 60 l46 -14 l46 14 l-46 14 z"/>`),
  capture: svgA(`
    <rect class="ta-stroke" x="90" y="12" width="180" height="104"/>
    <rect class="ta-fill-i" x="90" y="12" width="180" height="20"/>
    <rect class="ta-dot-s" x="98" y="18" width="8" height="8"/>
    <text class="ta-text" x="112" y="26" style="font-size:9px">3D Tiles PNOA · Tu título</text>
    ${[[110, 30], [134, 46], [158, 24], [182, 54], [206, 36], [230, 42]].map(([x, h], i) => `<rect class="ta-fill ta-grow d${i}" x="${x}" y="${96 - h}" width="18" height="${h}"/>`).join("")}
    <text class="ta-label ta-pop" x="98" y="110">Tu texto aquí</text>
    <rect class="ta-pulse" x="90" y="12" width="180" height="104" fill="rgba(255,255,255,.12)"/>`),
  login: svgA(`
    <rect class="ta-stroke" x="46" y="28" width="104" height="72"/>
    <rect class="ta-fill-i" x="84" y="40" width="28" height="28"/>
    <rect class="ta-fill-i" x="70" y="74" width="56" height="16"/>
    <path class="ta-sand ta-draw" d="M162 64 h56 m-8 -6 l8 6 l-8 6" style="fill:none;stroke-width:2"/>
    <g class="ta-pop"><rect class="ta-fill-s" x="230" y="38" width="96" height="52"/>
      <text class="ta-text" x="248" y="68">ArcGIS</text></g>
    <rect class="ta-dot ta-pulse" x="314" y="30" width="10" height="10"/>`),
  compare: svgA(`
    <rect class="ta-fill-i" x="50" y="20" width="130" height="92"/>
    <rect class="ta-fill-s" x="180" y="20" width="130" height="92"/>
    <text class="ta-label" x="60" y="104">PNOA</text><text class="ta-label" x="250" y="104">Google 3D</text>
    ${[[70, 40], [96, 58], [122, 30], [196, 48], [222, 36], [248, 62]].map(([x, h], i) => `<rect class="ta-fill ta-grow d${i}" x="${x}" y="${92 - h}" width="18" height="${h}"/>`).join("")}
    <line class="ta-sand ta-sway" x1="180" y1="14" x2="180" y2="118" style="stroke-width:3"/>`),
  done: svgA(`
    <rect class="ta-stroke ta-pulse" x="160" y="44" width="40" height="40"/>
    <rect class="ta-sand ta-pulse d3" x="160" y="44" width="40" height="40"/>
    <path class="ta-stroke ta-draw" d="M146 66 l22 20 l46 -46" style="stroke-width:4"/>`)
};

const TOUR = [
  { anim: "welcome", label: "Bienvenida", title: "Bienvenido a Experiencia Ciudades Digitales", text: "Recorre las mallas 3D realistas del PNOA ciudad a ciudad. Esta guía te enseña lo esencial en un par de minutos. Usa <kbd>←</kbd> <kbd>→</kbd> o el índice para moverte." },
  { anim: "navigate", label: "Navegación 3D", target: "#scene", inset: true, title: "Navega en 3D", text: "Botón izquierdo: desplazar · derecho: rotar e inclinar · rueda: zoom. Lo primero, para moverte con soltura; en la vista de España, pulsa un municipio para volar a él." },
  {
    anim: "copilot",
    label: "Tu copiloto",
    title: "Te presento a Tilo, tu copiloto",
    text: "Este pequeño robot viaja contigo por toda la experiencia y aparecerá arriba a la derecha cuando tenga algo que contarte: se pone <b>triste</b> si no hay mallas 3D donde estás y se queda en la esquina para <b>llevarte a la más cercana</b>, lo <b>celebra</b> cuando aterrizas sobre una malla y te dice cuándo la actualizó el PNOA, te cuenta las <b>novedades</b> de las dos últimas semanas y te <b>avisa</b> si estás en modo selectivo para que vuelvas a ver todo el servicio. De vez en cuando también te preguntará qué te parece. ¡Hazle caso, sabe de lo que habla!"
  },
  { anim: "evolution", label: "Vista de España", target: "#scene", inset: true, title: "España, de un vistazo", text: "Desde lejos, el mapa oscuro muestra los <b>municipios con malla 3D en turquesa</b>, unidos por arcos en el orden de su última actualización. Acércate o pulsa un municipio: la vista cambia a la <b>imagen real</b> con la malla 3D Tiles PNOA." },
  { anim: "search", label: "Buscador", target: "#hdr-search", title: "Busca ciudades y lugares", text: "Escribe una ciudad 3D Tiles PNOA, una dirección o un lugar. Las ciudades del servicio aparecen primero." },
  { anim: "location", label: "Ubicación", target: ".hdr-center", title: "Dónde estás", text: "La ciudad o zona en la que estás se actualiza mientras navegas. La altura de la cámara y las coordenadas bajo el cursor están abajo a la derecha, en la barra de estado." },
  { anim: "cities", label: "Ciudades", target: '[data-side-open="cities"]', title: "Catálogo de ciudades", text: "El panel lateral lista las ciudades del servicio agrupadas por comunidad, con su provincia, código INE y fecha de última actualización. Escribe para <b>filtrar</b> y pulsa cualquiera para <b>volar</b> a ella. Con <b>»</b> el panel se ensancha." },
  { anim: "data", label: "Cronología", target: '[data-side-open="timeline"]', title: "Cronología y evolución", text: "Indicadores del servicio (mallas servidas, % de municipios de España, última actualización y cuántas se sirven bien), la tarjeta <b>Evolución del servicio</b> (reproduce en 3D las mallas servidas según el mes de su última actualización; con ‹ › o la barra vuelves atrás en el tiempo) y tres pestañas: <b>Evolución</b>, <b>Cobertura</b> municipal comparada por comunidad y provincia y <b>Ciudades</b>, con la última actualización y el estado de cada malla." },
  { anim: "layers", label: "Capas", target: '[data-tool="layers"]', title: "Mapas base y capas", text: "Una ventana con dos pestañas: la <b>galería de mapas base</b>, con filtro por nombre, y las <b>capas</b> de la escena." },
  { anim: "measure", label: "Medición", target: '[data-tray="measure"]', open: "measure", title: "Herramientas de medición", text: "Distancia, área, volumen y perfil de elevación sobre la malla. Cada herramienta se abre en una ventana flotante; al abrir otra, la anterior se cierra para mantener limpia la pantalla." },
  { anim: "analysis", label: "Análisis 3D", target: '[data-tray="analysis"]', open: "analysis", title: "Análisis 3D y entorno", text: "Línea de visión, cuenca visual y corte, además de sol y sombras y meteorología. Cuando hay mediciones o análisis en la escena aparece <b>Limpiar</b>, en rojo, para borrarlos todos de una vez." },
  { anim: "compare", label: "Comparar", target: '[data-side-open="compare"]', title: "Compara mallas en vivo", text: "Pon PNOA junto a Google 3D u otra malla en <b>pantalla dividida</b> (cámaras sincronizadas) o en <b>fundido</b>. La <b>ficha técnica</b> muestra la fecha de lo que ves y la resolución medida de PNOA; el comparador sigue abierto aunque uses otros paneles. Puedes añadir mallas por id, SceneServer o 3D Tiles." },
  { anim: "capture", label: "Captura", target: "#btn-screenshot", title: "Captura con tu sello", text: "Genera una imagen con el formato de la aplicación: logo, título, tu propio texto, lugar, fecha y atribución. Revisa la vista previa y descárgala en PNG." },
  { anim: "login", label: "Iniciar sesión", target: "#btn-user", title: "Inicia sesión en ArcGIS", text: "Accede con tu cuenta de ArcGIS en su propia página (funciona igual en el móvil). La sesión desbloquea el contenido de tu organización, como <b>Google Photorealistic 3D</b>." },
  { anim: "feedback", label: "Feedback", target: '[data-tool="feedback"]', title: "Tu opinión, en segundos", text: "Desde <b>Feedback</b> en la barra inferior (o arriba a la derecha) abres un formulario rápido: elige el tipo —General, Error en la malla, Sugerencia, Dato incorrecto, Rendimiento u Otro—, valora la experiencia con las <b>cinco caras de Tilo</b> y añade un comentario. Se envía con la ciudad y la vista de cámara en la que estás, para que el equipo vea exactamente lo mismo que tú." },
  { anim: "done", label: "Fin", target: "#btn-tour", title: "¡Listo!", text: "Puedes repetir esta guía cuando quieras desde aquí. Al cerrarla, la cronología te muestra la evolución del servicio." }
];
let tourIdx = 0;
const TOUR_KEY = "pnoa3d.tourDone";

function tourShow(i) {
  if (document.querySelector(".mesh-note")) {
    document.querySelector(".mesh-note").remove(); // el aviso del robot no se superpone a la guía
    robotChip(); // en modo selectivo queda el robot en la esquina
  }
  tourIdx = Math.max(0, Math.min(i, TOUR.length - 1));
  const step = TOUR[tourIdx];
  closeTrays();
  if (step.open) {
    $(`[data-tray-panel="${step.open}"]`).hidden = false;
    $(`[data-tray="${step.open}"]`).setAttribute("aria-expanded", "true");
  }
  $("#tour-step").textContent = `Paso ${tourIdx + 1} de ${TOUR.length}`;
  for (const li of $$("#tour-index li")) {
    const i = +li.dataset.i;
    li.classList.toggle("on", i === tourIdx);
    li.classList.toggle("done", i < tourIdx);
    li.querySelector("button").setAttribute("aria-current", i === tourIdx ? "step" : "false");
  }
  $("#tour-anim").innerHTML = TOUR_ANIMS[step.anim] ?? "";
  $("#tour-title").textContent = step.title;
  $("#tour-text").innerHTML = step.text;
  $("#tour-bar").style.width = `${((tourIdx + 1) / TOUR.length) * 100}%`;
  $("#tour-prev").disabled = tourIdx === 0;
  $("#tour-next").textContent = tourIdx === TOUR.length - 1 ? "Terminar" : "Siguiente";

  requestAnimationFrame(() => {
    const spot = $("#tour-spot");
    const card = $("#tour-card");
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    let r;
    // objetivo oculto (p. ej. el panel de evolución fuera de la vista de España): tarjeta centrada
    const hasTarget = !!step.target && (step.inset || !!$(step.target)?.getClientRects().length);
    if (step.inset) {
      // la escena entera, con la tarjeta centrada encima
      const sc = $(step.target).getBoundingClientRect();
      r = { left: sc.left + 14, top: sc.top + 14, right: sc.right - 14, bottom: sc.bottom - 14 };
    } else if (step.target && $(step.target)?.getClientRects().length) {
      r = $(step.target).getBoundingClientRect();
      if (step.open) {
        // incluye la bandeja desplegada
        const t = $(`[data-tray-panel="${step.open}"]`).getBoundingClientRect();
        r = { left: Math.min(r.left, t.left), top: t.top, right: Math.max(r.right, t.right), bottom: r.bottom };
      }
    } else {
      r = { left: innerWidth / 2, top: innerHeight / 2, right: innerWidth / 2, bottom: innerHeight / 2 };
    }
    const pad = hasTarget && !step.inset ? 8 : 0;
    Object.assign(spot.style, {
      left: `${r.left - pad}px`,
      top: `${r.top - pad}px`,
      width: `${r.right - r.left + pad * 2}px`,
      height: `${r.bottom - r.top + pad * 2}px`
    });
    // Tarjeta: debajo del objetivo si cabe; si no, encima; sin objetivo, centrada
    let top;
    let left;
    if (!hasTarget || step.inset) {
      top = innerHeight / 2 - ch / 2;
      left = innerWidth / 2 - cw / 2;
    } else {
      top = r.bottom + 22;
      if (top + ch > innerHeight - 10) top = r.top - ch - 22;
      left = Math.min(Math.max(10, (r.left + r.right) / 2 - cw / 2), innerWidth - cw - 10);
    }
    card.style.left = `${left}px`;
    card.style.top = `${Math.max(10, top)}px`;
  });
}
// Índice de la guía: salta a cualquier paso
$("#tour-index").innerHTML = TOUR.map(
  (t, i) => `<li data-i="${i}"><button type="button"><b>${String(i + 1).padStart(2, "0")}</b><span>${t.label}</span></button></li>`
).join("");
$("#tour-index").addEventListener("click", (e) => {
  const li = e.target.closest("li");
  if (li) tourShow(+li.dataset.i);
});
function tourStart() {
  for (const { el } of windows.values()) el.classList.add("min");
  $("#tour").hidden = false;
  tourShow(0);
  $("#tour-next").focus();
}
function tourEnd() {
  $("#tour").hidden = true;
  // al cerrar la guía en la vista de España arranca la evolución del servicio
  setTimeout(() => !hashCity && evoAutoStart(), 400);
  closeTrays();
  localStorage.setItem(TOUR_KEY, "1");
}
$("#btn-tour").addEventListener("click", tourStart);
$("#tour-next").addEventListener("click", () => (tourIdx === TOUR.length - 1 ? tourEnd() : tourShow(tourIdx + 1)));
$("#tour-prev").addEventListener("click", () => tourShow(tourIdx - 1));
$("#tour-skip").addEventListener("click", tourEnd);
addEventListener("keydown", (e) => {
  if ($("#tour").hidden) return;
  if (e.key === "ArrowRight") $("#tour-next").click();
  else if (e.key === "ArrowLeft") tourShow(tourIdx - 1);
  else if (e.key === "Escape") tourEnd();
});
addEventListener("resize", () => !$("#tour").hidden && tourShow(tourIdx));

/* ==========================================================================
   Información y arranque
   ========================================================================== */
$("#service-link").href = conf.service.rootTileset;
$("#service-url").textContent = conf.service.rootTileset.replace(/^https?:\/\//, "");
// Info: indicadores en vivo del servicio
loadServiceDates()
  .then(({ rows, failing, total }) => {
    $("#inf-n").textContent = rows.length;
    if (rows.length) $("#inf-last").textContent = fmtDate(rows.at(-1).updated, { day: "numeric", month: "short", year: "numeric" });
    $("#inf-ok").innerHTML = `${total - failing.length}<small>/${total}</small>`;
  })
  .catch(() => {});
loadMuniStats()
  .then((st) => ($("#inf-pct").innerHTML = `${fmtPct(st.served, st.total)}<small>%</small>`))
  .catch(() => {});
$("#attribution").textContent = conf.app.attribution;
document.title = `${conf.app.title} · Visor 3D`;
setLocation(null);
layoutChanged();

if (selectiveMode) {
  const badge = $("#hdr-mode");
  badge.hidden = false;
  badge.querySelector("span").textContent = `Selectivo · ${cities.length}`;
  badge.title = `Sólo se cargan: ${cities.map((c) => c.name).join(", ")} · pulsa para gestionarlo`;
  badge.setAttribute("role", "button");
  badge.tabIndex = 0;
  badge.addEventListener("click", selectiveCricket);
  badge.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), selectiveCricket()));
  // el robot lo recuerda al entrar (esperando a que no haya guía abierta)
  setTimeout(function remind() {
    if (!selectiveMode) return;
    if (!$("#tour").hidden) return setTimeout(remind, 3000);
    selectiveCricket();
  }, 2200);
}

/* «Pepito Grillo» del modo selectivo: el robot avisa de que sólo se ven algunas mallas y,
   al cerrarlo, se queda en una esquina para volver a consultarlo */
function selectiveCricket() {
  if (!selectiveMode) return;
  document.querySelector(".robot-chip")?.remove();
  const names = cities.map((c) => esc(c.name));
  meshNote({
    mood: "info",
    title: "Estás en modo selectivo",
    html: `Sólo se cargan <strong>${cities.length} de ${allCities.length}</strong> mallas (${names.slice(0, 4).join(", ")}${names.length > 4 ? "…" : ""}). El resto del servicio no se está mostrando.`,
    autoClose: false,
    actions: [{ label: "Ver todas las mallas", run: exitSelective }, { label: "Seguir así" }],
    onClose: robotChip
  });
}
function robotChip() {
  if (!selectiveMode || document.querySelector(".robot-chip")) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "robot-chip";
  b.title = "Tilo: estás en modo selectivo · pulsa para ver todas las mallas";
  b.setAttribute("aria-label", "Modo selectivo: gestionar");
  b.innerHTML = `${robotFace(4)}<span>${cities.length}/${allCities.length}</span>`;
  b.addEventListener("click", selectiveCricket);
  tiloDock().prepend(b);
}
/* Esquina de Tilo: pila de chips del robot (modo selectivo, malla más cercana) */
function tiloDock() {
  let d = document.querySelector(".tilo-dock");
  if (!d) {
    d = document.createElement("div");
    d.className = "tilo-dock";
    document.body.append(d);
  }
  return d;
}

if (webScene) {
  const item = webScene.portalItem;
  const itemUrl = `${portalUrl}/home/item.html?id=${item.id}`;
  $("#scene-notice").hidden = false;
  $("#scene-link").href = itemUrl;
  $("#scene-title").textContent = item.title;
  $("#scene-owner").textContent = `Escena de la organización · ${portalUrl.replace(/^https?:\/\//, "")}`;
}

const hashCity = new URLSearchParams(location.hash.slice(1)).get("ciudad");
if (hashCity && cityById.has(hashCity)) flyToCity(hashCity);
else if (selectiveMode && cities.length === 1) flyToCity(cities[0].id, { animate: false });

if (!isMobile && conf.tour?.autoStart !== false && !localStorage.getItem(TOUR_KEY)) setTimeout(tourStart, 2500);

/* ==========================================================================
   Sesión de usuario (cabecera)
   ========================================================================== */
let portalUser = null;
async function refreshUser() {
  portalUser = null;
  if (esriId.findCredential(SHARING)) {
    try {
      const p = new Portal({ url: portalUrl, authMode: "immediate" });
      await p.load();
      portalUser = p.user ? { name: p.user.fullName || p.user.username, username: p.user.username, org: p.name } : null;
    } catch (err) {
      console.warn("No se pudo leer el usuario del portal", err);
    }
  }
  $("#user-kicker").textContent = portalUser ? "Sesión iniciada" : "ArcGIS";
  $("#user-name").textContent = portalUser ? portalUser.name.split(" ")[0] : "Iniciar sesión";
  $("#btn-user").classList.toggle("signed", !!portalUser);
  $("#btn-user").title = portalUser ? `${portalUser.name} (${portalUser.username})` : "Iniciar sesión en ArcGIS";
  $("#user-menu-name").textContent = portalUser?.name ?? "";
  $("#user-menu-org").textContent = portalUser ? `${portalUser.username} · ${portalUser.org ?? ""}` : "";
  renderCompareAuth();
  renderSources();
  globalThis.fbStatsUser?.();
  return portalUser;
}
async function signIn() {
  // Nunca se abre el diálogo de inicio de sesión del SDK sobre la escena: sólo OAuth en la página de ArcGIS
  if (!oauthAppId) {
    showAlert("Inicio de sesión no configurado", "Indica auth.oauthAppId en conf.json (Client ID de la aplicación OAuth registrada en ArcGIS).", "warning");
    return null;
  }
  try {
    // Flujo por redirección a la página de inicio de sesión de ArcGIS (no usa ventanas emergentes,
    // así que no lo bloquean los navegadores móviles). Al volver se restaura la ciudad.
    sessionStorage.setItem("pnoa-return", location.hash);
    $("#user-kicker").textContent = "Conectando";
    await esriId.getCredential(SHARING, { oAuthPopupConfirmation: false });
    return await refreshUser();
  } catch (err) {
    if (err?.name !== "identity-manager:user-aborted") console.warn(err);
    sessionStorage.removeItem("pnoa-return");
    refreshUser();
    return null;
  }
}
function signOut() {
  esriId.destroyCredentials();
  location.reload();
}
$("#btn-user").addEventListener("click", (e) => {
  e.stopPropagation();
  if (!portalUser) return signIn();
  const menu = $("#user-menu");
  menu.hidden = !menu.hidden;
  $("#btn-user").setAttribute("aria-expanded", String(!menu.hidden));
});
addEventListener("click", (e) => {
  if (!e.target.closest(".user-wrap")) $("#user-menu").hidden = true;
});
$("#user-signout").addEventListener("click", signOut);
$("#user-compare").addEventListener("click", () => {
  $("#user-menu").hidden = true;
  cmpSource = "google";
  openSide("compare");
  setCompareMode("split");
});

/* ==========================================================================
   Comparar mallas: PNOA frente a Google Photorealistic 3D u otras mallas
   ========================================================================== */
SIDES.compare = { kicker: "PNOA frente a otras mallas", title: "Comparar en vivo" };
const g3d = { portalUrl: "https://www.arcgis.com", ...conf.google3d };
const extraSources = [];
let cmpSource = "google";
let cmpMode = "off";
let viewB = null;
let sceneB = null;
let fadeState = null;
let googleCache = {};
let metricsTimer = null;

// Fuentes: Google (requiere sesión), mallas de la escena distintas de PNOA y las añadidas
function compareSources() {
  const pnoaSet = new Set(meshLayers);
  const sceneMeshes = map.allLayers
    .filter((l) => /integrated-mesh/.test(l.type) && !pnoaSet.has(l) && !extraSources.some((x) => x.layer === l))
    .toArray()
    .map((l) => ({ id: `layer:${l.id}`, label: l.title, detail: "Malla de la escena", layer: l }));
  return [
    { id: "google", label: "Google Photorealistic 3D", detail: "ArcGIS Online · requiere sesión", google: g3d.photorealisticItemId, locked: !portalUser },
    { id: "google-hybrid", label: "Google 3D híbrido (con etiquetas)", detail: "ArcGIS Online · requiere sesión", google: g3d.hybridItemId, locked: !portalUser },
    ...sceneMeshes,
    ...extraSources
  ];
}
function renderSources() {
  const box = $("#cmp-sources");
  if (!box) return;
  box.innerHTML = compareSources()
    .map(
      (s) => `<button type="button" role="radio" aria-checked="${s.id === cmpSource}" class="cmp-src${s.id === cmpSource ? " on" : ""}${s.locked ? " locked" : ""}" data-id="${esc(s.id)}">
        <calcite-icon icon="${s.locked ? "lock" : s.google ? "globe" : "layer"}" scale="s"></calcite-icon>
        <span><b>${esc(s.label)}</b><small>${esc(s.detail)}</small></span></button>`
    )
    .join("");
  globalThis.renderSpecs?.();
}
$("#cmp-sources").addEventListener("click", async (e) => {
  const b = e.target.closest(".cmp-src");
  if (!b) return;
  const src = compareSources().find((s) => s.id === b.dataset.id);
  if (src.locked && !(await signIn())) return;
  cmpSource = src.id;
  renderSources();
  if (cmpMode !== "off") await setCompareMode(cmpMode, { force: true });
});
function renderCompareAuth() {
  const box = $("#cmp-auth");
  if (!box) return;
  box.innerHTML = portalUser
    ? `<p class="cmp-user"><calcite-icon icon="user" scale="s"></calcite-icon><span>Sesión iniciada como <b>${esc(portalUser.name)}</b></span></p>`
    : `<p class="cmp-help">Para comparar con <b>Google Photorealistic 3D</b> inicia sesión en ArcGIS con un usuario de una organización que tenga habilitado ese mapa base.</p>
       <button class="btn btn-solid" type="button" id="cmp-signin"><calcite-icon icon="sign-in" scale="s"></calcite-icon> Iniciar sesión</button>`;
  box.querySelector("#cmp-signin")?.addEventListener("click", signIn);
}

// Añadir mallas: id de elemento del portal, URL de SceneServer o tileset.json de 3D Tiles
async function addMesh(value) {
  const v = value.trim();
  if (!v) return;
  let layer;
  try {
    if (/^[0-9a-f]{32}$/i.test(v)) layer = await Layer.fromPortalItem({ portalItem: { id: v, portal: new Portal({ url: portalUrl }) } });
    else if (/SceneServer/i.test(v)) layer = new IntegratedMeshLayer({ url: v });
    else layer = new IntegratedMesh3DTilesLayer({ url: v });
    await layer.load();
    if (!/integrated-mesh/.test(layer.type)) throw new Error(`El elemento es de tipo «${layer.type}», no una malla integrada.`);
    map.add(layer);
    const src = { id: `extra:${layer.id}`, label: layer.title || "Malla añadida", detail: "Añadida a la escena", layer };
    extraSources.push(src);
    cmpSource = src.id;
    renderSources();
    if (layer.fullExtent) view.goTo(layer.fullExtent).catch(() => {});
    return src;
  } catch (err) {
    showAlert("No se pudo añadir la malla", err?.message ?? String(err));
  }
}
$("#cmp-add").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (await addMesh($("#cmp-add-input").value)) $("#cmp-add-input").value = "";
});
for (const m of conf.compare?.extraMeshes ?? []) addMesh(m);

async function googleBasemap(itemId) {
  googleCache[itemId] ??= (async () => {
    const bm = new Basemap({ portalItem: { id: itemId, portal: new Portal({ url: g3d.portalUrl }) } });
    await bm.load();
    return bm;
  })().catch((err) => {
    delete googleCache[itemId];
    throw err;
  });
  return googleCache[itemId];
}
const currentSource = () => compareSources().find((s) => s.id === cmpSource) ?? compareSources()[0];

// Segunda vista sincronizada (lado a lado)
let activeView = null;
function syncViews() {
  const handles = [];
  const link = (from, to) =>
    reactiveUtils.watch(
      () => from.camera,
      (cam) => {
        if (activeView === from && cam) to.camera = cam;
      }
    );
  activeView = view;
  handles.push(link(view, viewB), link(viewB, view));
  for (const [el, v] of [[sceneEl, view], [sceneB, viewB]]) {
    const set = () => (activeView = v);
    el.addEventListener("pointerdown", set);
    el.addEventListener("wheel", set, { passive: true });
    el.addEventListener("pointerenter", set);
    handles.push({ remove: () => ["pointerdown", "wheel", "pointerenter"].forEach((t) => el.removeEventListener(t, set)) });
  }
  // un vuelo programático (ciudad, búsqueda) siempre parte de la vista principal
  handles.push(reactiveUtils.watch(() => view.animation, (a) => a && (activeView = view)));
  return handles;
}
let syncHandles = [];
async function openSplit(src) {
  sceneB = document.createElement("arcgis-scene");
  sceneB.id = "scene-b";
  sceneB.qualityProfile = sceneEl.qualityProfile;
  sceneB.setAttribute("aria-label", `Vista comparada: ${src.label}`);
  const mapB = new Map({ ground: "world-elevation" });
  if (src.google) mapB.basemap = await googleBasemap(src.google).then((bm) => bm.clone());
  else {
    mapB.basemap = map.basemap?.clone?.() ?? conf.scene.basemap;
    mapB.add(src.layer.clone());
  }
  mapB.ground.navigationConstraint = { type: "none" };
  sceneB.map = mapB;
  sceneB.camera = view.camera.clone();
  sceneEl.after(sceneB);
  await sceneB.viewOnReady();
  noFocusRing(sceneB);
  viewB = sceneB.view;
  viewB.environment.lighting = view.environment.lighting.clone();
  viewB.ui.components = [];
  document.body.classList.add("cmp-split");
  $("#cmp-labels")?.remove();
  document.body.insertAdjacentHTML(
    "beforeend",
    `<div id="cmp-labels" class="cmp-labels" aria-hidden="true"><span class="cmp-label a">PNOA · IGN</span><span class="cmp-label b">${esc(src.label)}</span><i class="cmp-divider"></i></div>`
  );
  layoutChanged();
  syncHandles = syncViews();
}
function closeSplit() {
  syncHandles.forEach((h) => h.remove());
  syncHandles = [];
  sceneB?.remove();
  sceneB = null;
  viewB = null;
  document.body.classList.remove("cmp-split");
  $("#cmp-labels")?.remove();
  layoutChanged();
}
// Fundido: la malla comparada bajo PNOA en la misma vista; el deslizador ajusta la opacidad de PNOA
async function openFade(src) {
  fadeState = { basemap: map.basemap, layer: null };
  if (src.google) map.basemap = await googleBasemap(src.google);
  else {
    fadeState.layer = src.layer;
    fadeState.layerVisible = src.layer.visible;
    src.layer.visible = true;
  }
  applyFade();
}
function applyFade() {
  const v = Number($("#cmp-fade").value);
  meshLayer.opacity = v;
  if (fadeState?.layer) fadeState.layer.opacity = 1 - v * 0.6;
}
function closeFade() {
  if (!fadeState) return;
  map.basemap = fadeState.basemap;
  if (fadeState.layer) {
    fadeState.layer.opacity = 1;
    fadeState.layer.visible = fadeState.layerVisible;
  }
  meshLayer.opacity = 1;
  fadeState = null;
}
$("#cmp-fade").addEventListener("calciteSliderInput", applyFade);

async function setCompareMode(mode, { force = false } = {}) {
  if (mode === cmpMode && !force) return;
  const src = currentSource();
  if (mode !== "off" && src.locked && !(await signIn())) mode = "off";
  closeSplit();
  closeFade();
  cmpMode = mode;
  for (const b of $$("#cmp-mode button")) {
    b.classList.toggle("on", b.dataset.mode === mode);
    b.setAttribute("aria-checked", String(b.dataset.mode === mode));
  }
  $("#cmp-fade-row").hidden = mode !== "fade";
  try {
    if (mode === "split") await openSplit(currentSource());
    else if (mode === "fade") await openFade(currentSource());
  } catch (err) {
    console.error(err);
    showAlert(
      "No se pudo cargar la malla comparada",
      src.google
        ? `${err?.message ?? err}. Comprueba que tu organización tiene habilitado el mapa base Google Photorealistic 3D y permite el referrer de esta aplicación.`
        : String(err?.message ?? err)
    );
    closeSplit();
    closeFade();
    cmpMode = "off";
    for (const b of $$("#cmp-mode button")) b.classList.toggle("on", b.dataset.mode === "off");
  }
  clearInterval(metricsTimer);
  metricsTimer = cmpMode === "off" ? null : setInterval(renderMetrics, 1000);
  renderMetrics();
  renderSpecs();
  globalThis.evoSync?.(); // al cerrar el comparador vuelve la vista de España si la cámara está lejos
}
$("#cmp-mode").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (b) setCompareMode(b.dataset.mode);
});

// Métricas de nivel de detalle a partir de SceneView.performanceInfo
const mb = (bytes) => bytes / 1048576;
function layerStats(v, layers) {
  const set = new Set(layers);
  const infos = v?.performanceInfo?.layerPerformanceInfos ?? [];
  const mem = infos.filter((i) => set.has(i.layer)).reduce((a, i) => a + (i.memory ?? 0), 0);
  const updating = layers.some((l) => v?.allLayerViews?.find((lv) => lv.layer === l)?.updating);
  return { mem, updating, quality: v?.performanceInfo?.quality ?? 1 };
}
function renderMetrics() {
  const box = $("#cmp-metrics");
  if (!box) return;
  if (cmpMode === "off") {
    box.innerHTML = `<p class="muted">Activa un modo de comparación para medir ambas mallas.</p>`;
    return;
  }
  const src = currentSource();
  const a = layerStats(view, meshLayers);
  let b;
  if (cmpMode === "split" && viewB) {
    const ls = viewB.map.allLayers.filter((l) => /integrated-mesh|tile/.test(l.type)).toArray();
    b = layerStats(viewB, ls);
  } else if (cmpMode === "fade") {
    const ls = src.google ? map.basemap.baseLayers.toArray() : [src.layer];
    b = layerStats(view, ls);
  } else b = { mem: 0, updating: true, quality: 1 };
  const max = Math.max(a.mem, b.mem, 1);
  const row = (label, s, cls) => `
    <div class="cmp-metric ${cls}">
      <div class="cmp-metric-head"><b>${esc(label)}</b><span>${s.updating ? "cargando…" : "completo"}</span></div>
      <div class="cmp-bar"><i style="width:${((s.mem / max) * 100).toFixed(1)}%"></i></div>
      <div class="cmp-metric-foot"><span>${mb(s.mem).toFixed(1)} MB en memoria</span></div>
    </div>`;
  box.innerHTML = row("PNOA · IGN", a, "a") + row(src.label, b, "b") + `<p class="cmp-ratio">Altura de cámara ${fmt(view.camera?.position?.z ?? 0)} m</p>`;
}

/* Ficha técnica: sólo datos publicados o medidos. La resolución de PNOA se mide en sus propias
   teselas: se baja por la rama más fina del tileset de la ciudad y, en varias teselas del nivel más
   fino, se suma el área real de los triángulos (m²) y los píxeles de textura que ocupan (UV × tamaño
   de la imagen). Tamaño medio de píxel = √(área / píxeles). */
const resCache = new globalThis.Map();
function imgDims(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return [(b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19], (b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]];
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i < b.length - 9; ) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xc3) return [(b[i + 7] << 8) | b[i + 8], (b[i + 5] << 8) | b[i + 6]];
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  return null;
}
function pnoaResolution(city) {
  if (!resCache.has(city.id)) {
    const p = (async () => {
      let url = city.url;
      let leaf = null;
      for (let depth = 0; depth < 16 && !leaf; depth++) {
        const json = await fetch(url).then((r) => r.json());
        const tiles = [];
        const walk = (n) => {
          tiles.push(n);
          (n.children ?? []).forEach(walk);
        };
        walk(json.root);
        const byErr = (a, b) => a.geometricError - b.geometricError;
        const next = tiles.filter((t) => /\.json$/i.test(t.content?.uri ?? "")).sort(byErr)[0];
        if (next) url = new URL(next.content.uri, url).href;
        else leaf = { tiles: tiles.filter((t) => /\.b3dm$/i.test(t.content?.uri ?? "") && !t.children?.length), base: url };
      }
      if (!leaf?.tiles.length) throw new Error("sin teselas b3dm");
      const leaves = leaf.tiles;
      const minErr = Math.min(...leaves.map((t) => t.geometricError));
      const finest = leaves.filter((t) => t.geometricError <= minErr * 1.01).slice(0, 6);
      let surf = 0;
      let texels = 0;
      let tris = 0;
      for (const tile of finest) {
        const buf = await fetch(new URL(tile.content.uri, leaf.base)).then((r) => r.arrayBuffer());
        const dv = new DataView(buf);
        const g = 28 + dv.getUint32(12, true) + dv.getUint32(16, true) + dv.getUint32(20, true) + dv.getUint32(24, true);
        const jl = dv.getUint32(g + 12, true);
        const gj = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, g + 20, jl)));
        const bin = g + 20 + jl + 8;
        const acc = (i, n) => {
          const a = gj.accessors[i];
          const bv = gj.bufferViews[a.bufferView];
          const off = bin + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
          const T = a.componentType === 5126 ? Float32Array : a.componentType === 5123 ? Uint16Array : a.componentType === 5121 ? Uint8Array : Uint32Array;
          return new T(buf.slice(off, off + a.count * n * T.BYTES_PER_ELEMENT));
        };
        // escala del nodo (la matriz suele ser rotación + traslación)
        const m = gj.nodes?.find((n) => n.mesh != null)?.matrix;
        const k2 = m ? Math.cbrt(Math.abs(m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]))) ** 2 : 1;
        for (const mesh of gj.meshes ?? [])
          for (const pr of mesh.primitives) {
            const P = acc(pr.attributes.POSITION, 3);
            const I = pr.indices != null ? acc(pr.indices, 1) : null;
            const U = pr.attributes.TEXCOORD_0 != null ? acc(pr.attributes.TEXCOORD_0, 2) : null;
            const ti = gj.materials?.[pr.material]?.pbrMetallicRoughness?.baseColorTexture?.index;
            const im = ti != null ? gj.images?.[gj.textures[ti].source] : null;
            const ib = im && gj.bufferViews[im.bufferView];
            const d = ib && imgDims(new Uint8Array(buf, bin + (ib.byteOffset ?? 0), Math.min(ib.byteLength, 65536)));
            const nT = (I ? I.length : P.length / 3) / 3;
            tris += nT;
            for (let t = 0; t < nT; t++) {
              const a = I ? I[3 * t] : 3 * t;
              const b = I ? I[3 * t + 1] : 3 * t + 1;
              const c = I ? I[3 * t + 2] : 3 * t + 2;
              const ux = P[3 * b] - P[3 * a], uy = P[3 * b + 1] - P[3 * a + 1], uz = P[3 * b + 2] - P[3 * a + 2];
              const vx = P[3 * c] - P[3 * a], vy = P[3 * c + 1] - P[3 * a + 1], vz = P[3 * c + 2] - P[3 * a + 2];
              const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * k2;
              surf += area;
              if (U && d) texels += 0.5 * Math.abs((U[2 * b] - U[2 * a]) * (U[2 * c + 1] - U[2 * a + 1]) - (U[2 * c] - U[2 * a]) * (U[2 * b + 1] - U[2 * a + 1])) * d[0] * d[1];
            }
          }
      }
      return {
        cm: surf && texels ? Math.sqrt(surf / texels) * 100 : null,
        density: surf ? (tris / surf) * 100 : null,
        error: minErr,
        tiles: finest.length
      };
    })();
    p.catch(() => resCache.delete(city.id));
    resCache.set(city.id, p);
  }
  return resCache.get(city.id);
}
// ciudad PNOA que se está viendo (la más cercana al centro de la vista)
function cityInView() {
  const c = view.center;
  if (!c) return currentCity;
  let best = null;
  for (const city of allCities) {
    const d = distM(c.longitude, c.latitude, ...city.center) - city.extentRadius;
    if (!best || d < best.d) best = { city, d };
  }
  return best && best.d < 20000 ? best.city : currentCity;
}
let specsSeq = 0;
async function renderSpecs() {
  const box = $("#cmp-specs");
  if (!box || sideOpen !== "compare") return;
  const seq = ++specsSeq;
  const city = cityInView();
  const src = currentSource();
  const NP = '<span class="muted">No publicada</span>';
  const [dates, res] = await Promise.all([
    loadServiceDates().catch(() => null),
    city ? pnoaResolution(city).catch(() => null) : null
  ]);
  if (seq !== specsSeq) return;
  const upd = city && dates?.byId.get(city.id)?.updated;
  const fmtN = (n, d = 0) => n.toLocaleString("es-ES", { maximumFractionDigits: d, minimumFractionDigits: d });
  const a = {
    who: "IGN · CNIG (PNOA)",
    origin: "Fotogrametría de vuelos aéreos PNOA",
    date: city ? `${esc(city.name)}: ${upd ? `actualizada el ${fmtDate(upd)}` : "fecha no disponible"}${city.year ? ` · vuelo ${city.year}` : ""}` : '<span class="muted">Acércate a una ciudad</span>',
    res: res?.cm ? `≈ ${fmtN(res.cm, 1)} cm/píxel <small>(medida)</small>` : city ? '<span class="muted">Midiendo…</span>' : "—",
    mesh: res?.density ? `≈ ${fmtN(res.density, 0)} triángulos / 100 m² de superficie` : "—",
    lod: res ? `error geométrico ${fmtN(res.error, 1)} m en el nivel más fino` : "—",
    format: "OGC 3D Tiles 1.0 (b3dm) · servicio abierto",
    license: "CC BY 4.0 · scne.es"
  };
  const item = src.layer?.portalItem;
  const b = src.google
    ? {
        who: "Google (Map Tiles API)",
        origin: "Fotogrametría de imágenes aéreas y de satélite",
        date: `${NP}: Google no indica la fecha de captura de cada zona`,
        res: NP,
        mesh: NP,
        lod: NP,
        format: "OGC 3D Tiles (glTF) · mapa base de ArcGIS Online",
        license: "Términos de Google Maps Platform · requiere sesión"
      }
    : {
        who: item ? "Elemento de ArcGIS" : "Malla añadida",
        origin: NP,
        date: item?.modified ? `elemento modificado el ${fmtDate(item.modified)}` : NP,
        res: NP,
        mesh: NP,
        lod: NP,
        format: src.layer?.type === "integrated-mesh-3dtiles" ? "OGC 3D Tiles" : "Scene Layer (I3S)",
        license: NP
      };
  const rows = [
    ["Productor", "who"],
    ["Origen", "origin"],
    ["Fecha de lo que ves", "date"],
    ["Resolución de textura", "res"],
    ["Densidad de malla", "mesh"],
    ["Nivel de detalle", "lod"],
    ["Formato", "format"],
    ["Licencia", "license"]
  ];
  box.innerHTML = `<table class="cmp-spec-t"><thead><tr><th></th><th><i class="a"></i>PNOA · IGN</th><th><i class="b"></i>${esc(src.label)}</th></tr></thead><tbody>${rows
    .map(([l, k]) => `<tr><th>${l}</th><td>${a[k]}</td><td>${b[k]}</td></tr>`)
    .join("")}</tbody></table>
    <p class="cmp-help">Resolución y densidad de PNOA medidas en ${res?.tiles ?? "varias"} teselas del nivel más fino de ${city ? esc(city.name) : "la ciudad"}: área real de los triángulos (suelo, tejados y fachadas) frente a los píxeles de textura que ocupan.
      Google no publica la resolución ni la fecha de sus mallas: compáralas a simple vista en <b>lado a lado</b>.</p>`;
  if (city && !res) pnoaResolution(city).then(() => seq === specsSeq && renderSpecs()).catch(() => {});
}
reactiveUtils.watch(() => view.stationary, (st) => st && sideOpen === "compare" && renderSpecs());
renderSources();
renderCompareAuth();
refreshUser();

/* ==========================================================================
   Modo evolución (vista de España, 3D)
   Lo gobierna la cronología: con el panel abierto y la cámara lejos, la escena
   pasa a un mapa base oscuro y los municipios con malla (límites IGN · Living
   Atlas) se levantan como haces de luz en el orden de su última actualización
   (versión actual del tileset), unidos por arcos. Sólo se muestra lo publicado: ni
   metas ni previsiones. Al bajar a una ciudad vuelve la imagen real.
   ========================================================================== */
const SPAIN_CAM = () =>
  new Camera({ position: new Point({ longitude: -5.0, latitude: 31.0, z: 1000000 }), heading: 0, tilt: 42 });
const COV_ALT = 160000; // por encima de esta altura de cámara la evolución está disponible
const ARC_Z = 6000; // altura de partida de los arcos entre ciudades (m)
const C_SERVED = [46, 230, 200];
const C_FLASH = [220, 255, 250];
const hideLayer = (title, extra = {}) => new GraphicsLayer({ title, listMode: "hide", visible: false, ...extra });
const evoServed = hideLayer("Municipios publicados", { elevationInfo: { mode: "on-the-ground" } });
const covLayer = hideLayer("Ondas de cobertura", { elevationInfo: { mode: "on-the-ground" } });
const evoLinks = hideLayer("Arcos de publicación", { elevationInfo: { mode: "absolute-height" } });
const covLabels = hideLayer("Etiquetas de cobertura", { elevationInfo: { mode: "relative-to-ground" } });
const EVO_LAYERS = [evoServed, covLayer, evoLinks, covLabels];
const covState = { items: [], months: [], idx: -1, playing: false, played: false, timer: null, anims: new Set(), active: false, ready: false };

// Símbolos. Los municipios publicados son polígonos planos en turquesa flúor (sin extrusión: se
// dibujan sobre el terreno y apenas cuestan); sólo cambian de símbolo al aparecer (destello) y al reposar.
const C_FLUOR = [25, 255, 209];
const servedSym = (flash = false) => ({
  type: "polygon-3d",
  symbolLayers: [
    {
      type: "fill",
      material: { color: flash ? [...C_FLASH, 0.95] : [...C_FLUOR, 0.62] },
      outline: { color: flash ? [255, 255, 255, 1] : [...C_FLUOR, 1], size: flash ? 2.4 : 1.6 }
    }
  ]
});
const ringSym = (w, a, color) => ({
  type: "point-3d",
  symbolLayers: [{ type: "object", resource: { primitive: "cylinder" }, width: w, depth: w, height: 250, anchor: "bottom", material: { color: [...color, a] } }]
});
// Rendimiento: lo que se mueve en cada fotograma son símbolos de punto (cilindros, esferas), que el
// SDK actualiza sin volver a teselar geometría; los polígonos sólo cambian al aparecer y al reposar.
const pillarSym = (h, a) => ({
  type: "point-3d",
  symbolLayers: [{ type: "object", resource: { primitive: "cylinder" }, width: 2600, depth: 2600, height: Math.max(h, 1), anchor: "bottom", material: { color: [...C_FLASH, a], emissive: { strength: 2.5, source: "color" } } }]
});
const cometSym = {
  type: "point-3d",
  symbolLayers: [{ type: "object", resource: { primitive: "sphere" }, width: 7000, depth: 7000, height: 7000, anchor: "center", material: { color: [210, 212, 255, 1], emissive: { strength: 3, source: "color" } } }]
};
const arcSym = (a) => ({ type: "line-3d", symbolLayers: [{ type: "line", size: 2.2, material: { color: [165, 168, 255, a] }, cap: "round", join: "round" }] });
const scanSym = (a) => ({
  type: "line-3d",
  symbolLayers: [{ type: "path", profile: "quad", width: 2500, height: 70000, anchor: "bottom", material: { color: [...C_SERVED, a], emissive: { strength: 1.5, source: "color" } } }]
});
const labelSym = (text, served) => ({
  type: "point-3d",
  symbolLayers: [
    {
      type: "text",
      text,
      size: served ? 12 : 10.5,
      material: { color: served ? "white" : [214, 214, 255] },
      halo: { color: served ? [8, 40, 46, 0.9] : [24, 22, 60, 0.9], size: 1.4 },
      font: { weight: "bold" }
    }
  ],
  verticalOffset: { screenLength: 14 }
});
function setLabelHeight(it, h) {
  it.label.geometry = new Point({ longitude: it.c.lon, latitude: it.c.lat, z: h });
}
function showLabels(items) {
  const on = new Set(items);
  for (const it of covState.items) it.label.visible = on.has(it);
  covState.labeled = on;
}

// Arco entre dos ciudades (en el aire, proporcional a la distancia)
function arcPath(a, b, n = 28) {
  const dx = (b.lon - a.lon) * 111320 * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  const dy = (b.lat - a.lat) * 110540;
  const lift = Math.max(Math.hypot(dx, dy) * 0.12, 8000);
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [a.lon + (b.lon - a.lon) * t, a.lat + (b.lat - a.lat) * t, ARC_Z + Math.sin(Math.PI * t) * lift];
  });
}
const lineGeom = (path) => ({ type: "polyline", paths: [path], spatialReference: { wkid: 4326 } });

// Límites municipales (IGN · Living Atlas) de las ciudades con malla
async function fetchMunicipalities(codes) {
  const out = new globalThis.Map();
  const list = [...new Set(codes.filter(Boolean))];
  for (let i = 0; i < list.length; i += 80) {
    const body = new URLSearchParams({
      where: `codine IN (${list.slice(i, i + 80).map((c) => `'${c}'`).join(",")})`,
      outFields: "codine,NAMEUNIT",
      outSR: "4326",
      maxAllowableOffset: "0.002",
      geometryPrecision: "5",
      f: "json"
    });
    const res = await fetch(`${muniUrl()}/query`, { method: "POST", body }).then((r) => r.json());
    for (const f of res.features ?? []) out.set(f.attributes.codine, { type: "polygon", rings: f.geometry.rings, spatialReference: { wkid: 4326 } });
  }
  return out;
}

async function setupCoverage3D() {
  map.addMany(EVO_LAYERS);
  const { rows } = await loadServiceDates();
  const shapes = await fetchMunicipalities(rows.map((r) => r.city.ine)).catch((err) => {
    console.warn("Límites municipales", err);
    return new globalThis.Map();
  });
  const dot = (c) => ({ type: "polygon", rings: [circleRing(c.lon, c.lat, 0.04)], spatialReference: { wkid: 4326 } });
  const byId = new globalThis.Map();
  for (const r of rows) {
    const c = { id: r.city.id, name: r.city.name, province: r.city.province, ine: r.city.ine, lon: r.city.center[0], lat: r.city.center[1], date: r.updated };
    const attrs = { cid: c.id, name: c.name, served: 1 };
    const poly = new Graphic({ geometry: shapes.get(c.ine) ?? dot(c), symbol: servedSym(), attributes: attrs });
    const ring = new Graphic({ geometry: new Point({ longitude: c.lon, latitude: c.lat }), symbol: ringSym(1, 0, C_SERVED), attributes: attrs });
    const label = new Graphic({ symbol: labelSym(c.name, true), visible: false });
    const pillar = new Graphic({ geometry: new Point({ longitude: c.lon, latitude: c.lat }), symbol: pillarSym(1, 0), attributes: attrs, visible: false });
    const it = { c, poly, ring, label, pillar, served: true, row: r };
    covState.items.push(it);
    byId.set(c.id, it);
  }
  for (const it of covState.items) setLabelHeight(it, 0);
  evoServed.addMany(covState.items.map((x) => x.poly));
  covLayer.addMany(covState.items.flatMap((x) => [x.ring, x.pillar]));
  covLabels.addMany(covState.items.map((x) => x.label));

  // orden de última actualización: arcos entre ciudades consecutivas
  const servedItems = covState.items; // ya ordenadas por fecha de última actualización
  servedItems.forEach((it, i) => {
    const prev = servedItems[i - 1];
    if (!prev) return;
    it.arcPath = arcPath(prev.c, it.c);
    it.arc = new Graphic({ geometry: lineGeom(it.arcPath), symbol: arcSym(0.2) });
    it.comet = new Graphic({ geometry: new Point({ longitude: prev.c.lon, latitude: prev.c.lat, z: it.arcPath[0][2] }), symbol: cometSym, visible: false });
  });
  evoLinks.addMany(servedItems.filter((x) => x.arc).flatMap((x) => [x.arc, x.comet]));
  covState.scan = new Graphic({ geometry: lineGeom([[-9.6, 44, 0], [4.4, 44, 0]]), symbol: scanSym(0), visible: false });
  evoLinks.add(covState.scan);
  // meses con alguna malla actualizada (versión actual)
  const byMonth = {};
  for (const r of rows) {
    const k = monthKey(r.updated);
    (byMonth[k] ??= { key: k, date: new Date(r.updated.getFullYear(), r.updated.getMonth(), 1), items: [] }).items.push(byId.get(r.city.id));
  }
  covState.months = Object.values(byMonth).sort((a, b) => a.date - b.date);
  $("#cov-scrub").max = String(covState.months.length - 1);
  loadMuniStats()
    .then((st) => {
      covState.muniTotal = st.total;
      updateCovHud(covState.idx);
      if (!covState.playing && covState.idx >= covState.months.length - 1) covFinish();
    })
    .catch((err) => console.warn("Total de municipios", err));
  showCoverageFinal();
  covState.ready = true;
  reactiveUtils.watch(() => (view.camera?.position?.z ?? 0) > COV_ALT, evoSync, { initial: true });
  requestAnimationFrame(covFrame);
}
function circleRing(lon, lat, r) {
  return Array.from({ length: 25 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    return [lon + (r * Math.cos(a)) / Math.cos((lat * Math.PI) / 180), lat + r * Math.sin(a)];
  });
}

/* Transición suave imagen ⇄ lona oscura: el mapa base de imágenes nunca se cambia. La lona gris
   oscuro 3D (sólo su capa base, sin edificios ni etiquetas) va como capa propia encima y su opacidad,
   igual que la de los municipios, sigue a la altura de la cámara entre FADE_NEAR y FADE_FAR. */
const FADE_NEAR = conf.evolution?.fadeNear ?? 70000;
const FADE_FAR = conf.evolution?.fadeFar ?? 260000;
// Vista cercana: siempre la imagen real (la escena de la organización puede traer otro mapa base)
const NEAR_BASEMAP = conf.evolution?.nearBasemap ?? "satellite";
if (NEAR_BASEMAP && !/imágenes|imagery|satellite/i.test(`${map.basemap?.title} ${map.basemap?.id}`)) map.basemap = Basemap.fromId(NEAR_BASEMAP);
const darkGroup = new GroupLayer({ title: "Lona gris oscuro", listMode: "hide", opacity: 0, visible: false });
map.layers.add(darkGroup, 0);
(async () => {
  const bm = Basemap.fromId(conf.evolution?.basemap ?? "dark-gray-3d");
  await bm.load();
  const base = bm.baseLayers.toArray().filter((l) => !(l.type === "scene" || /label|etiquet|building|edific|poi/i.test(`${l.title} ${l.id}`)));
  bm.baseLayers.removeMany(base);
  darkGroup.addMany(base);
})().catch((err) => console.warn("Lona gris oscuro", err));

const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const isImageryBm = (bm) => /imágenes|imagery|satellite|hybrid|híbrid/i.test(`${bm?.title ?? ""} ${bm?.id ?? ""} ${bm?.portalItem?.title ?? ""}`);
let darkAllowed = isImageryBm(map.basemap);
let fadeLevel = -1;
function applyDarkFade(z) {
  const t = smooth((z - FADE_NEAR) / (FADE_FAR - FADE_NEAR));
  if (Math.abs(t - fadeLevel) < 0.01 && t !== 0 && t !== 1) return;
  fadeLevel = t;
  const on = t > 0.005;
  darkGroup.visible = on && darkAllowed;
  darkGroup.opacity = t;
  for (const l of EVO_LAYERS) {
    l.visible = on;
    l.opacity = t;
  }
}
reactiveUtils.watch(() => view.camera?.position?.z ?? 0, applyDarkFade, { initial: true });
// La lona oscura sólo cubre el mapa base de imágenes por defecto: si el usuario elige otro mapa base
// (también durante la evolución) se ve el suyo, con los municipios encima
reactiveUtils.watch(
  () => map.basemap,
  (bm) => {
    darkAllowed = isImageryBm(bm);
    fadeLevel = -1;
    applyDarkFade(view.camera?.position?.z ?? 0);
  }
);

/* Vista nacional (cámara lejana): lona oscura + municipios. Al acercarse a una ciudad o pulsarla:
   imagen real y malla 3D Tiles PNOA. La cronología abierta muestra el panel de evolución y la animación. */
function evoSync() {
  if (!covState.ready) return;
  // mientras se compara no se entra en el modo evolución: el comparador sólo lo cierra el usuario
  const far = (view.camera?.position?.z ?? 0) > COV_ALT && cmpMode === "off";
  if (far !== covState.active) (far ? enterEvo : exitEvo)();
  const tl = covState.active && sideOpen === "timeline" && !covState.hudClosed;
  $("#cov-hud").hidden = !tl;
  if (tl && !covState.played) setTimeout(() => covState.active && sideOpen === "timeline" && !covState.played && covPlay(true), 700);
  if (!tl && covState.playing) {
    covPause();
    showCoverageFinal();
  }
}
// La luz y la atmósfera cambian a mitad del fundido, cuando la lona ya cubre la mitad de la imagen
function enterEvo() {
  covState.active = true;
  covState.savedEnv = { lighting: view.environment.lighting.clone(), atmosphere: view.environment.atmosphereEnabled };
  view.environment.lighting = { type: "virtual", directShadowsEnabled: false };
  view.environment.atmosphereEnabled = false;
  document.body.classList.add("evo-on");
}
function exitEvo() {
  covState.active = false;
  covPause();
  document.body.classList.remove("evo-on");
  const sv = covState.savedEnv;
  if (sv) {
    view.environment.lighting = sv.lighting;
    view.environment.atmosphereEnabled = sv.atmosphere;
  }
  showCoverageFinal();
}
// Por defecto, al entrar en la vista de España (sin ciudad en la URL) arranca la cronología con la evolución
function evoAutoStart() {
  if (isMobile || covState.autoDone || (view.camera?.position?.z ?? 0) < COV_ALT) return;
  covState.autoDone = true;
  if (sideOpen !== "timeline") openSide("timeline");
}

// Estado final (todas las publicadas en pie)
function showCoverageFinal() {
  covState.anims.clear();
  for (const it of covState.items) {
    if (!it.served) continue;
    if (it.symState === "flash") it.poly.symbol = servedSym();
    it.symState = "final";
    it.poly.visible = true;
    it.ring.symbol = ringSym(1, 0, C_SERVED);
    it.pillar.visible = false;
    if (it.arc) {
      it.arc.visible = true;
      it.comet.visible = false;
      it.arc.symbol = arcSym(0.2);
    }
  }
  covState.idx = covState.months.length - 1;
  updateCovHud(covState.idx);
  showLabels([]); // en reposo, sin rótulos: el nombre aparece al pasar el ratón
}

function updateCovHud(idx) {
  const m = covState.months[idx];
  const upTo = covState.months.slice(0, idx + 1);
  const served = upTo.reduce((a, x) => a + x.items.length, 0);
  const munis = new Set(upTo.flatMap((x) => x.items.map((it) => it.c.ine)).filter(Boolean)).size;
  $("#cov-n-served").textContent = served;
  const mEl = $("#cov-n-muni");
  mEl.innerHTML = covState.muniTotal ? `${fmtPct(munis, covState.muniTotal)}<small>%</small>` : "–";
  mEl.parentNode.title = covState.muniTotal ? `${munis} de ${fmtInt(covState.muniTotal)} municipios de España` : "";
  $("#cov-date").textContent = m?.date ? capFirst(fmtDate(m.date, { month: "long", year: "numeric" })) : "—";
  $("#cov-progress").style.width = `${covState.months.length ? ((idx + 1) / covState.months.length) * 100 : 0}%`;
  $("#cov-scrub").value = String(idx);
  $("#cov-prev").disabled = idx < 0;
  $("#cov-next").disabled = idx >= covState.months.length - 1;
  const names = (list) => list.map((it) => esc(it.c.name)).join(", ");
  $("#cov-caption").innerHTML = m
    ? `<b>${plural(m.items.length, "malla actualizada", "mallas actualizadas")}:</b> ${names(m.items)}`
    : "Escaneando el territorio…";
}

// Animaciones
function animate(item, kind, dur, delay = 0) {
  covState.anims.add({ item, kind, start: performance.now() + delay, dur });
}
function covStep(once = false) {
  covState.idx++;
  const m = covState.months[covState.idx];
  if (!m) return covFinish();
  showLabels([]);
  for (const it of covState.lastArcs ?? []) it.arc.symbol = arcSym(0.2);
  covState.lastArcs = m.items.filter((it) => it.arc);
  m.items.forEach((it, i) => {
    const d = i * 220;
    if (it.arc) animate(it, "arc", 700, d);
    animate(it, "rise", 1300, d + 500);
    animate(it, "burst", 1500, d + 500);
  });
  updateCovHud(covState.idx);
  if (!once) covState.timer = setTimeout(covStep, Math.max(1500, 1100 + m.items.length * 240));
}

/* Ir a un mes concreto (atrás o adelante en el tiempo): estado estático hasta ese mes, sin animaciones */
function covSeek(idx) {
  if (!covState.ready) return;
  covPause();
  covState.anims.clear();
  if (covState.scan) covState.scan.visible = false;
  idx = Math.max(-1, Math.min(idx, covState.months.length - 1));
  const upTo = new Set(covState.months.slice(0, idx + 1).flatMap((m) => m.items));
  for (const it of covState.items) {
    if (!it.served) continue;
    const on = upTo.has(it);
    if (it.symState === "flash") it.poly.symbol = servedSym();
    it.symState = "final";
    it.poly.visible = on;
    it.pillar.visible = false;
    it.ring.symbol = ringSym(1, 0, C_SERVED);
    if (it.arc) {
      it.arc.visible = on;
      it.comet.visible = false;
      it.arc.symbol = arcSym(0.2);
    }
  }
  covState.lastArcs = [];
  covState.idx = idx;
  updateCovHud(idx);
  // rótulos de las ciudades de ese mes
  showLabels(covState.months[idx]?.items ?? []);
  if (idx < 0) $("#cov-caption").textContent = "Antes de la versión más antigua servida.";
}
function covPrev() {
  covSeek(covState.idx - 1);
}
function covNext() {
  // el mes siguiente se reproduce con su animación y queda en pausa
  covSeek(covState.idx);
  if (covState.idx < covState.months.length - 1) covStep(true);
}
function covPlay(fromStart = false) {
  if (!covState.ready) return;
  if (fromStart || covState.idx >= covState.months.length - 1) {
    covState.idx = -1;
    covState.anims.clear();
    for (const it of covState.items) {
      if (!it.served) continue;
      it.poly.visible = false;
      if (it.arc) it.arc.visible = false;
    }
    showLabels([]);
    updateCovHud(-1);
    view.goTo(SPAIN_CAM(), { duration: 1800 }).catch(() => {});
    animate(null, "scan", 2200, 200);
  }
  covState.playing = covState.played = true;
  $("#cov-play").querySelector("calcite-icon").icon = "pause";
  $("#cov-play").setAttribute("aria-label", "Pausar");
  clearTimeout(covState.timer);
  covState.timer = setTimeout(covStep, fromStart ? 2400 : 200);
}
function covPause() {
  covState.playing = false;
  clearTimeout(covState.timer);
  $("#cov-play").querySelector("calcite-icon").icon = "play";
  $("#cov-play").setAttribute("aria-label", "Reproducir");
}
function covFinish() {
  covPause();
  setTimeout(() => !covState.playing && showLabels([]), 2500);
  const munis = new Set(covState.items.map((it) => it.c.ine).filter(Boolean)).size;
  const tot = covState.muniTotal;
  $("#cov-caption").innerHTML = `Servicio al día: <b>${covState.items.length}</b> mallas en <b>${munis}</b> municipios${tot ? ` (${fmtPct(munis, tot)} % de los ${fmtInt(tot)} de España)` : ""}, cada una en el mes de su última actualización.`;
}

// Bucle de animación (sólo con el modo activo)
let lastAnim = 0;
function covFrame(now) {
  requestAnimationFrame(covFrame);
  if (!covState.active) return;
  const doAnims = now - lastAnim > 30;
  if (doAnims) lastAnim = now;
  for (const a of doAnims ? covState.anims : []) {
    if (now < a.start) continue;
    const t = Math.min(1, (now - a.start) / a.dur);
    const e = 1 - Math.pow(1 - t, 3);
    const it = a.item;
    if (a.kind === "rise") {
      if (!a.on) {
        // destello: el municipio aparece en blanco brillante (1.er cambio de símbolo)
        a.on = true;
        it.poly.symbol = servedSym(true);
        it.symState = "flash";
        it.poly.visible = true;
        it.pillar.visible = true;
        it.label.visible = true;
        covState.labeled?.add(it);
      }
      // pilar de luz que sube y se desvanece (símbolo de punto: barato)
      it.pillar.symbol = pillarSym(15000 + 90000 * e, 0.85 * (1 - t));
      if (t > 0.5 && !a.cooled) {
        // reposo turquesa (2.º y último cambio del polígono)
        a.cooled = true;
        it.poly.symbol = servedSym();
        it.symState = "final";
      }
      if (t >= 1) it.pillar.visible = false;
    } else if (a.kind === "burst") {
      it.ring.symbol = ringSym(12000 + 130000 * e, 0.7 * (1 - t), C_SERVED);
    } else if (a.kind === "arc") {
      if (!a.on) {
        a.on = true;
        it.arc.symbol = arcSym(0.95);
        it.arc.visible = true;
        it.comet.visible = true;
      }
      // cometa que recorre el arco (sólo se mueve un punto)
      const path = it.arcPath;
      const f = e * (path.length - 1);
      const i0 = Math.min(Math.floor(f), path.length - 2);
      const k = f - i0;
      const [x0, y0, z0] = path[i0];
      const [x1, y1, z1] = path[i0 + 1];
      it.comet.geometry = new Point({ longitude: x0 + (x1 - x0) * k, latitude: y0 + (y1 - y0) * k, z: z0 + (z1 - z0) * k });
      if (t >= 1) it.comet.visible = false;
    } else if (a.kind === "scan") {
      // barrido de norte a sur sobre la Península
      const lat = 44.2 - 8.8 * e;
      const sc = covState.scan;
      sc.visible = t < 1;
      sc.geometry = lineGeom([[-9.8, lat, 0], [4.6, lat, 0]]);
      sc.symbol = scanSym(0.55 * Math.sin(Math.PI * t));
    }
    if (t >= 1) covState.anims.delete(a);
  }
}

// Interacción: clic y paso del ratón por los municipios
const evoHit = async (ev) => {
  const { results } = await view.hitTest(ev, { include: [evoServed, covLayer] });
  const g = results.find((r) => r.graphic?.attributes?.served != null)?.graphic;
  return g ? covState.items.find((x) => x.poly === g || x.ring === g) : null;
};
view.on("click", async (ev) => {
  if (!covState.active) return;
  const it = await evoHit(ev);
  if (!it) return;
  openCity(it.c.id);
});
let covHover = null;
let covHoverBusy = false;
view.on("pointer-move", async (ev) => {
  if (!covState.active || covHoverBusy) return;
  covHoverBusy = true;
  try {
    const it = await evoHit(ev);
    if (it === covHover) return;
    if (covHover && !covState.labeled?.has(covHover)) covHover.label.visible = false;
    covHover = it;
    if (it) it.label.visible = true;
    sceneEl.style.cursor = it ? "pointer" : "";
  } finally {
    covHoverBusy = false;
  }
});

$("#cov-play").addEventListener("click", () => (covState.playing ? covPause() : covPlay()));
$("#cov-prev").addEventListener("click", covPrev);
$("#cov-next").addEventListener("click", covNext);
$("#cov-scrub").addEventListener("input", (e) => covSeek(+e.target.value));
// Flechas del teclado con el panel visible: ← mes anterior, → mes siguiente
addEventListener("keydown", (e) => {
  if ($("#cov-hud").hidden || e.target.closest?.("input, textarea, [contenteditable]") || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === "ArrowLeft") covPrev();
  else if (e.key === "ArrowRight") covNext();
  else return;
  e.preventDefault();
});
$("#cov-restart").addEventListener("click", () => covPlay(true));
// cerrar la evolución = cerrar la cronología
// Cerrar la evolución sólo oculta su panel: la cronología sigue abierta a la izquierda
$("#cov-close").addEventListener("click", () => {
  covState.hudClosed = true;
  evoSync();
});
globalThis.evoHudReset = () => {
  covState.hudClosed = false;
};
// al pulsar un municipio se vuela a la ciudad: la vista cercana cambia sola a imágenes + malla
setupCoverage3D()
  .then(() => {
    if (hashCity) return;
    if (!$("#tour").hidden || (!isMobile && conf.tour?.autoStart !== false && !localStorage.getItem(TOUR_KEY))) return; // la guía la lanza al terminar
    setTimeout(evoAutoStart, 1200);
  })
  .catch((err) => console.warn("Evolución del servicio", err));

/* Recordatorio amable para dejar opinión (una vez por sesión, tras un rato de uso) */
(() => {
  const mins = conf.feedback?.reminderMinutes ?? 4;
  const days = (k) => (Date.now() - +(localStorage.getItem(k) ?? 0)) / 864e5;
  if (!mins || days(FB_SENT_KEY) < 30 || days(FB_SNOOZE_KEY) < 7 || sessionStorage.getItem("pnoa-fb-nudged")) return;
  setTimeout(function nudge() {
    // espera a que no haya guía ni ventana de feedback abiertas
    if (!$("#tour").hidden || windows.has("feedback")) return setTimeout(nudge, 30000);
    sessionStorage.setItem("pnoa-fb-nudged", "1");
    const n = document.createElement("aside");
    n.className = "fb-nudge";
    n.setAttribute("role", "status");
    n.innerHTML = `<span class="fb-nudge-face">${robotFace(4)}</span>
      <div><span class="robot-kicker">Tilo · copiloto 3D</span><b>¿Qué te está pareciendo?</b><p>Cuéntanos en 20 segundos qué mejorarías del visor.</p>
      <div class="btn-row"><button class="btn btn-sand" type="button" data-a="go">Dar mi opinión</button><button class="btn" type="button" data-a="later">Más tarde</button></div></div>
      <button class="icon-btn" type="button" data-a="x" aria-label="Cerrar"><calcite-icon icon="x" scale="s"></calcite-icon></button>`;
    document.body.append(n);
    const close = (snooze) => {
      if (snooze) localStorage.setItem(FB_SNOOZE_KEY, String(Date.now()));
      n.classList.add("out");
      setTimeout(() => n.remove(), 420);
    };
    n.querySelector('[data-a="go"]').addEventListener("click", () => {
      close(false);
      openTool("feedback", { toggle: false });
    });
    n.querySelector('[data-a="later"]').addEventListener("click", () => close(true));
    n.querySelector('[data-a="x"]').addEventListener("click", () => close(true));
    setTimeout(() => n.isConnected && close(false), 25000);
  }, mins * 60000);
})();

/* ==========================================================================
   Mapas base: los edificios 3D nunca se activan al elegir un mapa base
   (se pueden encender después desde Capas → Capas del mapa base)
   ========================================================================== */
const isBuildingLayer = (l) =>
  l.type === "building-scene" || (l.type === "scene" && (/build|edific|geb[aä]ude|b[aâ]timent/i.test(`${l.title ?? ""} ${l.portalItem?.title ?? ""}`)));
function buildingsOff(bm) {
  bm?.load?.()
    .then(() => {
      for (const l of [...bm.baseLayers, ...bm.referenceLayers]) if (isBuildingLayer(l)) l.visible = false;
    })
    .catch(() => {});
}
reactiveUtils.watch(() => map.basemap, buildingsOff, { initial: true });

/* ==========================================================================
   Panel del propietario: opiniones recibidas (panel izquierdo)
   Sólo el propietario de la vista de feedback (o de su capa de origen) puede consultarla.
   ========================================================================== */
SIDES.fbstats = { kicker: "Panel del propietario", title: "Opiniones recibidas" };
const fbs = { item: null, owner: false, rows: null, loadedFor: null, loading: false, error: null, tab: "time", filter: 0 };
const fbsTip = Object.assign(document.createElement("div"), { className: "tl-tip", hidden: true });
document.body.append(fbsTip);
const clampRate = (v) => Math.min(5, Math.max(1, Math.round(v)));
const faceChip = (v, cls = "") => `<span class="fs-face ${cls}" style="--rc:${RATE_COLORS[clampRate(v) - 1]}">${robotFace(clampRate(v))}</span>`;
const fmtN = (n, d = 1) => n.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });
const initialsOf = (n) =>
  String(n ?? "?")
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
function relDate(d) {
  const m = (Date.now() - d) / 60000;
  if (m < 1) return "ahora";
  if (m < 60) return `hace ${Math.round(m)} min`;
  if (m < 1440) return `hace ${Math.round(m / 60)} h`;
  if (m < 2880) return "ayer";
  if (m < 43200) return `hace ${Math.round(m / 1440)} días`;
  return fmtDate(d);
}

async function fbsLoadItem() {
  if (fbs.item) return fbs.item;
  if (!fbConf.layerItemId) {
    fbs.item = { id: null, title: "Capa de feedback", owner: null, url: fbConf.layerUrl.replace(/\/$/, ""), page: fbConf.layerUrl };
    return fbs.item;
  }
  const base = `${fbConf.portalUrl}/sharing/rest/content/items/${fbConf.layerItemId}`;
  const { data } = await esriRequest(base, { query: { f: "json" } });
  fbs.item = { id: data.id, title: data.title, owner: data.owner, url: `${data.url}/${fbConf.layerIndex ?? 0}`, page: `${fbConf.portalUrl}/home/item.html?id=${data.id}` };
  return fbs.item;
}

async function fbsQuery(url) {
  const { data: meta } = await esriRequest(url, { query: { f: "json" } });
  const F = fbConf.fields ?? {};
  const names = new Set((meta.fields ?? []).map((f) => f.name));
  const dateF = meta.editFieldsInfo?.creationDateField ?? "CreationDate";
  const out = [dateF, F.rating, F.category, F.comment, F.city].filter((f) => f && names.has(f));
  const page = Math.min(meta.maxRecordCount || 1000, 2000);
  const rows = [];
  for (let offset = 0; offset < 20000; ) {
    const { data } = await esriRequest(`${url}/query`, {
      query: { f: "json", where: "1=1", outFields: out.join(","), orderByFields: `${dateF} ASC`, returnGeometry: false, resultOffset: offset, resultRecordCount: page }
    });
    rows.push(...data.features.map((f) => f.attributes));
    if (!data.exceededTransferLimit || !data.features.length) break;
    offset += data.features.length;
  }
  return rows
    .map((a) => ({ date: new Date(a[dateF]), rating: clampRate(+a[F.rating] || 3), rated: +a[F.rating] > 0, cat: a[F.category] || "Sin tipo", comment: String(a[F.comment] ?? "").trim(), city: (F.city && a[F.city]) || "" }))
    .filter((r) => !isNaN(r.date));
}

async function fbsLoadRows(item) {
  try {
    return await fbsQuery(item.url);
  } catch (err) {
    // La vista puede no admitir consultas: el propietario consulta su capa de origen
    if (!item.id) throw err;
    const { data } = await esriRequest(`${fbConf.portalUrl}/sharing/rest/content/items/${item.id}/relatedItems`, {
      query: { f: "json", relationshipType: "Service2Service", direction: "reverse" }
    });
    const src = data.relatedItems?.[0];
    if (!src?.url) throw err;
    return await fbsQuery(`${src.url}/${fbConf.layerIndex ?? 0}`);
  }
}

function fbsAuthCard() {
  const u = portalUser;
  return `<div class="fs-auth owner">
      <span class="fs-avatar">${esc(initialsOf(u.name))}</span>
      <span class="fs-auth-txt"><b>${esc(u.name)}</b><small>${esc(u.username)}${u.org ? ` · ${esc(u.org)}` : ""}</small></span>
      <span class="fs-badge ok"><calcite-icon icon="check-circle-f" scale="s"></calcite-icon>Propietario</span>
    </div>`;
}

/* El panel (y su botón) sólo existen para el propietario de la capa de feedback con sesión iniciada */
async function fbsCheckOwner() {
  let owner = false;
  if (portalUser && (fbConf.layerItemId || fbConf.layerUrl)) {
    try {
      const item = await fbsLoadItem();
      owner = !item.owner || item.owner === portalUser.username;
    } catch (err) {
      console.warn("Feedback: elemento", err);
    }
  }
  fbs.owner = owner;
  $("#btn-fbstats").hidden = !owner;
  if (!owner && sideOpen === "fbstats") openSide(null);
  else renderFbStats();
}

async function renderFbStats(force = false) {
  const root = $("#fbstats-body");
  if (!root || sideOpen !== "fbstats") return;
  if (!portalUser || !fbs.owner) {
    root.innerHTML = "";
    return;
  }
  const item = fbs.item;
  const who = portalUser.username;
  if (force || fbs.loadedFor !== who) {
    fbs.rows = null;
    fbs.error = null;
    fbs.loadedFor = who;
  }
  if (!fbs.rows && !fbs.error) {
    root.innerHTML = `<div class="tl fs">${fbsAuthCard()}<div class="fs-loading"><span class="fs-spin"></span>Leyendo las opiniones…</div></div>`;
    if (fbs.loading) return;
    fbs.loading = true;
    try {
      fbs.rows = await fbsLoadRows(item);
    } catch (err) {
      console.warn("Feedback: consulta", err);
      fbs.error = err?.message || "Error desconocido";
    }
    fbs.loading = false;
    return renderFbStats();
  }
  root.innerHTML = `<div class="tl fs">${fbsAuthCard()}${fbs.error ? `<p class="notice err">No se pudieron leer las opiniones: ${esc(fbs.error)}</p>` : fbsDashboard(fbs.rows)}
    <div class="btn-row fs-foot"><span class="muted">${fbs.rows ? `Actualizado ${new Date().toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}` : ""}</span><span class="spacer"></span>
      ${fbs.rows?.length ? `<button class="link" type="button" data-a="csv">Exportar CSV</button>` : ""}
      <button class="link" type="button" data-a="reload">Actualizar</button></div></div>`;
  root.querySelector('[data-a="reload"]').addEventListener("click", () => renderFbStats(true));
  root.querySelector('[data-a="csv"]')?.addEventListener("click", fbsCsv);
  if (fbs.rows?.length) fbsWire(root);
}

/* Agrupa por día, semana o mes según el periodo cubierto */
function fbsBuckets(rows) {
  const now = new Date();
  const span = (now - rows[0].date) / 864e5;
  const unit = span <= 45 ? "day" : span <= 182 ? "week" : "month";
  const startOf = (d) => {
    const x = new Date(d.getFullYear(), d.getMonth(), unit === "month" ? 1 : d.getDate());
    if (unit === "week") x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x;
  };
  const next = (d) => {
    const x = new Date(d);
    if (unit === "day") x.setDate(x.getDate() + 1);
    else if (unit === "week") x.setDate(x.getDate() + 7);
    else x.setMonth(x.getMonth() + 1);
    return x;
  };
  let start = startOf(rows[0].date);
  if (unit === "day") start = new Date(Math.min(start, startOf(new Date(now - 13 * 864e5))));
  const buckets = [];
  for (let d = start; d <= now; d = next(d)) buckets.push({ date: d, end: next(d), rows: [], n: [0, 0, 0, 0, 0] });
  let k = 0;
  for (const r of rows) {
    while (k < buckets.length - 1 && r.date >= buckets[k].end) k++;
    buckets[k].rows.push(r);
    buckets[k].n[r.rating - 1]++;
  }
  return { unit, buckets };
}

function fbsDashboard(rows) {
  if (!rows.length)
    return `<div class="fs-gate">${faceChip(3, "xl")}<h3>Todavía no hay opiniones</h3><p>Cuando alguien envíe su feedback aparecerá aquí al pulsar <b>Actualizar</b>.</p></div>`;
  const n = rows.length;
  const dist = [1, 2, 3, 4, 5].map((v) => rows.filter((r) => r.rating === v).length);
  const avg = rows.reduce((a, r) => a + r.rating, 0) / n;
  const week = rows.filter((r) => Date.now() - r.date < 7 * 864e5).length;
  const pos = dist[3] + dist[4];
  const neg = dist[0] + dist[1];
  const withText = rows.filter((r) => r.comment).length;
  const pct = (x) => Math.round((x / n) * 100);
  const cats = Object.entries(Object.groupBy(rows, (r) => r.cat))
    .map(([c, list]) => ({ c, n: list.length, avg: list.reduce((a, r) => a + r.rating, 0) / list.length }))
    .sort((a, b) => b.n - a.n);
  const maxCat = Math.max(...cats.map((c) => c.n));
  const maxDist = Math.max(...dist, 1);
  const { unit } = fbsBuckets(rows);
  const unitTxt = { day: "día", week: "semana", month: "mes" }[unit];
  return `
    <div class="fs-hero" style="--rc:${RATE_COLORS[clampRate(avg) - 1]}">
      ${faceChip(avg, "xl")}
      <div class="fs-hero-main"><span class="fs-hero-k">Valoración media</span>
        <b>${fmtN(avg)}<small>/ 5</small></b><span class="fs-hero-l">${RATE_LABELS[clampRate(avg) - 1]} · ${n} ${n === 1 ? "opinión" : "opiniones"}</span></div>
      <div class="fs-stars" aria-hidden="true"><i style="width:${(avg / 5) * 100}%"></i></div>
    </div>
    <div class="fs-sent" role="img" aria-label="Reparto: ${pct(neg)}% negativas, ${pct(dist[2])}% neutras, ${pct(pos)}% positivas">
      ${dist.map((c, i) => (c ? `<i style="flex:${c};background:${RATE_COLORS[i]}" title="${RATE_LABELS[i]}: ${c}"></i>` : "")).join("")}
    </div>
    <div class="fs-sent-l"><span><i style="background:${RATE_COLORS[0]}"></i>Negativas ${pct(neg)}%</span><span><i style="background:${RATE_COLORS[2]}"></i>Neutras ${pct(dist[2])}%</span><span><i style="background:${RATE_COLORS[4]}"></i>Positivas ${pct(pos)}%</span></div>
    <div class="fs-kpis">
      <div><b>${n}</b><span>opiniones</span></div>
      <div><b>${week}</b><span>últimos 7 días</span></div>
      <div><b>${withText}</b><span>con comentario</span></div>
      <div><b>${relDate(rows.at(-1).date)}</b><span>la más reciente</span></div>
    </div>
    <div class="tl-tabs" role="tablist" aria-label="Detalle de las opiniones">
      <button role="tab" type="button" data-tab="time" aria-selected="${fbs.tab === "time"}">Evolución</button>
      <button role="tab" type="button" data-tab="rates" aria-selected="${fbs.tab === "rates"}">Valoraciones</button>
      <button role="tab" type="button" data-tab="comments" aria-selected="${fbs.tab === "comments"}">Comentarios <em>${withText}</em></button>
    </div>
    <section class="tl-pane" data-pane="time" ${fbs.tab === "time" ? "" : "hidden"}>
      <p class="tl-chart-title">Opiniones por ${unitTxt} · según valoración</p>
      <svg class="fs-bars" role="img" aria-label="Opiniones recibidas por ${unitTxt}"></svg>
      <div class="fs-legend">${[5, 4, 3, 2, 1].map((v) => `<span style="--rc:${RATE_COLORS[v - 1]}">${faceChip(v)}${RATE_LABELS[v - 1]}</span>`).join("")}</div>
      <p class="tl-chart-title" style="margin-top:14px">Valoración media acumulada</p>
      <svg class="fs-avg" role="img" aria-label="Evolución de la valoración media acumulada"></svg>
    </section>
    <section class="tl-pane" data-pane="rates" ${fbs.tab === "rates" ? "" : "hidden"}>
      <p class="tl-chart-title">Reparto de valoraciones</p>
      <ul class="fs-dist">${[5, 4, 3, 2, 1]
        .map(
          (v) => `<li style="--rc:${RATE_COLORS[v - 1]}">${faceChip(v)}<span class="fs-dist-l">${RATE_LABELS[v - 1]}</span>
          <span class="fs-track"><i style="width:${(dist[v - 1] / maxDist) * 100}%"></i></span><b>${dist[v - 1]}</b><small>${pct(dist[v - 1])}%</small></li>`
        )
        .join("")}</ul>
      <p class="tl-chart-title" style="margin-top:16px">Por tipo de opinión · nº y media</p>
      <ul class="fs-cats">${cats
        .map(
          (c) => `<li><span class="fs-cat-l">${esc(c.c)}</span><span class="fs-track"><i style="width:${(c.n / maxCat) * 100}%"></i></span><b>${c.n}</b>
          <span class="fs-cat-avg" style="--rc:${RATE_COLORS[clampRate(c.avg) - 1]}" title="Valoración media">${faceChip(c.avg)}${fmtN(c.avg)}</span></li>`
        )
        .join("")}</ul>
    </section>
    <section class="tl-pane" data-pane="comments" ${fbs.tab === "comments" ? "" : "hidden"}>
      <div class="fs-filter" role="radiogroup" aria-label="Filtrar por valoración">
        <button type="button" role="radio" data-f="0" aria-checked="${fbs.filter === 0}">Todas</button>
        ${[5, 4, 3, 2, 1].map((v) => `<button type="button" role="radio" data-f="${v}" aria-checked="${fbs.filter === v}" title="${RATE_LABELS[v - 1]}" style="--rc:${RATE_COLORS[v - 1]}">${faceChip(v)}</button>`).join("")}
      </div>
      <ul class="fs-comments" data-a="comments"></ul>
    </section>`;
}

function fbsComments(root) {
  const list = fbs.rows.filter((r) => r.comment && (!fbs.filter || r.rating === fbs.filter)).reverse();
  root.querySelector('[data-a="comments"]').innerHTML = list.length
    ? list
        .map(
          (r) => `<li style="--rc:${RATE_COLORS[r.rating - 1]}">${faceChip(r.rating)}<div>
          <p class="fs-c-meta"><b>${RATE_LABELS[r.rating - 1]}</b><span class="fs-tag">${esc(r.cat)}</span><time title="${r.date.toLocaleString("es-ES")}">${relDate(r.date)}</time></p>
          <p class="fs-c-txt">${esc(r.comment)}</p>${r.city ? `<p class="fs-c-city"><calcite-icon icon="pin" scale="s"></calcite-icon>${esc(r.city)}</p>` : ""}</div></li>`
        )
        .join("")
    : `<li class="fs-empty">No hay comentarios con este filtro.</li>`;
}

function fbsWire(root) {
  const tabs = [...root.querySelectorAll(".tl-tabs [data-tab]")];
  for (const t of tabs)
    t.addEventListener("click", () => {
      fbs.tab = t.dataset.tab;
      for (const o of tabs) o.setAttribute("aria-selected", String(o === t));
      for (const p of root.querySelectorAll(".tl-pane")) p.hidden = p.dataset.pane !== fbs.tab;
    });
  for (const b of root.querySelectorAll(".fs-filter [data-f]"))
    b.addEventListener("click", () => {
      fbs.filter = +b.dataset.f;
      for (const o of root.querySelectorAll(".fs-filter [data-f]")) o.setAttribute("aria-checked", String(o === b));
      fbsComments(root);
    });
  fbsComments(root);

  // Barras apiladas por valoración (una única escala)
  const { unit, buckets } = fbsBuckets(fbs.rows);
  const W = 340, H = 170, padL = 24, padR = 6, base = H - 22;
  const cw = (W - padL - padR) / buckets.length;
  const maxN = Math.max(...buckets.map((b) => b.rows.length), 1);
  const y = (v) => base - (v / maxN) * (base - 12);
  const ticks = [...new Set([0, Math.ceil(maxN / 2), maxN])];
  const lblEvery = Math.ceil(buckets.length / 7);
  const lbl = (d) => (unit === "month" ? fmtDate(d, { month: "short" }).replace(".", "") : fmtDate(d, { day: "numeric", month: "short" }).replace(".", ""));
  let svg = `<g class="grid">${ticks.map((t) => `<line x1="${padL}" x2="${W - padR}" y1="${y(t)}" y2="${y(t)}"/><text x="${padL - 6}" y="${y(t) + 3}" text-anchor="end">${t}</text>`).join("")}</g>`;
  buckets.forEach((b, i) => {
    const bw = Math.max(Math.min(cw - 3, 26), 2);
    const bx = padL + i * cw + (cw - bw) / 2;
    let acc = 0;
    let segs = "";
    for (let v = 1; v <= 5; v++) {
      const c = b.n[v - 1];
      if (!c) continue;
      const y0 = y(acc), y1 = y(acc + c);
      segs += `<rect class="seg" x="${bx}" y="${y1}" width="${bw}" height="${Math.max(y0 - y1, 1)}" fill="${RATE_COLORS[v - 1]}"/>`;
      acc += c;
    }
    svg += `<g class="col" data-i="${i}"><rect class="bar-bg" x="${padL + i * cw}" y="4" width="${cw}" height="${base - 4}"/>${segs}
      ${b.rows.length && buckets.length <= 20 ? `<text class="val" x="${bx + bw / 2}" y="${y(acc) - 4}" text-anchor="middle">${b.rows.length}</text>` : ""}
      ${i % lblEvery === 0 ? `<text x="${padL + i * cw + cw / 2}" y="${H - 6}" text-anchor="middle">${lbl(b.date)}</text>` : ""}
      <rect class="bar-hit" x="${padL + i * cw}" y="0" width="${cw}" height="${H}"/></g>`;
  });
  const s1 = root.querySelector(".fs-bars");
  s1.setAttribute("viewBox", `0 0 ${W} ${H}`);
  s1.innerHTML = svg;
  const tipFor = (b) => {
    const range = unit === "day" ? fmtDate(b.date, { weekday: "short", day: "numeric", month: "long" }) : unit === "week" ? `Semana del ${fmtDate(b.date, { day: "numeric", month: "short" })}` : fmtDate(b.date, { month: "long", year: "numeric" });
    if (!b.rows.length) return `<b>${range}</b>Sin opiniones`;
    const a = b.rows.reduce((s, r) => s + r.rating, 0) / b.rows.length;
    return `<b>${range}</b>${b.rows.length} ${b.rows.length === 1 ? "opinión" : "opiniones"} · media ${fmtN(a)}<br>${[5, 4, 3, 2, 1]
      .filter((v) => b.n[v - 1])
      .map((v) => `<span class="fs-tip-row"><i style="background:${RATE_COLORS[v - 1]}"></i>${RATE_LABELS[v - 1]} · ${b.n[v - 1]}</span>`)
      .join("")}`;
  };
  for (const g of s1.querySelectorAll(".col")) {
    g.addEventListener("mousemove", (ev) => {
      for (const o of s1.querySelectorAll(".col.hover")) o.classList.remove("hover");
      g.classList.add("hover");
      fbsTip.innerHTML = tipFor(buckets[+g.dataset.i]);
      fbsTip.hidden = false;
      fbsTip.style.left = `${Math.min(ev.clientX + 14, innerWidth - 270)}px`;
      fbsTip.style.top = `${ev.clientY + 14}px`;
    });
    g.addEventListener("mouseleave", () => {
      g.classList.remove("hover");
      fbsTip.hidden = true;
    });
  }

  // Media acumulada (escala 1–5)
  const H2 = 120, b2 = H2 - 16;
  const y2 = (v) => b2 - ((v - 1) / 4) * (b2 - 10);
  let sum = 0, cnt = 0;
  const pts = [];
  buckets.forEach((b, i) => {
    for (const r of b.rows) (sum += r.rating), cnt++;
    if (cnt) pts.push([padL + i * cw + cw / 2, y2(sum / cnt), sum / cnt]);
  });
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
  const last = pts.at(-1);
  const s2 = root.querySelector(".fs-avg");
  s2.setAttribute("viewBox", `0 0 ${W} ${H2}`);
  s2.innerHTML = `<g class="grid">${[1, 3, 5].map((t) => `<line x1="${padL}" x2="${W - padR}" y1="${y2(t)}" y2="${y2(t)}"/><text x="${padL - 6}" y="${y2(t) + 3}" text-anchor="end">${t}</text>`).join("")}</g>
    <path class="fs-avg-area" d="${line}L${last[0]},${b2}L${pts[0][0]},${b2}Z"/><path class="fs-avg-line" d="${line}"/>
    <circle class="fs-avg-dot" cx="${last[0]}" cy="${last[1]}" r="4.5" style="fill:${RATE_COLORS[clampRate(last[2]) - 1]}"/>
    <text class="val" x="${Math.min(last[0], W - 20)}" y="${last[1] - 9}" text-anchor="middle">${fmtN(last[2])}</text>`;
}

function fbsCsv() {
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [["fecha", "valoracion", "etiqueta", "tipo", "comentario", "ciudad"].join(";")];
  for (const r of fbs.rows) lines.push([r.date.toISOString(), r.rating, RATE_LABELS[r.rating - 1], r.cat, r.comment, r.city].map(q).join(";"));
  const a = Object.assign(document.createElement("a"), {
    href: URL.createObjectURL(new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" })),
    download: `opiniones-3dtiles-pnoa-${new Date().toISOString().slice(0, 10)}.csv`
  });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

globalThis.fbStatsRender = () => renderFbStats();
globalThis.fbStatsUser = fbsCheckOwner;
fbsCheckOwner();

// Depuración desde la consola
globalThis.evoSync = evoSync;
Object.assign(globalThis, { pnoa: { view, map, webScene, meshLayer, flyToCity, conf, openTool, openSide, tourStart, isMobile, setCompareMode, addMesh, signIn, covPlay, covState, covLayer, tiloNews } });
globalThis.renderSpecs = renderSpecs;

// Año en curso en el copyright
document.querySelectorAll("[data-year]").forEach((e) => (e.textContent = new Date().getFullYear()));

/* ==========================================================================
   Tilo, guía permanente: si en la zona que ves no hay ninguna malla 3D, se queda en la
   esquina ofreciendo llevarte a la más cercana (se actualiza al navegar y desaparece en
   cuanto hay una malla a la vista o al alejarte a la vista de España)
   ========================================================================== */
const tilo = { el: null, snoozed: false, target: null };
function tiloNearest() {
  const cam = view.camera?.position;
  const c = view.center;
  const ex = view.extent;
  if (!cam || !c || !ex || cam.z > COV_ALT || !$("#tour").hidden) return null;
  const lon = c.longitude;
  const lat = c.latitude;
  // radio útil de la vista: media diagonal de la extensión, acotada (con inclinación llega al horizonte)
  const p1 = new Point({ x: ex.xmin, y: ex.ymin, spatialReference: ex.spatialReference });
  const p2 = new Point({ x: ex.xmax, y: ex.ymax, spatialReference: ex.spatialReference });
  const half = p1.longitude != null ? distM(p1.longitude, p1.latitude, p2.longitude, p2.latitude) / 2 : 5000;
  const reach = Math.min(Math.max(half, 1500), 30000);
  const list = allCities.map((city) => ({ city, km: distM(lon, lat, ...city.center) / 1000 })).sort((a, b) => a.km - b.km);
  if (!list.length) return null;
  const visible = list.some((x) => x.km * 1000 - x.city.extentRadius < reach);
  return visible ? false : list[0];
}
function tiloUpdate() {
  const near = tiloNearest();
  if (near === false) tilo.snoozed = false; // hay malla a la vista: se rearma
  if (!near || tilo.snoozed) {
    if (tilo.el) {
      const el = tilo.el;
      tilo.el = null;
      el.classList.add("out");
      setTimeout(() => el.remove(), 420);
    }
    return;
  }
  tilo.target = near.city;
  if (!tilo.el) {
    const b = document.createElement("div");
    b.className = "tilo-near";
    b.setAttribute("role", "status");
    b.innerHTML = `<button type="button" class="tilo-near-go" title="Tilo te lleva a la malla 3D más cercana">
        ${robotSad()}<span><small>Sin mallas aquí</small><b></b></span><calcite-icon icon="plane" scale="s"></calcite-icon></button>
      <button type="button" class="tilo-near-x" aria-label="Ocultar hasta llegar a una malla" title="Ocultar hasta llegar a una malla"><calcite-icon icon="x" scale="s"></calcite-icon></button>`;
    b.querySelector(".tilo-near-go").addEventListener("click", () => tilo.target && openCity(tilo.target.id));
    b.querySelector(".tilo-near-x").addEventListener("click", () => {
      tilo.snoozed = true;
      tiloUpdate();
    });
    tiloDock().append(b);
    tilo.el = b;
  }
  tilo.el.querySelector("b").textContent = `${near.city.name} · ${fmtInt(Math.max(1, Math.round(near.km)))} km`;
}
reactiveUtils.watch(() => view.stationary, (st) => st && tiloUpdate());

/* Tilo nunca se superpone a una ventana: si hay una ventana flotante en su esquina (arriba a la
   derecha), sus avisos y chips se colocan a la izquierda de ella o, si no caben, debajo */
function placeTilo() {
  const hdr = $("#app-header")?.offsetHeight ?? 72;
  const W = 400;
  let right = 64;
  let top = hdr + 14;
  const sideR = $("#side")?.hidden === false ? $("#side").getBoundingClientRect().right : 0;
  const wins = [...document.querySelectorAll(".fw, #cov-hud")].filter((w) => !w.hidden && w.getClientRects().length).map((w) => w.getBoundingClientRect());
  for (let pass = 0; pass < 4; pass++) {
    const zone = { left: innerWidth - right - W, right: innerWidth - right, top, bottom: top + 230 };
    const hit = wins.find((r) => r.left < zone.right && r.right > zone.left && r.top < zone.bottom && r.bottom > zone.top);
    if (!hit) break;
    if (hit.left - 12 - W > sideR + 12) right = innerWidth - hit.left + 12;
    else top = hit.bottom + 12;
  }
  document.documentElement.style.setProperty("--tilo-right", `${right}px`);
  document.documentElement.style.setProperty("--tilo-top", `${top}px`);
}
setInterval(() => document.querySelector(".tilo-dock > *, .fb-nudge") && placeTilo(), 300);
new MutationObserver(() => document.querySelector(".tilo-dock > *, .fb-nudge") && placeTilo()).observe(document.body, { childList: true });
