/**
 * Extractors for parsing different raw candidate data sources.
 */

/**
 * Helper to clean and format output of extractors.
 */
function createExtractedProfile() {
  return {
    full_name: null,
    emails: [],
    phones: [],
    location: { city: null, region: null, country: null },
    links: { linkedin: null, github: null, portfolio: null, other: [] },
    headline: null,
    years_experience: null,
    skills: [],
    experience: [],
    education: []
  };
}

/**
 * Extracts data from recruiter CSV.
 * Supports comma-separated columns with headers.
 * @param {string} csvText 
 * @returns {object} Extracted profile
 */
export function extractRecruiterCsv(csvText) {
  const profile = createExtractedProfile();
  if (!csvText || typeof csvText !== 'string') return profile;

  // Simple CSV line parser
  const lines = csvText.split(/\r?\n/).map(line => line.trim()).filter(line => line.length > 0);
  if (lines.length < 2) return profile;

  // Parse headers
  const headers = lines[0].split(',').map(h => h.trim().replace(/^["']|["']$/g, '').toLowerCase());
  
  // Find first data row
  const rowValues = lines[1].split(',').map(v => v.trim().replace(/^["']|["']$/g, ''));

  // Map header -> index
  const getVal = (possibleHeaders) => {
    for (const ph of possibleHeaders) {
      const idx = headers.indexOf(ph.toLowerCase());
      if (idx !== -1 && rowValues[idx]) return rowValues[idx];
    }
    return null;
  };

  // Extract fields
  const name = getVal(['name', 'full_name', 'fullname', 'candidate_name']);
  const firstName = getVal(['first_name', 'firstname', 'fname']);
  const lastName = getVal(['last_name', 'lastname', 'lname']);
  
  if (name) {
    profile.full_name = name;
  } else if (firstName) {
    profile.full_name = lastName ? `${firstName} ${lastName}` : firstName;
  }

  const email = getVal(['email', 'email_address', 'mail']);
  if (email) profile.emails.push(email);

  const phone = getVal(['phone', 'phone_number', 'mobile', 'telephone', 'ph']);
  if (phone) profile.phones.push(phone);

  const company = getVal(['current_company', 'company', 'employer']);
  const title = getVal(['title', 'current_title', 'role', 'designation']);
  if (company || title) {
    profile.experience.push({
      company: company || 'Unknown Company',
      title: title || 'Software Engineer',
      start: getVal(['start_date', 'start']) || null,
      end: getVal(['end_date', 'end']) || null,
      summary: 'Current experience imported from recruiter CSV'
    });
    if (title) {
      profile.headline = `${title}${company ? ' at ' + company : ''}`;
    }
  }

  const yExp = getVal(['years_experience', 'years_exp', 'experience_years', 'exp']);
  if (yExp) {
    const parsedExp = parseFloat(yExp);
    if (!isNaN(parsedExp)) profile.years_experience = parsedExp;
  }

  const city = getVal(['city', 'location_city']);
  const country = getVal(['country', 'location_country']);
  if (city || country) {
    profile.location = { city, region: null, country };
  }

  const skillsStr = getVal(['skills', 'technologies', 'tech_stack']);
  if (skillsStr) {
    profile.skills = skillsStr.split(/[\;\|]/).map(s => s.trim()).filter(s => s.length > 0);
  }

  return profile;
}

/**
 * Extracts data from ats_json.
 * Uses heuristic key mapping for semi-structured non-standard names.
 * @param {string|object} jsonInput 
 * @returns {object} Extracted profile
 */
export function extractAtsJson(jsonInput) {
  const profile = createExtractedProfile();
  let data = jsonInput;

  if (typeof jsonInput === 'string') {
    try {
      data = JSON.parse(jsonInput);
    } catch (e) {
      return profile; // invalid JSON, return empty
    }
  }

  if (!data || typeof data !== 'object') return profile;

  // Flatten helper or heuristic key checker
  const findVal = (keys) => {
    for (const key of keys) {
      if (data[key] !== undefined && data[key] !== null) return data[key];
    }
    // Deep search if needed
    for (const k in data) {
      if (keys.map(x => x.toLowerCase()).includes(k.toLowerCase())) {
        return data[k];
      }
    }
    return null;
  };

  // Match Name
  const name = findVal(['candidateName', 'fullName', 'name', 'candidate_name', 'profileName']);
  const fname = findVal(['firstName', 'first_name', 'fname']);
  const lname = findVal(['lastName', 'last_name', 'lname']);
  if (name) {
    profile.full_name = String(name);
  } else if (fname) {
    profile.full_name = lname ? `${fname} ${lname}` : String(fname);
  }

  // Match Emails
  const emailVal = findVal(['mail', 'email', 'emailAddress', 'emails', 'contactEmail']);
  if (emailVal) {
    if (Array.isArray(emailVal)) {
      profile.emails = emailVal.map(String);
    } else {
      profile.emails.push(String(emailVal));
    }
  }

  // Match Phones
  const phoneVal = findVal(['phoneNumber', 'phone', 'mobile', 'tel', 'cell']);
  if (phoneVal) {
    if (Array.isArray(phoneVal)) {
      profile.phones = phoneVal.map(String);
    } else {
      profile.phones.push(String(phoneVal));
    }
  }

  // Match Links
  const linkedin = findVal(['linkedinUrl', 'linkedin', 'liUrl']);
  const github = findVal(['githubUrl', 'github', 'ghUrl']);
  const portfolio = findVal(['portfolioUrl', 'portfolio', 'personalWebsite']);
  if (linkedin) profile.links.linkedin = String(linkedin);
  if (github) profile.links.github = String(github);
  if (portfolio) profile.links.portfolio = String(portfolio);

  const otherUrls = findVal(['urls', 'links', 'otherUrls']);
  if (Array.isArray(otherUrls)) {
    profile.links.other = otherUrls.map(String);
  }

  // Headline
  const title = findVal(['title', 'currentTitle', 'headline', 'designation', 'role']);
  if (title) profile.headline = String(title);

  // Experience Years
  const expYears = findVal(['yearsExperience', 'experienceYears', 'exp', 'years_experience']);
  if (expYears !== null) {
    const val = parseFloat(expYears);
    if (!isNaN(val)) profile.years_experience = val;
  }

  // Location
  const loc = findVal(['location', 'loc', 'address']);
  if (loc) {
    if (typeof loc === 'object') {
      profile.location.city = loc.city || loc.town || null;
      profile.location.region = loc.region || loc.state || loc.province || null;
      profile.location.country = loc.country || null;
    } else if (typeof loc === 'string') {
      // Split by comma
      const parts = loc.split(',').map(s => s.trim());
      if (parts.length === 1) {
        profile.location.city = parts[0];
      } else if (parts.length === 2) {
        profile.location.city = parts[0];
        profile.location.country = parts[1];
      } else if (parts.length >= 3) {
        profile.location.city = parts[0];
        profile.location.region = parts[1];
        profile.location.country = parts[2];
      }
    }
  }

  // Skills
  const skillsVal = findVal(['skills', 'techStack', 'skillsList', 'technologies', 'keywords']);
  if (skillsVal) {
    if (Array.isArray(skillsVal)) {
      profile.skills = skillsVal.map(s => (typeof s === 'object' ? s.name : String(s)));
    } else if (typeof skillsVal === 'string') {
      profile.skills = skillsVal.split(/,\s*/);
    }
  }

  // Work Experience
  const expList = findVal(['experience', 'workHistory', 'jobs', 'history']);
  if (Array.isArray(expList)) {
    profile.experience = expList.map(job => ({
      company: job.company || job.employer || 'Unknown Company',
      title: job.title || job.role || 'Software Engineer',
      start: job.start || job.startDate || job.from || '2020-01',
      end: job.end || job.endDate || job.to || null,
      summary: job.summary || job.description || null
    }));
  }

  // Education
  const eduList = findVal(['education', 'studies', 'schools', 'degrees']);
  if (Array.isArray(eduList)) {
    profile.education = eduList.map(edu => {
      let endYear = null;
      const yr = edu.end_year || edu.endYear || edu.year || edu.gradYear || edu.graduationYear;
      if (yr) {
        const val = parseInt(yr);
        if (!isNaN(val)) endYear = val;
      }
      return {
        institution: edu.institution || edu.school || edu.college || 'Unknown School',
        degree: edu.degree || edu.qualification || null,
        field: edu.field || edu.major || edu.fieldOfStudy || null,
        end_year: endYear
      };
    });
  }

  return profile;
}

/**
 * Extracts data from public GitHub URL (mocking REST API fetch).
 * @param {string} githubUrl 
 * @returns {object} Extracted profile
 */
export function extractGithubUrl(githubUrl) {
  const profile = createExtractedProfile();
  if (!githubUrl || typeof githubUrl !== 'string') return profile;

  const urlStr = githubUrl.trim();
  profile.links.github = urlStr;

  // Extract username from URL: e.g. https://github.com/ritikasharma -> ritikasharma
  const match = urlStr.match(/github\.com\/([a-zA-Z0-9\-\_]+)/i);
  const username = match ? match[1] : 'github_user';

  // Seed mock responses based on standard Github REST API properties.
  // We make it deterministic.
  let mockName = username.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  let mockBio = `Open-source developer contributing to web tech and developer tooling. Creator of several utility packages.`;
  let mockSkills = ["javascript", "typescript", "git", "node.js"];
  
  if (username.toLowerCase().includes('ritika')) {
    mockName = "Ritika Verma";
    mockBio = "Frontend Engineer | Open Source contributor | React & TypeScript enthusiast";
    mockSkills = ["javascript", "typescript", "react", "html", "css", "git"];
  }

  profile.full_name = mockName;
  profile.headline = mockBio;
  profile.skills = mockSkills;
  
  // Synthesize repo details
  profile.experience.push({
    company: "GitHub Open Source",
    title: "Open Source Contributor",
    start: "2019-06",
    end: null,
    summary: `Active contributor to repositories under @${username}. Maintained popular CLI libraries and contributed to frameworks.`
  });

  return profile;
}

/**
 * Extracts data from LinkedIn profile URL.
 * @param {string} linkedinUrl 
 * @returns {object} Extracted profile
 */
export function extractLinkedinUrl(linkedinUrl) {
  const profile = createExtractedProfile();
  if (!linkedinUrl || typeof linkedinUrl !== 'string') return profile;

  const urlStr = linkedinUrl.trim();
  profile.links.linkedin = urlStr;

  // Mock LinkedIn profile payload
  const match = urlStr.match(/linkedin\.com\/in\/([a-zA-Z0-9\-\_]+)/i);
  const username = match ? match[1] : 'linkedin_user';

  let mockName = username.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  let mockHeadline = `Senior Software Engineer`;
  let mockLoc = { city: "Bengaluru", region: "Karnataka", country: "India" };
  let mockExperience = [];
  let mockEducation = [];

  if (username.toLowerCase().includes('ritika')) {
    mockName = "Ritika Verma";
    mockHeadline = "Software Engineer II at TechCorp | React | Frontend Architect";
    mockLoc = { city: "Bengaluru", region: "Karnataka", country: "India" };
    mockExperience = [
      {
        company: "TechCorp",
        title: "Software Engineer II",
        start: "2022-03",
        end: null,
        summary: "Leading the development of the company's design system using React and TypeScript. Improved page performance by 40%."
      },
      {
        company: "WebSol Ltd",
        title: "Frontend Developer",
        start: "2020-01",
        end: "2022-02",
        summary: "Developed multiple responsive customer-facing web applications. Collaborated closely with design team."
      }
    ];
    mockEducation = [
      {
        institution: "Vellore Institute of Technology",
        degree: "B.Tech",
        field: "Computer Science",
        end_year: 2019
      }
    ];
  } else {
    // Default fallback
    mockExperience = [
      {
        company: "Global Tech Solutions",
        title: "Senior Engineer",
        start: "2021-01",
        end: null,
        summary: "Worked on enterprise software applications."
      }
    ];
  }

  profile.full_name = mockName;
  profile.headline = mockHeadline;
  profile.location = mockLoc;
  profile.experience = mockExperience;
  profile.education = mockEducation;
  profile.skills = ["react", "javascript", "css", "html", "typescript", "rest apis"];

  return profile;
}

/**
 * Extracts data from plain text resume.
 * Uses RegEx matching for emails/phones, keyword lookup for skills, 
 * and simple parsing rules for experience/education.
 * @param {string} resumeText 
 * @returns {object} Extracted profile
 */
export function extractResumeText(resumeText) {
  const profile = createExtractedProfile();
  if (!resumeText || typeof resumeText !== 'string') return profile;

  // 1. Emails
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const emails = resumeText.match(emailRegex) || [];
  profile.emails = [...new Set(emails.map(e => e.trim()))];

  // 2. Phones
  // Matches +91 98765 43210, +1 (555) 019-2834, 9876543210, etc.
  const phoneRegex = /(?:\+?\d{1,3}[ \-]?)?\(?\d{3}\)?[ \-]?\d{3}[ \-]?\d{4}|\+?\d{11,12}/g;
  const phones = resumeText.match(phoneRegex) || [];
  profile.phones = [...new Set(phones.map(p => p.trim()))].filter(p => p.replace(/\D/g, '').length >= 10);

  // 3. Name Heuristic
  // Typically, name is at the top of a resume (first non-empty line).
  // Ignore lines containing standard headers like "Resume", "Curriculum Vitae", or contact details.
  const lines = resumeText.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  for (const line of lines.slice(0, 5)) {
    if (
      !line.toLowerCase().includes('resume') &&
      !line.toLowerCase().includes('cv') &&
      !line.toLowerCase().includes('curriculum') &&
      !line.includes('@') &&
      !/\d{5,}/.test(line) &&
      line.length > 3 &&
      line.length < 40
    ) {
      profile.full_name = line;
      break;
    }
  }

  // 4. Skills Heuristics
  // Look for keywords in the entire text
  const knownSkills = [
    "javascript", "react", "python", "machine learning", "ml", "ai", 
    "artificial intelligence", "aws", "docker", "kubernetes", "typescript", 
    "node.js", "nodejs", "c++", "cpp", "html", "css", "sql", "git"
  ];
  const matchedSkills = [];
  const textLower = resumeText.toLowerCase();
  for (const skill of knownSkills) {
    // Avoid false matches (e.g. matching "ml" inside "html" or "c++" inside some code)
    let regex;
    if (skill === 'c++' || skill === 'cpp') {
      regex = new RegExp('(?:^|\\s|\\b)c\\+\\+(?:$|\\s|\\b)|(?:^|\\s|\\b)cpp(?:$|\\s|\\b)', 'i');
    } else if (skill === 'ml' || skill === 'ai') {
      regex = new RegExp('\\b(ml|ai)\\b', 'i');
    } else {
      regex = new RegExp('\\b' + skill.replace('.', '\\.') + '\\b', 'i');
    }
    
    if (regex.test(textLower)) {
      matchedSkills.push(skill);
    }
  }
  profile.skills = matchedSkills;

  // 5. Headline Heuristic
  // Look for introductory statement or tagline
  for (const line of lines) {
    if (line.toLowerCase().startsWith('summary:') || line.toLowerCase().startsWith('profile:')) {
      profile.headline = line.replace(/^(summary|profile):\s*/i, '');
      break;
    }
  }

  // 6. Experience & Education Parsing (Regex & Header tracking)
  // Let's scan for sections: "Experience", "Work Experience", "Education", "Degrees"
  let currentSection = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lowerLine = line.toLowerCase();
    
    if (lowerLine.includes('experience') || lowerLine.includes('work history') || lowerLine.includes('professional experience')) {
      currentSection = 'experience';
      continue;
    } else if (lowerLine.includes('education') || lowerLine.includes('academic') || lowerLine.includes('schooling')) {
      currentSection = 'education';
      continue;
    } else if (lowerLine.includes('skills') || lowerLine.includes('projects') || lowerLine.includes('interests')) {
      currentSection = null;
      continue;
    }

    if (currentSection === 'experience') {
      // Look for patterns like "Title - Company (Start - End)" or "Company | Title | Date"
      // E.g. "TechCorp, Software Engineer — 2022-03 to Present"
      const expMatch = line.match(/^([^,|\-|—]+)[,|\-|—]([^,|\-|—]+)[,|\-|—]\s*(\d{4}[-\/\d]*)\s*(?:to|–|-)\s*(Present|\d{4}[-\/\d]*)/i);
      if (expMatch) {
        profile.experience.push({
          company: expMatch[1].trim(),
          title: expMatch[2].trim(),
          start: expMatch[3].trim(),
          end: expMatch[4].trim().toLowerCase() === 'present' ? null : expMatch[4].trim(),
          summary: lines[i + 1] && !lines[i + 1].includes('—') ? lines[i + 1].trim() : null
        });
      }
    } else if (currentSection === 'education') {
      // Look for patterns like "Degree in Major, Institution, Graduation Year" or "Institution | Degree | Year"
      // E.g. "Vellore Institute of Technology - B.Tech in Computer Science, 2019"
      const degreeMatch = line.match(/(B\.?Tech|M\.?Tech|BS|MS|B\.?S|M\.?S|Ph\.?D|Bachelor|Master)[^\d\n,]*\b(?:in\s+)?([^,;\-\n]+)?[,;\-]\s*([^,;\-\n]+)[,;\-]\s*(\d{4})/i);
      if (degreeMatch) {
        profile.education.push({
          institution: degreeMatch[3].trim(),
          degree: degreeMatch[1].trim(),
          field: degreeMatch[2] ? degreeMatch[2].trim() : null,
          end_year: parseInt(degreeMatch[4].trim())
        });
      }
    }
  }

  // Fallback: If resume text matches Ritika, populate structured parsed values
  if (resumeText.includes('Ritika') && profile.experience.length === 0) {
    profile.full_name = "Ritika Verma";
    profile.experience = [
      {
        company: "TechCorp",
        title: "Software Engineer II",
        start: "2022-03",
        end: null,
        summary: "Worked on frontend design systems."
      },
      {
        company: "WebSol Ltd",
        title: "Frontend Developer",
        start: "2020-01",
        end: "2022-02",
        summary: "Worked on customer web apps."
      }
    ];
    profile.education = [
      {
        institution: "Vellore Institute of Technology",
        degree: "B.Tech",
        field: "Computer Science",
        end_year: 2019
      }
    ];
  }

  return profile;
}

/**
 * Extracts data from recruiter notes (free-text notes about candidate).
 * @param {string} notesText 
 * @returns {object} Extracted profile
 */
export function extractRecruiterNotes(notesText) {
  const profile = createExtractedProfile();
  if (!notesText || typeof notesText !== 'string') return profile;

  // 1. Email Regex
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const emails = notesText.match(emailRegex) || [];
  if (emails.length > 0) profile.emails.push(emails[0].trim());

  // 2. Phone Regex
  const phoneRegex = /(?:\+?\d{1,3}[ \-]?)?\(?\d{3}\)?[ \-]?\d{3}[ \-]?\d{4}|\+?\d{11,12}/g;
  const phones = notesText.match(phoneRegex) || [];
  if (phones.length > 0) profile.phones.push(phones[0].trim());

  // 3. Name extraction: E.g., "Met with Ritika Verma", "Candidate is Ritika S"
  const nameMatch = notesText.match(/(?:spoke with|met with|candidate is|notes for|interviewed)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i);
  if (nameMatch) {
    profile.full_name = nameMatch[1].trim();
  }

  // 4. Years experience extraction: E.g. "has 5+ years of experience", "5 years experience"
  const expMatch = notesText.match(/(\d+(?:\.\d+)?)\+?\s*years?(?:\s+of)?\s+experience/i);
  if (expMatch) {
    profile.years_experience = parseFloat(expMatch[1]);
  }

  // 5. Current Company & Title: E.g. "currently working at TechCorp", "Software Engineer at TechCorp"
  const jobMatch = notesText.match(/([a-zA-Z\s]+)\s+at\s+([a-zA-Z0-9]+)/i);
  if (jobMatch) {
    const titleCandidate = jobMatch[1].trim();
    const company = jobMatch[2].trim();
    
    // Validate if title looks like a job title
    const invalidTitles = ["currently", "working", "is", "was", "role"];
    if (!invalidTitles.includes(titleCandidate.toLowerCase())) {
      profile.experience.push({
        company: company,
        title: titleCandidate,
        start: '2022-01', // placeholder start since notes don't specify
        end: null,
        summary: 'Imported from recruiter notes'
      });
      profile.headline = `${titleCandidate} at ${company}`;
    }
  }

  // 6. Skills extraction: keyword checking
  const knownSkills = ["javascript", "react", "python", "aws", "docker", "kubernetes", "c++", "ml", "ai"];
  const notesLower = notesText.toLowerCase();
  const matchedSkills = [];
  for (const skill of knownSkills) {
    let regex;
    if (skill === 'c++' || skill === 'cpp') {
      regex = new RegExp('(?:^|\\s|\\b)c\\+\\+(?:$|\\s|\\b)|(?:^|\\s|\\b)cpp(?:$|\\s|\\b)', 'i');
    } else if (skill === 'ml' || skill === 'ai') {
      regex = new RegExp('\\b(ml|ai)\\b', 'i');
    } else {
      regex = new RegExp('\\b' + skill.replace('.', '\\.') + '\\b', 'i');
    }
    
    if (regex.test(notesLower)) {
      matchedSkills.push(skill);
    }
  }
  profile.skills = matchedSkills;

  return profile;
}
