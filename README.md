# EgressMap

**Mapa en temps real de fluxos de dades web, sobirania digital europea i porta CI/CD pre-consentiment.**

Enganxes qualsevol URL i **EgressMap** executa una sessió real de navegador *headless* abans d'acceptar cookies —i després de clicar «Rebutjar tot»— per interceptar cada petició de tercers, resoldre on viatgen realment les dades i distingir **on és físicament el servidor (Anycast Edge)** de **quina jurisdicció legal controla la matriu corporativa (UE vs. US CLOUD Act vs. tercers països)**.

---

## El problema que resol

1. **La il·lusió de l'Anycast:** Quan una web europea carrega Google Analytics, Cloudflare o un widget de tercers, la IP resolta sovint cau en un servidor físic a Frankfurt o Amsterdam, però el titular de la xarxa i la matriu legal continuen subjectes a l'**US CLOUD Act**.
2. **Fugues silencioses en producció:** Un script afegit a Google Tag Manager, un plugin o una llibreria nova pot començar a enviar IPs i *fingerprints* abans del consentiment de l'usuari sense que l'equip d'enginyeria se n'adoni.
3. **Eines existents incompletes:** Els escàners puntuals manuals no s'integren al flux de desenvolupament (Pull Requests), i els escàners estàtics de codi són cecs als scripts injectats dinàmicament en *runtime*.

---

## Les 2 APIs públiques utilitzades

Totes dues APIs són gratuïtes, sense clau obligatòria, aptes per a ús comercial i verificades en directe:

| # | API Pública | Endpoint base | Funció dins d'EgressMap | Llicència |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **RIPEstat Data API** *(RIPE NCC)* | `https://stat.ripe.net/data/network-info/data.json` *(+ `maxmind-geo-lite` i `as-overview`)* | Resol cada IP de destí a **ASN**, prefix de xarxa, organització titular i coordenades físiques (`lat/lon`) per pintar els arcs al mapa. | Obert (requereix atribució a RIPE NCC) |
| **2** | **GLEIF Global LEI API** | `https://api.gleif.org/api/v1/lei-records` | Resol l'entitat legal, la **matriu última (*Ultimate Parent*)** i la seva jurisdicció real (EUA / UE / altres) per detectar exposició extraterritorial. | **CC0** (Domini Públic) |

---

## Arquitectura del sistema

```mermaid
flowchart LR
    URL["URL o Preview PR"] --> Probe["Worker Playwright + @duckduckgo/autoconsent"]
    Probe --> Pre["Fase 1: Pre-Consentiment (0 clics)"]
    Probe --> Rej["Fase 2: Post 'Rebutjar tot'"]
    Pre --> Net["Petició HTTP + IP + Iniciador JS + Cookies"]
    Rej --> Net
    Net --> RIPE["API 1: RIPEstat (ASN, Org, Geo lat/lon)"]
    RIPE --> GLEIF["API 2: GLEIF LEI (Matriu i Jurisdicció Legal)"]
    GLEIF --> Engine["Motor de Puntuació (A+..F) + Substituts UE"]
    Engine --> DB["PostgreSQL + Redis (Caché 24h IP/ASN/LEI)"]
    DB --> Web["Frontend Next.js + MapLibre / Deck.gl ArcLayer"]
    DB --> CI["CLI / GitHub Action (npx egressmap)"]
```

---

## Stack tecnològic previst

- **Motor d'escaneig (`apps/scanner`):** Node.js + TypeScript, Playwright (Chromium aïllat amb bloqueig d'IPs privades contra SSRF), `@duckduckgo/autoconsent` (Apache 2.0), Fastify/Hono + cua BullMQ.
- **Dades i caché:** PostgreSQL (informes i històric) + Redis (caché de 24h per a consultes de RIPEstat i GLEIF per mantenir latències <3s i respectar límits de concurrència).
- **Frontend (`apps/web`):** Next.js (App Router, TypeScript), Tailwind CSS, **MapLibre GL + Deck.gl** (`ArcLayer` per als fluxos de dades) i visualitzador d'arbre d'iniciadors JS.
- **CI / CLI (`packages/cli`):** Paquet npm (`npx egressmap`) i GitHub Action per bloquejar Pull Requests si apareixen fugues pre-consentiment.

### Estructura prevista del monorepo

```text
egressmap/
├── apps/
│   ├── web/            # Next.js: escàner públic, mapa Deck.gl, informe i insígnies SVG
│   └── scanner/        # API REST + worker Playwright + enriquiment RIPEstat & GLEIF
├── packages/
│   ├── core/           # Contracte compartit (esquema Zod ScanResult, tipus i puntuació A+..F)
│   └── cli/            # CLI local i GitHub Action (npx egressmap)
└── README.md
```

---

## Distribució de tasques (Aleix & Bru)

L'arquitectura està partida en **dos blocs desacoblats** perquè pugueu treballar en paral·lel des del Dia 1 sense trepitjar-vos codi ni esperar-vos mútuament. L'únic punt de trobada obligatori a l'inici és pactar l'esquema JSON `ScanResult` a `packages/core`.

