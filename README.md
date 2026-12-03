# EgressMap

**Plataforma distribuïda d'anàlisi de fluxos de dades web, sobirania digital europea i resiliència d'infraestructura.**

*Project 2: Web Services — Distributed Computing (Universitat de Lleida, 26/27).*

---

## Què fa EgressMap

EgressMap combina navegació *headless* real (**Playwright** + `@duckduckgo/autoconsent`) amb dues APIs públiques oficials (**RIPEstat** i **GLEIF Global LEI**) per auditar on viatgen realment les dades d'una web **abans d'acceptar cookies** i **després de clicar «Rebutjar tot»**, diferenciant:
- **Ubicació física del servidor (Anycast Edge)** obtinguda via RIPEstat.
- **Jurisdicció legal de la matriu corporativa última (*Ultimate Parent*)** obtinguda via GLEIF LEI (exposició a l'**US CLOUD Act** vs. sobirania UE).

---

## APIs públiques integrades (Mòdul A)

| Font (`source`) | API Pública | Endpoint principal | Funció |
| :--- | :--- | :--- | :--- |
| `ripestat` | **RIPEstat Data API** *(RIPE NCC)* | `https://stat.ripe.net/data/network-info/data.json` | Resolució IP → ASN, prefix BGP, titular de xarxa (`as-overview`) i geolocalització física (`maxmind-geo-lite`). |
| `gleif` | **GLEIF Global LEI API** | `https://api.gleif.org/api/v1/lei-records` | Identitat jurídica (LEI), país legal i matriu última (`ultimate-parent`) sota llicència CC0. |

---

## Arquitectura (Mòduls A–F)

- **API REST pública (`services/api`):** Python 3.12 + **FastAPI**, JWT (`access` + `refresh`), RBAC (`admin`/`user`), 5+ endpoints analítics creuats (OpenAPI), logs JSON estructurats amb `request_id`, telemetria d'ús i servei asíncron de jobs quàntics (**Mòdul F — Qiskit 2.x QAOA Max-Cut**).
- **Servei intern d'ingesta (`services/ingestion` — Mòdul E):** Servidor **gRPC** a la xarxa interna de Docker (`proto/ingestion.proto`: `StartRun`, `GetRun`, `WatchRun` streaming), ETLs programats idempotents (APScheduler), Playwright + `@duckduckgo/autoconsent`, *exponential backoff* i *circuit breaker* (**N1**).
- **Base de dades distribuïda i caché:** Clúster **CockroachDB de 3 nodes (Raft)** + **Redis**.
- **Interfície Web (`apps/web` — Mòdul C):** **Next.js + MapLibre GL / Deck.gl** (Mapa Mundial d'Arcs interactiu + gràfics superposats per a usuaris C1 + Panell Admin C2 amb progrés en viu de `WatchRun`).
- **Desplegament (Mòdul D):** Arrencada completa amb una sola comanda via `docker compose up --build`.

Consulta [CONTEXT.md](./CONTEXT.md) per al detall complet de requisits, fites (3–23 desembre 2026), contractes d'API i repartiment de tasques entre **Aleix** i **Bru**.
