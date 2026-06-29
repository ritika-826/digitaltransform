import { 
  normalizeEmail, 
  normalizePhone, 
  normalizeDate, 
  normalizeCountry, 
  normalizeSkill 
} from './normalizers.js';

// Simple SHA-256 implementation in pure JS
function sha256(ascii) {
  function rightRotate(value, amount) {
    return (value >>> amount) | (value << (32 - amount));
  }
  
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  const lengthProperty = 'length';
  let i, j;
  let result = '';

  const words = [];
  const asciiLength = ascii[lengthProperty] * 8;
  
  const hash = [];
  const k = [];
  let primeCounter = 0;

  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (i = 0; i < 313; i += candidate) {
        isComposite[i] = true;
      }
      if (primeCounter < 8) {
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      }
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }
  
  ascii += '\x80';
  while (ascii[lengthProperty] % 64 - 56) ascii += '\x00';
  for (i = 0; i < ascii[lengthProperty]; i++) {
    j = ascii.charCodeAt(i);
    if (j >> 8) return null;
    words[i >> 2] |= j << ((3 - i % 4) * 8);
  }
  words[words[lengthProperty]] = ((asciiLength / maxWord) | 0);
  words[words[lengthProperty]] = (asciiLength | 0);
  
  for (j = 0; j < words[lengthProperty];) {
    const w = words.slice(j, j += 16);
    const oldHash = hash.slice(0, 8);
    
    for (i = 0; i < 64; i++) {
      let wItem = w[i];
      if (i >= 16) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const s0 = rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3);
        const s1 = rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10);
        wItem = w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      
      const ch = (hash[4] & hash[5]) ^ (~hash[4] & hash[6]);
      const maj = (hash[0] & hash[1]) ^ (hash[0] & hash[2]) ^ (hash[1] & hash[2]);
      const s0_h = rightRotate(hash[0], 2) ^ rightRotate(hash[0], 13) ^ rightRotate(hash[0], 22);
      const s1_h = rightRotate(hash[4], 6) ^ rightRotate(hash[4], 11) ^ rightRotate(hash[4], 25);
      
      const temp1 = (wItem + k[i] + hash[7] + ch + s1_h) | 0;
      const temp2 = (s0_h + maj) | 0;
      
      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.length = 8;
    }
    
    for (i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }
  
  for (i = 0; i < 8; i++) {
    let val = hash[i];
    if (val < 0) val += maxWord;
    let hex = val.toString(16);
    while (hex.length < 8) hex = '0' + hex;
    result += hex;
  }
  return result;
}

// Source Priority mapping and base confidence
export const SOURCE_PRIORITIES = {
  resume_text: { priority: 6, weight: 1.0, displayName: "Resume Text" },
  linkedin_url: { priority: 5, weight: 0.9, displayName: "LinkedIn Profile" },
  ats_json: { priority: 4, weight: 0.8, displayName: "ATS JSON" },
  recruiter_csv: { priority: 3, weight: 0.7, displayName: "Recruiter CSV" },
  github_url: { priority: 2, weight: 0.6, displayName: "GitHub Profile" },
  recruiter_notes: { priority: 1, weight: 0.4, displayName: "Recruiter Notes" }
};

/**
 * Calculates completeness score of a candidate name.
 * Longer name and more tokens = higher completeness.
 */
function getNameCompleteness(name) {
  if (!name) return 0;
  const trimmed = name.trim();
  const tokens = trimmed.split(/\s+/).filter(t => t.length > 0);
  // Give points for number of words and character length
  return tokens.length * 10 + trimmed.length;
}

/**
 * Merges extracted profiles from all sources, resolving conflicts.
 * @param {object} sourcesData - Map of source label -> extracted profile
 * @returns {object} Canonical single clean profile
 */
