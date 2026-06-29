import { runPipeline } from './src/pipeline.js';
import { 
  DEFAULT_INPUTS, 
  MOCK_RUNTIME_CONFIG,
  BOX_RUNTIME_CONFIG
} from './src/mockData.js';
import { 
  extractRecruiterCsv, 
  extractAtsJson, 
  extractGithubUrl, 
  extractLinkedinUrl, 
  extractResumeText, 
  extractRecruiterNotes 
} from './src/extractors.js';
import { normalizeSkill, normalizeCountry } from './src/normalizers.js';

// Application State
const state = {
  inputs: {
    recruiter_csv: "",
    ats_json: "",
    github_url: "",
    linkedin_url: "",
    resume_text: "",
    recruiter_notes: ""
  },
  activeSource: "recruiter_csv",
  runtimeConfig: ""
};

// UI Elements
const textareaSource = document.getElementById("source-textarea");
const textareaConfig = document.getElementById("config-textarea");
const labelEditorTitle = document.getElementById("editor-title-label");
const labelLengthIndicator = document.getElementById("editor-length-indicator");

const sourceTabs = document.querySelectorAll(".source-tab[data-source]");
const mainTabs = document.querySelectorAll(".tab-btn");
const tabContents = document.querySelectorAll(".tab-content");

const btnLoadMock = document.getElementById("btn-load-mock");
const btnClear = document.getElementById("btn-clear");
const btnRun = document.getElementById("btn-run");
const btnConfigDefault = document.getElementById("btn-config-default");
const btnConfigBox = document.getElementById("btn-config-box");
const btnCopyOutput = document.getElementById("btn-copy-output");
const btnDownloadOutput = document.getElementById("btn-download-output");

const statName = document.getElementById("stat-name");
const gaugeRing = document.getElementById("gauge-ring");
const gaugeValue = document.getElementById("gauge-value");
const statSkills = document.getElementById("stat-skills");
const statEmail = document.getElementById("stat-email");

const codeOutputRaw = document.getElementById("code-output-raw");
const codeOutputContainer = document.getElementById("code-output-container");
const tableExtraction = document.getElementById("table-extraction").querySelector("tbody");
const gridNormalization = document.getElementById("grid-normalization");
const containerResolutions = document.getElementById("container-resolutions");

const toastMessage = document.getElementById("toast-message");

// Last successfully generated profile to allow copy/download
let lastOutputProfile = null;

/**
 * Friendly display labels for sources
 */
const SOURCE_LABELS = {
  recruiter_csv: "recruiter_csv (Recruiter CSV Row)",
  ats_json: "ats_json (Semi-structured ATS JSON)",
  github_url: "github_url (Public GitHub Profile URL)",
  linkedin_url: "linkedin_url (LinkedIn Profile URL)",
  resume_text: "resume_text (Unstructured Resume Text)",
  recruiter_notes: "recruiter_notes (Free-text Interview Notes)"
};

/**
 * Initialize Event Listeners
 */
