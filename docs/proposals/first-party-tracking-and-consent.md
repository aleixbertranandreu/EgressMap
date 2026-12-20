# Proposal: first-party tracking, undetected banners and thin scans

**Status:** A and B applied on 2026-12-20 (branch `feat/consent-own-tracking`); C still open.
**Prepared:** 2026-12-19, after reviewing temu.com.
**Owner of the follow-up:** whoever finishes the verified-core migration.

## Why

temu.com came out as **B (71)** with a consent pillar of **100**, and with every connection in
Spain or Ireland. The locations are probably right (Temu serves Europe from `eu.*` hosts on
Azure Dublin and CDN edges in Madrid), but the grade is not, for three reasons:

| Problem | What happens today | Example (temu.com) |
| :--- | :--- | :--- |
| First-party tracking is invisible to the score | `classify_service_role` returns `first_party` for any host under the site's domain before checking cookies or names, and the consent pillar only counts third parties | `adtk-eu.temu.com`, `eu.pftk.temu.com`, `eu.thtk.temu.com`: 3 tracking hosts, 0 counted |
| "No banner" is scored as a clean result | `consent_pillar_score` only subtracts for `no_banner` when third parties were contacted, so a site that tracks from its own domain keeps 100 | consent pillar 100 |
| A thin scan looks like a complete one | The probe stores whatever loaded; a site that serves less to an automated browser is graded on that | rescan: 8 observations in 5 s, no banner detected |

## Already done (display only, no score change)

On branch `feat/orbit-polish`, without touching the files under migration:

- `app/domain/first_party.py`: `is_first_party_tracking(host, domain)`. A host matches when it is
  under the site's domain and one of its subdomain labels, split on `-`/`_`, is one of our own
  words (`adtk`, `track`, `pixel`, `collect`, `metrics`, `smetrics`, `sgtm`…). No tracker dataset
  is used, so the no-`-NC` rule holds.
- `EgressArc.first_party_tracking` and `DossierSummary.first_party_tracking` expose it.
- The UI separates the **receiver** (the site itself, for its own hosts) from the **host** (the
  GLEIF company running the server), and says in amber when own tracking hosts were contacted
  before consent, adding "The score does not count them yet."
- The no-banner sentence now reads "The automated browser did not detect a consent banner…".

## A. Count first-party tracking in the consent pillar (applied)

As applied, the verified function did not change: `analysis.py` adds the own tracking hosts to
the pre-consent tracker count it passes to `consent_pillar_bp`, and adds own tracking hosts still
contacted after Reject all to both persisting counts. Two new AnTT theorems in
`core/proofs/Lib.antt` (`theorem_consent_own_trackers_never_help`,
`theorem_consent_persisting_own_trackers_never_help`) prove that neither can raise the pillar.
The contract, the CLI protocol and the 13,697-case differential parity are unchanged.

Original plan:

`services/api/app/domain/scoring.py` (and its verified-core twin):

```python
# today
score -= 0.12 * pre_cookie_third_parties
# proposed
score -= 0.12 * pre_cookie_third_parties
score -= 0.12 * pre_consent_own_trackers        # is_first_party_tracking hosts, pre-consent
```

- `analysis.py` passes `pre_consent_own_trackers` next to `pre_cookie_third_parties`.
- After Reject all (`reject_outcome == "clicked"`), an own tracker that is still contacted counts
  like a persisting tracker (`-0.28`).
- `classify_service_role` keeps returning `first_party` (location and ownership logic depend on
  it); the tracking flag stays a separate attribute.
- Expected effect on temu.com: consent pillar 100 → 64; with the pillar weighted 25% the total drops by about 9 points (67 → 58 on the latest scan).
- Rattle: add the new argument to `consent_pillar_score` and a property such as "the pillar is
  monotone non-increasing in `pre_consent_own_trackers`".

## B. An undetected banner is not a pass (applied through A)

Because own trackers now enter the pre-consent count, the existing `no_banner` penalty applies to
them with no further change.

Original plan:

When `reject_outcome == "no_banner"`:

1. If anything that tracks was contacted before consent (third-party or own tracking), subtract
   `0.15` as today: this only widens the existing condition to include own trackers.
2. Keep the rest of the pillar as is. We considered treating the pillar as "not measured" and
   renormalising the weights, but that moves every no-banner site at once; worth discussing,
   not proposed here.

Tests: `tests/test_domain_scoring.py`, a no-banner site with only own tracking hosts must score
below the same site without them.

## C. Flag thin scans (ingestion + API)

The probe should say how much it saw, so a short or blocked visit is reported, not graded as
complete.

- `services/ingestion` probe: after `networkidle`, wait 2.5 s, scroll to the bottom in three
  steps, wait again; record `requests_seen` and `probe_seconds`.
- Store both on `scans` (new nullable columns, **ask first**: schema change).
- API `build_status`: `kind = "partial"` with reason "The automated visit saw very little of
  this site" when `requests_seen < 15` or no script was loaded.
- UI already renders `partial` status; nothing else to change there.

## Order

1. A and B together in the verified core, with new Rattle properties and the two tests above.
2. Rescore (no rescans needed: the flag is computed from stored hosts).
3. C when the probe migration is done, then rescan the watchlist.
