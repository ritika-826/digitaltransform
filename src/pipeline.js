import { 
  extractRecruiterCsv, 
  extractAtsJson, 
  extractGithubUrl, 
  extractLinkedinUrl, 
  extractResumeText, 
  extractRecruiterNotes 
} from './extractors.js';
import { mergeCandidateProfiles } from './merger.js';
import { applyRuntimeConfig } from './configApplier.js';

/**
 * Executes the entire Candidate Data Transformer Pipeline.
 * 
 * @param {object} inputs - Object containing raw string inputs or objects labeled by source type:
 *   - recruiter_csv: string
 *   - ats_json: string | object
 *   - github_url: string
 *   - linkedin_url: string
 *   - resume_text: string
 *   - recruiter_notes: string
 * @param {object|string} runtimeConfig - Optional configuration JSON object or "use default schema"
 * @returns {object} Final clean canonical/reshaped JSON output profile or error object
 */
export function runPipeline(inputs, runtimeConfig = "use default schema") {
  const extractedData = {};

  if (!inputs || typeof inputs !== 'object') {
    return {
      success: false,
      error: "Invalid inputs object provided to pipeline"
    };
  }

  // Step 1: Detect & Extract
  
  // Recruiter CSV
  if (inputs.recruiter_csv && typeof inputs.recruiter_csv === 'string' && inputs.recruiter_csv.trim().length > 0) {
    try {
      extractedData.recruiter_csv = extractRecruiterCsv(inputs.recruiter_csv);
    } catch (e) {
      console.warn("Failed extracting from recruiter_csv:", e);
    }
  }

  // ATS JSON
  if (inputs.ats_json) {
    let isValid = false;
    if (typeof inputs.ats_json === 'string' && inputs.ats_json.trim().length > 0) {
      isValid = true;
    } else if (typeof inputs.ats_json === 'object' && Object.keys(inputs.ats_json).length > 0) {
      isValid = true;
    }
    if (isValid) {
      try {
        extractedData.ats_json = extractAtsJson(inputs.ats_json);
      } catch (e) {
        console.warn("Failed extracting from ats_json:", e);
      }
    }
  }

  // GitHub URL
  if (inputs.github_url && typeof inputs.github_url === 'string' && inputs.github_url.trim().length > 0) {
    try {
      extractedData.github_url = extractGithubUrl(inputs.github_url);
    } catch (e) {
      console.warn("Failed extracting from github_url:", e);
    }
  }

  // LinkedIn URL
  if (inputs.linkedin_url && typeof inputs.linkedin_url === 'string' && inputs.linkedin_url.trim().length > 0) {
    try {
      extractedData.linkedin_url = extractLinkedinUrl(inputs.linkedin_url);
    } catch (e) {
      console.warn("Failed extracting from linkedin_url:", e);
    }
  }

  // Resume Text
  if (inputs.resume_text && typeof inputs.resume_text === 'string' && inputs.resume_text.trim().length > 0) {
    try {
      extractedData.resume_text = extractResumeText(inputs.resume_text);
    } catch (e) {
      console.warn("Failed extracting from resume_text:", e);
    }
  }

  // Recruiter Notes
  if (inputs.recruiter_notes && typeof inputs.recruiter_notes === 'string' && inputs.recruiter_notes.trim().length > 0) {
    try {
      extractedData.recruiter_notes = extractRecruiterNotes(inputs.recruiter_notes);
    } catch (e) {
      console.warn("Failed extracting from recruiter_notes:", e);
    }
  }

  // Step 2 & 3: Normalize, Merge & Conflict Resolution
  const mergedProfile = mergeCandidateProfiles(extractedData);

  // Step 4 & 5: Output & Apply Runtime Config
  const configResult = applyRuntimeConfig(mergedProfile, runtimeConfig);

  if (!configResult.success) {
    // Return the error object directly as instructed: 
    // "Missing required field when config says 'error' -> return error object instead of profile"
    return configResult;
  }

  return configResult.profile;
}