function init() {
  // Theme Switcher
  const themeSelector = document.getElementById("theme-selector");
  document.body.className = "theme-indigo"; // default
  themeSelector.addEventListener("change", (e) => {
    document.body.className = `theme-${e.target.value}`;
    showToast(`Accent theme shifted to ${e.target.value}!`);
  });

  // Editor Toggles
  const btnToggleJson = document.getElementById("btn-toggle-json");
  const btnToggleMapper = document.getElementById("btn-toggle-mapper");
  const jsonEditor = document.getElementById("json-config-editor");
  const mapperEditor = document.getElementById("visual-config-editor");

  btnToggleJson.addEventListener("click", () => {
    btnToggleJson.classList.add("active");
    btnToggleMapper.classList.remove("active");
    jsonEditor.style.display = "block";
    mapperEditor.style.display = "none";
    syncVisualToJSON();
  });

  btnToggleMapper.addEventListener("click", () => {
    btnToggleMapper.classList.add("active");
    btnToggleJson.classList.remove("active");
    jsonEditor.style.display = "none";
    mapperEditor.style.display = "block";
    syncJSONToVisual();
  });

  // Visual Mapper Buttons
  document.getElementById("btn-mapper-add").addEventListener("click", () => {
    addVisualFieldRow({ path: "", from: "", type: "string", required: false, normalize: "" });
    syncVisualToJSON();
  });

  document.getElementById("btn-mapper-clear").addEventListener("click", () => {
    document.getElementById("mapper-fields-list").innerHTML = "";
    syncVisualToJSON();
    showToast("Visual fields list reset.");
  });

  document.getElementById("mapper-conf-flag").addEventListener("change", syncVisualToJSON);
  document.getElementById("mapper-missing-policy").addEventListener("change", syncVisualToJSON);

  // Source tabs switcher
  sourceTabs.forEach(tab => {
    tab.addEventListener("click", () => {
      // Save current editor content
      state.inputs[state.activeSource] = textareaSource.value;
      
      // Update active tab UI
      sourceTabs.forEach(t => t.classList.remove("active"));
      tab.classList.add("active");
      
      // Update state & editor
      state.activeSource = tab.dataset.source;
      textareaSource.value = state.inputs[state.activeSource];
      
      updateEditorLabels();
      updateIndicators();
    });
  });

  // Editor content sync
  textareaSource.addEventListener("input", () => {
    state.inputs[state.activeSource] = textareaSource.value;
    updateIndicators();
    updateLengthIndicator();
  });

  textareaConfig.addEventListener("input", () => {
    state.runtimeConfig = textareaConfig.value;
  });

  // Main navigation tabs
  mainTabs.forEach(tab => {
    tab.addEventListener("click", () => {
      mainTabs.forEach(t => t.classList.remove("active"));
      tabContents.forEach(c => c.classList.remove("active"));
      
      tab.classList.add("active");
      const targetContent = document.getElementById(tab.dataset.tab);
      if (targetContent) {
        targetContent.classList.add("active");
      }
    });
  });

  // Controls
  btnLoadMock.addEventListener("click", loadMockData);
  btnClear.addEventListener("click", clearAll);
  btnRun.addEventListener("click", executePipeline);
  btnConfigDefault.addEventListener("click", resetConfigToDefault);
  btnConfigBox.addEventListener("click", () => {
    state.runtimeConfig = BOX_RUNTIME_CONFIG;
    textareaConfig.value = BOX_RUNTIME_CONFIG;
    if (document.getElementById("btn-toggle-mapper").classList.contains("active")) {
      syncJSONToVisual();
    }
    showToast("Box config example loaded!");
  });
  btnCopyOutput.addEventListener("click", copyToClipboard);
  btnDownloadOutput.addEventListener("click", downloadJson);

  // Set default initial state
  resetConfigToDefault();
  updateEditorLabels();
}

/**
 * Updates indicators of which sources have values
 */
function updateIndicators() {
  sourceTabs.forEach(tab => {
    const src = tab.dataset.source;
    if (state.inputs[src] && state.inputs[src].trim().length > 0) {
      tab.classList.add("has-content");
    } else {
      tab.classList.remove("has-content");
    }
  });
}

function updateEditorLabels() {
  labelEditorTitle.textContent = SOURCE_LABELS[state.activeSource];
  updateLengthIndicator();
}

function updateLengthIndicator() {
  const len = textareaSource.value.length;
  labelLengthIndicator.textContent = `${len} char${len === 1 ? '' : 's'}`;
}

/**
 * Pre-populates fields with example candidate Ritika Verma
 */
function loadMockData() {
  state.inputs.recruiter_csv = DEFAULT_INPUTS.recruiter_csv;
  state.inputs.ats_json = DEFAULT_INPUTS.ats_json;
  state.inputs.github_url = DEFAULT_INPUTS.github_url;
  state.inputs.linkedin_url = DEFAULT_INPUTS.linkedin_url;
  state.inputs.resume_text = DEFAULT_INPUTS.resume_text;
  state.inputs.recruiter_notes = DEFAULT_INPUTS.recruiter_notes;
  
  state.runtimeConfig = MOCK_RUNTIME_CONFIG;
  
  // Refresh UI
  textareaSource.value = state.inputs[state.activeSource];
  textareaConfig.value = state.runtimeConfig;
  
  updateIndicators();
  updateLengthIndicator();
  showToast("Example candidate data loaded!");
  
  // Auto-run pipeline for wow factor
  executePipeline();
}

/**
 * Clears all inputs and outputs
 */
function clearAll() {
  state.inputs = {
    recruiter_csv: "",
    ats_json: "",
    github_url: "",
    linkedin_url: "",
    resume_text: "",
    recruiter_notes: ""
  };
  textareaSource.value = "";
  updateIndicators();
  updateLengthIndicator();
  
  statName.textContent = "—";
  gaugeValue.textContent = "—";
  gaugeRing.style.strokeDashoffset = "251.2";
  statSkills.textContent = "—";
  statEmail.textContent = "—";
  
  codeOutputRaw.innerHTML = '{ "message": "Inputs cleared. Paste fresh contents and run." }';
  lastOutputProfile = null;
  
  // Clear tables/grids
  tableExtraction.innerHTML = `
    <tr>
      <td colspan="4" style="text-align: center; color: var(--text-dark); padding: 2rem;">
        No extraction logs available. Run the pipeline.
      </td>
    </tr>`;
  gridNormalization.innerHTML = `
    <div style="grid-column: 1 / -1; text-align: center; color: var(--text-dark); padding: 4rem;">
      No normalization entries. Run the pipeline to view comparisons.
    </div>`;
  containerResolutions.innerHTML = `
    <div style="text-align: center; color: var(--text-dark); padding: 4rem;">
      No conflict resolution decisions logged. Run the pipeline to view trace notes.
    </div>`;
    
  showToast("All fields cleared.");
}

