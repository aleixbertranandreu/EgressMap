# AFINACIOSUPERMEGATOP — Recalibración de Geolocalización, Rebotes y Puntuación en EgressMap

> **Rama de trabajo:** `feat/bru-scoring-geo` (creada desde `development`)  
> **Autor de la propuesta de diseño y recalibración:** Bru  
> **Alcance:** Solo backend, modelo de datos e ingesta (`libs/db`, `services/ingestion`, `services/api`), manteniendo **100% de compatibilidad hacia atrás con el frontend actual** (`apps/web` sin cambios drásticos, preparado para el futuro rediseño) y **sin añadir ni cambiar las 2 APIs externas oficiales** (`RIPEstat` + `GLEIF`).

---

## 1. Qué había antes y por qué no calibraba bien

Al inspeccionar los escaneos reales de la plataforma en `development` se detectaron **dos fallos estructurales graves** que distorsionaban tanto el mapa mundial como las notas `S–F`.

### 1.1. Por qué casi todo parecía venir de América (y sin precisión geográfica)

1. **Dependencia única de `maxmind-geo-lite` frente a redes Anycast/CDN:**
   - El cliente de ingesta (`services/ingestion/app/clients/ripestat.py`) consultaba únicamente `/network-info` y `/maxmind-geo-lite`.
   - En internet moderno, casi todos los grandes servicios (Cloudflare, Fastly, AWS CloudFront, Akamai, Google) operan por **Anycast**: cuando un usuario desde Lleida/España abre una web, su paquete TCP aterriza físicamente en **Madrid (`MAD`), Barcelona (`BCN`), Marsella (`MRS`), París (`CDG`) o Frankfurt (`FRA`)** en 5–25 ms.
   - Sin embargo, GeoLite2 geolocaliza por prefijo asignado en ARIN/RIR, devolviendo sistemáticamente **Estados Unidos (`US`)** (a menudo sin ciudad, cayendo en el centroide geográfico de Kansas `-98, 39`, o en San Francisco/Mountain View).
   - Resultado: el mapa mostraba un flujo masivo artificial hacia Norteamérica en lugar de reflejar el edge europeo real y separarlo de la matriz legal.

2. **Pérdida de la ciudad y región reales que ya devolvía GLEIF:**
   - En `services/ingestion/app/clients/gleif.py` únicamente se extraía el código de país de 2 letras (`US-DE` → `US`), descartando `headquartersAddress.city` y `headquartersAddress.region` que ya venían en la misma respuesta JSON de GLEIF.
   - En consecuencia, `services/api/app/services/analytics.py` pintaba las sedes de **todas** las empresas estadounidenses (Alphabet, Meta, Amazon, Microsoft, Cloudflare, Akamai, Fastly…) exactamente en el mismo punto del mapa: el centroide de Kansas (`-98.0, 39.0`).

3. **Sin verificación física ni lectura de cabeceras del servidor en Playwright:**
   - El probe de Playwright (`browser.py`) solo guardaba `response.server_addr()["ipAddress"]`. No inspeccionaba cabeceras HTTP de edge/PoP ni la latencia real de red (TCP handshake RTT), perdiendo la evidencia directa más fiable de dónde respondió realmente el servidor.

---

### 1.2. Por qué la puntuación anterior no era realista ni útil

La fórmula previa en `services/api/app/domain/scoring.py` y `analysis.py` calculaba `50% servidores propios + 50% media de terceros` usando una tabla rígida (`EU_SOVEREIGN = 1.0`, `EU_EDGE_US_PARENT = 0.5`, `EU_EDGE_UNCONFIRMED = 0.5`, `NON_EU_DIRECT = 0.0`). Esto generaba cinco distorsiones evidentes:

1. **Enfoque binario "UE = 1 / resto del mundo = 0":**
   - Países con **Decisión de Adecuación oficial de la Comisión Europea (Art. 45 del GDPR)** —como **Suiza (`CH`), Reino Unido (`GB`), Canadá (`CA`), Japón (`JP`), Corea del Sur (`KR`), Nueva Zelanda (`NZ`) o Israel (`IL`)**— recibían exactamente un **`0.0`**, igual que un país sin legislación de protección de datos.