export function mergeCandidateProfiles(sourcesData) {
  const canonical = {
    candidate_id: "",
    full_name: "",
    emails: [],
    phones: [],
    location: { city: null, region: null, country: null },
    links: { linkedin: null, github: null, portfolio: null, other: [] },
    headline: null,
    years_experience: null,
    skills: [],
    experience: [],
    education: [],
    provenance: [],
    overall_confidence: 0.0
  };

  const fieldConfidences = {};
  const activeSources = Object.keys(sourcesData).filter(src => sourcesData[src] && Object.keys(sourcesData[src]).length > 0);

  if (activeSources.length === 0) {
    return canonical;
  }

  // Helper to record provenance
  const addProvenance = (field, source, method) => {
    canonical.provenance.push({ field, source, method });
  };

  // Helper to get priority info for a source
  const getSourcePriority = (source) => {
    return SOURCE_PRIORITIES[source] || { priority: 0, weight: 0.1, displayName: source };
  };

  // ==========================================
  // 1. MERGE EMAILS (Array)
  // ==========================================
  const rawEmails = [];
  activeSources.forEach(src => {
    const emails = sourcesData[src].emails || [];
    emails.forEach(email => {
      const normalized = normalizeEmail(email);
      if (normalized) {
        rawEmails.push({ value: normalized, source: src });
      }
    });
  });

  // Deduplicate and group emails
  const emailMap = new Map();
  rawEmails.forEach(e => {
    if (!emailMap.has(e.value)) {
      emailMap.set(e.value, []);
    }
    emailMap.get(e.value).push(e.source);
  });

  canonical.emails = Array.from(emailMap.keys());
  
  // Provenance for emails
  emailMap.forEach((sources, email) => {
    sources.forEach(src => {
      addProvenance("emails", src, "regex_or_field_extraction");
    });
  });

  // Confidence for emails field
  if (canonical.emails.length > 0) {
    // Find the highest confidence source that provided any of the emails
    let maxConf = 0.0;
    canonical.emails.forEach(email => {
      const sources = emailMap.get(email);
      sources.forEach(src => {
        const conf = getSourcePriority(src).weight;
        if (conf > maxConf) maxConf = conf;
      });
    });
    fieldConfidences["emails"] = maxConf;
  } else {
    fieldConfidences["emails"] = 0.0;
  }

  // ==========================================
  // 2. MERGE FULL NAME (Scalar - Conflict Resolution)
  // ==========================================
  const nameOptions = [];
  activeSources.forEach(src => {
    const name = sourcesData[src].full_name;
    if (name && typeof name === 'string' && name.trim().length > 0) {
      nameOptions.push({
        value: name.trim(),
        source: src,
        completeness: getNameCompleteness(name),
        priority: getSourcePriority(src).priority,
        confidence: getSourcePriority(src).weight
      });
    }
  });

  if (nameOptions.length > 0) {
    // Sort names by completeness descending, then by priority descending
    nameOptions.sort((a, b) => {
      if (b.completeness !== a.completeness) {
        return b.completeness - a.completeness;
      }
      return b.priority - a.priority;
    });

    const chosen = nameOptions[0];
    // If the name is in ALL-CAPS, convert to Title Case for cleaner output
    if (chosen.value === chosen.value.toUpperCase()) {
      canonical.full_name = chosen.value.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
    } else {
      canonical.full_name = chosen.value;
    }
    fieldConfidences["full_name"] = chosen.confidence;

    // Check for conflicts
    const conflicts = nameOptions.filter(opt => opt.value.toLowerCase() !== chosen.value.toLowerCase());
    if (conflicts.length > 0) {
      const conflictList = conflicts.map(c => `'${c.value}' (${c.source})`).join(", ");
      addProvenance(
        "full_name",
        chosen.source,
        `conflict_resolved: preferred '${chosen.value}' (most complete) over conflicts: ${conflictList}`
      );
    } else {
      addProvenance("full_name", chosen.source, "direct_extraction");
    }
  } else {
    canonical.full_name = "Unknown Candidate";
    fieldConfidences["full_name"] = 0.1;
    addProvenance("full_name", "system", "default_fallback");
  }

  // ==========================================
  // 3. GENERATE CANDIDATE ID
  // ==========================================
  const idSeed = canonical.emails.length > 0 ? canonical.emails[0] : canonical.full_name;
  canonical.candidate_id = sha256(idSeed);

  // ==========================================
  // 4. MERGE LOCATION (Composite Scalar fields)
  // ==========================================
  // Resolve location components using source priority
  const locationFields = ["city", "region", "country"];
  const locationProvenance = {};

  locationFields.forEach(field => {
    let bestValue = null;
    let bestSource = null;
    let bestPriority = -1;
    let bestConf = 0.0;

    activeSources.forEach(src => {
      const loc = sourcesData[src].location;
      if (loc && loc[field] && String(loc[field]).trim().length > 0) {
        const val = String(loc[field]).trim();
        const prio = getSourcePriority(src).priority;
        if (prio > bestPriority) {
          bestPriority = prio;
          bestValue = val;
          bestSource = src;
          bestConf = getSourcePriority(src).weight;
        }
      }
    });

    if (bestValue) {
      if (field === "country") {
        const normalized = normalizeCountry(bestValue);
        canonical.location.country = normalized;
        if (normalized) {
          addProvenance("location.country", bestSource, `country_normalization: '${bestValue}' -> '${normalized}'`);
        } else {
          canonical.location.country = bestValue;
          addProvenance("location.country", bestSource, "direct_extraction");
        }
      } else {
        canonical.location[field] = bestValue;
        addProvenance(`location.${field}`, bestSource, "direct_extraction");
      }
      locationProvenance[field] = bestConf;
    } else {
      canonical.location[field] = null;
      locationProvenance[field] = 0.0;
    }
  });

  // Location average confidence
  fieldConfidences["location"] = (locationProvenance.city + locationProvenance.region + locationProvenance.country) / 3;

  // ==========================================
  // 5. MERGE PHONES (Array - Cross-field signal)
  // ==========================================
  // Get resolved country signal to help normalize phone codes
  const countrySignal = canonical.location.country;

  const rawPhones = [];
  activeSources.forEach(src => {
    const phones = sourcesData[src].phones || [];
    phones.forEach(phone => {
      const normalizedResult = normalizePhone(phone, countrySignal);
      if (normalizedResult.value) {
        rawPhones.push({
          value: normalizedResult.value,
          confidence: normalizedResult.confidence * getSourcePriority(src).weight,
          source: src
        });
      }
    });
  });

  // Deduplicate phones
  const phoneMap = new Map();
  rawPhones.forEach(p => {
    if (!phoneMap.has(p.value)) {
      phoneMap.set(p.value, { confidences: [], sources: [] });
    }
    const info = phoneMap.get(p.value);
    info.confidences.push(p.confidence);
    info.sources.push(p.source);
  });

  canonical.phones = Array.from(phoneMap.keys());

  let totalPhoneConf = 0.0;
  phoneMap.forEach((info, phone) => {
    const maxConf = Math.max(...info.confidences);
    totalPhoneConf += maxConf;
    info.sources.forEach(src => {
      addProvenance("phones", src, `phone_normalization: confidence ${maxConf.toFixed(2)}`);
    });
  });

  fieldConfidences["phones"] = canonical.phones.length > 0 ? (totalPhoneConf / canonical.phones.length) : 0.0;

  // ==========================================
  // 6. MERGE LINKS (Composite)
  // ==========================================
  const linkTypes = ["linkedin", "github", "portfolio"];
  linkTypes.forEach(type => {
    let bestVal = null;
    let bestSrc = null;
    let bestPriority = -1;

    activeSources.forEach(src => {
      const links = sourcesData[src].links;
      if (links && links[type] && String(links[type]).trim().length > 0) {
        const prio = getSourcePriority(src).priority;
        if (prio > bestPriority) {
          bestPriority = prio;
          bestVal = String(links[type]).trim();
          bestSrc = src;
        }
      }
    });

    if (bestVal) {
      canonical.links[type] = bestVal;
      addProvenance(`links.${type}`, bestSrc, "direct_extraction");
    } else {
      canonical.links[type] = null;
    }
  });

  // Merge 'other' links (Union)
  const otherLinks = new Set();
  activeSources.forEach(src => {
    const links = sourcesData[src].links;
    if (links && Array.isArray(links.other)) {
      links.other.forEach(url => {
        if (url && typeof url === 'string') {
          otherLinks.add(url.trim());
          addProvenance("links.other", src, "direct_extraction");
        }
      });
    }
  });
  canonical.links.other = Array.from(otherLinks);

  // Links overall confidence
  let linksConfSum = 0;
  linkTypes.forEach(type => {
    const val = canonical.links[type];
    if (val) {
      // Find the source
      const prov = canonical.provenance.find(p => p.field === `links.${type}`);
      if (prov) linksConfSum += getSourcePriority(prov.source).weight;
    }
  });
  fieldConfidences["links"] = linkTypes.some(t => canonical.links[t]) ? (linksConfSum / linkTypes.filter(t => canonical.links[t]).length) : 0.0;

  // ==========================================
  // 7. MERGE HEADLINE (Scalar)
  // ==========================================
  const headlineOptions = [];
  activeSources.forEach(src => {
    const headline = sourcesData[src].headline;
    if (headline && typeof headline === 'string' && headline.trim().length > 0) {
      headlineOptions.push({
        value: headline.trim(),
        source: src,
        length: headline.trim().length,
        priority: getSourcePriority(src).priority,
        confidence: getSourcePriority(src).weight
      });
    }
  });

  if (headlineOptions.length > 0) {
    headlineOptions.sort((a, b) => {
      if (b.length !== a.length) {
        return b.length - a.length;
      }
      return b.priority - a.priority;
    });
    const chosen = headlineOptions[0];
    canonical.headline = chosen.value;
    fieldConfidences["headline"] = chosen.confidence;
    addProvenance("headline", chosen.source, "direct_extraction");
  } else {
    canonical.headline = null;
    fieldConfidences["headline"] = 0.0;
  }

  // ==========================================
  // 8. MERGE YEARS EXPERIENCE (Scalar)
  // ==========================================
  let bestExpVal = null;
  let bestExpSrc = null;
  let bestExpPriority = -1;

  activeSources.forEach(src => {
    const exp = sourcesData[src].years_experience;
    if (exp !== null && exp !== undefined) {
      const prio = getSourcePriority(src).priority;
      if (prio > bestExpPriority) {
        bestExpPriority = prio;
        bestExpVal = exp;
        bestExpSrc = src;
      }
    }
  });

  if (bestExpVal !== null) {
    canonical.years_experience = bestExpVal;
    fieldConfidences["years_experience"] = getSourcePriority(bestExpSrc).weight;
    addProvenance("years_experience", bestExpSrc, "direct_extraction");
  } else {
    canonical.years_experience = null;
    fieldConfidences["years_experience"] = 0.0;
  }

  // ==========================================
  // 9. MERGE SKILLS (Array with custom items confidence)
  // ==========================================
  const skillsMap = new Map();
  
  activeSources.forEach(src => {
    const skills = sourcesData[src].skills || [];
    skills.forEach(skill => {
      const normalized = normalizeSkill(skill);
      if (normalized.name) {
        if (!skillsMap.has(normalized.name)) {
          skillsMap.set(normalized.name, {
            sources: new Set(),
            confidences: []
          });
        }
        const skillInfo = skillsMap.get(normalized.name);
        skillInfo.sources.add(src);
        
        // Skill confidence combines source reliability and normalization clarity
        const computedConf = normalized.confidence * getSourcePriority(src).weight;
        skillInfo.confidences.push(computedConf);
      }
    });
  });

  canonical.skills = Array.from(skillsMap.entries()).map(([name, info]) => {
    const maxConf = Math.max(...info.confidences);
    const sourcesArr = Array.from(info.sources);
    
    // Add provenance for each skill
    sourcesArr.forEach(src => {
      addProvenance(`skills.${name}`, src, `skill_canonicalization: confidence ${maxConf.toFixed(2)}`);
    });

    return {
      name,
      confidence: parseFloat(maxConf.toFixed(2)),
      sources: sourcesArr
    };
  });

  // Sort skills alphabetically
  canonical.skills.sort((a, b) => a.name.localeCompare(b.name));

  // Skills confidence is the average of individual skill confidences
  if (canonical.skills.length > 0) {
    const skillConfSum = canonical.skills.reduce((sum, s) => sum + s.confidence, 0);
    fieldConfidences["skills"] = skillConfSum / canonical.skills.length;
  } else {
    fieldConfidences["skills"] = 0.0;
  }

  // ==========================================
  // 10. MERGE EXPERIENCE LIST
  // ==========================================
  const allExperiences = [];
  activeSources.forEach(src => {
    const experienceList = sourcesData[src].experience || [];
    experienceList.forEach(exp => {
      allExperiences.push({
        company: exp.company,
        title: exp.title,
        start: normalizeDate(exp.start, true),
        end: normalizeDate(exp.end, false),
        summary: exp.summary,
        source: src
      });
    });
  });

  // Experience Deduplication / Merging
  const mergedExp = [];
  
  allExperiences.forEach(item => {
    // Clean company name for comparison (remove spaces, inc, ltd, lowercase)
    const cleanCompany = (c) => c.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(inc|ltd|limited|corp|corporation|llc|co)$/g, '');
    
    const itemClean = cleanCompany(item.company);
    
    // Find if we already have this company
    const existing = mergedExp.find(x => {
      const xClean = cleanCompany(x.company);
      // Match if company name is similar, and either dates overlap or title is similar
      const isCompanyMatch = xClean === itemClean || xClean.includes(itemClean) || itemClean.includes(xClean);
      const isTitleMatch = x.title.toLowerCase().replace(/[^a-z0-9]/g, '') === item.title.toLowerCase().replace(/[^a-z0-9]/g, '');
      return isCompanyMatch && (isTitleMatch || (x.start && item.start && x.start.slice(0, 4) === item.start.slice(0, 4)));
    });

    if (existing) {
      // Merge details
      const existingPriority = getSourcePriority(existing.source).priority;
      const itemPriority = getSourcePriority(item.source).priority;
      
      // Update fields if item comes from higher priority source or is more complete
      if (itemPriority > existingPriority) {
        existing.company = item.company;
        existing.title = item.title;
        existing.source = item.source; // update source
      }
      
      // Keep earliest start date
      if (item.start && (!existing.start || item.start < existing.start)) {
        existing.start = item.start;
      }
      // Keep latest end date (null means Present/ongoing)
      if (existing.end !== null) {
        if (item.end === null) {
          existing.end = null;
        } else if (!existing.end || item.end > existing.end) {
          existing.end = item.end;
        }
      }

      // Merge summaries (longest description)
      if (item.summary && (!existing.summary || item.summary.length > existing.summary.length)) {
        existing.summary = item.summary;
      }
      
      // Add provenance for merge
      addProvenance("experience", item.source, `experience_merged: merged details with duplicate from ${existing.source}`);
    } else {
      // Add as new entry
      mergedExp.push({ ...item });
      addProvenance("experience", item.source, "direct_extraction");
    }
  });

  // Clean source field before returning and sort by start date desc
  canonical.experience = mergedExp.map(exp => {
    const { source, ...rest } = exp;
    return rest;
  });
  canonical.experience.sort((a, b) => {
    if (!a.start) return 1;
    if (!b.start) return -1;
    return b.start.localeCompare(a.start);
  });

  // Experience field confidence is based on the source quality of items
  if (canonical.experience.length > 0) {
    let expConfSum = 0;
    mergedExp.forEach(e => {
      expConfSum += getSourcePriority(e.source).weight;
    });
    fieldConfidences["experience"] = expConfSum / mergedExp.length;
  } else {
    fieldConfidences["experience"] = 0.0;
  }

  // ==========================================
  // 11. MERGE EDUCATION LIST
  // ==========================================
  const allEducation = [];
  activeSources.forEach(src => {
    const educationList = sourcesData[src].education || [];
    educationList.forEach(edu => {
      allEducation.push({
        institution: edu.institution,
        degree: edu.degree,
        field: edu.field,
        end_year: edu.end_year,
        source: src
      });
    });
  });

  const mergedEdu = [];
  allEducation.forEach(item => {
    const cleanInstitution = (inst) => inst.toLowerCase().replace(/[^a-z0-9]/g, '');
    const itemInstClean = cleanInstitution(item.institution);

    const existing = mergedEdu.find(x => {
      const xClean = cleanInstitution(x.institution);
      const instMatch = xClean === itemInstClean || xClean.includes(itemInstClean) || itemInstClean.includes(xClean);
      const degreeMatch = (!x.degree || !item.degree) || x.degree.toLowerCase() === item.degree.toLowerCase();
      return instMatch && degreeMatch;
    });

    if (existing) {
      const existingPriority = getSourcePriority(existing.source).priority;
      const itemPriority = getSourcePriority(item.source).priority;

      if (itemPriority > existingPriority) {
        existing.institution = item.institution;
        existing.degree = item.degree || existing.degree;
        existing.field = item.field || existing.field;
        existing.end_year = item.end_year || existing.end_year;
        existing.source = item.source;
      }
      addProvenance("education", item.source, `education_merged: merged details with duplicate from ${existing.source}`);
    } else {
      mergedEdu.push({ ...item });
      addProvenance("education", item.source, "direct_extraction");
    }
  });

  canonical.education = mergedEdu.map(edu => {
    const { source, ...rest } = edu;
    return rest;
  });
  canonical.education.sort((a, b) => {
    if (!a.end_year) return 1;
    if (!b.end_year) return -1;
    return b.end_year - a.end_year;
  });

  if (canonical.education.length > 0) {
    let eduConfSum = 0;
    mergedEdu.forEach(e => {
      eduConfSum += getSourcePriority(e.source).weight;
    });
    fieldConfidences["education"] = eduConfSum / mergedEdu.length;
  } else {
    fieldConfidences["education"] = 0.0;
  }

  // ==========================================
  // 12. CALCULATE OVERALL CONFIDENCE
  // ==========================================
  const confidenceKeys = Object.keys(fieldConfidences);
  const totalConfidence = confidenceKeys.reduce((sum, key) => sum + fieldConfidences[key], 0);
  const avgConfidence = confidenceKeys.length > 0 ? (totalConfidence / confidenceKeys.length) : 0.0;
  canonical.overall_confidence = parseFloat(avgConfidence.toFixed(2));

  return canonical;
}
