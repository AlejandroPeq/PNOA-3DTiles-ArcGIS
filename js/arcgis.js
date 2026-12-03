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
  locator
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
  "@arcgis/core/rest/locator.js"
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
const selectiveMode = onlyCities.length > 0 && !cities.error;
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

let map;
let webScene = null;

if (wsConf.itemId) {
  esriConfig.portalUrl = portalUrl;
  if (wsConf.apiKey) esriConfig.apiKey = wsConf.apiKey;
  if (wsConf.oauthAppId) {
    // OAuth 2.0 (redirección): necesario si la escena o sus capas no son públicas
    esriId.registerOAuthInfos([
      new OAuthInfo({ appId: wsConf.oauthAppId, portalUrl, popup: false, flowType: "auto" })
    ]);
    // Reutiliza la sesión si el usuario ya inició sesión antes
    await esriId.checkSignInStatus(`${portalUrl}/sharing`).catch(() => null);
  }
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
   Marcadores de ciudades (visibles sólo en la vista lejana)
   -------------------------------------------------------------------------- */
const markerColor = conf.scene.cityMarkers.color;
const markersLayer = new FeatureLayer({
  title: "Ciudades 3D Tiles PNOA",
  objectIdField: "oid",
  geometryType: "point",
  spatialReference: { wkid: 4326 },
  fields: [
    { name: "oid", type: "oid" },
    { name: "id", type: "string" },
    { name: "name", type: "string" },
    { name: "region", type: "string" }
  ],
  source: cities.map(
    (c, i) =>
      new Graphic({
        geometry: new Point({ longitude: c.center[0], latitude: c.center[1] }),
        attributes: { oid: i + 1, id: c.id, name: c.name, region: c.region }
      })
  ),
  minScale: 0,
  maxScale: conf.scene.cityMarkers.visibleBeyondScale,
  elevationInfo: { mode: "relative-to-ground" },
  popupEnabled: false,
  renderer: {
    type: "simple",
    symbol: {
      type: "point-3d",
      symbolLayers: [
        {
          type: "icon",
          resource: { primitive: "circle" },
          size: 11,
          material: { color: markerColor },
          outline: { color: "white", size: 1.5 }
        }
      ],
      verticalOffset: { screenLength: 30, maxWorldLength: 30000, minWorldLength: 200 },
      callout: { type: "line", size: 1, color: "white", border: { color: [0, 0, 0, 0.4] } }
    }
  },
  labelingInfo: [
    {
      labelExpressionInfo: { expression: "$feature.name" },
      symbol: {
        type: "label-3d",
        symbolLayers: [
          {
            type: "text",
            material: { color: "white" },
            halo: { color: [10, 20, 30, 0.85], size: 1.2 },
            size: 10,
            font: { weight: "bold" }
          }
        ]
      }
    }
  ]
});
map.add(markersLayer);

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
const view = sceneEl.view;

if (!webScene || !wsConf.useSceneEnvironment) {
  view.environment.lighting.directShadowsEnabled = !!conf.scene.shadows;
  view.environment.atmosphereEnabled = conf.scene.atmosphere !== false;
}
if (isMobile) {
  view.environment.lighting.directShadowsEnabled = false;
  view.environment.starsEnabled = false;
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
  $("#st-city").textContent = [name, city?.province].filter(Boolean).join(" · ");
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

/* Click en un marcador de la vista general */
view.on("click", async (ev) => {
  const { results } = await view.hitTest(ev, { include: [markersLayer] });
  const hit = results.find((r) => r.graphic?.layer === markersLayer);
  if (hit) {
    ev.stopPropagation();
    flyToCity(hit.graphic.attributes.id);
  }
});

/* ==========================================================================
   Panel izquierdo (listados)
   ========================================================================== */
const SIDES = {
  cities: { kicker: "Catálogo 3D Tiles", title: "Ciudades" },
  layers: { kicker: "Escena", title: "Capas y entorno" },
  timeline: { kicker: "Servicio 3D Tiles", title: "Cronología de incorporaciones" },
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
    if (name === "timeline" && !timelineBuilt) {
      timelineBuilt = true;
      buildTimeline($("#timeline-body"));
    }
  }
  for (const b of $$("[data-side-open]")) b.classList.toggle("active", b.dataset.sideOpen === sideOpen);
  layoutChanged();
}
$$("[data-side-open]").forEach((b) => b.addEventListener("click", () => openSide(b.dataset.sideOpen)));
$("#side-close").addEventListener("click", () => openSide(null));

/* La interfaz flota sobre la escena: se ajusta el padding de la vista y se centra el dock */
function layoutChanged() {
  const hdr = $("#app-header").offsetHeight;
  const sideW = sideOpen && innerWidth > 720 ? $("#side").offsetWidth : 0;
  view.padding = { top: hdr, left: sideW, bottom: $("#dock").offsetHeight + 40 };
  $("#dock").style.left = sideW ? `calc(${sideW}px + (100vw - ${sideW}px) / 2)` : "50%";
}
addEventListener("resize", layoutChanged);

/* Lista de ciudades */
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
    li.querySelector("small").textContent = [c.province, c.ine && `INE ${c.ine}`, c.year].filter(Boolean).join(" · ");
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
$("#sw-mesh").addEventListener("calciteSwitchChange", (e) => (meshLayer.visible = e.target.checked));
$("#sl-mesh-opacity").addEventListener("calciteSliderInput", (e) => (meshLayer.opacity = e.target.value));
$("#sw-markers").addEventListener("calciteSwitchChange", (e) => (markersLayer.visible = e.target.checked));

const groundLayers = map.ground.layers.toArray();
$("#sw-relief").checked = groundLayers.length > 0 && groundLayers.some((l) => l.visible);
$("#sw-relief").disabled = groundLayers.length === 0;
$("#sw-relief").addEventListener("calciteSwitchChange", (e) => {
  for (const l of map.ground.layers) l.visible = e.target.checked;
});
$("#sl-ground-opacity").value = map.ground.opacity;
$("#sl-ground-opacity").addEventListener("calciteSliderInput", (e) => (map.ground.opacity = e.target.value));
$("#sw-underground").checked = map.ground.navigationConstraint?.type === "none";
$("#sw-underground").addEventListener("calciteSwitchChange", (e) => {
  map.ground.navigationConstraint = { type: e.target.checked ? "none" : "stay-above" };
});

$("#sw-shadows").checked = !!view.environment.lighting?.directShadowsEnabled;
$("#sw-atmosphere").checked = view.environment.atmosphereEnabled !== false;
$("#sw-stars").checked = view.environment.starsEnabled !== false;
$("#sw-shadows").addEventListener("calciteSwitchChange", (e) => (view.environment.lighting.directShadowsEnabled = e.target.checked));
$("#sw-atmosphere").addEventListener("calciteSwitchChange", (e) => (view.environment.atmosphereEnabled = e.target.checked));
$("#sw-stars").addEventListener("calciteSwitchChange", (e) => (view.environment.starsEnabled = e.target.checked));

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
  if (isMobile) {
    if (sideOpen) openSide(null);
    for (const k of [...windows.keys()]) if (k !== key) closeWindow(k);
  }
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

function syncToolButtons() {
  for (const b of $$("[data-tool]")) b.classList.toggle("active", windows.has(b.dataset.tool));
  // la herramienta padre se ilumina si alguna de sus hijas está abierta
  for (const p of $$("[data-tray]")) {
    const any = $$(`[data-tray-panel="${p.dataset.tray}"] [data-tool]`).some((b) => windows.has(b.dataset.tool));
    p.classList.toggle("active", any);
  }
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
  feedback: { kicker: "Tu opinión", title: "Enviar feedback", build: buildFeedback }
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
$("#btn-clear").addEventListener("click", () => [...windows.keys()].forEach(closeWindow));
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
   Fechas de publicación de cada ciudad (cabecera Last-Modified de su tileset)
   ========================================================================== */
let publishPromise = null;
function loadPublishDates() {
  publishPromise ??= Promise.all(
    allCities.map(async (c) => {
      try {
        const r = await fetch(c.url, { method: "HEAD", cache: "no-cache" });
        const lm = r.headers.get("last-modified");
        return { city: c, date: lm ? new Date(lm) : null };
      } catch {
        return { city: c, date: null };
      }
    })
  ).then((rows) => rows.filter((r) => r.date && !isNaN(r.date)).sort((a, b) => a.date - b.date));
  return publishPromise;
}
const fmtDate = (d, opts = { day: "numeric", month: "short", year: "numeric" }) => d.toLocaleDateString("es-ES", opts);
const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/* ==========================================================================
   Cronología de incorporaciones
   ========================================================================== */
function buildTimeline(body) {
  body.innerHTML = `<div class="tl"><p class="muted">Consultando las fechas de publicación…</p></div>`;
  const tip = document.createElement("div");
  tip.className = "tl-tip";
  tip.hidden = true;
  document.body.append(tip);

  loadPublishDates().then((rows) => {
    const root = body.querySelector(".tl");
    if (!rows.length) {
      root.innerHTML = `<p class="notice err">No se pudieron leer las fechas del servicio.</p>`;
      return;
    }
    // Meses desde la primera publicación hasta hoy
    const months = [];
    const d = new Date(rows[0].date.getFullYear(), rows[0].date.getMonth(), 1);
    const end = new Date();
    while (d <= end) {
      months.push({ key: monthKey(d), date: new Date(d), items: [] });
      d.setMonth(d.getMonth() + 1);
    }
    const byKey = Object.fromEntries(months.map((m) => [m.key, m]));
    for (const r of rows) byKey[monthKey(r.date)]?.items.push(r);
    let acc = 0;
    for (const m of months) m.cum = acc += m.items.length;

    const last = rows.at(-1);
    const recent = rows.filter((r) => Date.now() - r.date < 90 * 864e5).length;
    root.innerHTML = `
      <div class="tl-kpis">
        <div><b>${rows.length}</b><span>ciudades publicadas</span></div>
        <div><b>${fmtDate(last.date, { day: "numeric", month: "short" })}</b><span>última incorporación</span></div>
        <div><b>${recent}</b><span>últimos 90 días</span></div>
      </div>
      <p class="tl-chart-title">Incorporaciones por mes</p>
      <svg class="tl-bars" role="img" aria-label="Ciudades incorporadas por mes"></svg>
      <p class="tl-chart-title" style="margin-top:12px">Total acumulado</p>
      <svg class="tl-cum" role="img" aria-label="Total acumulado de ciudades"></svg>
      <div class="btn-row" style="margin-top:10px">
        <button class="link" type="button" data-a="table">Ver como tabla</button>
      </div>
      <div data-a="detail"></div>
      <p class="tl-chart-title" style="margin-top:16px">Todas las incorporaciones</p>
      <div class="tl-all">${[...months]
        .reverse()
        .filter((m) => m.items.length)
        .map(
          (m) => `<section class="tl-month" data-i="${months.indexOf(m)}">
            <h4>${fmtDate(m.date, { month: "long", year: "numeric" }).replace(/^./, (c) => c.toUpperCase())}<span>${m.items.length} ${m.items.length === 1 ? "ciudad" : "ciudades"} · total ${m.cum}</span></h4>
            <ul class="tl-list">${[...m.items]
              .reverse()
              .map((r) => `<li data-id="${esc(r.city.id)}"><span>${esc(r.city.name)}<em>${esc(r.city.province ?? "")}</em></span><small>${fmtDate(r.date)}</small></li>`)
              .join("")}</ul></section>`
        )
        .join("")}</div>
      <p class="tl-note">Fecha de cada ciudad: última modificación de su <em>tileset.json</em> en el servidor del IGN
        (cabecera HTTP Last-Modified). Una republicación de la malla actualiza esta fecha.</p>`;

    const W = 340;
    const padL = 26;
    const padR = 6;
    const cw = (W - padL - padR) / months.length;
    const maxN = Math.max(...months.map((m) => m.items.length), 1);
    const H1 = 130;
    const H2 = 86;
    const base1 = H1 - 18;
    const y1 = (v) => base1 - (v / maxN) * (base1 - 14);
    const base2 = H2 - 18;
    const y2 = (v) => base2 - (v / rows.length) * (base2 - 8);
    const x = (i) => padL + i * cw;
    const monthLabel = (m, i) =>
      i === 0 || m.date.getMonth() === 0 ? fmtDate(m.date, { month: "short", year: "2-digit" }) : fmtDate(m.date, { month: "narrow" });

    // Barras (una sola serie: el título la nombra, sin leyenda)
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
        <text x="${x(i) + cw / 2}" y="${H1 - 4}" text-anchor="middle">${monthLabel(m, i)}</text>
        <rect class="bar-hit" x="${x(i)}" y="0" width="${cw}" height="${H1}"/>
      </g>`;
    });
    const s1 = root.querySelector(".tl-bars");
    s1.setAttribute("viewBox", `0 0 ${W} ${H1}`);
    s1.innerHTML = svg;

    // Acumulado (línea con área)
    const pts = months.map((m, i) => [x(i) + cw / 2, y2(m.cum)]);
    const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
    const area = `${line}L${pts.at(-1)[0]},${base2}L${pts[0][0]},${base2}Z`;
    const s2 = root.querySelector(".tl-cum");
    s2.setAttribute("viewBox", `0 0 ${W} ${H2}`);
    s2.innerHTML = `
      <g class="grid">${[0, rows.length]
        .map((t) => `<line x1="${padL}" x2="${W - padR}" y1="${y2(t)}" y2="${y2(t)}"/><text x="${padL - 6}" y="${y2(t) + 3}" text-anchor="end">${t}</text>`)
        .join("")}</g>
      <path class="cum-area" d="${area}"/><path class="cum" d="${line}"/>
      <circle class="cum-dot" cx="${pts.at(-1)[0]}" cy="${pts.at(-1)[1]}" r="4.5"/>
      <text class="val" x="${pts.at(-1)[0] - 8}" y="${pts.at(-1)[1] - 8}" text-anchor="end">${rows.length}</text>
      ${months.map((m, i) => `<rect class="bar-hit" data-i="${i}" x="${x(i)}" y="0" width="${cw}" height="${H2}"/>`).join("")}`;

    // Interacción: tooltip al pasar y detalle al hacer clic
    let selected = null;
    const showTip = (i, ev) => {
      const m = months[i];
      tip.hidden = false;
      tip.innerHTML = `<b>${fmtDate(m.date, { month: "long", year: "numeric" })}</b>${m.items.length} ${m.items.length === 1 ? "ciudad" : "ciudades"} · total ${m.cum}${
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
    // Clic en un mes: resalta y lleva a su grupo en el listado expandido
    const showDetail = (i) => {
      selected = selected === i ? null : i;
      for (const g of s1.querySelectorAll(".col")) g.classList.toggle("sel", +g.dataset.i === selected);
      for (const sec of root.querySelectorAll(".tl-month")) sec.classList.toggle("sel", +sec.dataset.i === selected);
      root.querySelector(`.tl-month[data-i="${selected}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    for (const li of root.querySelectorAll(".tl-all li")) li.addEventListener("click", () => openCity(li.dataset.id));
    for (const hitEl of root.querySelectorAll(".bar-hit")) {
      const i = +(hitEl.dataset.i ?? hitEl.parentNode.dataset.i);
      hitEl.addEventListener("pointermove", (ev) => showTip(i, ev));
      hitEl.addEventListener("pointerleave", hideTip);
      hitEl.addEventListener("click", () => showDetail(i));
    }
    root.querySelector('[data-a="table"]').addEventListener("click", (e) => {
      const showing = detail.dataset.table === "1";
      detail.dataset.table = showing ? "" : "1";
      e.target.textContent = showing ? "Ver como tabla" : "Ocultar tabla";
      detail.innerHTML = showing
        ? ""
        : `<table><thead><tr><th>Mes</th><th>Altas</th><th>Total</th></tr></thead><tbody>${months
            .map((m) => `<tr><td>${fmtDate(m.date, { month: "long", year: "numeric" })}</td><td>${m.items.length}</td><td>${m.cum}</td></tr>`)
            .join("")}</tbody></table>`;
    });
  });
  return () => tip.remove();
}

/* Abre una ciudad aunque no esté cargada (modo selectivo) */
function openCity(id) {
  if (cityById.has(id)) flyToCity(id);
  else location.href = `arcgis_scene.html?ciudades=${encodeURIComponent(id)}`;
}

/* ==========================================================================
   Noticias del servicio: una entrada por cada ciudad publicada
   ========================================================================== */
const newsConf = { freshDays: 30, ...conf.news };
let newsItems = [];
const NEWS_READ_KEY = "pnoa3d.newsRead";

async function loadNews() {
  const rows = await loadPublishDates();
  newsItems = rows
    .map((r) => ({
      date: r.date,
      title: `Nueva malla 3D: ${r.city.name}`,
      source: "Servicio 3D Tiles PNOA",
      summary: `${[r.city.province, r.city.region].filter((v, i, a) => v && a.indexOf(v) === i).join(", ")} · vuelo ${r.city.year ?? "—"}. Disponible como OGC 3D Tiles.`,
      cityId: r.city.id
    }))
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
  if (!newsItems.length) list.innerHTML = `<li><p>No se pudieron leer las fechas de publicación del servicio.</p></li>`;
  $("#news-foot").textContent = `${newsItems.length} publicaciones · fecha de publicación de cada tileset en el servidor del IGN.`;
  // insignia: novedades no leídas
  const read = Number(localStorage.getItem(NEWS_READ_KEY) ?? 0);
  const unread = newsItems.filter((n) => isFresh(n) && n.date > read).length;
  $("#news-badge").hidden = !unread || sideOpen === "news";
  $("#news-badge").textContent = unread;
}
function markNewsRead() {
  localStorage.setItem(NEWS_READ_KEY, String(Date.now()));
  $("#news-badge").hidden = true;
}
loadNews();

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

function buildFeedback(body) {
  const configured = !!(fbConf.layerItemId || fbConf.layerUrl);
  const state = { category: fbConf.categories[0], rating: null };
  body.innerHTML = `
    <div class="fw-pad">
      ${configured ? "" : `<div class="notice">Formulario de prueba: indica en <code>conf.json</code> → <code>feedback.layerItemId</code> el id de la vista de la capa de ArcGIS para recibir las opiniones.</div>`}
      <span class="fb-label">Tipo</span>
      <div class="fb-cats"></div>
      <span class="fb-label">Valoración de la experiencia</span>
      <div class="fb-rate">${[1, 2, 3, 4, 5].map((v) => `<button type="button" data-v="${v}">${v}</button>`).join("")}</div>
      <span class="fb-label">Comentario</span>
      <textarea class="field" maxlength="1000" placeholder="¿Qué has visto? ¿Qué mejorarías?"></textarea>
      <input class="field" type="email" placeholder="Correo (opcional, para responderte)" />
      <div data-a="msg"></div>
      <div class="btn-row"><span class="spacer"></span><button class="btn btn-sand" type="button" data-a="send">Enviar</button></div>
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
      for (const x of body.querySelectorAll(".fb-rate button")) x.classList.toggle("on", +x.dataset.v <= state.rating);
    });
  }
  const msg = body.querySelector('[data-a="msg"]');
  const send = body.querySelector('[data-a="send"]');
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
        email: body.querySelector('input[type="email"]').value.trim() || null,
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
      notice("ok", "¡Gracias! Tu opinión se ha registrado.");
      body.querySelector("textarea").value = "";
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
  if (it.city) return openCity(it.city.id);
  try {
    const [cand] = await locator.addressToLocations(GEOCODER, { address: { SingleLine: it.label }, magicKey: it.magicKey, maxLocations: 1, outFields: ["Type"] });
    if (cand) view.goTo({ target: cand.location, scale: 4000, tilt: 60 }, { duration: 2500 }).catch(() => {});
  } catch (e) {
    showAlert("No se encontró el lugar", e?.message ?? String(e), "warning");
  }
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
$("#btn-screenshot")?.addEventListener("click", async () => {
  const shot = await view.takeScreenshot({ format: "png" });
  const a = document.createElement("a");
  a.href = shot.dataUrl;
  a.download = `pnoa3d_${currentCity?.id ?? "espana"}_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`;
  a.click();
});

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
    const p = view.toMap(pendingMove, { exclude: [markersLayer] });
    pendingMove = null;
    if (!p) return;
    $("#st-cursor").textContent = `Lon ${fmt(p.longitude, 5)}, Lat ${fmt(p.latitude, 5)}`;
    $("#st-height").textContent = `Z ${fmt(p.z ?? 0)} m`;
  });
});

reactiveUtils.watch(
  () => [view.camera?.position?.z, view.camera?.heading],
  ([z]) => {
    if (z == null) return;
    const txt = z > 10000 ? `${fmt(z / 1000)} km` : `${fmt(z, 0)} m`;
    $("#st-camera").textContent = `Cámara ${txt}`;
    $("#hdr-alt").textContent = txt;
    $("#hdr-heading").textContent = `${fmt(((view.camera.heading % 360) + 360) % 360, 0)}°`;
  },
  { initial: true }
);
reactiveUtils.watch(
  () => view.updating,
  (u) => ($("#st-loader").hidden = !u),
  { initial: true }
);

/* ==========================================================================
   Guía visual
   ========================================================================== */
/* Ilustraciones animadas de cada paso de la guía (SVG + CSS) */
const svgA = (inner) => `<svg viewBox="0 0 360 128" preserveAspectRatio="xMidYMid meet">${inner}</svg>`;
const TOUR_ANIMS = {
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
    <text class="ta-label" x="130" y="36">Altitud</text>
    <rect class="ta-dim" x="130" y="46" width="14" height="56"/>
    <rect class="ta-fill-s ta-grow" x="130" y="58" width="14" height="44"/>
    <text class="ta-label" x="220" y="36">Rumbo</text>
    <rect class="ta-dim" x="220" y="46" width="56" height="56"/>
    <line class="ta-sand ta-sway" x1="248" y1="74" x2="248" y2="52"/>
    <rect class="ta-dot-s" x="245" y="71" width="6" height="6"/>`),
  cities: svgA(`
    ${[70, 126, 182, 238].map((x, i) => `<rect class="ta-fill-i ${i ? "ta-fade" : ""}" x="${x}" y="46" width="34" height="34"/>`).join("")}
    <rect class="ta-sand ta-hop" x="64" y="40" width="46" height="46" style="stroke-width:2"/>
    <text class="ta-label" x="70" y="108">Anterior · siguiente · aislar</text>
    <path class="ta-stroke" d="M40 63 l-8 -6 v12z M320 63 l8 -6 v12z" style="fill:var(--teal)"/>`),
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
  feedback: svgA(`
    <line class="ta-dim" x1="40" y1="110" x2="320" y2="110"/>
    <path class="ta-fill-s ta-drop" d="M120 108 l-9 -16 a11 11 0 1 1 18 0 z"/>
    <g class="ta-pop"><path class="ta-fill" d="M160 24 h150 v48 h-112 l-16 14 v-14 h-22 z"/>
      ${[0, 1, 2].map((i) => `<rect class="ta-dot ta-blink" style="animation-delay:${i * 0.25}s" x="${200 + i * 16}" y="44" width="7" height="7"/>`).join("")}</g>
    <text class="ta-label ta-pop" x="160" y="104">Opinión enviada ✓</text>`),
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
  done: svgA(`
    <rect class="ta-stroke ta-pulse" x="160" y="44" width="40" height="40"/>
    <rect class="ta-sand ta-pulse d3" x="160" y="44" width="40" height="40"/>
    <path class="ta-stroke ta-draw" d="M146 66 l22 20 l46 -46" style="stroke-width:4"/>`)
};

const TOUR = [
  { anim: "welcome", title: "Bienvenido a Experiencia Ciudades Digitales", text: "Recorre las mallas 3D realistas del PNOA. Esta guía te enseña lo esencial en un minuto. Usa <kbd>←</kbd> <kbd>→</kbd> para avanzar." },
  { anim: "search", target: "#hdr-search", title: "Busca ciudades y lugares", text: "Escribe el nombre de una ciudad 3D Tiles PNOA, una dirección o un lugar. Las ciudades del servicio aparecen primero." },
  { anim: "location", target: ".hdr-center", title: "Dónde estás", text: "La ubicación actual, la altitud de la cámara y el rumbo se actualizan mientras navegas." },
  { anim: "cities", target: '.dock-group[data-group="Ciudades"]', title: "Catálogo de ciudades", text: "Abre el listado de ciudades publicadas, fíltralo y vuela a cualquiera de ellas con un clic." },
  { anim: "measure", target: '[data-tray="measure"]', open: "measure", title: "Herramientas de medición", text: "Esta herramienta padre despliega las mediciones 3D: distancia, área, volumen, perfil de elevación y coordenadas. Cada una se abre en una ventana que puedes mover por la pantalla." },
  { anim: "analysis", target: '[data-tray="analysis"]', open: "analysis", title: "Análisis 3D y entorno", text: "Línea de visión, cuenca visual y corte; además, sol y sombras, proyección de sombras y meteorología." },
  { anim: "data", target: '.dock-group[data-group="Datos"]', title: "Datos del servicio", text: "Gestiona capas y mapa base, consulta la <b>cronología</b> de incorporaciones de ciudades y las <b>noticias</b> del PNOA." },
  { anim: "feedback", target: '[data-tool="feedback"]', title: "Cuéntanos qué ves", text: "Envía feedback en segundos, incluso marcando el punto exacto de la escena al que te refieres." },
  { anim: "navigate", target: "#scene", inset: true, title: "Navega en 3D", text: "Botón izquierdo: desplazar · derecho: rotar e inclinar · rueda: zoom. Haz clic en un marcador para volar a una ciudad." },
  { anim: "done", target: "#btn-tour", title: "¡Listo!", text: "Puedes repetir esta guía cuando quieras desde aquí." }
];
let tourIdx = 0;
const TOUR_KEY = "pnoa3d.tourDone";

function tourShow(i) {
  tourIdx = Math.max(0, Math.min(i, TOUR.length - 1));
  const step = TOUR[tourIdx];
  closeTrays();
  if (step.open) {
    $(`[data-tray-panel="${step.open}"]`).hidden = false;
    $(`[data-tray="${step.open}"]`).setAttribute("aria-expanded", "true");
  }
  $("#tour-step").textContent = `Paso ${tourIdx + 1} de ${TOUR.length}`;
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
    if (step.inset) {
      r = { left: innerWidth * 0.3, top: innerHeight * 0.3, right: innerWidth * 0.7, bottom: innerHeight * 0.6 };
    } else if (step.target) {
      r = $(step.target).getBoundingClientRect();
      if (step.open) {
        // incluye la bandeja desplegada
        const t = $(`[data-tray-panel="${step.open}"]`).getBoundingClientRect();
        r = { left: Math.min(r.left, t.left), top: t.top, right: Math.max(r.right, t.right), bottom: r.bottom };
      }
    } else {
      r = { left: innerWidth / 2, top: innerHeight / 2, right: innerWidth / 2, bottom: innerHeight / 2 };
    }
    const pad = step.target ? 8 : 0;
    Object.assign(spot.style, {
      left: `${r.left - pad}px`,
      top: `${r.top - pad}px`,
      width: `${r.right - r.left + pad * 2}px`,
      height: `${r.bottom - r.top + pad * 2}px`
    });
    // Tarjeta: debajo del objetivo si cabe; si no, encima; sin objetivo, centrada
    let top;
    let left;
    if (!step.target) {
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
function tourStart() {
  for (const { el } of windows.values()) el.classList.add("min");
  $("#tour").hidden = false;
  tourShow(0);
  $("#tour-next").focus();
}
function tourEnd() {
  $("#tour").hidden = true;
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
$("#service-link").textContent = conf.service.rootTileset;
$("#attribution").textContent = conf.app.attribution;
document.title = `${conf.app.title} · Visor 3D`;
setLocation(null);
layoutChanged();

if (selectiveMode) {
  const badge = $("#hdr-mode");
  badge.hidden = false;
  badge.querySelector("span").textContent = `Selectivo · ${cities.length}`;
  badge.title = `Sólo se cargan: ${cities.map((c) => c.name).join(", ")}`;
}

if (webScene) {
  const item = webScene.portalItem;
  const itemUrl = `${portalUrl}/home/item.html?id=${item.id}`;
  $("#scene-notice").hidden = false;
  $("#scene-link").href = itemUrl;
  $("#scene-link").textContent = item.title;
  $("#scene-owner").textContent = [item.owner && `Propietario: ${item.owner}`, `Portal: ${portalUrl}`].filter(Boolean).join(" · ");
  const user = esriId.findCredential(`${portalUrl}/sharing`)?.userId;
  if (user) $("#scene-owner").textContent += ` · Sesión: ${user}`;
}

const hashCity = new URLSearchParams(location.hash.slice(1)).get("ciudad");
if (hashCity && cityById.has(hashCity)) flyToCity(hashCity);
else if (selectiveMode && cities.length === 1) flyToCity(cities[0].id, { animate: false });

if (!isMobile && conf.tour?.autoStart !== false && !localStorage.getItem(TOUR_KEY)) setTimeout(tourStart, 2500);

// Depuración desde la consola
Object.assign(globalThis, { pnoa: { view, map, webScene, meshLayer, markersLayer, flyToCity, conf, openTool, openSide, tourStart, isMobile } });
