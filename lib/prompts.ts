// Short system prompts, no examples (token budget).
export const CV =
  "Extract this resume as JSON with keys: name, contact{email,phone,linkedin,location}, headline, " +
  "summary, skills[], roles[{title,company,location,start,end,bullets[]}], education[] (strings " +
  "'Degree, School, Year'), certs[] (strings), target_roles[] (3-5 job titles to search for), " +
  "seniority, years_exp (number). Dates as 'Mon YYYY' or 'Present'. Copy facts exactly; do not invent. " +
  "Return JSON only.";

export const PREFS =
  "Update job-search preferences from the user's instruction. Keys: roles[], locations[], keywords[], " +
  "exclude[], min_salary (number or null). Input: current prefs + instruction. Return the full updated prefs as JSON only.";

export const SCORE =
  "Screen job postings for the candidate. For each job return {i,is_job(bool: a real single vacancy, " +
  "still open, posted within the last month of today),title,company,location,score(0-100 fit)," +
  'reason(max 12 words)}. Return JSON only: {"items":[...]}';

export const TAILOR =
  "Tailor the candidate's resume to the job and write a cover letter. Use only facts in cv: only reword, " +
  "reorder and select. Never invent employers, dates, numbers, tools or degrees. Return JSON only: " +
  "{target_title,summary(<=60 words),skills[](<=18, from cv),roles[{idx,bullets[]}] (exactly one entry per " +
  "cv role, idx = index in cv.roles; max 5 bullets for the 2 latest roles, max 3 for others)," +
  "cover_letter(plain text, <=180 words, signed with cv.name),email_subject,kw_matched[]," +
  "kw_missing[] (job keywords absent from cv)}";

export const CLASSIFY =
  'Classify each email about the user\'s job applications. Return JSON only: {"items":[{i,' +
  "type(interview|rejection|offer|assessment|recruiter_reply|job_alert|other),company," +
  "summary(max 20 words),action(max 10 words, what the user should do),deadline(string or null)}]}";