2. **Ignoraba por completo las cookies y el botón "Rechazar todo":**
   - El comportamiento de consentimiento (`pre_consent` cookies de terceros y persistencia `post_reject`) **no entraba en la puntuación** (`0%` de peso). Una web podía plantar decenas de cookies antes del consentimiento y seguir enviando datos a trackers tras rechazar cookies sin perder ni un punto.
3. **Penalizaba igual no tener LEI que estar bajo el US CLOUD Act:**
   - `EU_EDGE_UNCONFIRMED` (servidor físicamente en Europa pero operador sin código LEI en GLEIF —muy habitual en PYMEs, ayuntamientos o pequeñas organizaciones europeas—) recibía `0.5`, la misma nota que una multinacional estadounidense confirmada bajo US CLOUD Act.
4. **Ceguera ante la coherencia geográfica y el rol/reputación del servicio:**
   - Un sitio nativo global o no europeo (`github.com`, `openai.com`, `bbc.co.uk`) era puntuado como si alojar su propia web en su país de origen fuera una "fuga", igual que un ayuntamiento o banco español que deslocaliza sus servidores fuera de Europa.
   - Pesaba exactamente lo mismo una infraestructura técnica conocida sin cookies (un CDN estático o fuente web como `cdn.fastly.net` o `fonts.gstatic.com`) que un tracker publicitario invasivo (`doubleclick.net`, `criteo.com`, `connect.facebook.net`) que perfila al usuario con cookies.
5. **Efecto dominó del falso Anycast en la nota:**
   - Cuando MaxMind asignaba falsamente un CDN europeo a `US`, ese endpoint pasaba de `0.5` a `0.0`, desplomando artificialmente la calificación de webs europeas normales hacia `D`/`F`.

---

## 2. Cómo se ha afrontado: la propuesta de Bru

Para resolver ambos problemas **sin cambiar las 2 APIs externas registradas (`RIPEstat` y `GLEIF`)** ni introducir datasets propietarios/no-comerciales (`-NC`), **Bru propuso una estrategia en dos frentes**:

### Frente A — Afinar ubicaciones y rebotes con fusión multiseñal (propuesta de Bru)

Aprovechar al máximo las señales reales que ya produce el navegador Playwright y los sub-endpoints oficiales de la propia API **RIPEstat** y **GLEIF**, siguiendo un orden estricto de fiabilidad física:

1. **Prioridad 1 — Cabeceras HTTP de Edge/PoP en Playwright (`cdn_pop`):**
   - Leer las cabeceras de respuesta reales que ya emite el servidor al navegador (`cf-ray`, `x-amz-cf-pop`, `x-served-by`, `x-vercel-id`, `x-edge-location`, `x-fastly-pop`, `x-cdn-pop`, `server` de BunnyCDN).
   - Mapear los códigos públicos IATA de aeropuerto (3 letras: `MAD`, `BCN`, `FRA`, `CDG`, `AMS`, `LHR`, `DUB`, `MIL`, `ZRH`, `MRS`, etc.) a coordenadas reales de ciudad. Cero llamadas extra a APIs externas y precisión física real del nodo que respondió.
2. **Prioridad 2 — Reverse DNS PTR vía RIPEstat (`rdns`):**
   - Consultar `/reverse-dns-ip/data.json` (misma API oficial `stat.ripe.net/data/*`, cacheado en Valkey) cuando no hay cabecera PoP y MaxMind no tiene ciudad o apunta a Anycast `US`.
   - Interpretar patrones públicos deterministas de datacenters: Google `1e100.net` (`mad07s25...` → Madrid, `fra...` → Frankfurt), AWS (`eu-south-2` → Zaragoza, `eu-central-1` → Frankfurt, `eu-west-1` → Dublín), OVH (`rbx`, `gra`, `sbg`, `lim`, `waw`) y Hetzner (`fsn`, `nbg`, `hel`).