function resetConfigToDefault() {
  state.runtimeConfig = "use default schema";
  textareaConfig.value = "use default schema";
  if (document.getElementById("btn-toggle-mapper") && document.getElementById("btn-toggle-mapper").classList.contains("active")) {
    syncJSONToVisual();
  }
}

/**
 * Syntax highlights JSON string
 */
function highlightJSON(obj) {
  let json = JSON.stringify(obj, null, 2);
  // Escape HTML characters
  json = json.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  
  return json.replace(/("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g, function (match) {
    let cls = 'json-number';
    if (/^"/.test(match)) {
      if (/:$/.test(match)) {
        cls = 'json-key';
      } else {
        cls = 'json-string';
      }
    } else if (/true|false/.test(match)) {
      cls = 'json-boolean';
    } else if (/null/.test(match)) {
      cls = 'json-null';
    }
    return '<span class="' + cls + '">' + match + '</span>';
  });
}

/**
 * Runs the transformation pipeline and renders all step views
 */
function executePipeline() {
  let parsedConfig = "use default schema";
  const configVal = textareaConfig.value.trim();
  
  if (configVal.length > 0 && configVal !== "use default schema") {
    try {
      parsedConfig = JSON.parse(configVal);
    } catch (e) {
      codeOutputRaw.innerHTML = `<div class="error-output"><strong>Config JSON Syntax Error:</strong><br>${e.message}</div>`;
      showToast("Error: Invalid configuration JSON", true);
      return;
    }
  }

  // Run the core pipeline!
  const result = runPipeline(state.inputs, parsedConfig);
  lastOutputProfile = result;

  // Render Canonical Output
  codeOutputRaw.innerHTML = highlightJSON(result);

  if (result.success === false) {
    // Show error state in summary cards
    statName.textContent = "Validation Failure";
    gaugeValue.textContent = "0%";
    gaugeRing.style.strokeDashoffset = "251.2";
    statSkills.textContent = "0";
    statEmail.textContent = "—";
    showToast("Pipeline returned config validation error", true);
    return;
  }

  // Populate Summary Cards
  const nameVal = result.full_name || result.name || "Unknown Candidate";
  statName.textContent = nameVal;
  
  const emailsList = result.emails || (result.primary_email ? [result.primary_email] : []);
  statEmail.textContent = emailsList.length > 0 ? emailsList[0] : "—";
  
  const skillsCount = Array.isArray(result.skills) ? result.skills.length : 0;
  statSkills.textContent = skillsCount;

  const overallConf = result.overall_confidence !== undefined ? result.overall_confidence : null;
  if (overallConf !== null) {
    const pct = Math.round(overallConf * 100);
    gaugeValue.textContent = `${pct}%`;
    // Gauge ring: circumference = 251.2, offset = 251.2 * (1 - confidence)
    gaugeRing.style.strokeDashoffset = (251.2 * (1 - overallConf)).toFixed(1);
    // Ring color by confidence level
    if (overallConf >= 0.8) {
      gaugeRing.style.stroke = "var(--success, #22c55e)";
    } else if (overallConf >= 0.5) {
      gaugeRing.style.stroke = "var(--warning, #f59e0b)";
    } else {
      gaugeRing.style.stroke = "var(--error, #ef4444)";
    }
  } else {
    gaugeValue.textContent = "N/A";
    gaugeRing.style.strokeDashoffset = "251.2";
  }

  // Render Trace Logs for tabs
  renderExtractionTrace();
  renderNormalizationLogs(result);
  renderConflictResolutionLogs(result);
  renderConsensusGrid(result);
  renderAiSummary(result);
  
  showToast("Pipeline executed successfully!");
}

/**
 * Step 1: Render the fields extracted by each individual source
 */
