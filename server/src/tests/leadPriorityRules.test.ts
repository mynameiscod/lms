/**
 * Lead priority rules (2026-12-07): every row of the decision table, with the spellings real forms
 * send ("engineering(b._tech_/_b.e)", "🎓_passout_year", "CSE (AI&ML)").
 */
import { decidePriority, readDegree, yearOf, courseOffered, DEFAULT_PRIORITY_RULES } from '../services/leadPriority/priorityRules';

const OFFERED = ['Java Full Stack with AI', 'Python Full Stack with AI', 'Data Science with AI', 'Data Analytics with AI', ...DEFAULT_PRIORITY_RULES.courseNames];
const lead = (cf: Record<string, string>, courses: string[] = []) => ({ customFields: cf, courseInterest: courses });
const decide = (cf: Record<string, string>, courses: string[] = []) => decidePriority(lead(cf, courses), DEFAULT_PRIORITY_RULES, OFFERED);

describe('reading the passout year', () => {
  it.each([
    [{ '🎓_passout_year': '2026' }, 2026],
    [{ passoutYear: '2025' }, 2025],
    [{ 'year_of_passing?': '2027 batch' }, 2027],
    [{ graduation_year: 'Passed out in 2024' }, 2024],
    [{ qualification: 'B.Tech 2026' }, null], // a year inside the degree answer is not read as the passout year
    [{}, null],
  ])('%j → %s', (cf, y) => expect(yearOf(cf)).toBe(y));
});

describe('reading the degree', () => {
  it.each([
    ['engineering(b._tech_/_b.e)', 'pass', 'B.Tech / B.E'],
    ['B.Tech CSE', 'pass', 'B.Tech / B.E'],
    ['btech - cse (ai&ml)', 'pass', 'B.Tech / B.E'],
    ['B.E Information Technology', 'pass', 'B.Tech / B.E'],
    ['B.Tech', 'pass', 'B.Tech / B.E'],              // no branch given → counts
    ['B.E - ECE', 'warm', 'B.Tech / B.E'],                 // ECE / EEE / Mech / Civil → Warm
    ['B.Tech Mechanical', 'warm', 'B.Tech / B.E'],
    ['B.Tech EEE', 'warm', 'B.Tech / B.E'],
    ['Electronics and Communication Engineering', 'warm', 'B.Tech / B.E'],
    ['B.Tech Chemical', 'fail', 'B.Tech / B.E'],          // other non-computer branches → out
    ['B.E Aeronautical', 'fail', 'B.Tech / B.E'],
    ['B.Tech ECE and CSE minor', 'pass', 'B.Tech / B.E'], // a computer word wins
    ['M.Tech CSE', 'pass', 'M.Tech'],
    ['M.Tech (Civil)', 'warm', 'M.Tech'],
    ['MCA', 'pass', 'MCA'],
    ['Master of Computer Applications', 'pass', 'MCA'],
    ['BCA', 'pass', 'BCA'],
    ['B.Sc Computers', 'pass', 'B.Sc Computers'],
    ['B.Sc (MPCs)', 'pass', 'B.Sc Computers'],
    ['B.Sc Computer Science', 'pass', 'B.Sc Computers'],
    ['B.Sc', 'unknown', 'B.Sc'],                       // subject not given yet
    ['B.Sc MPC', 'fail', 'B.Sc'],
    ['B.Com', 'warm', 'B.Com'],
    ['Bachelor of Commerce', 'warm', 'B.Com'],
    ['B.A', 'fail', 'B.A'],
    ['MBA', 'fail', 'MBA'],
    ['Diploma in Mechanical', 'fail', 'Diploma in Mechanical'],
    ['Degree', 'unknown', null],
    ['', 'unknown', null],
  ])('%s → %s', (text, status, degree) => {
    const d = readDegree(text);
    expect(d.status).toBe(status);
    expect(d.degree).toBe(degree);
  });
});

describe('our courses', () => {
  it.each([
    ['Java Full Stack', true], ['python_full_stack', true], ['Data Analytics', true], ['data science', true],
    ['GenAI', true], ['full_stack_development', true], ['Software Testing', false], ['SAP FICO', false], ['DevOps', false],
  ])('%s → %s', (t, ok) => expect(courseOffered(t, OFFERED)).toBe(ok));
});

