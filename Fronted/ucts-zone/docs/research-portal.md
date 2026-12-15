# Portal de producción científica UCTS

El módulo público se integra en el Angular 22 existente mediante rutas lazy.
Usa las tipografías Arial y Georgia y la paleta institucional de UCTS Zone. Añade navegación
y una sección de descubrimiento en Home. Certificados conserva su ruta y sus
servicios. Los componentes del nuevo módulo leen exclusivamente el recurso
HTTP `/data/papers.json`, servido por CloudFront desde el bucket independiente.

## Rutas y archivos

- `/investigacion` muestra búsqueda, indicadores, líneas, seis publicaciones
  recientes y distribución anual.
- `/investigacion/publicaciones` combina búsqueda, filtros, orden y paginación.
- `/investigacion/publicaciones/:id` muestra la ficha bibliográfica y sus enlaces.
- `src/app/features/research/` contiene modelos, servicio de carga, reglas de
  consulta, componente reutilizable de resultado y las tres páginas.
- `public/data/papers.json` es una copia local opcional, ignorada por Git y excluida de producción.
- `src/environments/environment*.ts` configura la URL pública del catálogo.
- `docs/research-data-quality.json` contiene hash de origen, hojas, filas con
  incidencias y grupos de duplicados potenciales. Permanece fuera de los assets.
- `scripts/excel_to_json.py`, desde la raíz del repositorio, transforma el Excel.
  Necesita Python y openpyxl, ya disponibles en el entorno del backend.

## Actualizar el catálogo

Desde la raíz del repositorio:

```bash
Backend/.venv/bin/python scripts/excel_to_json.py \
  --input /ruta/privada/Papers.xlsx \
  --output Fronted/ucts-zone/public/data/papers.json \
  --report Fronted/ucts-zone/docs/research-data-quality.json
Backend/.venv/bin/python -m unittest discover -s scripts -v
```

La fuente inspeccionada tiene una hoja, 23 columnas y 199 filas. Se conservan
las 199 filas, incluida una sin título ni datos bibliográficos completos. La
interfaz la identifica como publicación sin título registrado. Se excluye el
año 1900 de esa fila porque carece de fecha y título y parece un resultado de
fórmula sobre una celda vacía. El valor original se conserva para revisión.
Hay dos años expresados como rangos. Mantienen su etiqueta original, pero
`year=null` los deja fuera de indicadores por año y del periodo institucional.
Las fechas disponibles se conservan independientemente del año declarado.

La lista explícita de columnas autorizadas está en `COLUMNS` del conversor.
Quedan fuera MED, confirmación de filiación, CvLAc, GrupLac, bonificación,
solicitudes y rutas y fechas administrativas. Los indicadores se calculan en
el navegador a partir de los registros públicos, incluyendo las filas incompletas.
Q1 cuenta únicamente el cuartil Q1 exacto. Los compuestos como Q1/Q2 se conservan.

La normalización agrupa los rótulos explícitos de enfermedades infecciosas y
cuidado crítico, retirando el nombre del coordinador de la categoría. Una línea
vacía conserva `null`. Los autores son los institucionales que proporciona la
columna del Excel, separados por coma, punto y coma o salto de línea. No se
completan autores ni se unifican variantes de nombres por semejanza.

Los UUID se derivan del Item de origen y la hoja. Conserva esos identificadores
al corregir metadatos. Si falta Item, se usa DOI, PMID o título; si también faltan,
se usa la fila. El reporte advierte cuando la fila es necesaria para identificar
el registro. DOI, PMID y título normalizados detectan duplicados potenciales
sin eliminarlos. Una identificación de origen repetida conserva ambas filas.

