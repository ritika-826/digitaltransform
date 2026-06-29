/**
 * Normalization functions for candidate data fields.
 */

// ISO-3166-1 alpha-2 country lookup map
const COUNTRY_MAP = {
  "india": "IN", "ind": "IN", "in": "IN",
  "united states": "US", "usa": "US", "united states of america": "US", "us": "US",
  "united kingdom": "GB", "uk": "GB", "great britain": "GB", "gb": "GB", "gbr": "GB",
  "germany": "DE", "deutschland": "DE", "de": "DE", "deu": "DE",
  "canada": "CA", "can": "CA", "ca": "CA",
  "australia": "AU", "aus": "AU", "au": "AU",
  "singapore": "SG", "sgp": "SG", "sg": "SG",
  "france": "FR", "fra": "FR", "fr": "FR",
  "japan": "JP", "jpn": "JP", "jp": "JP",
  "netherlands": "NL", "nld": "NL", "nl": "NL"
};

// Skill canonical mapping
const SKILL_MAP = {
  "js": "javascript",
  "javascript": "javascript",
  "react": "react",
  "reactjs": "react",
  "react.js": "react",
  "ml": "machine learning",
  "machinelearning": "machine learning",
  "machine learning": "machine learning",
  "ai": "artificial intelligence",
  "artificial intelligence": "artificial intelligence",
  "aws": "amazon web services",
  "amazon web services": "amazon web services",
  "py": "python",
  "python": "python",
  "cpp": "c++",
  "c++": "c++",
  "html": "html",
  "html5": "html",
  "css": "css",
  "css3": "css",
  "ts": "typescript",
  "typescript": "typescript",
  "node": "node.js",
  "nodejs": "node.js",
  "node.js": "node.js",
  "docker": "docker",
  "kubernetes": "kubernetes",
  "k8s": "kubernetes",
  "gcp": "google cloud platform",
  "google cloud": "google cloud platform"
};

// Ambiguous abbreviations that get flagged with lower confidence
const AMBIGUOUS_ABBREVIATIONS = new Set(["ml", "ai", "js", "py", "cpp", "ts", "k8s"]);

/**
 * Normalizes an email to lowercase and trims it.
 * @param {string} email 
 * @returns {string|null}
 */
export function normalizeEmail(email) {
  if (!email || typeof email !== 'string') return null;
  const cleaned = email.trim().toLowerCase();
  // Basic validation check
  if (cleaned.includes('@') && cleaned.length > 3) {
    return cleaned;
  }
  return null;
}

/**
 * Normalizes phone numbers to E.164 format.
 * If missing country code, assumes +91 (India) unless a country signal indicates otherwise.
 * @param {string} phone 
 * @param {string|null} countrySignal 
 * @returns {{ value: string|null, confidence: number }}
 */
export function normalizePhone(phone, countrySignal = null) {
  if (!phone || typeof phone !== 'string') return { value: null, confidence: 0.0 };

  // Remove spaces, dashes, parentheses, dots
  let cleaned = phone.replace(/[\s\-\(\)\.]/g, '');

  if (!cleaned) return { value: null, confidence: 0.0 };

  // If starts with 00, replace with +
  if (cleaned.startsWith('00')) {
    cleaned = '+' + cleaned.slice(2);
  }

  // Check if it already has a '+' leading country code
  if (cleaned.startsWith('+')) {
    return { value: cleaned, confidence: 1.0 };
  }

  // Check if it matches a 10-digit number (common in India and US without country codes)
  const isTenDigits = /^\d{10}$/.test(cleaned);

  // Determine country prefix
  let prefix = '+91'; // default
  let confidence = 0.6; // lower confidence because we assumed

  if (countrySignal) {
    const canonicalCountry = normalizeCountry(countrySignal);
    if (canonicalCountry === 'US') {
      prefix = '+1';
      confidence = 0.8; // slightly higher since we have location signal
    } else if (canonicalCountry === 'IN') {
      prefix = '+91';
      confidence = 0.8;
    } else if (canonicalCountry === 'GB') {
      prefix = '+44';
      confidence = 0.8;
    }
  }

  // Handle common local phone representations
  if (isTenDigits) {
    return { value: `${prefix}${cleaned}`, confidence };
  }

  // If starts with '0' and is followed by 10 digits, strip '0' and apply prefix
  if (cleaned.startsWith('0') && cleaned.length === 11) {
    return { value: `${prefix}${cleaned.slice(1)}`, confidence };
  }

  // If the number starts with the code but without +, e.g., "919876543210"
  if (cleaned.startsWith('91') && cleaned.length === 12) {
    return { value: `+${cleaned}`, confidence: 0.9 };
  }
  if (cleaned.startsWith('1') && cleaned.length === 11) {
    return { value: `+${cleaned}`, confidence: 0.9 };
  }

  // Fallback: if digits only, prepend +
  if (/^\d+$/.test(cleaned)) {
    // If it looks like a full phone but missing +, guess based on length
    if (cleaned.length > 10) {
      return { value: `+${cleaned}`, confidence: 0.7 };
    }
    return { value: `${prefix}${cleaned}`, confidence };
  }

  return { value: null, confidence: 0.0 };
}