describe('the decision table', () => {
  const btech = { '🎓_passout_year': '2026', 'your_qualification?': 'engineering(b._tech_/_b.e)' };
  it('2026/2027 + B.Tech (no branch) + no course → Hot', () => {
    expect(decide(btech).priority).toBe('hot');
    expect(decide({ ...btech, '🎓_passout_year': '2027' }).priority).toBe('hot');
  });
  it('2026 + computer degree + a course we offer → Hot', () => {
    expect(decide({ passoutYear: '2026', qualification: 'MCA' }, ['Java Full Stack']).priority).toBe('hot');
    expect(decide({ passoutYear: '2026', qualification: 'B.Sc Computers' }, ['Data Science']).priority).toBe('hot');
    expect(decide({ passoutYear: '2027', qualification: 'M.Tech CSE' }).priority).toBe('hot');
  });
  it('2026 + computer degree + a course we do not offer → Warm', () => {
    const d = decide({ passoutYear: '2026', qualification: 'B.Tech CSE' }, ['SAP FICO']);
    expect(d.priority).toBe('warm');
    expect(d.reason).toContain('Course we do not offer');
  });
  it('2025 + computer degree → Warm, whatever the course', () => {
    expect(decide({ passoutYear: '2025', qualification: 'BCA' }, ['Java']).priority).toBe('warm');
    expect(decide({ passoutYear: '2025', qualification: 'BCA' }, ['SAP']).priority).toBe('warm');
  });
  it('ECE / EEE / Mech / Civil and B.Com → Warm in the 2025–2027 years (or year not known)', () => {
    expect(decide({ passoutYear: '2026', qualification: 'B.Tech Mechanical' }, ['Java']).priority).toBe('warm');
    expect(decide({ passoutYear: '2027', qualification: 'B.E ECE' }).priority).toBe('warm');
    expect(decide({ passoutYear: '2025', qualification: 'B.Com' }).priority).toBe('warm');
    expect(decide({ qualification: 'B.Tech Civil' }).priority).toBe('warm');
    expect(decide({ passoutYear: '2026', qualification: 'B.Tech EEE' }).reason).toMatch(/^ECE \/ EEE \/ Mech \/ Civil or B.Com/);
  });
  it('older, later or other degrees → Cold', () => {
    expect(decide({ passoutYear: '2024', qualification: 'B.Tech CSE' }).priority).toBe('cold');
    expect(decide({ passoutYear: '2028', qualification: 'B.Tech CSE' }).priority).toBe('cold');
    expect(decide({ passoutYear: '2024', qualification: 'B.Tech ECE' }).priority).toBe('cold');
    expect(decide({ passoutYear: '2026', qualification: 'B.Tech Chemical' }).priority).toBe('cold');
    expect(decide({ passoutYear: '2026', qualification: 'B.A' }).priority).toBe('cold');
    expect(decide({ passoutYear: '2026', qualification: 'Diploma' }).priority).toBe('cold');
  });
  it('missing details → Warm; but a known fact that rules it out → Cold', () => {
    expect(decide({}).priority).toBe('warm');                                      // a website enquiry
    expect(decide({}, ['Java Full Stack']).priority).toBe('warm');
    expect(decide({ passoutYear: '2026' }).priority).toBe('warm');                  // degree not known
    expect(decide({ qualification: 'B.Tech CSE' }).priority).toBe('warm');          // year not known
    expect(decide({ passoutYear: '2026', qualification: 'B.Sc' }).priority).toBe('warm'); // subject not known
    expect(decide({ passoutYear: '2021' }).priority).toBe('cold');                  // year alone rules it out
    expect(decide({ qualification: 'MBA' }).priority).toBe('cold');                 // degree alone rules it out
  });
  it('the years are settings', () => {
    const s = { ...DEFAULT_PRIORITY_RULES, hotYears: [2027, 2028], warmYears: [2026] };
    expect(decidePriority(lead({ passoutYear: '2028', qualification: 'MCA' }), s, OFFERED).priority).toBe('hot');
    expect(decidePriority(lead({ passoutYear: '2026', qualification: 'MCA' }), s, OFFERED).priority).toBe('warm');
    expect(decidePriority(lead({ passoutYear: '2025', qualification: 'MCA' }), s, OFFERED).priority).toBe('cold');
  });
  it('the reason says what was read', () => {
    const d = decide(btech, ['Data Analytics']);
    expect(d.reason).toBe('Recent passout with the right degree — passed out 2026 · B.Tech / B.E · asked about Data Analytics (we offer it)');
    expect(d.facts).toEqual({ year: 2026, degree: 'B.Tech / B.E', branch: null, course: 'Data Analytics', courseOffered: true });
  });
});
