**Summary**

The "Key Factor Data" CSV export doesn't escape formula-leading characters, so a
key factor's news URL can land in a spreadsheet cell as a live formula.
A payload like `=cmd|'/c calc'!A1` reaches Excel / LibreOffice / Google Sheets
unquoted and executable (CWE-1236).

**Details**

Root cause is in `utils/csv_utils.py` (~line 1097): the key-factor rows are
written with Python's `csv.writer` in its default `QUOTE_MINIMAL` mode, and
nothing in the pipeline escapes `=`, `+`, `-`, or `@` prefixes. `QUOTE_MINIMAL`
only quotes cells that contain commas or quotes, so a plain
`=cmd|'/c calc'!A1` passes through untouched.

I reproduced this with the export path directly (in-process, against the lab
instance):

| payload | CSV output | escaped? |
|---|---|---|
| `=HYPERLINK("http://evil.example","click")` | `"=HYPERLINK(""http://evil.example"",""click"")"` | yes (quoted, neutralised) |
| `=cmd\|'/c calc'!A1` | `=cmd\|'/c calc'!A1` | no |
| `@SUM(1+1)` | `@SUM(1+1)` | no |
| `+1+1` | `+1+1` | no |
| `-1+1` | `-1+1` | no |

So the comma-containing HYPERLINK form gets quoted and defused, but the
no-comma forms go straight into the cell as formulas.

Reachability: `GET /api/posts/<id>/download-data/?include_key_factors=true`
(`posts/views.py:644`) is `permission_classes([AllowAny])` — any logged-in
user can create a key factor with a `=`-prefixed news URL, then pull the CSV
from the download modal ("Key Factor Data" checkbox).

**Proof of concept**

1. As any account, create a news-type key factor with url `=cmd|'/c calc'!A1`.
2. Value round-trips raw through the comments API (no validation).
3. `GET /api/posts/<id>/download-data/?include_key_factors=true`, unzip, open
   `key_factor_data.csv` — the cell is unquoted and formula-leading.

**Impact**

Whoever downloads and opens the CSV executes the attacker's formula in their
spreadsheet client. Scope is limited to the CSV consumer — no in-browser
execution, no effect on other users of the web app. Severity: Moderate,
formula-only (no RCE claim).

**Honest caveats**

- Confirmed: the payload lands unquoted in the exported cell (observed via the
  CSV writer, evidence `r5_lane3_stub.json`).
- Partial: I did not observe formula *execution* in a live spreadsheet client
  (no GUI spreadsheet in the lab). The exploitable condition — a
  formula-leading, unquoted cell — is proven; the execution step is
  client-dependent (Excel uses DDE for `cmd|`, Sheets evaluates formulas).
- Excel, LibreOffice, and Google Sheets differ in formula syntax but share
  this precondition.
- Real-news-path uses an LLM; my repro went through the service layer with a
  stubbed model response. The CSV writer and export endpoint are production
  code.

Dupe check: searched public advisories — nothing covering CSV formula
injection in this export.