Los campos públicos que no admiten normalización segura se conservan en
`originalValues`. La columna PURE del archivo contiene marcas SI/validado,
que se descartan como referencia bibliográfica. A futuro puede contener URLs
definitivas HTTP(S). No se construyen URLs PURE a partir de títulos. La prioridad
de salida es PURE, artículo, DOI válido, PMID válido. Si no hay referencia válida,
la ficha se mantiene disponible sin botón externo. Los enlaces HTTP(S) abren
otra pestaña con `noopener noreferrer`.

## Consulta y estado del navegador

El servicio compartido carga y valida el JSON una vez por visita al módulo,
reutiliza los datos al buscar, filtrar, paginar y navegar entre fichas, y permite
reintentar si la carga falla. Al salir de investigación y volver a entrar se
realiza una nueva petición. Recargar la página también consulta el catálogo de nuevo. El archivo vacío, un JSON
inválido, el error de red, una consulta vacía y una ficha inexistente tienen
estados visibles propios. Los errores quedan contenidos en investigación.

La búsqueda nativa ignora mayúsculas, acentos y espacios y permite fragmentos.
Cada término debe aparecer en algún campo buscable. El título y los autores
reciben mayor peso para el orden por relevancia. Para este tamaño de catálogo
se usa TypeScript sin dependencias de búsqueda adicionales.

Los filtros admiten varias selecciones por campo y combinaciones entre campos.
Sus conteos indican el total del catálogo por opción. Selecciones múltiples
se representan con parámetros repetidos en la URL. Las claves coinciden con
el modelo, por ejemplo `yearLabel=2024&quartile=Q1&authors=...`.
`q`, `sort`, `page` y `size` conservan búsqueda, orden y paginación. El enlace
de ficha transporta los parámetros para volver al resultado. Los cambios de
filtros o búsqueda vuelven a página 1. Las páginas fuera de rango se muestran
en la última disponible. No hay persistencia adicional en localStorage.
Los registros sin fecha válida quedan al final tanto al ordenar de más reciente
como de más antiguo. Las fechas exactas ordenan cuando están disponibles; el año
solo se usa para ordenar registros que carecen de fecha.

## Compilar y servir desde hosting estático

Desde `Fronted/ucts-zone`, con la versión de Node compatible ya utilizada:

```bash
npm ci
npm test -- --watch=false
npm run build -- --configuration production
```

Publica el contenido de `dist/ucts-zone/browser/` mediante el procedimiento
actual. La configuración de producción excluye **todo `public/data/`** de los
assets: `papers.json` no se publica con Angular ni se incorpora a sus bundles.
El catálogo se actualiza por separado en `ucts-data-fronted` (us-east-2), en la
clave que ya atiende el behavior `/data/*` de CloudFront. Mantén el behavior
`CachingDisabled` existente. No hay cambios de infraestructura en este PR.

El servicio realiza GET a la URL relativa configurada, con `cache: 'no-store'`
y `transferCache: false`: no reutiliza la caché HTTP del navegador ni la de
hidratación. No usa localStorage, caché persistente, SDK ni credenciales AWS.
Las credenciales se omiten (`credentials: 'omit'`) porque los datos son públicos.
La petición sale del mismo origen del portal, sin nuevos requisitos CORS.

No es necesario recompilar ni desplegar Angular para modificar publicaciones.
Después de sustituir el JSON en el bucket de datos, recarga investigación o
sal a Home y vuelve a entrar. Dentro de una misma visita se conserva una copia
en memoria para evitar peticiones por cada filtro. Una pestaña abierta no
recibe actualizaciones en tiempo real.

El Nginx de Docker ya incluye fallback a `index.csr.html` para rutas Angular.
En S3/CloudFront confirma que las rutas de investigación sin objeto físico
devuelvan la entrada Angular mediante el mecanismo de fallback existente
(para respuestas de origen 403/404 o una regla de reescritura de rutas del
cliente). Conserva el comportamiento de los assets: una petición de
`/data/papers.json` debe recibir JSON. Después de entregar, comprueba navegación,
entrada directa, recarga y ficha compartida. El desarrollo no modifica AWS.

## SEO e indexación

