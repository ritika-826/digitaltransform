import { 
  normalizeEmail, 
  normalizePhone, 
  normalizeDate, 
  normalizeCountry, 
  normalizeSkill 
} from '../src/normalizers.js';
import { 
  extractRecruiterCsv, 
  extractAtsJson, 
  extractResumeText, 
  extractRecruiterNotes 
} from '../src/extractors.js';
import { mergeCandidateProfiles } from '../src/merger.js';
import { applyRuntimeConfig } from '../src/configApplier.js';
import { runPipeline } from '../src/pipeline.js';
import { DEFAULT_INPUTS, MOCK_RUNTIME_CONFIG, BOX_RUNTIME_CONFIG } from '../src/mockData.js';

// ANSI console colors
const colors = {
  reset: "\x1b[0m",
  green: "\x1b[32m",
  red: "\x1b[31m",
  cyan: "\x1b[36m",
  yellow: "\x1b[33m",
  bold: "\x1b[1m"
};

let passedTests = 0;
let failedTests = 0;

function assert(condition, message) {
  if (condition) {
    passedTests++;
    console.log(`  ${colors.green}✓ PASS:${colors.reset} ${message}`);
  } else {
    failedTests++;
    console.error(`  ${colors.red}✗ FAIL:${colors.reset} ${message}`);
  }
}

function assertEqual(actual, expected, message) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) {
    passedTests++;
    console.log(`  ${colors.green}✓ PASS:${colors.reset} ${message}`);
  } else {
    failedTests++;
    console.error(`  ${colors.red}✗ FAIL:${colors.reset} ${message}`);
    console.error(`    Actual  :`, actual);
    console.error(`    Expected:`, expected);
  }
}

console.log(`${colors.cyan}${colors.bold}====================================================`);
console.log(`RUNNING CANDIDATE PIPELINE UNIT TESTS`);
console.log(`====================================================${colors.reset}\n`);

// --------------------------------------------------
// Test Group 1: Normalizers
// --------------------------------------------------
console.log(`${colors.yellow}${colors.bold}Group 1: Normalization Utilities${colors.reset}`);

// Phone Normalizations
assertEqual(
  normalizePhone("9876543210"), 
  { value: "+919876543210", confidence: 0.6 },
  "Phone 10-digits should default to India code (+91) with 0.6 confidence"
);
assertEqual(
  normalizePhone("9876543210", "United States"), 
  { value: "+19876543210", confidence: 0.8 },
  "Phone 10-digits with US country signal should format as +1 with 0.8 confidence"
);
assertEqual(
  normalizePhone("+1 (555) 019-2834"),
  { value: "+15550192834", confidence: 1.0 },
  "Phone with leading + should normalize digits and keep 1.0 confidence"
);

// Date Normalizations
assertEqual(normalizeDate("Jan 2021", true), "2021-01", "Start date 'Jan 2021' should map to '2021-01'");
assertEqual(normalizeDate("2021/05/12"), "2021-05", "Date '2021/05/12' should map to YYYY-MM");
assertEqual(normalizeDate("Present"), null, "Date 'Present' should normalize to null");

// Skill Abbreviations
assertEqual(normalizeSkill("JS"), { name: "javascript", confidence: 0.7 }, "JS skill abbreviation should canonicalize to javascript (0.7 confidence)");
assertEqual(normalizeSkill("ReactJS"), { name: "react", confidence: 1.0 }, "ReactJS skill should canonicalize to react (1.0 confidence)");
assertEqual(normalizeSkill("sqlite"), { name: "sqlite", confidence: 0.8 }, "Non-mapped skill 'sqlite' should default to lowercase with 0.8 confidence");

// Country mapping
assertEqual(normalizeCountry("India"), "IN", "Country 'India' should resolve to ISO code IN");
assertEqual(normalizeCountry("usa"), "US", "Country 'usa' should resolve to ISO code US");


// --------------------------------------------------
// Test Group 2: Source Extraction
// --------------------------------------------------
console.log(`\n${colors.yellow}${colors.bold}Group 2: Extraction Parsers${colors.reset}`);

const csvProfile = extractRecruiterCsv(DEFAULT_INPUTS.recruiter_csv);
assertEqual(csvProfile.full_name, "Ritika S", "CSV: should parse full_name correctly");
assertEqual(csvProfile.emails, ["RITIKA@GMAIL.COM"], "CSV: should parse emails correctly");

const atsProfile = extractAtsJson(DEFAULT_INPUTS.ats_json);
assertEqual(atsProfile.full_name, "Ritika Verma", "ATS: should parse candidateName as full_name");
assertEqual(atsProfile.skills, ["ML", "ReactJS", "Python"], "ATS: should parse skillsList");

const resumeProfile = extractResumeText(DEFAULT_INPUTS.resume_text);
assertEqual(resumeProfile.emails, ["ritika@gmail.com"], "Resume: should extract email by regex");
assert(resumeProfile.skills.includes("javascript"), "Resume: should extract 'javascript' keyword skill");


// --------------------------------------------------
// Test Group 3: Merger & Conflict Resolution
// --------------------------------------------------
console.log(`\n${colors.yellow}${colors.bold}Group 3: Merger & Conflict Resolution${colors.reset}`);

const merged = mergeCandidateProfiles({
  recruiter_csv: csvProfile,
  ats_json: atsProfile,
  resume_text: resumeProfile
});

