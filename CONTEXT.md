# CONTEXT.md — EgressMap

> Document mestre de context tècnic, de producte i d'arquitectura per al repositori **EgressMap** (equip: **Aleix** i **Bru**).  
> Última actualització: **Desembre 2026**.

---

## 1. Què estem construint i per què

**EgressMap** és una eina *developer-first* de **visibilitat de fluxos de dades web, sobirania digital europea i control CI/CD pre-consentiment**.

Quan un usuari o un pipeline de CI passa una URL a EgressMap:
1. Un worker **Playwright** aïllat obre la pàgina amb un perfil completament net (**Fase 1: `pre_consent`**, 0 clics).
2. Intercepta totes les peticions HTTP/HTTPS, les IPs reals de destí, les cookies escrites i l'**iniciador JavaScript** (quin script ha disparat cada connexió).
3. Utilitza **`@duckduckgo/autoconsent`** (Apache 2.0) per detectar el bàner de cookies, prémer **«Rebutjar tot»** i executar la **Fase 2: `post_reject`** per comprovar si el rebuig realment bloqueja els tercers.
4. Creua cada connexió amb dues APIs públiques (**RIPEstat** + **GLEIF LEI**) per separar dues coses que els escàners normals confonen:
   - **On aterra físicament el paquet (Anycast Edge IP)** — ex. Frankfurt (`DE`).
   - **Quina jurisdicció legal controla la matriu corporativa última (*Ultimate Parent*)** — ex. Google LLC / Amazon Inc. (`US` → **US CLOUD Act**).
5. Mostra un **Mapa Mundial interactiu d'arcs (MapLibre GL + Deck.gl)** + una puntuació de sobirania (`A+` a `F`) + l'arbre d'iniciadors JS + substituts europeus copiables.

### Posicionament davant l'estat de l'art (Desembre 2026)
- **Webbkoll / Blacklight:** Eines manuals d'un sol ús, sense mapa d'arcs, sense prova *Pre-Consent vs. Reject-All* i sense integració CI/CD.
- **PageGuard (`pageguard-action`):** Anàlisi estàtica de codi font; és cega als scripts injectats dinàmicament via Google Tag Manager, CMS plugins o cadenes de scripts tercers.
- **Bannerproof ($11–$49/mes) / CookieMetrix / ConsentChecks:** Auditen bàners de cookies, però no modelen la **sobirania jurídica (Anycast físic vs. Matriu CLOUD Act)** ni ofereixen una experiència visual geoespacial orientada a equips d'enginyeria.
- **OneTrust / Trackingplan (699 €+/mes) / ObservePoint:** Plataformes enterprise pesades i cares.

**La nostra proposta diferencial:**  
`Escàner públic viral (0 fricció + mapa d'arcs Físic vs. Jurídic)` → `GitHub Action CI/CD (npx egressmap --fail-on-us-leak)` → `Plans self-serve per a equips dev i agències europees (19–99 €/mes)`.

---

## 2. Les 2 APIs Públiques Core (Funció exacta al repositori)

Per al disseny inicial i l'MVP, el sistema es basa estrictament en **dues APIs públiques gratuïtes, sense clau obligatòria, verificades en directe i aptes per a ús comercial**:

### API 1 — RIPEstat Data API (RIPE NCC)
- **URL principal:** `https://stat.ripe.net/data/network-info/data.json`
- **Sub-endpoints del mateix servei `stat.ripe.net/data/*`:**
  1. `GET /network-info/data.json?resource={IP}`  
     → **Funció:** Donada una IP capturada per Playwright (ex. `142.250.185.78`), retorna el seu **ASN** (`asns: ["15169"]`) i el **prefix BGP** anunciat.
  2. `GET /maxmind-geo-lite/data.json?resource={IP}`  
     → **Funció:** Retorna el **país físic (`DE`, `NL`, `US`, `ES`...)**, la ciutat i les coordenades **`latitude` / `longitude`** necessàries per dibuixar el punt d'aterratge físic de l'arc al mapa mundial (`Deck.gl ArcLayer`).
  3. `GET /as-overview/data.json?resource=AS{num}`  
     → **Funció:** Retorna el nom oficial del titular de l'ASN (`holder`, ex. `GOOGLE`, `CLOUDFLARENET`, `AMAZON-02`, `HETZNER-AS`, `OVH`).