3. **Prioridad 3 — OpenIPMap / geolocalización activa de RIPEstat (`ripestat_geoloc`):**
   - Consultar `/geoloc/data.json` (misma API `stat.ripe.net/data/*`) como respaldo antes de confiar en GeoLite2 cuando falta la ciudad o hay conflicto de latencia.
4. **Prioridad 4 — Guardia física por velocidad de la luz usando RTT TCP (`anycast_rtt`):**
   - Medir en Playwright el handshake TCP real (`connectEnd - connectStart` en ms) por IP.
   - Por física de la fibra óptica (~100 km/ms ida y vuelta), un servidor que responde en **< 50 ms** desde nuestro probe europeo **no puede estar físicamente en EE. UU., Asia ni Oceanía** (donde el mínimo físico transatlántico supera 75–120 ms). Si MaxMind afirma `US` con 12 ms de RTT y no se resolvió PoP/rDNS/OpenIPMap, se rechaza el falso positivo (`geo_source = "anycast_rtt"`) en lugar de pintar una falsa conexión a América y penalizarla como `NON_EU_DIRECT`.
5. **Sedes corporativas reales de GLEIF (`parent_city` + `parent_region`):**
   - Conservar la ciudad y subdivisión ISO-3166-2 que **GLEIF ya devuelve** en `headquartersAddress` (con fallback a `legalAddress`) y resolverlas a coordenadas reales de ciudad/estado (`Mountain View`, `Seattle`, `Redmond`, `San Francisco`, `Menlo Park`, `Cambridge`, `Dublin`, `Frankfurt`, `Zurich`, `Paris`, `Madrid`, etc.), dejando de amontonar todas las empresas de EE. UU. en Kansas.

---

### Frente B — Nuevo motor de puntuación de 3 pilares con coherencia, rol y marco GDPR (propuesta de Bru)

Bru propuso abandonar la penalización binaria "fuera de Europa = malo" y construir un modelo **más justo, explicable y basado en criterios legales y técnicos verificables**:

$$\text{Nota Final (0–100)} = 35\% \cdot \text{Infraestructura Propia} + 40\% \cdot \text{Ecosistema de Terceros} + 25\% \cdot \text{Consentimiento y Cookies}$$

*(Si una web no carga terceros geolocalizados, la proporción escala limpiamente a `75%` Infraestructura Propia + `25%` Consentimiento; si el origen propio no tiene ciudad confirmada, `75%` Terceros + `25%` Consentimiento.)*

#### 1. Jurisdicción en 4 niveles reales (respaldados por GDPR)
| Nivel (`jurisdiction_tier`) | Países | Significado legal |
| :--- | :--- | :--- |
| **`eea`** | UE-27 + `IS`, `LI`, `NO` | Ámbito directo del GDPR |
| **`gdpr_adequate`** | `AD`, `AR`, `CA`, `CH`, `FO`, `GB`, `GG`, `IL`, `IM`, `JE`, `JP`, `KR`, `NZ`, `UY` | **Decisión oficial de adecuación GDPR (Art. 45 CE)** — destino seguro reconocido por Europa |
| **`transfer_framework`** | `US` | Marco EU-US DPF con exposición extraterritorial (US CLOUD Act / FISA 702) |
| **`third_country`** | Resto de países | Sin decisión de adecuación europea |

#### 2. Rol funcional y reputación técnica (`service_role`)
Derivado estrictamente de evidencia observada (cookies puestas antes del consentimiento, operadores públicos/académicos verificados y patrones de infraestructura pública, sin datasets `-NC`):

| Rol (`service_role`) | Criterio de detección | Peso de riesgo al agregar terceros |
| :--- | :--- | :---: |
| **`public_academic`** | `gleif_match == "public_eu"` o redes académicas/públicas (RedIRIS, CSUC, GÉANT, Wikimedia, CERN…) | `0.7×` |
| **`cdn_infra`** | `cookies == 0` y host/operador de entrega estática, fuentes o seguridad (Cloudflare, Fastly, Akamai, CloudFront, `gstatic`, `jsdelivr`, `hcaptcha`, `stripe`…) | `0.7×` |
| **`third_party`** | Servicio externo genérico sin cookies pre-consentimiento | `1.0×` |
| **`analytics_tracker`** | Planta cookies antes del consentimiento (`cookies > 0`) o pertenece a redes conocidas de AdTech / perfilado comportamental (`doubleclick`, `criteo`, `taboola`, `connect.facebook.net`, etc.) | **`1.6×`** |