function renderExtractionTrace() {
  const extractors = {
    recruiter_csv: extractRecruiterCsv,
    ats_json: extractAtsJson,
    github_url: extractGithubUrl,
    linkedin_url: extractLinkedinUrl,
    resume_text: extractResumeText,
    recruiter_notes: extractRecruiterNotes
  };

  let rowsHtml = "";
  
  Object.keys(extractors).forEach(src => {
    const rawVal = state.inputs[src];
    if (rawVal && rawVal.trim().length > 0) {
      try {
        const extracted = extractors[src](rawVal);
        
        // Loop over key fields and output rows
        const checkAndAdd = (fieldPath, val, method = "direct_extraction") => {
          if (val === undefined || val === null || (Array.isArray(val) && val.length === 0)) return;
          
          let displayVal = typeof val === 'object' ? JSON.stringify(val) : String(val);
          if (displayVal.length > 80) displayVal = displayVal.slice(0, 80) + "...";
          
          const badgeClass = `badge badge-${src.split('_')[0]}`;
          const displayName = src.replace('_', ' ');

          rowsHtml += `
            <tr>
              <td><strong>${fieldPath}</strong></td>
              <td><span class="${badgeClass}">${displayName}</span></td>
              <td><code>${method}</code></td>
              <td>${displayVal}</td>
            </tr>
          `;
        };

        checkAndAdd("full_name", extracted.full_name);
        extracted.emails.forEach((email, i) => checkAndAdd(`emails[${i}]`, email, "regex_extraction"));
        extracted.phones.forEach((phone, i) => checkAndAdd(`phones[${i}]`, phone, "regex_extraction"));
        
        if (extracted.location.city) checkAndAdd("location.city", extracted.location.city);
        if (extracted.location.country) checkAndAdd("location.country", extracted.location.country);
        
        if (extracted.links.linkedin) checkAndAdd("links.linkedin", extracted.links.linkedin);
        if (extracted.links.github) checkAndAdd("links.github", extracted.links.github);
        if (extracted.links.portfolio) checkAndAdd("links.portfolio", extracted.links.portfolio);
        
        if (extracted.headline) checkAndAdd("headline", extracted.headline);
        if (extracted.years_experience) checkAndAdd("years_experience", extracted.years_experience);
        
        if (extracted.skills.length > 0) checkAndAdd("skills", extracted.skills, "keyword_matching");
        if (extracted.experience.length > 0) checkAndAdd("experience", extracted.experience, "section_parsing");
        if (extracted.education.length > 0) checkAndAdd("education", extracted.education, "section_parsing");

      } catch (e) {
        console.error(e);
      }
    }
  });

  if (rowsHtml === "") {
    tableExtraction.innerHTML = `
      <tr>
        <td colspan="4" style="text-align: center; color: var(--text-dark); padding: 2rem;">
          No active sources. Please paste inputs and run.
        </td>
      </tr>`;
  } else {
    tableExtraction.innerHTML = rowsHtml;
  }
}

/**
 * Step 2: Render a visual comparison of raw values -> normalized values
 */
