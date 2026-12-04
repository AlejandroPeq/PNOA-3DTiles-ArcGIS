# 3D Tiles PNOA · Experiencia Ciudades Digitales

**Autor:** Alejandro Pequeño Pulleiro · © 2026

Visor web en 3D para explorar las **mallas 3D de ciudades del PNOA** (Plan Nacional de Ortofotografía Aérea), publicadas por el Instituto Geográfico Nacional como servicio abierto OGC 3D Tiles. Construido con **ArcGIS Maps SDK for JavaScript 5.2**, reúne en una sola experiencia la navegación por las ciudades, su cronología de actualizaciones, herramientas de análisis 3D y la comparación con otras mallas fotorrealistas.

> Mallas 3D: PNOA cedido por © Instituto Geográfico Nacional (CC BY 4.0 scne.es).

---

## Qué es

El IGN sirve las mallas fotogramétricas de las ciudades a partir de un tileset raíz (`https://servicios3d.idee.es/pnoa-ma/json/tileset.json`). Cada hijo de ese tileset es una ciudad. La aplicación:

1. **Lee el servicio al arrancar** y construye el catálogo de ciudades. No hay listas fijas: si el IGN publica una ciudad nueva, aparece sola.
2. **Carga cada ciudad como su propia capa** de malla integrada (`IntegratedMesh3DTilesLayer`) y corrige su altura con el geoide EGM96, de modo que los edificios queden bien apoyados sobre el terreno.
3. **Muestra solo datos reales del servidor.** La fecha de cada ciudad es la de su última actualización (cabecera `Last-Modified` del tileset), y el estado indica si el tileset responde correctamente. No se muestran previsiones ni ciudades "pendientes".

## Qué se puede hacer

| Función | Descripción |
|---|---|
| **Portada** (`index.html`) | Presentación de la experiencia con enlace al visor y a la página oficial del PNOA. |
| **Navegación 3D** | Recorrer cualquier ciudad con ratón o gestos táctiles, con vista general de España. |
| **Buscador y ubicación** | Buscar una ciudad, dirección o lugar, o centrar el mapa en tu posición. |
| **Ciudades** | Lista de las mallas disponibles con su fecha de última actualización; un clic vuela a la ciudad. |
| **Cronología** | Gráficos de las actualizaciones a lo largo del tiempo y animación de la evolución de la cobertura. |
| **Cobertura** | Porcentaje de municipios con malla, por comunidad autónoma y por provincia, sobre los 8.132 municipios de España. |
| **Noticias** | Ciudades actualizadas recientemente. |
| **Capas** | Mapas base y capas adicionales de la escena. |
| **Medición y análisis 3D** | Distancias, áreas, línea de visión, sombras proyectadas e iluminación según fecha y hora. |
| **Comparar** | Ver PNOA frente a Google Photorealistic 3D u otra malla, en modo *lado a lado* sincronizado o *fundido*. Incluye una ficha técnica con fecha, resolución de textura y densidad de malla medidas en las propias teselas. |
| **Captura** | Exportar una imagen de la vista actual. |
| **Feedback** | Señalar en el mapa un error en la malla u otra incidencia; se guarda en una capa de ArcGIS. |
| **Recorrido guiado** | Guía paso a paso por todas las funciones, con animaciones. |

### Tilo, el copiloto 3D

**Tilo** es un pequeño robot que acompaña al usuario durante la experiencia:

- Avisa si una búsqueda cae donde no hay malla y ofrece ir a la más cercana.
- Muestra un indicador permanente con la distancia a la malla más próxima.
- Cuando llegas a una ciudad, te dice su fecha de última actualización.
- Anuncia las novedades de las últimas dos semanas.
- Ayuda a salir del modo selectivo.

Sus avisos aparecen con una animación suave. Se colocan de forma que nunca tapen los controles de la escena ni las ventanas abiertas.

### Móvil

En pantallas pequeñas y táctiles la interfaz se adapta de esta forma:

- La barra inferior ocupa todo el ancho y tiene un botón **Más** que abre una hoja con el resto de herramientas.
- Las ventanas se abren a pantalla completa.
- El panel Info explica los gestos táctiles.
- La calidad gráfica se ajusta para que la navegación sea fluida.

## Estructura del proyecto

```
3DTilesPNOA/
├── index.html            Portada
├── arcgis_scene.html     Visor 3D
├── css/
│   ├── welcome.css       Estilos de la portada
│   └── style.css         Estilos del visor (incluye vista móvil)
├── js/
│   ├── welcome.js        Lógica de la portada
│   ├── arcgis.js         Lógica del visor
│   └── conf.json         Configuración de la aplicación
└── resources/
    ├── logo.svg, favicon.svg
    └── geoid_egm96_es.json   Rejilla de ondulación del geoide para España
```

## Configuración (`js/conf.json`)

Todo lo que depende del entorno está en `conf.json`. Cada clave tiene al lado un comentario `_…Help` que la explica. Los bloques principales son:

- **`service`**: tileset raíz del PNOA, modo de carga (`perCity` o `root`), corrección de alturas y lista opcional de ciudades para el modo selectivo.
- **`webScene`**: escena de ArcGIS Online o ArcGIS Enterprise a la que se añaden las mallas, y si se usan su mapa base, su terreno, su vista inicial y su iluminación.
- **`auth`** / **`google3d`**: identificador de la aplicación OAuth y elementos de Google 3D. Hay que iniciar sesión con una organización que tenga habilitado ese mapa base.
- **`compare`**: mallas adicionales que se ofrecen para comparar.
- **`feedback`**: capa de entidades donde se guardan las incidencias y sus categorías.
- **`news`**, **`tour`**, **`scene`**, **`catalog`**, **`evolution`**: días que cuentan como novedad, arranque del recorrido, cámara y entorno, nombres de ciudades, y capa de municipios para la cobertura.

### Parámetros por URL

- `arcgis_scene.html#ciudad=<id>` abre el visor directamente en una ciudad.
- `arcgis_scene.html?ciudades=41091,29067` activa el modo selectivo: solo carga esas ciudades (por código INE o por id).
- `arcgis_scene.html?webscene=<itemId>&portal=<url>` usa otra escena de ArcGIS.

## Puesta en marcha

Es una aplicación estática: no necesita compilación ni dependencias instaladas. Basta con servirla por HTTP:

```powershell
python -m http.server 8080
```

y abrir <http://localhost:8080>.

Las funciones que usan contenido privado de ArcGIS necesitan un `oauthAppId` en `conf.json`. Esa aplicación OAuth debe estar registrada con `http://localhost:8080` y la URL de publicación como URIs de redirección. Estas funciones son Google 3D, el feedback y las escenas no públicas.

Para publicarla basta con copiar la carpeta a cualquier servidor web.

## Tecnología

- [ArcGIS Maps SDK for JavaScript 5.2](https://developers.arcgis.com/javascript/) con componentes web y Calcite Design System.
- Servicio OGC 3D Tiles 1.0 (b3dm) del PNOA, IGN · CNIG.
- HTML, CSS y JavaScript sin frameworks ni proceso de compilación.

## Créditos

- **Desarrollo y diseño:** Alejandro Pequeño Pulleiro.
- **Mallas 3D:** PNOA cedido por © Instituto Geográfico Nacional ([CC BY 4.0 scne.es](https://www.scne.es)). Más información en <https://pnoa.ign.es/>.
- **Cartografía base y plataforma:** Esri · ArcGIS.