- **Llicència i regles d'ús:** Gratuïta i apta per a ús comercial mostrant l'atribució a **RIPE NCC (RIPEstat)**. Concurrència màxima recomanada: **< 6 peticions simultànies** per IP. Si se superen regularment les 1.000 peticions/dia, registrar l'aplicació gratuïtament a RIPE.
- **Estratègia de caché obligatòria:** Guardar `IP → {asn, prefix, geo}` a Redis/Postgres amb **TTL de 24 hores**, i `ASN → {holder}` amb **TTL de 7 dies**.

### API 2 — GLEIF Global LEI API
- **URL principal:** `https://api.gleif.org/api/v1/lei-records`
- **Sub-endpoints del mateix servei `api.gleif.org/api/v1/*`:**
  1. `GET /lei-records?filter[fulltext]={OrgName}&page[size]=5` *(capçalera `Accept: application/vnd.api+json`)*  
     → **Funció:** A partir del titular de l'ASN (obtingut de RIPEstat) o del domini corporatiu, identifica l'entitat jurídica oficial (**codi LEI**) i el país de constitució de la filial (`entity.legalAddress.country`, ex. `IE` per Google Ireland Ltd.).
  2. `GET /lei-records/{LEI}/ultimate-parent`  
     → **Funció:** Puja per l'arbre societari fins a trobar la **matriu última (*Ultimate Parent*)** i la seva jurisdicció real (ex. `US` → Alphabet Inc. / Amazon.com Inc. / Meta Platforms Inc.). Aquesta és la peça clau que destapa l'**exposició a l'US CLOUD Act** encara que el servidor físic estigui a Europa.
- **Llicència i regles d'ús:** **CC0 (Domini Públic)** — 100% lliure per a ús comercial sense restriccions. Límit orientatiu: **~60 peticions/minut**.
- **Estratègia de caché i optimització obligatòria:**  
  1. Mantenir un diccionari local pre-resolt (`packages/core/data/known-asns.json`) dels **50 ASNs més freqüents a internet** (Google, AWS, Cloudflare, Fastly, Meta, Microsoft, Akamai, Hetzner, OVH, Scaleway, Ionos, etc.) verificats contra GLEIF — això elimina ~85% de les consultes en viu i baixa la latència d'un escaneig a <3 segons.
  2. Per a qualsevol ASN nou fora del diccionari, consultar GLEIF en viu i guardar el resultat a Postgres amb **TTL de 30 dies**.

### Restriccions estrictes de llicència (QUÈ NO S'HA D'USAR MAI)
- **PROHIBIT** importar datasets amb clàusula Non-Commercial (`-NC`): no usar el dataset JSON de *DuckDuckGo Tracker Radar* ni *Ghostery TrackerDB*.
- **PERMESES** (100% comercials): Playwright (Apache 2.0), `@duckduckgo/autoconsent` (**codi** Apache 2.0), MapLibre GL (BSD-3), Deck.gl (MIT), RIPEstat (atribució RIPE NCC), GLEIF LEI (CC0).

---

## 3. Lògica de Classificació i Puntuació (El Cor Tècnic)

Cada domini/petició externa interceptada es classifica en una de **3 categories de sobirania**:

| Categoria | Condició tècnica | Color al mapa | Impacte al Score |
| :--- | :--- | :--- | :--- |
| **`EU_SOVEREIGN`** | Servidor físic dins l'EEE/UE **i** Matriu Última (GLEIF) dins l'EEE/UE (ex. Hetzner `DE`, OVH `FR`, Scaleway `FR`). | Verd (`#346538`) | Neutre / Positiu |
| **`EU_EDGE_US_PARENT`** | Servidor físic dins l'EEE/UE (Anycast) **però** Matriu Última subjecta a l'US CLOUD Act o fora de l'EEE (ex. Google Analytics a Frankfurt, Cloudflare Edge a Madrid). | Groc/Ambre (`#956400`) | Penalització mitjana (alta si dispara `pre_consent` o posa cookies) |
| **`NON_EU_DIRECT`** | Servidor físic directament fora de l'EEE/UE (ex. EUA, Xina, Singapur). | Vermell (`#9F2F2D`) | Penalització alta (crítica si dispara `pre_consent` o sobreviu a `post_reject`) |