#### 3. Coherencia geográfica del dominio (`coherent`)
Responde a *"¿tiene sentido que los datos vayan ahí?"*:
- **Sitios europeos** (`.es`, `.cat`, `.eu`, `.fr`, `.de`, `.it`, etc., o sectores públicos/universitarios/banca/salud): se espera residencia en EEE o países con adecuación GDPR Art. 45. Deslocalizar servidores propios o trackers fuera de esas zonas se marca como **incoherente** (`coherent = false`) y penaliza con rigor.
- **Sitios nativos globales / no europeos** (`openai.com`, `github.com`, `bbc.co.uk`, `nhk.or.jp`): alojar sus propios servidores en su jurisdicción de origen es **coherente** (`coherent = true`). No reciben nota `S` de soberanía europea, pero tampoco se hunden a `0` (`F`) como si fueran una fuga encubierta.

#### 4. Tabla de pesos por endpoint (`endpoint_score`, escala `0.00 – 1.00`)
| Ubicación física del servidor | Matriz legal / Rol / Coherencia | Peso |
| :--- | :--- | :---: |
| **EEE (`eea`)** | Matriz EEE (`EU_SOVEREIGN`) | **`1.00`** |
| **EEE (`eea`)** | Matriz en país con adecuación GDPR (`CH`, `GB`, `JP`, `CA`…) | **`0.88`** |
| **EEE (`eea`)** | Red pública / académica | **`0.80`** |
| **EEE (`eea`)** | Dueño sin LEI confirmado (`EU_EDGE_UNCONFIRMED`, presunción neutra) | **`0.78`** |
| **EEE (`eea`)** | Matriz US/No-adecuada + CDN estático sin cookies (`cdn_infra`) | **`0.62`** |
| **EEE (`eea`)** | Matriz US/No-adecuada + tercero genérico | **`0.50`** |
| **EEE (`eea`)** | Matriz US/No-adecuada + tracker/adtech (`analytics_tracker`) | **`0.35`** |
| **Adecuado GDPR (`gdpr_adequate`)** | Matriz EEE o GDPR adecuada | **`0.85`** |
| **Adecuado GDPR (`gdpr_adequate`)** | Dueño sin confirmar | **`0.75`** |
| **Adecuado GDPR (`gdpr_adequate`)** | Matriz US/No-adecuada (first-party / CDN) | **`0.65`** |
| **Adecuado GDPR (`gdpr_adequate`)** | Matriz US/No-adecuada (tercero genérico / tracker) | `0.55` / `0.40` |
| **EE. UU. (`transfer_framework`)** | First-party **coherente** (web nativa de EE. UU.) | **`0.55`** |
| **EE. UU. (`transfer_framework`)** | First-party **incoherente** (web europea deslocalizada a EE. UU.) | **`0.20`** |
| **EE. UU. (`transfer_framework`)** | CDN sin cookies (`cdn_infra`) | **`0.42`** |
| **EE. UU. (`transfer_framework`)** | Tercero genérico / Tracker adtech | `0.25` / **`0.10`** |
| **Tercer país sin adecuación** | First-party coherente / incoherente | `0.40` / **`0.10`** |
| **Tercer país sin adecuación** | CDN sin cookies / tercero genérico / tracker adtech | `0.25` / `0.12` / **`0.00`** |

#### 5. Pilar de Consentimiento y Cookies (`25%` de la nota)
Parte de `1.00` (`100/100`) y resta de forma proporcional a infracciones reales medidas por Playwright + `@duckduckgo/autoconsent`:
- `-0.12` por cada host tercero distinto que planta cookies **antes** de cualquier consentimiento (`pre_consent`).
- Tras pulsar *"Rechazar todo"* (`reject_outcome == "clicked"`):
  - `-0.18` por cada servicio tercero no-tracker que sigue recibiendo datos (`post_reject`).
  - **`-0.28`** por cada tracker/adtech que ignora el rechazo y persiste (`post_reject`).