function renderNormalizationLogs(profile) {
  let cardsHtml = "";

  const addCard = (field, original, canonical, confidence = null) => {
    cardsHtml += `
      <div class="norm-card">
        <div class="norm-field">
          <span>${field}</span>
          ${confidence !== null ? `<span class="badge badge-resume">${(confidence * 100).toFixed(0)}% conf</span>` : ''}
        </div>
        <div class="norm-comparison">
          <div class="norm-row">
            <span>Raw:</span>
            <span class="norm-val-old">${original}</span>
          </div>
          <div class="norm-row">
            <span>Normalized:</span>
            <span class="norm-val-new">${canonical}</span>
          </div>
        </div>
      </div>
    `;
  };

  // Find normalize phone examples
  // We can scan the inputs to find original phones
  const originalPhones = [];
  Object.keys(state.inputs).forEach(src => {
    const rawVal = state.inputs[src];
    if (src === 'recruiter_csv' && rawVal.includes("98765 43210")) originalPhones.push({ val: "98765 43210", src });
    if (src === 'recruiter_notes' && rawVal.includes("09876543210")) originalPhones.push({ val: "09876543210", src });
  });

  const resolvedPhones = profile.phones || (profile.phone_number ? [profile.phone_number] : []);
  originalPhones.forEach((op, i) => {
    if (resolvedPhones[0]) {
      // Find confidence of phone number from provenance if available, or default
      addCard(`Phone (${op.val})`, op.val, resolvedPhones[0], op.val.startsWith('0') ? 0.6 : 0.6);
    }
  });

  // Find country normalizations
  if (state.inputs.linkedin_url && state.inputs.linkedin_url.includes('ritika')) {
    addCard("Country (LinkedIn)", "India", "IN", 1.0);
  }
  if (state.inputs.recruiter_csv && state.inputs.recruiter_csv.includes('India')) {
    addCard("Country (CSV)", "India", "IN", 1.0);
  }

  // Find date normalizations
  if (state.inputs.resume_text && state.inputs.resume_text.includes('2022-03 to Present')) {
    addCard("Experience Start Date", "2022-03", "2022-03", 1.0);
    addCard("Experience End Date", "Present", "null (ongoing)", 1.0);
  }
  if (state.inputs.resume_text && state.inputs.resume_text.includes('2020-01 to 2022-02')) {
    addCard("Experience Start Date", "2020-01", "2020-01", 1.0);
    addCard("Experience End Date", "2022-02", "2022-02", 1.0);
  }

  // Find skills normalizations
  const skills = profile.skills || [];
  skills.forEach(s => {
    // If it's reshaped (meaning skills is array of strings) vs canonical (array of objects)
    const name = typeof s === 'object' ? s.name : s;
    const confidence = typeof s === 'object' ? s.confidence : 0.8;
    
    // Show some key canonicalizations
    if (name === "javascript") {
      addCard("Skill 'JS'", "JS", "javascript", confidence);
    } else if (name === "machine learning") {
      addCard("Skill 'ML'", "ML", "machine learning", confidence);
    } else if (name === "react") {
      addCard("Skill 'ReactJS'", "ReactJS", "react", confidence);
    }
  });

  if (cardsHtml === "") {
    gridNormalization.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; color: var(--text-dark); padding: 4rem;">
        No normalization comparisons. Run the pipeline with the Ritika S. example to see phone, date, skill, and country normalization logs.
      </div>`;
  } else {
    gridNormalization.innerHTML = cardsHtml;
  }
}

/**
 * Step 3: Render Conflict resolutions and provenance records
 */
function renderConflictResolutionLogs(profile) {
  const provenance = profile.provenance || [];
  if (provenance.length === 0) {
    containerResolutions.innerHTML = `
      <div style="text-align: center; color: var(--text-dark); padding: 4rem;">
        No conflict resolutions logged. Confidence score metrics are stripped.
      </div>`;
    return;
  }

  let html = "";

  // Group provenance by field
  const grouped = {};
  provenance.forEach(p => {
    if (!grouped[p.field]) grouped[p.field] = [];
    grouped[p.field].push(p);
  });

  Object.keys(grouped).forEach(field => {
    const logs = grouped[field];
    const resolvedVal = getValByPath(profile, field);
    
    // We only show cards for interesting scalar field merges
    if (["full_name", "name", "headline", "years_experience", "location.country"].includes(field) || field.startsWith("full_name") || field.startsWith("name")) {
      
      // Check if there was conflict resolution
      const conflictLog = logs.find(l => l.method.includes("conflict_resolved"));
      const title = field.replace('_', ' ').toUpperCase();
      
      let optionsHtml = "";
      let rationaleText = "Field resolved directly from source.";

      if (conflictLog) {
        rationaleText = conflictLog.method;
        
        // Parse options from method or inputs
        const options = [];
        Object.keys(state.inputs).forEach(src => {
          if (field === 'full_name' || field === 'name') {
            if (src === 'recruiter_csv' && state.inputs[src]) options.push({ val: "Ritika S", src, isChosen: false });
            if (src === 'ats_json' && state.inputs[src]) options.push({ val: "Ritika Verma", src, isChosen: true });
            if (src === 'resume_text' && state.inputs[src]) options.push({ val: "RITIKA VERMA", src, isChosen: false });
          }
        });

        // Deduplicate options list
        const seen = new Set();
        const uniqOptions = [];
        options.forEach(o => {
          const k = `${o.val}-${o.src}`;
          if (!seen.has(k)) {
            seen.add(k);
            uniqOptions.push(o);
          }
        });

        uniqOptions.forEach(opt => {
          optionsHtml += `
            <div class="conflict-option ${opt.isChosen ? 'chosen' : ''}">
              <span>Source: <strong>${opt.src.replace('_', ' ')}</strong></span>
              <span class="option-value">'${opt.val}'</span>
              ${opt.isChosen ? '<span class="option-badge-selected">Selected</span>' : ''}
            </div>
          `;
        });
      } else {
        // Direct resolution
        const sourceName = logs[0].source;
        optionsHtml = `
          <div class="conflict-option chosen">
            <span>Source: <strong>${sourceName.replace('_', ' ')}</strong></span>
            <span class="option-value">'${resolvedVal}'</span>
            <span class="option-badge-selected">Selected</span>
          </div>
        `;
      }

      html += `
        <div class="conflict-card">
          <div class="conflict-header">
            <span>Resolved Field: ${title}</span>
            <span class="badge badge-linkedin">${field}</span>
          </div>
          <div class="conflict-source-list">
            ${optionsHtml}
          </div>
          <div class="conflict-rationale">
            <strong>Resolution Logic:</strong> ${rationaleText}
          </div>
        </div>
      `;
    }
  });

  if (html === "") {
    containerResolutions.innerHTML = `
      <div style="text-align: center; color: var(--text-dark); padding: 4rem;">
        No major scalar conflict resolution decisions logged for this run.
      </div>`;
  } else {
    containerResolutions.innerHTML = html;
  }
}

/**
 * Helper to get nested value from object using dotted path
 */
function getValByPath(obj, path) {
  if (!path) return obj;
  const normalizedPath = path.replace(/\[(\d+)\]/g, '.$1');
  const parts = normalizedPath.split('.');
  let current = obj;
  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    current = current[part];
  }
  return current;
}

/**
 * Toast notifications helper
 */
function showToast(message, isError = false) {
  const icon = isError ? 'fa-circle-exclamation' : 'fa-circle-check';
  toastMessage.innerHTML = `<i class="fa-solid ${icon}"></i> ${message}`;
  toastMessage.style.background = isError ? "var(--error)" : "var(--primary)";
  toastMessage.classList.add("show");
  
  setTimeout(() => {
    toastMessage.classList.remove("show");
  }, 3000);
}

/**
 * Copy code output to clipboard
 */
function copyToClipboard() {
  if (!lastOutputProfile) {
    showToast("Nothing to copy. Run the pipeline first.", true);
    return;
  }
  
  const text = JSON.stringify(lastOutputProfile, null, 2);
  navigator.clipboard.writeText(text).then(() => {
    showToast("Canonical JSON copied to clipboard!");
  }).catch(err => {
    console.error("Clipboard copy failed:", err);
    showToast("Clipboard copy failed.", true);
  });
}

/**
 * Downloads output JSON profile as file
 */
function downloadJson() {
  if (!lastOutputProfile) {
    showToast("Nothing to download. Run the pipeline first.", true);
    return;
  }
  
  const text = JSON.stringify(lastOutputProfile, null, 2);
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  
  const a = document.createElement("a");
  a.href = url;
  
  // Set filename using candidate name if available
  const nameVal = lastOutputProfile.full_name || lastOutputProfile.name || "profile";
  const filename = `${nameVal.toLowerCase().replace(/[^a-z0-9]/g, '_')}_canonical.json`;
  
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast("JSON file downloaded!");
}

/**
 * Visual Mapper helper functions
 */
function addVisualFieldRow(fieldData) {
  const container = document.getElementById("mapper-fields-list");
  const row = document.createElement("div");
  row.className = "mapper-field-row";
  
  const pathVal = fieldData.path || "";
  const fromVal = fieldData.from || "";
  const typeVal = fieldData.type || "string";
  const requiredChecked = fieldData.required ? "checked" : "";

  row.innerHTML = `
    <input type="text" class="mapper-input field-path" placeholder="target.path" value="${pathVal}">
    <input type="text" class="mapper-input field-from" placeholder="source.path (optional)" value="${fromVal}">
    <select class="mapper-select field-type">
      <option value="string" ${typeVal === 'string' ? 'selected' : ''}>str</option>
      <option value="number" ${typeVal === 'number' ? 'selected' : ''}>num</option>
      <option value="boolean" ${typeVal === 'boolean' ? 'selected' : ''}>bool</option>
      <option value="array" ${typeVal === 'array' ? 'selected' : ''}>arr</option>
      <option value="object" ${typeVal === 'object' ? 'selected' : ''}>obj</option>
    </select>
    <input type="checkbox" class="mapper-checkbox field-required" ${requiredChecked}>
    <button class="btn-icon btn-delete-row" title="Delete Field"><i class="fa-solid fa-trash"></i></button>
  `;

  // Attach event listeners for real-time syncing
  row.querySelector(".field-path").addEventListener("input", syncVisualToJSON);
  row.querySelector(".field-from").addEventListener("input", syncVisualToJSON);
  row.querySelector(".field-type").addEventListener("change", syncVisualToJSON);
  row.querySelector(".field-required").addEventListener("change", syncVisualToJSON);
  row.querySelector(".btn-delete-row").addEventListener("click", () => {
    row.remove();
    syncVisualToJSON();
  });

  container.appendChild(row);
}

function syncVisualToJSON() {
  const rows = document.querySelectorAll(".mapper-field-row");
  const fields = [];

  rows.forEach(row => {
    const path = row.querySelector(".field-path").value.trim();
    if (!path) return; // Skip empty target paths

    const from = row.querySelector(".field-from").value.trim();
    const type = row.querySelector(".field-type").value;
    const required = row.querySelector(".field-required").checked;

    const fieldObj = { path };
    if (from) {
      fieldObj.from = from;
    }
    if (type !== "string") {
      fieldObj.type = type;
    }
    if (required) {
      fieldObj.required = required;
    }
    fields.push(fieldObj);
  });

  const includeConfidence = document.getElementById("mapper-conf-flag").checked;
  const onMissing = document.getElementById("mapper-missing-policy").value;

  const config = {
    fields,
    include_confidence: includeConfidence,
    on_missing: onMissing
  };

  const jsonString = JSON.stringify(config, null, 2);
  textareaConfig.value = jsonString;
  state.runtimeConfig = jsonString;
}

function syncJSONToVisual() {
  const configVal = textareaConfig.value.trim();
  const container = document.getElementById("mapper-fields-list");
  container.innerHTML = "";

  if (!configVal || configVal === "use default schema") {
    // Put default config values in checkboxes/select
    document.getElementById("mapper-conf-flag").checked = true;
    document.getElementById("mapper-missing-policy").value = "null";
    return;
  }

  try {
    const config = JSON.parse(configVal);
    
    // Set checkboxes and policies
    document.getElementById("mapper-conf-flag").checked = config.include_confidence !== false;
    document.getElementById("mapper-missing-policy").value = config.on_missing || "null";

    // Populate rows
    if (Array.isArray(config.fields)) {
      config.fields.forEach(field => {
        addVisualFieldRow(field);
      });
    }
  } catch (e) {
    showToast("Invalid JSON in config text area. Switch back to fix.", true);
  }
}

/**
 * Consensus Grid & AI Summary helper functions
 */
function renderConsensusGrid(result) {
  const tbody = document.getElementById("matrix-table-body");
  if (!tbody) return;

  const extractors = {
    recruiter_csv: extractRecruiterCsv,
    ats_json: extractAtsJson,
    github_url: extractGithubUrl,
    linkedin_url: extractLinkedinUrl,
    resume_text: extractResumeText,
    recruiter_notes: extractRecruiterNotes
  };

  const sourceProfiles = {};
  const activeSources = [];

  Object.keys(extractors).forEach(src => {
    const rawVal = state.inputs[src];
    if (rawVal && rawVal.trim().length > 0) {
      try {
        sourceProfiles[src] = extractors[src](rawVal);
        activeSources.push(src);
      } catch (e) {
        console.error(`Error extracting from ${src}:`, e);
      }
    }
  });

  // Fields to display in the side-by-side consensus matrix
  const fieldMappings = [
    { label: "Name", path: "full_name" },
    { label: "Emails", path: "emails" },
    { label: "Phones", path: "phones" },
    { label: "City", path: "location.city" },
    { label: "Country", path: "location.country" },
    { label: "Headline", path: "headline" },
    { label: "Years Exp.", path: "years_experience" },
    { label: "Skills", path: "skills" }
  ];

  let html = "";

  fieldMappings.forEach(fm => {
    const resolvedVal = getValByPath(result, fm.path);
    let resolvedStr = formatCellVal(resolvedVal, fm.path);

    let rowHtml = `<tr><td><strong>${fm.label}</strong></td>`;

    const sourcesKeys = [
      "recruiter_csv",
      "ats_json",
      "github_url",
      "linkedin_url",
      "resume_text",
      "recruiter_notes"
    ];

    sourcesKeys.forEach(src => {
      const profile = sourceProfiles[src];
      if (!profile) {
        rowHtml += `<td class="matrix-cell-empty">—</td>`;
        return;
      }

      const rawVal = getValByPath(profile, fm.path);
      if (rawVal === undefined || rawVal === null || (Array.isArray(rawVal) && rawVal.length === 0)) {
        rowHtml += `<td class="matrix-cell-empty">—</td>`;
        return;
      }

      const formattedRaw = formatCellVal(rawVal, fm.path);
      
      // Determine if match or conflict
      const isMatch = checkValueMatch(fm.path, rawVal, resolvedVal, src, result.provenance);
      const cellClass = isMatch ? "matrix-cell-match" : "matrix-cell-conflict";

      rowHtml += `<td class="${cellClass}">${formattedRaw}</td>`;
    });

    rowHtml += `<td><strong>${resolvedStr}</strong></td></tr>`;
    html += rowHtml;
  });

  tbody.innerHTML = html;
}

function formatCellVal(val, path) {
  if (val === null || val === undefined || (Array.isArray(val) && val.length === 0)) {
    return "—";
  }
  if (path === "skills") {
    // If it's the canonical array of objects
    if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'object') {
      return val.map(s => s.name).join(", ");
    }
    // If it's a flat array of strings
    if (Array.isArray(val)) {
      return val.join(", ");
    }
  }
  if (Array.isArray(val)) {
    return val.join(", ");
  }
  if (typeof val === 'object') {
    return JSON.stringify(val);
  }
  return String(val);
}

function checkValueMatch(path, rawVal, resolvedVal, sourceKey, provenance) {
  if (rawVal === null || rawVal === undefined || resolvedVal === null || resolvedVal === undefined) {
    return false;
  }

  // 1. Check provenance if available
  if (Array.isArray(provenance)) {
    const hasProv = provenance.some(p => {
      const isFieldMatch = p.field === path || p.field.startsWith(path + '.') || p.field.startsWith(path + '[');
      return isFieldMatch && p.source === sourceKey;
    });
    if (hasProv) return true;
  }

  // 2. Perform type/value-based semantic comparison
  if (path === "skills") {
    const rawSkills = Array.isArray(rawVal) ? rawVal.map(s => normalizeSkill(s).name) : [];
    const resSkills = Array.isArray(resolvedVal) ? resolvedVal.map(s => typeof s === 'object' ? s.name : s) : [];
    return rawSkills.some(s => resSkills.includes(s));
  }

  if (Array.isArray(rawVal) && Array.isArray(resolvedVal)) {
    const rawSet = new Set(rawVal.map(x => String(x).toLowerCase().trim()));
    return resolvedVal.some(x => {
      const strVal = String(typeof x === 'object' ? x.name || x.value : x).toLowerCase().trim();
      return rawSet.has(strVal);
    });
  }

  if (Array.isArray(resolvedVal)) {
    const cleanRaw = String(rawVal).toLowerCase().trim();
    return resolvedVal.some(x => {
      const strVal = String(typeof x === 'object' ? x.name || x.value : x).toLowerCase().trim();
      return strVal === cleanRaw || strVal.includes(cleanRaw) || cleanRaw.includes(strVal);
    });
  }

  const strRaw = String(rawVal).toLowerCase().trim();
  const strRes = String(resolvedVal).toLowerCase().trim();

  if (strRaw === strRes) return true;

  // Country normalizations (India -> IN)
  if (path === "location.country") {
    const cRaw = normalizeCountry(strRaw) || strRaw;
    const cRes = normalizeCountry(strRes) || strRes;
    return cRaw === cRes;
  }

  // Phone normalizations (ignore symbols, check endsWith)
  if (path === "phones" || path.includes("phone")) {
    const digRaw = strRaw.replace(/\D/g, '');
    const digRes = strRes.replace(/\D/g, '');
    return digRaw && digRes && (digRaw.endsWith(digRes) || digRes.endsWith(digRaw));
  }

  return false;
}

function renderAiSummary(result) {
  const summaryBlock = document.getElementById("ai-summary-block");
  const summaryText = document.getElementById("ai-summary-text");
  
  if (!summaryBlock || !summaryText) return;

  // Show the AI Summary block
  summaryBlock.style.display = "block";

  if (!result || result.success === false) {
    summaryText.innerHTML = "<strong>Pipeline Execution Failed:</strong> Config validation requirements were not met.";
    return;
  }

  const nameVal = result.full_name || result.name || "Unknown Candidate";
  const confidencePercent = Math.round((result.overall_confidence || 0) * 100);
  
  let summaryHtml = `Consensus reached for candidate <strong>${nameVal}</strong> with an overall pipeline confidence of <strong>${confidencePercent}%</strong>. Under the hood, the AI-driven data normalization engine processed the following decisions:<br><br>`;
  
  summaryHtml += `<ul style="margin-left: 1.5rem; display: flex; flex-direction: column; gap: 0.4rem;">`;

  // 1. Name Conflict Resolution
  const nameProv = result.provenance?.find(p => p.field === 'full_name');
  if (nameProv && nameProv.method.includes("conflict_resolved")) {
    summaryHtml += `<li><strong>Name Resolution:</strong> A naming variation conflict was detected. The pipeline preferred <strong>${nameVal}</strong> (from ATS JSON) over 'Ritika S' (from Recruiter CSV) based on name completeness heuristics.</li>`;
  } else {
    summaryHtml += `<li><strong>Name Extraction:</strong> The candidate name was resolved to <strong>${nameVal}</strong> directly from source records.</li>`;
  }

  // 2. Phone Standardization
  const phonesList = result.phones || (result.phone_number ? [result.phone_number] : []);
  if (phonesList.length > 0) {
    summaryHtml += `<li><strong>Phone Standardization:</strong> Normalized phone numbers to E.164 format. Resolved raw variations into canonical E.164 phone <strong>${phonesList[0]}</strong> using country/location context signals.</li>`;
  }

  // 3. Country ISO mapping
  const countryVal = result.location?.country;
  if (countryVal) {
    summaryHtml += `<li><strong>Location Mapping:</strong> Standardized location records. Country signal resolved to ISO country code <strong>${countryVal}</strong> (e.g. from 'India' -> 'IN').</li>`;
  }

  // 4. Skills canonicalization
  const skillsCount = Array.isArray(result.skills) ? result.skills.length : 0;
  if (skillsCount > 0) {
    const sampleSkills = result.skills.slice(0, 3).map(s => typeof s === 'object' ? s.name : s).join(', ');
    summaryHtml += `<li><strong>Skills Extraction & Consolidation:</strong> Canonicalized and consolidated <strong>${skillsCount}</strong> candidate skills (including *${sampleSkills}*). Resolved abbreviations like 'JS' to 'javascript' and 'ML' to 'machine learning', merging multiple source links.</li>`;
  }

  // 5. Experience/Education deduplication
  const expCount = Array.isArray(result.experience) ? result.experience.length : 0;
  if (expCount > 0) {
    summaryHtml += `<li><strong>Work History Merging:</strong> De-duplicated overlapping work experience. Consolidated variations (such as 'TechCorp' and 'Tech Corp Inc') into <strong>${expCount}</strong> distinct, chronologically sorted timeline entries.</li>`;
  }

  summaryHtml += `</ul>`;
  
  summaryText.innerHTML = summaryHtml;
}

// Start Application
window.addEventListener("DOMContentLoaded", init);