### Regles del `Sovereignty Score` (0 a 100 → Nota `A+` a `F`)
- Base inicial: **100 punts**.
- Cada domini `NON_EU_DIRECT` en fase `pre_consent`: **-12 punts**.
- Cada domini `EU_EDGE_US_PARENT` de tercers (no CDN pròpia) en fase `pre_consent`: **-6 punts**.
- Cada cookie no essencial escrita en fase `pre_consent`: **-8 punts**.
- Si un domini de tercers **segueix disparant-se després de clicar «Rebutjar tot» (`post_reject`)**: **-15 punts addicionals** (infracció greu).
- Escala final: `95–100: A+` | `85–94: A` | `70–84: B` | `55–69: C` | `35–54: D` | `0–34: F`.

---

## 4. Contracte de Dades Compartit (`ScanResult` v0.1)

Aquest és el contracte que **Aleix** (Backend) produeix i **Bru** (Frontend) consumeix. S'ha d'implementar amb **Zod** a `packages/core/src/schema.ts` el Dia 1:

```typescript
export type SovereigntyClass =
  | "EU_SOVEREIGN"
  | "EU_EDGE_US_PARENT"
  | "NON_EU_DIRECT"
  | "UNKNOWN";

export type ScanPhase = "pre_consent" | "post_reject";

export interface NetworkEndpoint {
  domain: string;
  ip: string;
  isFirstParty: boolean;
  phasesDetected: ScanPhase[];       // En quines fases ha disparat peticions
  requestCount: number;
  cookiesSet: string[];              // Noms de cookies escrites per aquest domini
  initiators: string[];              // URLs/fitxers JS que han disparat la petició
  network: {
    asn: number | null;
    asnHolder: string | null;        // De RIPEstat as-overview
    physicalCountry: string | null;  // ISO-2 de RIPEstat maxmind-geo-lite
    physicalCity: string | null;
    lat: number | null;
    lon: number | null;
  };
  legal: {
    lei: string | null;              // De GLEIF lei-records
    entityName: string | null;
    parentName: string | null;       // De GLEIF ultimate-parent
    parentCountry: string | null;    // ISO-2 real de la matriu
    cloudActExposed: boolean;        // true si parentCountry === "US"
  };
  classification: SovereigntyClass;
  suggestedFix?: {
    title: string;                   // ex. "Migrar PostHog a regió UE"
    snippet: string;                 // ex. "api_host: 'https://eu.i.posthog.com'"
    euAlternative?: string;          // ex. "Plausible / Umami (self-hosted EU)"
  };
}

export interface ScanResult {
  id: string;
  targetUrl: string;
  scannedAt: string;                 // ISO-8601
  probeOrigin: {
    country: string;                 // ex. "DE" o "ES"
    lat: number;
    lon: number;
  };
  status: "completed" | "waf_blocked" | "timeout" | "error";
  cmpDetected: string | null;        // ex. "OneTrust", "Cookiebot", null
  rejectAllClicked: boolean;
  summary: {
    score: number;                   // 0..100
    grade: "A+" | "A" | "B" | "C" | "D" | "F";
    totalThirdPartyDomains: number;
    preConsentLeaksCount: number;
    postRejectLeaksCount: number;
    cloudActExposedCount: number;
    preConsentCookiesCount: number;
  };
  endpoints: NetworkEndpoint[];
}
```

---

## 5. Seguretat i Guardrails Tècnics Obligatoris

Executar un navegador *headless* contra URLs introduïdes per usuaris públics comporta riscos coneguts que s'han de mitigar des de l'MVP:

