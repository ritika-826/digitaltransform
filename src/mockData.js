/**
 * Mock data representing raw input sources and runtime configs for testing.
 */

export const MOCK_RECRUITER_CSV = `name,email,phone,current_company,title,years_experience,city,country,skills
"Ritika S","RITIKA@GMAIL.COM","98765 43210","TechCorp","Software Engineer",4,"Bengaluru","India","JS; React; AWS"`;

export const MOCK_ATS_JSON = `{
  "candidateName": "Ritika Verma",
  "mail": "ritika@gmail.com",
  "phoneNumber": "+919876543210",
  "loc": {
    "city": "Bengaluru",
    "country": "India"
  },
  "skillsList": ["ML", "ReactJS", "Python"],
  "experience": [
    {
      "company": "Tech Corp Inc.",
      "title": "Software Engineer",
      "start": "2022-03",
      "end": "Present",
      "summary": "Fullstack development on cloud products."
    }
  ]
}`;

export const MOCK_GITHUB_URL = `https://github.com/ritikaverma`;

export const MOCK_LINKEDIN_URL = `https://linkedin.com/in/ritikaverma`;

export const MOCK_RESUME_TEXT = `RITIKA VERMA
Email: ritika@gmail.com
Phone: +919876543210
Location: Bengaluru, India
Portfolio: https://ritikaverma.dev

SUMMARY:
Frontend Architect with 5 years of experience building modern web apps.

EXPERIENCE:
TechCorp, Software Engineer II — 2022-03 to Present
- Built reusable React components and established UI guidelines.
- Reduced bundle sizes by 40% using code splitting.

WebSol Ltd, Frontend Developer — 2020-01 to 2022-02
- Developed customer dashboards using TypeScript and Redux.
- Built responsive layout designs.

EDUCATION:
Vellore Institute of Technology - B.Tech in Computer Science, 2019

SKILLS:
JavaScript, React, Python, C++, Docker, Kubernetes, Git, AWS
`;

export const MOCK_RECRUITER_NOTES = `Met with Ritika S today. She is based in Bengaluru.
Overall years of experience: 5+ years.
Has solid experience with React, JavaScript, and some ML.
Email is ritika@gmail.com, phone 09876543210.
Currently working at TechCorp. Good communication skills, keen on frontend lead roles.`;

export const MOCK_RUNTIME_CONFIG = `{
  "fields": [
    {
      "path": "candidate_id",
      "type": "string",
      "required": false
    },
    {
      "path": "name",
      "from": "full_name",
      "type": "string",
      "required": true,
      "normalize": "uppercase"
    },
    {
      "path": "primary_email",
      "from": "emails[0]",
      "type": "string",
      "required": true
    },
    {
      "path": "phone_number",
      "from": "phones[0]",
      "type": "string",
      "required": false
    },
    {
      "path": "country_code",
      "from": "location.country",
      "type": "string",
      "required": true
    },
    {
      "path": "skills",
      "type": "array",
      "normalize": "trim"
    },
    {
      "path": "experience_summary",
      "from": "headline",
      "type": "string"
    }
  ],
  "include_confidence": true,
  "on_missing": "null"
}`;

export const BOX_RUNTIME_CONFIG = `{
  "fields": [
    { "path": "full_name", "type": "string", "required": true },
    { "path": "primary_email", "from": "emails[0]", "type": "string", "required": true },
    { "path": "phone", "from": "phones[0]", "type": "string", "normalize": "E164" },
    { "path": "skills", "from": "skills[].name", "type": "string[]", "normalize": "canonical" }
  ],
  "include_confidence": true,
  "on_missing": "null"
}`;

export const DEFAULT_INPUTS = {
  recruiter_csv: MOCK_RECRUITER_CSV,
  ats_json: MOCK_ATS_JSON,
  github_url: MOCK_GITHUB_URL,
  linkedin_url: MOCK_LINKEDIN_URL,
  resume_text: MOCK_RESUME_TEXT,
  recruiter_notes: MOCK_RECRUITER_NOTES
};