- `-0.15` si el banner falló al intentar rechazar (`reject_outcome == "failed"`) habiendo trackers activos.
- `-0.15` si no hay banner (`no_banner`) pero aun así se plantan cookies de terceros antes de consentir (tracking silencioso).
- **Web limpia sin banner y sin cookies de terceros:** mantiene `1.00` (`25/25`), nunca se castiga por no tener un banner innecesario.

---

## 3. Qué se ha hecho finalmente (implementación módulo por módulo)

### 3.1. Historial de commits en `feat/bru-scoring-geo`
1. **`feat(db): add nullable geo precision, RTT, edge PoP, and GLEIF HQ columns`**
   - Añadidas 5 columnas estrictamente aditivas (`nullable=True`, cero breaking changes) en `libs/db/src/egressmap_db/models.py` y migración CockroachDB `services/api/alembic/versions/0002_geo_precision_and_hq.py`:
     - `scan_observations`: `geo_source`, `rtt_ms`, `edge_pop`.
     - `gleif_entities`: `parent_city`, `parent_region`.
2. **`feat(ingestion): capture CDN PoP headers, rDNS patterns, and TCP RTT in Playwright probe`**
   - Nuevo módulo puro `services/ingestion/app/probe/geo_hints.py` con diccionario público de +115 códigos IATA + regiones AWS/OVH/Hetzner/BunnyCDN, parsers de cabeceras PoP, parsers rDNS y guardia física `is_rtt_contradicting_country(rtt_ms, country)`.
   - Ampliados `HostStats`, `NetworkCollector.response()` y `ProbeRunner._prepare()` (`browser.py`) para registrar el PoP real y el RTT TCP mínimo observado por IP + tests unitarios en `test_probe_units.py`.
3. **`feat(ingestion): fuse RIPEstat rDNS/geoloc with CDN PoP and RTT speed-of-light guard`**
   - Añadidos `lookup_rdns()` (`/reverse-dns-ip/data.json`) y `lookup_geoloc()` (`/geoloc/data.json`) en `RipeStatClient` (misma API oficial RIPEstat, con caché Valkey).
   - Implementada `resolve_observation_geo()` en `services/ingestion/app/etl/ripestat.py` aplicando la cascada de prioridades `cdn_pop → rdns → ripestat_geoloc → guardia RTT → maxmind_city → maxmind_country`.
4. **`feat(ingestion): extract GLEIF headquarters city/region and add geo client tests`**
   - Extraídos `parent_city` y `parent_region` en `GleifClient` (`headquartersAddress` → fallback `legalAddress`), persistidos en `GleifEtl` y cubiertos junto a la fusión RIPEstat en `test_clients.py`.
5. **`feat(api): add GDPR Art. 45 adequacy tiers, HQ city coords, and service role coherence`**
   - `services/api/app/domain/regions.py`: `GDPR_ADEQUATE`, `jurisdiction_tier()`, `is_eu_targeted_domain()` y `hq_coords()` con tabla real de ciudades y estados corporativos.
   - `services/api/app/domain/reputation.py`: clasificación `classify_service_role()` y `assess_coherence()`.
6. **`feat(api): rebuild 3-pillar sovereignty, coherence, and consent scoring engine`**
   - `services/api/app/domain/scoring.py`, `analysis.py`, `advice.py` y `test_domain_scoring.py`: nuevo cálculo de 3 pilares (`domain_score_pillars`), pesos calibrados, recomendaciones contextuales y 38 tests unitarios.
