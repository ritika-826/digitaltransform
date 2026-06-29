# Technical Design: Multi-Source Candidate Data Transformer

This document frames the problem, architectural plan, and design decisions for the Multi-Source Candidate Data Transformer.

---

## 1. Pipeline Breakdown

The transformer uses a modular, sequential pipeline to process candidate data from multiple messy inputs into a single canonical and reshaped profile:

```
Detect & Input ➔ Extract fields ➔ Normalize values ➔ Merge & Resolve Conflicts ➔ Project & Coerce (Runtime Config) ➔ Validate ➔ Output
```

1. **Detect & Input**: Receive raw source inputs (CSV, JSON, URLs, Resume Text, Interview Notes).
2. **Extract**: Parse structured fields from formats (CSV columns, JSON properties) and extract unstructured fields via regex and heuristics (Resume layout patterns, Note tag words).
3. **Normalize**: Apply standardization rules to make raw values comparable:
   - *Phone numbers* normalized to **E.164** format.
   - *Country names* mapped to **ISO-3166 alpha-2** codes.
   - *Dates* canonicalized to **YYYY-MM**.
   - *Skills* resolved to standard lowercase names using synonym mapping.
4. **Merge & Resolve Conflicts**: Deduplicate fields. For scalar properties, resolve conflicts using source priority hierarchy. Generate field-level provenance and calculate field-level confidence ratings.
5. **Project & Coerce (Twist Layer)**: Apply the runtime schema configuration to project a subset of fields, rename paths, enforce required statuses, and run secondary type coercions or custom normalizations.
6. **Validate & Output**: Validate output properties. Filter provenance/confidence lists and return final clean JSON.

---

## 2. Canonical Output Schema & Normalized Formats

The canonical profile has a fixed structure containing:
- `candidate_id` (SHA-256 hash of email or name)
- `full_name` (Standard title case string)
- `emails` / `phones` (De-duplicated array of strings; phones normalized to E.164)
- `location` (Object with `city`, `region`, and `country` mapped to 2-letter ISO)
- `links` (Object with `linkedin`, `github`, `portfolio` URLs and `other` list)
- `headline` (Job title/tagline string)
- `years_experience` (Normalized floating number)
- `skills` (Array of objects with `name`, `confidence`, and `sources` list)
- `experience` / `education` (Chronologically sorted history arrays; start/end dates normalized to `YYYY-MM` or `null` for present/ongoing)
- `provenance` (Array of objects recording `{ field, source, method }`)
- `overall_confidence` (Average of field-level confidence ratings from 0.0 to 1.0)

---

## 3. Merge & Conflict-Resolution Policy

When merging values for scalar fields (e.g. `full_name`, `years_experience`, `location`), we resolve conflicts using a **Source Priority Model**:

| Source Type | Priority | Base Weight | Rationale |
| :--- | :---: | :---: | :--- |
| **Resume Text** | 6 | 1.0 | Candidate-written, highly detailed, primary source. |
| **LinkedIn Profile** | 5 | 0.9 | Public professional record, verified work history. |
| **ATS JSON** | 4 | 0.8 | Semi-structured database record from HR systems. |
| **Recruiter CSV** | 3 | 0.7 | Structured recruiter entry (prone to typing typos). |
| **GitHub Profile** | 2 | 0.6 | Tech-focused profile, useful for coding/skills signals. |
| **Recruiter Notes** | 1 | 0.4 | Informal, unstructured interview impressions. |

### Conflict Resolution Strategy:
- **Names**: Sort variations by completeness (word count and length), then by source priority. Capitalization normalizations are applied (ALL-CAPS title cased).
- **History (Experience/Education)**: Group by company name similarity. Merge attributes, preferring details from higher priority sources.
- **Skills**: Union and canonicalize. Consolidate sources and compute final confidence as:
  $$\text{Confidence} = \text{Source Weight} \times \text{Synonym Match Clarity}$$
- **Provenance Logging**: Every conflict resolution step appends a record detailing which source was preferred and why.

---

## 4. Runtime Output Config Reshaping

Reshaping is decoupled from the extraction engine. The config applier processes:
- **Projection**: Selects a subset of fields. Re-maps nested structures (e.g. `emails[0]` ➔ `primary_email`) and handles empty-bracket wildcard array projections (`skills[].name` ➔ flat array of skill names).
- **Type Coercion**: Coerces target paths to types (`string`, `number`, `boolean`, `array`, `object`, or array type lists like `string[]`).
- **Normalizations**: Executes additional transformations (`lowercase`, `uppercase`, `trim`, `E164`, `canonical`).
- **Missing Values**: Handles missing required fields according to policy:
  - `null`: Outputs the path as `null`.
  - `omit`: Excludes the path from the JSON.
  - `error`: Returns a validation error object.
- **Toggles**: Excludes confidence metrics (`overall_confidence`) or provenance trails (`provenance`) if requested.

---

## 5. Edge Cases & Scope Trade-offs

### Handled Edge Cases:
1. **Ambiguous Dates**: Handled text dates like "Jan 2021" or "Present". "Present" is normalized to `null` to indicate ongoing positions, preventing parsing failures.
2. **Ambiguous Skill Abbreviations**: Synonym maps canonicalize `JS` to `javascript` and `ML` to `machine learning`, but flag abbreviations with a lower match clarity (0.7 weight) due to ambiguity.
3. **No/Garbage Input**: The extraction functions are robustly wrapped. Unknown or malformed inputs default to empty arrays or `null` rather than throwing errors.

### Deliberate Omissions Under Time Pressure:
1. **Active Web Scrapers**: Instead of hitting live GitHub/LinkedIn rate limits and auth walls, the URL inputs are simulated with deterministic mock APIs.
2. **LLM/NLP Extraction**: Used regex parsing and synonym maps for resume files instead of heavy AI API calls, ensuring high scale throughput and determinism.