La configuración existente prerenderiza Home y Certificados. Las rutas de
investigación usan renderizado en el navegador, sin servidor SSR nuevo.
Cada página actualiza título, description y Open Graph; las fichas agregan
metadatos citation de los campos disponibles y los limpian al salir.
Los rastreadores que ejecutan JavaScript pueden inspeccionar esa información.
Los previews sociales y los rastreadores sin JavaScript pueden ver únicamente
la entrada del cliente, sin el título individual de una ficha.

Si se requiere indexación y Open Graph de cada ficha antes de ejecutar
JavaScript, una alternativa futura es prerenderizar los IDs a partir del JSON
en cada compilación. Eso exige reconstruir y publicar también el HTML al
cambiar metadatos, además de actualizar el catálogo. Se documenta esta opción
para decidirla antes de alterar el proceso estático actual.

## Verificación local

```bash
Backend/.venv/bin/python -m unittest discover -s scripts -v
cd Fronted/ucts-zone
npm test -- --watch=false
npm run build -- --configuration production
```

Las pruebas cubren lista blanca, IDs estables, duplicados reportados, años
ambiguos, campos incompletos, URLs, carga y reintento del catálogo, búsqueda
por título y autor sin acentos, filtros, orden, indicadores, paginación,
URLs de fichas, estado en query parameters y presencia de la ruta de certificados.
El módulo conserva los componentes y pruebas de acceso a certificados.

## Resultado de la validación — 14 de diciembre de 2026

- Angular: 11 pruebas satisfactorias (antes del cambio: 3).
- Conversor: 3 pruebas satisfactorias con libros sintéticos temporales.
- Backend existente: 33 satisfactorias y 1 omitida; la prueba de concurrencia
  PostgreSQL requiere ese entorno. Persiste una advertencia de deprecación
  de Starlette/httpx ajena a este módulo. Antes del cambio se obtuvo el mismo resultado.
- Reconciliación con el Excel real: 199 registros, 199 IDs únicos, mismos datos
  y reporte al repetir la conversión, y campos limitados a la lista pública.
- Navegador Chromium local: búsqueda desde la landing, filtro Q1, ficha,
  regreso conservando parámetros, recarga, ficha inexistente y descubrimiento
  desde Home. Revisadas capturas de escritorio y móvil, sin desbordamiento horizontal.
- axe-core: sin infracciones detectadas en seis vistas de escritorio/móvil
  con reglas WCAG 2 A/AA, 2.1 AA y 2.2 AA. Esta comprobación automática no
  sustituye una auditoría completa con lectores de pantalla.
- Compilación de producción satisfactoria; JSON independiente y carga lazy.
  No se ejecutó autenticación real ni descarga de certificados contra producción.

## Resumen de cambios

Se crean `scripts/excel_to_json.py`, `scripts/test_excel_to_json.py` y
`scripts/.gitignore`; el JSON público y los dos documentos de este directorio;
y los archivos del módulo en `src/app/features/research/` (modelo, servicio,
utilidades, rutas, resultado reutilizable, tres páginas, estilos y pruebas).

Se modifican `src/app/app.html` y `app.scss` para el menú responsive;
`app.routes.ts` para la carga lazy; `app.routes.server.ts` para las rutas del
cliente; y `pages/home.ts` y `home.scss` para descubrir el portal desde Home.
No cambian dependencias de producción, servicios privados, backend ni AWS.

La configuración desplegada de S3/CloudFront no se inspeccionó ni modificó;
su fallback y caché requieren validación por el responsable del despliegue.
El portal conserva las incidencias de origen en el reporte: 57 filas con
observaciones y ningún grupo de duplicados detectado. Las URLs definitivas
de PURE y los metadatos incompletos quedan pendientes de información de origen.

## Identidad institucional