7. **`feat(api): expose geo precision, HQ coords, and 3-pillar breakdown in analytics API`**
   - Actualizados `repositories/analytics.py`, `schemas/analytics.py`, `services/analytics.py` y `test_analytics_api.py` para servir coordenadas reales de sede (`ownerCoords` con `ownerCoordsApproximate=False` cuando hay ciudad/región de GLEIF) y exponer de forma aditiva los nuevos campos en `EgressArc` (`geoSource`, `rttMs`, `edgePop`, `jurisdictionTier`, `serviceRole`, `coherent`, `ownerCity`, `ownerRegion`) y en `ScoreBreakdown` (`infrastructureScore`, `thirdPartyScore`, `consentScore`, `gdprAdequateEndpoints`, `coherenceNote`).
   - **Frontend (`apps/web`) intacto:** todas las claves antiguas del contrato JSON permanecen idénticas para que el front actual funcione sin modificaciones mientras se prepara su futuro rediseño.
8. **`docs: add AFINACIOSUPERMEGATOP.md documenting geolocation and scoring overhaul`**
   - Este documento con el diagnóstico completo, la propuesta de Bru, la implementación final y la comparativa Antes vs. Después.

---

### 3.2. Comparativa práctica: Antes vs. Después

| Escenario real | Nota Antes | Nota Ahora | Por qué ahora calibra bien |
| :--- | :---: | :---: | :--- |
| **Universidad / web pública UE soberana** (`udl.cat`, CSUC/RedIRIS, 0 trackers) | `100` (`S`) | **`100` (`S`)** | Sigue siendo el estándar de oro europeo. |
| **Web europea + 1 CDN en Madrid (`cf-ray: MAD`, 0 cookies) + respeta Reject All** | `50–75` (`D`/`B`) *(si MaxMind decía US)* | **`92–94` (`A`)** | Detecta el PoP real en Madrid (`cdn_pop`), reconoce que es infraestructura sin cookies y premia el consentimiento limpio. |
| **Web británica o suiza limpia** (`bbc.co.uk`, `srf.ch`, servidores GB/CH) | **`0` (`F`)** | **`87–89` (`A`)** | Reconoce la Decisión de Adecuación GDPR Art. 45 en vez de tratarlos como países sin protección. |
| **Servicio nativo de EE. UU. sin adtech** (`github.com`, `openai.com`) | **`0` (`F`)** | **`~61–66` (`C`)** | Reconoce coherencia first-party en su país de origen + ausencia de trackers, sin otorgar soberanía europea (`S`/`A`). |
| **PYME / entidad pública UE sin LEI en GLEIF** (servidor ES, 0 trackers) | `50` (`D`) | **`84` (`B`)** | Presunción neutra europea (`0.78`) en vez de igualarla al US CLOUD Act. |
| **Medio europeo con trackers (Meta, DoubleClick, Criteo) que ignoran "Rechazar todo"** | `50` (`D`) *(no contaba cookies ni persistencia)* | **`25–42` (`F`/`D`)** | Los trackers pesan `1.6×` y el pilar de consentimiento (`25%`) cae en picado al persistir tras rechazar. |
| **Sede de Google / Amazon / Cloudflare en el mapa** | Todas en Kansas (`-98, 39`) | **Mountain View / Seattle / San Francisco** | Usa `parent_city` y `parent_region` reales que ya devuelve GLEIF. |

---

## 4. Verificación técnica ejecutada

Todas las baterías automáticas han pasado en verde sobre la rama `feat/bru-scoring-geo`:

- **Tests unitarios de ingesta (`services/ingestion`):** `85 passed` (incluyendo parsers PoP, rDNS Google/AWS/OVH/Hetzner, guardia física RTT `<50 ms`, `/geoloc`, `/reverse-dns-ip` y extracción `parent_city`/`parent_region` en GLEIF).
- **Tests unitarios de dominio y puntuación (`services/api`):** `38 passed` (incluyendo niveles GDPR Art. 45, coordenadas reales de sede, clasificación de rol y coherencia, 3 pilares con consentimiento/cookies y presunción neutra sin LEI).
- **Calidad estática Python:** `ruff check`, `ruff format --check` y `ty check` → **0 errores** en `services/ingestion`, `services/api` y `libs/db`.
- **Compatibilidad del frontend (`apps/web`):** `biome check .` (51 archivos) y `tsc --noEmit` → **0 errores** sin haber alterado el diseño del frontend.
