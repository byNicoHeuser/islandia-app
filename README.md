# Ísland

App web instalable (PWA) para moverse por Islandia: un solo mapa con las herramientas del viaje.

- **Rutas**: estado de cada tramo y cámaras (Vegagerðin).
- **Clima**: elegís lugar, día y hora (9 o 10 días) y se ven igual en el mapa y en el panel: viento, lluvia, nieve, temperatura y nubes por estación, mediciones y alertas (todo de Veðurstofa Íslands). Las ráfagas van aparte (Open-Meteo).
- **Parking**: precios, pago con la patente ya copiada y recordatorio.
- **Cerca**: precios de nafta y diésel por estación (Gasvaktin), baños, súper, piletas y salud (OpenStreetMap).
- **Campings**: botón en el mapa con los que abren en invierno. La lista (`ISL.winterCamps` en `data.js`) está revisada a mano, con fuente, link y fecha; `scripts/fetch-camps.mjs` agrega el estado abierto/cerrado de Parka.
- **Auroras** (`js/aurora.js`): puntaje propio de 0 a 100 por lugar y hora: cielo despejado × actividad magnética (Kp de NOAA) × cercanía al óvalo × oscuridad. No es una probabilidad medida.
- **Viaje**: el día con lo que sigue y a qué hora llegan, gastos, pendientes y ajustes.
- **Buscar**: unos 210.000 lugares de Islandia guardados en el teléfono, con o sin señal: nombres oficiales, granjas, calles, atracciones, alojamientos y comida.
- **112**: llamar, SMS con la ubicación, hospital y centro de salud más cercanos, y enfermería por teléfono (1700).
- **¿Cómo está el camino?**: cruza un recorrido (OSRM) con rutas, viento a la hora de paso, cámaras y luz.

## Cómo está hecha

Sin compilación: HTML, CSS y módulos en `js/`. El mapa usa MapLibre (`vendor/`) con teselas de OpenFreeMap y una base mínima de Natural Earth (`assets/iceland.json`) para cuando no hay señal.

`scripts/fetch-forecast.mjs` copia el pronóstico por estación de Veður a `data/forecast.json`. La lluvia viene acumulada desde el paso anterior. Ese servicio no trae ráfagas: lo previsto es viento medio y usa su propia escala (`meanLvl`). Las ráfagas previstas vienen de Open-Meteo y se muestran siempre aparte, con su fuente.

En el mapa del clima los números son los de Veður en sus estaciones; el color de fondo es el modelo. El filtro de la Ring Road usa la lista `ISL.ringRoad` de `data.js`, sacada de los tramos con `VEGNR` 1 del WFS de Vegagerðin.

El mapa del clima (`js/grid.js`) lee directo desde el teléfono los archivos abiertos de Open-Meteo en S3: HARMONIE de 2 km del servicio danés (DMI) por hora hasta unas 60 h y ECMWF de 9 km después. Baja solo los bloques de Islandia (unos 100 a 150 KB por variable y hora), los pasa a la proyección del mapa y guarda lo ya visto en `isl-grid-v1`. No se usan las capas del mapa de Veður porque están en MapTiler con su clave privada. `js/flow.js` anima el viento. El lector de archivos (`vendor/om/`) es GPL-2.0.

`scripts/fetch-roads.mjs` corre en GitHub Actions y publica `data/roads.json` (estado), `data/roads-geo.json` (trazado) y `data/roads-svc.json` (número de ruta y horario de servicio de cada tramo; si falta, la app omite esos textos), porque Vegagerðin no acepta pedidos desde el navegador. La tarea se pide cada 15 minutos, pero GitHub saltea muchas: en diciembre de 2026 corría una vez cada 4 a 7 horas.

`scripts/fetch-services.mjs` copia los servicios de OpenStreetMap a `data/services.json` (se renueva cada 3 días).

El buscador usa `assets/places.txt` (1,4 MB comprimido). Lo arma a mano `scripts/build-places.py`, que explica fuentes y formato: nombres de lugares de IS 50V (Landmælingar Íslands, CC BY 4.0), calles y granjas de Staðfangaskrá, y OpenStreetMap (ODbL) y Overture Maps para el resto. Los comercios entran solo si su dirección coincide con el registro oficial, porque muchos vienen mal ubicados. `js/places.js` y la lista se cargan al tocar el buscador: en `index.html` va como `prefetch`, no como `modulepreload`. Se instalan con el resto de la app, al final. Por internet (Nominatim) se busca solo si la persona lo pide.

La app se abre desde el teléfono (`sw.js`) y pide los datos nuevos mientras tanto. Si se agrega un archivo, sumarlo a `SHELL` en `sw.js` y a los `modulepreload` de `index.html`. Al publicar, `scripts/stamp.mjs` escribe en `sw.js` la huella de cada archivo y la versión: el teléfono baja solo lo que cambió. También agrega esa huella a la dirección de los scripts y del estilo en `index.html`, porque Safari reusa los scripts que tiene en memoria y mezclaba dos versiones. MapLibre arranca después del panel; hasta entonces `js/map.js` dibuja la base y las rutas en un lienzo común.

El panel tiene tres alturas (baja, media y completa, `js/ui.js`) y las pantallas se apilan: volver atrás recupera el mapa y la altura que tenía la anterior. El mapa encuadra siempre dentro de lo que el panel deja libre (`setPad`, `move` y `refit` en `js/map.js`); si la persona ya lo movió, no se reacomoda solo. `js/alerts.js` decide qué alertas de Veður tocan un lugar, un momento o el viaje. `js/hours.js` es el único lector de horarios de OpenStreetMap, con los feriados fijos de Islandia. Eventos de ubicación: `here` es la primera vez que se conoce, `geo` cada cambio o error.

Los datos guardados en el teléfono usan claves `isl.*`. Los gastos guardan a las personas por posición: no reordenar ni cambiar la forma de esas claves.

Los datos de viento están siempre en m/s; `spd()` y `U()` en `js/core.js` los muestran en km/h o m/s según lo elegido.

En el iPhone: abrir https://bynicoheuser.github.io/islandia-app/ en Safari, tocar Compartir y elegir "Agregar a inicio".

## Rutas en vivo

`relay/worker.js` es un Cloudflare Worker gratuito que pide a Vegagerðin el estado, los avisos y las estaciones, y se los pasa a la app con un minuto de memoria. El pronóstico por estación también pasa por ahí: la app pregunta por una estación y, si Veður ya calculó uno más nuevo que la copia, lo baja entero (`js/forec.js` lo lee). También pasa los pedidos a `api.vedur.is` cuando la red del teléfono no encuentra esa dirección (visto en dic 2026: `ERR_NAME_NOT_RESOLVED`). Está publicado en Cloudflare como `islandia-app`, pegado a mano: si cambiás el archivo, pegalo de nuevo en **Edit code**. Su dirección va en `RELAY` (`js/core.js`); si está vacía o el relevo falla, la app usa la copia de GitHub. La app muestra siempre la hora que declara Vegagerðin.