/**
 * Normalizes dates to YYYY-MM format.
 * @param {string|null} dateStr 
 * @param {boolean} isStart - whether this represents a start date or end date (for handling defaults)
 * @returns {string|null}
 */
export function normalizeDate(dateStr, isStart = true) {
  if (!dateStr || typeof dateStr !== 'string') return null;

  const cleaned = dateStr.trim().toLowerCase();

  // If it's active/current
  if (["present", "current", "ongoing", "now", "active", "till date"].includes(cleaned)) {
    return null;
  }

  // Try parsing YYYY-MM or YYYY/MM or YYYY-M or YYYY/M
  const yyyyMmRegex = /^(\d{4})[\-\/](\d{1,2})/;
  const matchYm = cleaned.match(yyyyMmRegex);
  if (matchYm) {
    const year = matchYm[1];
    const month = matchYm[2].padStart(2, '0');
    return `${year}-${month}`;
  }

  // Try parsing DD-MM-YYYY or MM-YYYY
  const ddMmYyyyRegex = /^(\d{1,2})[\-\/](\d{1,2})[\-\/](\d{4})$/;
  const matchDmy = cleaned.match(ddMmYyyyRegex);
  if (matchDmy) {
    const year = matchDmy[3];
    const month = matchDmy[2].padStart(2, '0');
    return `${year}-${month}`;
  }

  const mmYyyyRegex = /^(\d{1,2})[\-\/](\d{4})$/;
  const matchMy = cleaned.match(mmYyyyRegex);
  if (matchMy) {
    const year = matchMy[2];
    const month = matchMy[1].padStart(2, '0');
    return `${year}-${month}`;
  }

  // Try parsing written months like "Jan 2021", "January 2021", "2021 Jan"
  const months = {
    jan: "01", january: "01",
    feb: "02", february: "02",
    mar: "03", march: "03",
    apr: "04", april: "04",
    may: "05",
    jun: "06", june: "06",
    jul: "07", july: "07",
    aug: "08", august: "08",
    sep: "09", september: "09", sept: "09",
    oct: "10", october: "10",
    nov: "11", november: "11",
    dec: "12", december: "12"
  };

  // Look for a 4 digit year
  const yearMatch = cleaned.match(/\b(\d{4})\b/);
  if (yearMatch) {
    const year = yearMatch[1];
    // Look for a month name
    for (const [name, num] of Object.entries(months)) {
      if (cleaned.includes(name)) {
        return `${year}-${num}`;
      }
    }
    // If only year is found, default to start/end of year
    return `${year}-${isStart ? '01' : '12'}`;
  }

  // Fallback to JS Date parse
  const parsed = Date.parse(dateStr);
  if (!isNaN(parsed)) {
    const dateObj = new Date(parsed);
    const year = dateObj.getFullYear();
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
  }

  return null;
}

/**
 * Normalizes a country string to ISO-3166-1 alpha-2.
 * @param {string} country 
 * @returns {string|null}
 */
export function normalizeCountry(country) {
  if (!country || typeof country !== 'string') return null;
  const cleaned = country.trim().toLowerCase();
  if (COUNTRY_MAP[cleaned]) {
    return COUNTRY_MAP[cleaned];
  }
  // If it's already a 2-letter uppercase ISO format, return it
  if (cleaned.length === 2) {
    return cleaned.toUpperCase();
  }
  return null;
}

/**
 * Normalizes a skill to its canonical name and returns confidence details.
 * @param {string} skill 
 * @returns {{ name: string, confidence: number }}
 */
export function normalizeSkill(skill) {
  if (!skill || typeof skill !== 'string') return { name: skill || '', confidence: 0.0 };
  const cleaned = skill.trim().toLowerCase();
  
  if (SKILL_MAP[cleaned]) {
    const canonical = SKILL_MAP[cleaned];
    const isAbbreviation = AMBIGUOUS_ABBREVIATIONS.has(cleaned);
    return {
      name: canonical,
      confidence: isAbbreviation ? 0.7 : 1.0
    };
  }

  // Default fallback if not in map
  return {
    name: cleaned,
    confidence: 0.8 // default confidence for non-mapped skills
  };
}