### Bloc A — Backend, Motor Runtime, APIs i CLI *(Proposta: Aleix)*
Responsable que qualsevol URL es converteixi en un JSON rigorós, ràpid i segur.
- **Contracte de dades (`packages/core`):** Definir junts l'esquema Zod `ScanResult` (llista de peticions, fase `pre_consent` / `post_reject`, iniciador JS, IP física, ASN, jurisdicció legal de la matriu, puntuació `A+..F`).
- **Worker Playwright segur (`apps/scanner`):**
  - Carregar URL en context net (sense cookies) i capturar peticions, IPs reals, cookies escrites i *stack trace* d'iniciadors.
  - Integrar `@duckduckgo/autoconsent` per detectar i clicar «Rebutjar tot» i generar el *diff* entre ambdues fases.
  - Guardrails de seguretat: bloqueig d'IPs privades/locals (SSRF), límits de temps (timeout 15s) i gestió neta de bloquejos WAF/Cloudflare.
- **Enriquiment amb les 2 APIs públiques + Caché:**
  - Client **RIPEstat** (`network-info`, `maxmind-geo-lite`, `as-overview`) amb límit de concurrència (<6 peticions paral·leles) i caché de 24h.
  - Client **GLEIF LEI** (`lei-records` + resolució d'*Ultimate Parent*) per etiquetar `EU_SOVEREIGN`, `EU_EDGE_US_PARENT` o `NON_EU_DIRECT`.
- **Motor de puntuació + API + CLI:**
  - Regles deterministes de nota (`A+` a `F`) + taula de recomanacions de substituts europeus (*self-host* fonts, `eu.posthog.com`, Plausible/Umami).
  - Endpoints `POST /api/scan`, `GET /api/report/:id` i `GET /api/badge/:domain.svg`.
  - Empaquetat del CLI (`npx egressmap`) i GitHub Action.

### Bloc B — Frontend Visual, Mapa Mundial i Experiència de Producte *(Proposta: Bru)*
Responsable que la complexitat tècnica s'entengui d'un sol cop d'ull en 5 segons. *(Pot avançar al 100% des de la Setmana 1 usant un JSON mock de `ScanResult`!)*
- **Interfície principal i flux d'escaneig (`apps/web`):**
  - Pàgina d'inici minimalista centrada en la barra d'URL + vista d'estat en viu durant els 6 segons d'escaneig.
  - Integració amb l'API d'escaneig i pàgina d'informe permanent compartible (`/r/:id`).
- **Mapa Mundial interactiu d'Arcs (`MapLibre GL + Deck.gl`):**
  - Pintar els arcs animats des del punt de visita europeu fins a cada servidor contactat.
  - Codificació visual clara en 3 estats: **Verd** (UE sobirana), **Groc** (servidor físic UE però matriu US CLOUD Act), **Vermell** (transferència directa fora UE pre-consentiment).
  - *Toggle* instantani al mapa per commutar entre **Abans de clicar res** i **Després de «Rebutjar tot»**.
- **Inspector tècnic i guia de correcció:**
  - Vista d'arbre d'iniciadors JS (quin script ha disparat cada domini extern) i llistat de cookies escrites pre-consentiment.
  - Targetes de correcció copiables per a desenvolupadors + widget per copiar la insígnia SVG verificada (`EU Data-Clean`).
- **Aparador públic (per a llançament i demo):**
  - Secció d'exemples pre-escanejats (ex. 20–30 webs europees conegudes) per explorar el mapa a l'instant sense esperar cap escaneig.

---

## Full de ruta de 6 setmanes

| Setmana | Fita Aleix (Backend / APIs / CLI) | Fita Bru (Frontend / Mapa / UX) | Punt de sincronització |
| :--- | :--- | :--- | :--- |
| **1** | Setup monorepo + esquema `ScanResult` + prototip Playwright capturant peticions i IPs. | Setup Next.js + maquetació base + mapa **MapLibre/Deck.gl** renderitzant un `ScanResult` mock. | Congelar contracte JSON `ScanResult` (Dia 2). |
| **2** | Integrar **RIPEstat** + **GLEIF LEI** + caché Redis/Postgres + `@duckduckgo/autoconsent`. | *Toggle* Pre-Consent vs. Reject-All al mapa + targeta de puntuació `A+..F` i codi de colors. | Primera connexió real Frontend ↔ Backend en local. |
| **3** | Motor de puntuació, recomanacions de substituts UE, guardrails SSRF i gestió de WAF. | Inspector d'arbre d'iniciadors JS + llista de cookies + targetes de *Quick Fix* copiables. | Provar contra 25 webs reals (espanyoles i europees) i polir falsos positius. |
| **4** | Desplegament del worker en VPS aïllat + endpoints d'informe permanent i insígnia SVG. | Pàgines d'informe compartible (`/r/:id`), rànquing de webs pre-escanejades i poliment responsive. | **MVP desplegat en producció** (demo end-to-end funcional). |
| **5** | CLI `npx egressmap` + plantilla de GitHub Action (`--fail-on-us-leak`). | Pàgina de documentació del CLI/GitHub Action + generador d'insígnies i comparativa de plans. | Provar la GitHub Action en un repositori real de test. |
| **6** | Estabilització, logs, rate-limiting i preparació de l'estudi de 30 webs europees. | Acabats visuals, OpenGraph dinàmic per compartir informes a X/LinkedIn/HN. | Llançament públic + recollida de mètriques d'ús reals. |

---

## Atribució i ús responsable

- Dades de xarxa, ASN i geolocalització proporcionades per **RIPE NCC (RIPEstat Data API)**.
- Dades d'identitat legal i jerarquia corporativa proporcionades per **GLEIF (Global Legal Entity Identifier Foundation)** sota llicència CC0.
- EgressMap realitza únicament anàlisi passiva de trànsit HTTP públic en un navegador estàndard i incorpora mesures anti-abús (límit de peticions i bloqueig de xarxes privades).