// Name conflict resolution: Ritika Verma vs Ritika S
assertEqual(merged.full_name, "Ritika Verma", "Merger: Name should pick 'Ritika Verma' (most complete) over 'Ritika S'");

// Trace name conflict in provenance
const nameProv = merged.provenance.find(p => p.field === "full_name");
assert(
  nameProv && nameProv.method.includes("conflict_resolved"),
  "Merger: Provenance should log conflict resolution for full_name"
);

// Email deduplication & lowercase
assertEqual(merged.emails, ["ritika@gmail.com"], "Merger: Emails should be unified and lowercased");

// Skill merging and canonicalization
const jsSkill = merged.skills.find(s => s.name === "javascript");
assert(jsSkill !== undefined, "Merger: Skills should contain canonicalized 'javascript'");
assertEqual(jsSkill.sources.sort(), ["recruiter_csv", "resume_text"].sort(), "Merger: Skill 'javascript' should list CSV and Resume as sources");

// Experience deduplication (TechCorp from Resume vs Tech Corp Inc from ATS)
assertEqual(merged.experience.length, 2, "Merger: Experience list should deduplicate to 2 elements");
assertEqual(merged.experience[0].company, "TechCorp", "Merger: Experience should prefer title 'TechCorp' from higher priority source (Resume)");


// --------------------------------------------------
// Test Group 4: Runtime Config Reshaping
// --------------------------------------------------
console.log(`\n${colors.yellow}${colors.bold}Group 4: Runtime Config reshaper${colors.reset}`);

// Test Successful reshaping
const reshaped = applyRuntimeConfig(merged, JSON.parse(MOCK_RUNTIME_CONFIG));
assert(reshaped.success, "Config: Should successfully reshape with valid config");
assertEqual(reshaped.profile.name, "RITIKA VERMA", "Config: Remapped full_name -> name and normalized to uppercase");
assertEqual(reshaped.profile.primary_email, "ritika@gmail.com", "Config: Remapped emails[0] -> primary_email");
assertEqual(reshaped.profile.country_code, "IN", "Config: Remapped location.country -> country_code");
assert(reshaped.profile.full_name === undefined, "Config: Original full_name should be omitted");

// Test missing required field with error policy
const invalidConfig = {
  fields: [
    { path: "missing_req_field", from: "non_existent_field", required: true }
  ],
  on_missing: "error"
};
const errorResult = applyRuntimeConfig(merged, invalidConfig);
assertEqual(errorResult.success, false, "Config: Should fail validation when required field is missing under 'error' policy");
assert(errorResult.error.includes("Missing required field(s)"), "Config: Error object should explain the issue");

// Test omit policy
const omitConfig = {
  fields: [
    { path: "missing_req_field", from: "non_existent_field", required: true }
  ],
  on_missing: "omit"
};
const omitResult = applyRuntimeConfig(merged, omitConfig);
assert(omitResult.success, "Config: Should pass validation when required field is missing under 'omit' policy");
assertEqual(omitResult.profile.missing_req_field, undefined, "Config: Missing field should be omitted from output profile");

// Test stripping confidence
const stripConfConfig = {
  fields: [
    { path: "name", from: "full_name" },
    { path: "skills" }
  ],
  include_confidence: false
};
const stripResult = applyRuntimeConfig(merged, stripConfConfig);
assertEqual(stripResult.profile.overall_confidence, undefined, "Config: Should strip overall_confidence when include_confidence is false");
assertEqual(stripResult.profile.skills[0].confidence, undefined, "Config: Should strip skill item confidence when include_confidence is false");

  // Test Box Config (wildcards, string[], custom E164 and canonical normalizations)
  const boxReshaped = applyRuntimeConfig(merged, JSON.parse(BOX_RUNTIME_CONFIG));
  assert(boxReshaped.success, "Config: Should successfully reshape with Box config");
  assertEqual(boxReshaped.profile.full_name, "Ritika Verma", "Config: Box config full_name matches");
  assertEqual(boxReshaped.profile.primary_email, "ritika@gmail.com", "Config: Box config primary_email matches");
  assertEqual(boxReshaped.profile.phone, "+919876543210", "Config: Box config phone E164 normalized");
  assert(Array.isArray(boxReshaped.profile.skills), "Config: Box config skills is an array");
  assert(boxReshaped.profile.skills.includes("javascript"), "Config: Box config skills has javascript (canonical)");
  assert(boxReshaped.profile.skills.includes("react"), "Config: Box config skills has react (canonical)");
  assert(boxReshaped.profile.skills.includes("machine learning"), "Config: Box config skills has machine learning (canonical)");

  // Test stripping provenance
  const stripProvConfig = {
    fields: [
      { path: "name", from: "full_name" }
    ],
    include_provenance: false
  };
  const stripProvResult = applyRuntimeConfig(merged, stripProvConfig);
  assertEqual(stripProvResult.profile.provenance, undefined, "Config: Should strip provenance when include_provenance is false");


console.log(`\n${colors.cyan}${colors.bold}====================================================`);
console.log(`TEST SUMMARY`);
console.log(`====================================================`);
console.log(`  Passed: ${colors.green}${passedTests}${colors.reset}`);
console.log(`  Failed: ${colors.red}${failedTests}${colors.reset}`);
console.log(`====================================================${colors.reset}\n`);

if (failedTests > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
