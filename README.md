# Ísland

App web instalable (PWA) para moverse por Islandia: un solo mapa con las herramientas del viaje.

- **Rutas**: estado de cada tramo y cámaras (Vegagerðin).
- **Clima**: viento, lluvia, nieve y nubes hora por hora sobre el mapa (Open-Meteo), mediciones y alertas (Veðurstofa Íslands), auroras (NOAA).
- **Parking**: precios, pago con la patente ya copiada y recordatorio.
- **Cerca**: nafta, baños, súper, piletas y salud (OpenStreetMap).
- **Campings**: botón en el mapa con los que abren en invierno. La lista (`ISL.winterCamps` en `data.js`) está revisada a mano, con fuente, link y fecha; `scripts/fetch-camps.mjs` agrega el estado abierto/cerrado de Parka.
- **Viaje**: itinerario, gastos, pendientes y ajustes.
- **¿Cómo está el camino?**: cruza un recorrido (OSRM) con rutas, viento a la hora de paso, cámaras y luz.

## Cómo está hecha

Sin compilación: HTML, CSS y módulos en `js/`. El mapa usa MapLibre (`vendor/`) con teselas de OpenFreeMap y una base mínima de Natural Earth (`assets/iceland.json`) para cuando no hay señal.

`scripts/fetch-roads.mjs` corre en GitHub Actions cada 30 minutos y publica `data/roads.json`, porque Vegagerðin no acepta pedidos desde el navegador. Si se agrega un archivo a la app, sumarlo a `SHELL` en `sw.js` y subir `V`.

En el iPhone: abrir https://bynicoheuser.github.io/islandia-app/ en Safari, tocar Compartir y elegir "Agregar a inicio".