1. **Anti-SSRF (obligatori abans d'obrir res):**
   - Només acceptar esquemes `http://` i `https://`.
   - Resoldre DNS abans de navegar i **bloquejar estrictament** rangs privats/reservats: `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16` (metadata cloud), `::1`, `fc00::/7`.
   - Aplicar també un hook d'intercepció de Playwright sobre redireccions HTTP 301/302 (prevenció de *DNS rebinding*).
2. **Aïllament i límits de recursos:**
   - Un context nou (`browser.newContext()`) per cada escaneig, tancat dins `finally`.
   - Timeout dur de **15 segons** per fase (`pre_consent` i `post_reject`), màxim 150 peticions úniques enriquides per domini.
   - Cua BullMQ amb concurrència controlada (ex. màx. 2–3 Chromium simultanis en un VPS d'Hetzner de 4 GB RAM, ~15 €/mes).
3. **Gestió honesta de WAFs (Cloudflare / Akamai / DataDome):**
   - Si la resposta inicial retorna `403`/`503` o detecta un repte anti-bot, **no intentar saltar-lo mai**; marcar `status: "waf_blocked"` i mostrar a la UI la recomanació d'executar `npx egressmap <url>` des del propi entorn local/CI del desenvolupador.

---

## 6. Directrius de Disseny Visual (`apps/web`)

- **Estètica:** Minimalisme editorial i tècnic (fons clar `#F7F6F3` o mode fosc sobri pel mapa), tipografia geomètrica + monoespaiada per a IPs/ASNs/LEIs, sense soroll visual ni targetes recarregades.
- **Pantalla estrella (informe d'escaneig):**
  - **Capçalera compacta:** URL escanejada, nota gran (`A+..F`), 4 xifres clau (*Fugues Pre-Consent*, *Exposats CLOUD Act*, *Cookies Pre-Consent*, *CMP Detectat*) i botó de copiar informe / insígnia SVG.
  - **Mapa Mundial (MapLibre GL + Deck.gl `ArcLayer`):** Ocupa el protagonisme visual amb un selector directe **`Pre-Consentiment`** ↔ **`Post «Rebutjar tot»`** perquè es vegi a l'instant quins arcs desapareixen i quins persisteixen malgrat rebutjar.
  - **Panell inferior / lateral en 2 pestanyes:** *(1) Arbre d'iniciadors JS i detall jurídic (IP/ASN RIPEstat + Matriu GLEIF)* i *(2) Guia de correcció ràpida (Quick Fixes copiables)*.

---

## 7. Organització de l'equip (Aleix & Bru) i Flux de Treball Git

### Divisió de responsabilitats
- **Aleix — Backend, Worker Runtime, APIs i CLI (`apps/scanner`, `packages/core`, `packages/cli`):**
  Playwright + `@duckduckgo/autoconsent`, clients RIPEstat + GLEIF + diccionari `known-asns.json`, caché Redis/Postgres, guardrails SSRF, motor de puntuació, API REST i paquet `npx egressmap` + GitHub Action.
- **Bru — Frontend, Mapa 3D/2D d'Arcs i Producte (`apps/web`):**
  Next.js, escàner en viu, mapa interactiu **MapLibre GL + Deck.gl**, *toggle* Pre-Consent vs. Reject-All, arbre d'iniciadors JS, targetes de *Quick Fix*, informes compartibles (`/r/:id`), insígnies SVG i aparador de 20–30 webs pre-escanejades.

*(Nota: els rols són intercanviables si decidiu repartir-vos-ho al revés; el que és inviolable és respectar el contracte `packages/core`.)*

### Convencions de Git
- **Branca principal:** `main` (sempre estable i desplegable).
- **Branques de treball:** `feat/scanner-playwright`, `feat/api-ripestat-gleif`, `feat/ui-deckgl-map`, `fix/ssrf-guard`.
- **Commits convencionals:** `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`.
- **Integració setmanal:** Cada setmana es tanca una fita integrable (Setmana 1: contracte + mock + captura base; Setmana 2: RIPEstat + GLEIF reals connectats al mapa; Setmana 3: puntuació + iniciadors + SSRF; Setmana 4: desplegament producció; Setmanes 5–6: CLI/GitHub Action + llançament públic).

---

## 8. Estat actual del repositori i següent pas immediat

- **Fet:** Repositori inicialitzat (`main`), `README.md`, `.gitignore` i `CONTEXT.md`. Les dues APIs públiques (**RIPEstat** i **GLEIF LEI**) verificades en directe.
- **Pròxim pas (Setmana 1, Dia 1):**
  1. Inicialitzar el monorepo (`pnpm workspaces`) amb `packages/core`, `apps/scanner` i `apps/web`.
  2. Crear `packages/core/src/schema.ts` + un fitxer `packages/core/mocks/sample-scan.json` realista perquè el Frontend pugui renderitzar el mapa Deck.gl immediatament.
  3. Escriure el primer script funcional del worker Playwright + crides reals a RIPEstat i GLEIF sobre una URL de prova.
