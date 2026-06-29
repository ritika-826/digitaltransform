# Candidate Data Transformer Pipeline

An end-to-end, multi-source candidate profile ingestion, merging, and reshaping pipeline. It resolves conflicts, normalizes contact/location details, canonicalizes skills, logs provenance trails, and supports a runtime output-projection schema.

The project delivers both a **minimal CLI command-line runner** and a **premium visual dashboard playground** for exploring ingestion results.

---

## Deliverables Included

1. **Pipeline Source Code**: Standard ES modules in the `src/` directory.
2. **Step 1: Technical Design**: Available as a clean markdown document [technical_design.md](technical_design.md) (ready to print or export as PDF).
3. **Step 2: Working Implementation**: Exposes both UI and CLI surfaces.
4. **Automated Unit Tests**: 44 tests covering parsers, normalizations, and reshaping config features.

---

## Getting Started

### Prerequisites
Make sure you have [Node.js](https://nodejs.org/) installed (v18+ recommended).

### Installation
Clone the repository and install the development dependencies:
```bash
npm install
```

---

## How to Run

### 1. Minimal CLI Surface (`cli.js`)
You can execute the ingestion and reshaping pipeline directly from your command-line interface.

- **Run built-in Box assignment example**:
  ```bash
  node cli.js --example
  ```
- **Ingest custom candidate source files**:
  ```bash
  node cli.js --csv path/to/recruiter.csv --resume path/to/resume.txt --config custom_schema.json
  ```
- **Save output JSON to a file**:
  ```bash
  node cli.js --example --output candidate_profile.json
  ```

Run `node cli.js --help` for the complete list of options.

### 2. Playground Web UI Dashboard
A premium web dashboard to visually inspect each step of the pipeline (Extraction, Normalization, Conflict Resolution side-by-side consensus matrix, and AI consensus narratives).

- **Start the local server**:
  ```bash
  npm start
  ```
  *(Launches a lightweight static server on `http://127.0.0.1:3000`)*
- **Open in Browser**: Navigate to `http://127.0.0.1:3000` and click the **Load Example (Ritika V.)** button in the header.

### 3. Running Automated Tests
Run the unit test runner to verify normalizations, extractions, merge resolutions, and wildcard runtime projections:
```bash
npm test
```

---

## File Structure

```
├── cli.js                  # CLI runner utility
├── index.html              # Playground UI page structure
├── app.js                  # Playground UI event controller
├── style.css               # Styling and theme system definitions
├── package.json            # Scripts and metadata
├── technical_design.md     # Step 1: Design and Heuristics Document
├── output_default.json     # Produced default canonical profile output
├── output_box_config.json  # Produced Box config profile output
├── src/
│   ├── pipeline.js         # Core pipeline execution entry
│   ├── merger.js           # Candidate merging & priority resolution
│   ├── extractors.js       # Parsers for CSV, JSON, URLs, notes, and resumes
│   ├── normalizers.js      # Phone (E.164), Date, Country, and Skill normalizers
│   ├── configApplier.js    # Runtime schema reshaping & type coercion
│   └── mockData.js         # Sample candidate inputs and configs
└── tests/
    └── run.js              # Unit test assertions suite
```
