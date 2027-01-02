**Summary**

The key-factor news URL field (`KeyFactorNews.url`) accepts arbitrary URL
schemes — `javascript:`, `data:`, `vbscript:`, protocol-relative `//` — with no
validation, and persists them verbatim. The current React render path happens
to block `javascript:` (React 19 sanitizes `href`), so there is no live XSS on
the audited paths, but the unvalidated persistence remains for any surface
that doesn't go through React.

**Details**

Asymmetry worth noting: `KeyFactorNews.url` is a bare `CharField(max_length=1000)`
with no URL validator (and `NewsResponse.url` has none either), while the
sibling base-rate field `KeyFactorBaseRate.source` is gated by
`URLValidator()` + must-appear-in-comment (`comments/services/key_factors/suggestions.py:139-143`).
Django's default `URLValidator` schemes are `["http", "https", "ftp", "ftps"]`
(verified at runtime against Django 5.2.20, `core/validators.py:154`), so the
base-rate path rejects all four of the payloads below. The news path accepts
all of them.

Persistence matrix (news path, real API/service path):

| payload | accepted | persisted verbatim |
|---|---|---|
| `javascript:alert(document.domain)` | yes | yes |
| `data:text/html,<script>alert(1)</script>` | yes | yes |
| `vbscript:msgbox(1)` | yes | yes |
| `//evil.example/x` | yes | yes |
| `https://example.com/legit-control` | yes | yes (control) |

Render-path audit (all item_view variants):

- `key_factor_news_item.tsx:59-64`, `key_factor_base_rate.tsx:107-114`,
  `key_factor_base_rate_trend.tsx:71-78`, `mobile_key_factor_overlay.tsx:311`
  — all render through React `<a href>` props.
- Empirically verified against React 19.3.1 (the version this repo pins):
  `renderToStaticMarkup` turns `javascript:alert(1)` into
  `href="javascript:throw new Error('React has blocked a javascript: URL...')"`
  — including case and tab-inserted variants. `data:` and `vbscript:` pass
  through escaped but are not script-executable in a navigation context.
- Zero `dangerouslySetInnerHTML` anywhere in the key_factors component tree;
  the embed surface reuses the same components.

Dupe check: I compared against prior Metaculus XSS advisory OBB-4199537. That
report has no technical details on the key-factor URL fields or the
scheme-validation gap, so I believe this is distinct — flagging it here so the
triager can confirm.

**Proof of concept**

Create a key factor via the API with each news URL above; all four persist
verbatim (HTTP 200, DB shows the raw value) and are re-served raw by the API.
Evidence: `r5_url_scheme.json` (4x status 200, persisted true).

**Impact**

URL-scheme persistence without validation. Confirmed sink, mitigated on every
proven React path. Residual risk: non-React surfaces (native WebView, email
templates, raw innerHTML, third-party API consumers) could render the
`javascript:`/`data:` values live — those were not exercised here. Severity:
Low.

**Honest caveats**

- No stored-XSS claim: no live non-React sink was observed executing the
  payload.
- The base-rate field is included for contrast only; it does not exhibit the
  gap (URLValidator closes it).
- The persistence repro used a stubbed model response at the service layer
  (tier-a); the schema-level acceptance means the finding doesn't depend on
  steering the model.