La paleta se centraliza en `src/styles.scss`: `#F2F2F2`, `#33A685`,
`#268C82`, `#16808C` y `#025373`. Los componentes de Inicio, Certificados
y Producción científica consumen variables CSS compartidas. El azul oscuro
sostiene texto y acciones; los verdes y turquesas se usan en acentos, títulos
grandes, foco y gráficas. Se conservan colores semánticos para errores y avisos.

El encabezado utiliza `/branding/unisabana-center.png` y el pie
`/branding/universidad-la-sabana.png`, con proporciones originales, textos
alternativos y `NgOptimizedImage`. Los logos no se recolorean. Al publicar
manualmente, incluye la carpeta `branding` del directorio de compilación.

## Integración del catálogo remoto — 15 de diciembre de 2026

`PublicationService` conserva la interfaz `Publication` y los estados de carga,
error y reintento. La respuesta se trata como `unknown`: debe ser un arreglo
con todos los campos esperados, IDs no vacíos ni repetidos, año entero o null,
autores como arreglo de textos y `originalValues` como objeto de textos.
Un catálogo inválido muestra el estado de error y permite reintentar. No se
usa un catálogo empaquetado como respaldo ni se presentan datos anteriores
como si fueran una actualización válida.

### Environments y desarrollo local

- `src/environments/environment.ts`: desarrollo, `researchCatalogUrl`.
- `src/environments/environment.production.ts`: producción, misma URL
  `/data/papers.json`; Angular aplica `fileReplacements` al compilar producción.
- `ng serve` conserva el asset local en `public/data/papers.json`. Para poblarlo
  puedes usar el conversor anterior o descargar la fuente pública:

```bash
cd Fronted/ucts-zone
mkdir -p public/data
curl --fail --show-error --location \
  https://uctszone.net/data/papers.json --output public/data/papers.json
npm start
```

La URL relativa de producción utiliza el behavior de CloudFront ya configurado;
no se llama directamente al hostname de S3 ni a la API de certificados.

### Comprobación de actualización sin despliegue

1. Publica una nueva versión válida del JSON en el bucket de datos por el
   procedimiento autorizado existente. Conserva los IDs de los registros.
2. Recarga `/investigacion`, o visita Home y vuelve a investigación.
3. En Network comprueba GET `/data/papers.json` y la respuesta actualizada.
4. Cambia búsqueda/filtros/página y abre una ficha: no deben aparecer nuevos
   GET del catálogo durante esa visita.
5. Si el JSON es inválido o responde con error, comprueba el mensaje y el botón
   de reintento. Corrige el JSON y pulsa «Volver a intentar».

Prueba HTTP de solo lectura:

```bash
curl --fail --show-error --dump-header /tmp/papers-headers.txt \
  --output /tmp/papers.json https://uctszone.net/data/papers.json
```

Se verificó HTTP 200, Content-Type application/json y 199 registros en la URL
pública. No se sustituyó ningún objeto en AWS. La actualización entre versiones
se prueba localmente con respuestas HTTP simuladas para no alterar producción.

Resultados ejecutados: 21 pruebas Angular satisfactorias (11 antes del cambio),
compilación de producción sin errores ni advertencias y ausencia de
`papers.json` en `dist/ucts-zone/browser/`. Chromium comprobó la compilación
con un servidor local que anunciaba `max-age=31536000`: el fetch usó
`no-store`, omitió credenciales y obtuvo versiones nuevas al reingresar y
recargar. La navegación por búsqueda/filtros/ficha mantuvo un único GET.
También se verificó JSON inválido, mensaje de error, reintento satisfactorio
y reglas automáticas axe WCAG A/AA sin infracciones detectadas.

### Revisión en Git

La rama `codex/research-portal-base` registra el portal y la identidad visual
previos que aún no estaban versionados. Este cambio se revisa en
`codex/research-cloudfront-catalog` contra esa base; no incluye cambios de
Certificados, autenticación, backend ni AWS. La rama base debe integrarse por
separado antes de llevar el PR pequeño a main.
