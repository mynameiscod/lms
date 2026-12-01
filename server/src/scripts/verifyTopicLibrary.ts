/**
 * Proves a Topic Library track before it is seeded. Nothing here touches the database.
 *
 *   npx ts-node src/scripts/verifyTopicLibrary.ts java-full-stack [moduleCode] [TOPIC_A,TOPIC_B]
 *
 * Quizzes:     15 questions, 5 easy / 7 medium / 3 hard, four distinct options, an explanation,
 *              no repeated question in the track, and the right answer not piled on one position.
 * Web:         the checklist is valid, the reference solution passes every check, the starter does not.
 * Coding:      ≥ 4 tests (some hidden); the reference solution passes every test — Java compiled with
 *              `javac --release 15` (production runs Java 15), JavaScript run with node and the same
 *              prompt() shim assignments use; the Java starter compiles.
 * SQL:         the solution's sqlite output equals the stated output.
 * Project:     deliverables, and a rubric that adds up to the points.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { TRACKS } from '../seeds/topicLibrary';
import { LibTopic, LibTrack } from '../seeds/topicLibrary/types';
import { evaluateWebChecks, requirementProblem } from '../services/webAssignment/webChecks';
import { fillTokens, readAsset, IMG_TOKEN } from '../seeds/topicLibrary/webDesign';

const JS_PRELUDE = `globalThis.prompt=(function(){var L=null,i=0;return function(){if(L===null){var r='';try{r=require('fs').readFileSync(0,'utf8')}catch(e){r=''}r=String(r).replace(/\\r\\n?/g,'\\n').replace(/\\n+$/,'');L=r.length?r.split('\\n'):[]}if(i>=L.length){throw new Error('asked for more input than given')}return String(L[i++])}})();`;

const JDK = process.env.JDK_HOME || 'C:/Program Files/Java/jdk-19';
const javac = path.join(JDK, 'bin', 'javac');
const java = path.join(JDK, 'bin', 'java');

/** The runner's 'lenient' comparison: trailing spaces, line endings and repeated spaces ignored. */
const lenient = (s: string) => String(s || '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim().replace(/[ \t]+/g, ' ')).join('\n').replace(/\n+$/, '').trim();

const problems: string[] = [];
let TRACK_ASSETS = '';
const fail = (where: string, msg: string) => problems.push(`✗ ${where}: ${msg}`);

function checkQuiz(where: string, t: LibTopic, seen: Map<string, string>) {
  const qs = t.quiz?.questions || [];
  if (qs.length !== 15) fail(where, `quiz has ${qs.length} questions, needs 15`);
  const lv = { easy: 0, medium: 0, hard: 0 } as Record<string, number>;
  const pos = [0, 0, 0, 0];
  qs.forEach((q, i) => {
    const w = `${where} Q${i + 1}`;
    lv[q.level] = (lv[q.level] || 0) + 1;
    if (!q.q?.trim()) fail(w, 'empty question');
    if (!Array.isArray(q.options) || q.options.length !== 4) fail(w, 'needs exactly 4 options');
    else {
      if (q.options.some((o) => !String(o).trim())) fail(w, 'empty option');
      if (new Set(q.options.map((o) => String(o).trim().toLowerCase())).size !== 4) fail(w, 'repeated option');
    }
    if (!(q.answer >= 0 && q.answer <= 3 && Number.isInteger(q.answer))) fail(w, `answer ${q.answer} is not 0–3`);
    else pos[q.answer]++;
    if (!q.why || q.why.trim().length < 20) fail(w, 'explanation missing or too short');
    if ((q.q.match(/```/g) || []).length % 2) fail(w, 'unclosed ``` code fence');
    const key = q.q.replace(/\s+/g, ' ').trim().toLowerCase();
    if (seen.has(key)) fail(w, `same question as ${seen.get(key)}`); else seen.set(key, w);
  });
  if (lv.easy !== 5 || lv.medium !== 7 || lv.hard !== 3) fail(where, `levels are ${lv.easy}/${lv.medium}/${lv.hard}, need 5 easy / 7 medium / 3 hard`);
  if (Math.max(...pos) > 6) fail(where, `answer positions ${pos.join('/')} — one position holds too many right answers`);
  return pos;
}

function run(cmd: string, args: string[], input: string, cwd: string) {
  return spawnSync(cmd, args, { input, cwd, encoding: 'utf8', timeout: 20000 });
}

function checkCoding(where: string, a: any) {
  const tests = a.tests || [];
  if (tests.length < 4) fail(where, `${tests.length} tests, needs at least 4`);
  if (!tests.some((t: any) => t.hidden)) fail(where, 'no hidden test');
  if (tests.filter((t: any) => !t.hidden).length < 2) fail(where, 'needs at least 2 visible tests');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tlib-'));
  try {
    if (a.language === 'java') {
      for (const [label, code] of [['starter', a.starter], ['solution', a.solution]] as const) {
        const sub = path.join(dir, label); fs.mkdirSync(sub);
        const cls = (/public\s+class\s+(\w+)/.exec(code) || [])[1] || 'Main';
        fs.writeFileSync(path.join(sub, `${cls}.java`), code);
        const c = run(javac, ['--release', '15', '-encoding', 'UTF-8', `${cls}.java`], '', sub);
        if (c.status !== 0) { fail(where, `${label} does not compile on Java 15:\n${(c.stderr || c.stdout || '').slice(0, 600)}`); continue; }
        if (label === 'solution') {
          tests.forEach((t: any, i: number) => {
            const r = run(java, ['-cp', '.', cls], t.input, sub);
            if (lenient(r.stdout) !== lenient(t.output)) fail(where, `test ${i + 1} fails: expected ${JSON.stringify(t.output)} got ${JSON.stringify(r.stdout)} ${r.stderr ? `stderr ${r.stderr.slice(0, 300)}` : ''}`);
          });
        }
      }
    } else if (a.language === 'javascript') {
      const file = path.join(dir, 'main.js');
      fs.writeFileSync(file, `${JS_PRELUDE}\n${a.solution}`);
      tests.forEach((t: any, i: number) => {
        const r = run(process.execPath, [file], t.input, dir);
        if (lenient(r.stdout) !== lenient(t.output)) fail(where, `test ${i + 1} fails: expected ${JSON.stringify(t.output)} got ${JSON.stringify(r.stdout)} ${r.stderr ? `stderr ${r.stderr.slice(0, 300)}` : ''}`);
      });
    } else fail(where, `unknown language ${a.language}`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function checkSql(where: string, a: any) {
  // Production's runner is sqlite 3.36: no RIGHT/FULL JOIN (3.39+). This machine's sqlite is newer
  // and would accept them, so they are refused here rather than failing on the server.
  if (/\b(RIGHT|FULL)\s+(OUTER\s+)?JOIN\b/i.test(a.solution || '')) fail(where, 'RIGHT/FULL JOIN does not exist in production sqlite 3.36');
  // sqlite3's CLI prints each SELECT's rows, columns joined by |, NULL as empty. executescript cannot
  // return rows, so statements are run one by one (split on ; outside quotes).
  const script = `
import sqlite3, sys
src = sys.stdin.read()
stmts, cur, q = [], '', None
for ch in src:
    cur += ch
    if q:
        if ch == q: q = None
    elif ch in "'\\"": q = ch
    elif ch == ';':
        stmts.append(cur); cur = ''
if cur.strip(): stmts.append(cur)
con = sqlite3.connect(':memory:')
out = []
def fmt(v):
    if v is None: return ''
    if isinstance(v, float) and v.is_integer(): return str(v)
    return str(v)
for s in stmts:
    lines = [l for l in s.split('\\n') if not l.strip().startswith('--')]
    body = '\\n'.join(lines).strip()
    if not body or body == ';': continue
    c = con.execute(body)
    if c.description:
        for row in c.fetchall(): out.append('|'.join(fmt(v) for v in row))
print('\\n'.join(out))
`;
  const r = spawnSync('python', ['-I', '-c', script], { input: `${a.setup}\n${a.solution}`, encoding: 'utf8', timeout: 20000 });
  if (r.status !== 0) { fail(where, `solution fails in sqlite: ${(r.stderr || '').slice(0, 400)}`); return; }
  if (lenient(r.stdout) !== lenient(a.output)) fail(where, `sqlite output differs:\nexpected ${JSON.stringify(a.output)}\ngot      ${JSON.stringify(r.stdout)}`);
}

function checkTopic(where: string, t: LibTopic, seen: Map<string, string>) {
  if (!t.code || !/^[A-Z0-9_]+$/.test(t.code)) fail(where, `topic code "${t.code}" must be A–Z, 0–9, _`);
  if (!t.tech) fail(where, 'no tech');
  const pos = checkQuiz(where, t, seen);
  let a: any = t.assignment;
  if (!a) { fail(where, 'no assignment'); return pos; }
  const aw = `${where} [${a.type}]`;
  if (!a.title?.trim() || !a.description?.trim() || !(a.points > 0)) fail(aw, 'title, description and points are required');
  if (a.type === 'web') {
    // {{img:key}} → a stand-in uploaded-asset link, the shape the seed will write.
    const urls: Record<string, string> = {};
    (a.images || []).forEach((img: any, i: number) => {
      urls[img.key.toLowerCase()] = `/public/assignment-assets/000000000000000000000ca7/${String(i + 1).padStart(24, 'a')}.webp`;
      if (!readAsset(TRACK_ASSETS, `images/${img.file}`)) fail(aw, `image file images/${img.file} is missing`);
    });
    const used = new Set<string>();
    const scan = (txt: string) => { for (const m of String(txt || '').matchAll(IMG_TOKEN)) used.add(m[1].toLowerCase()); };
    [...(a.solution || []), ...(a.starter || [])].forEach((f: any) => scan(f.code)); (a.checks || []).forEach((c: any) => scan(c.value));
    used.forEach((k) => { if (!urls[k]) fail(aw, `{{img:${k}}} is used but no image has key "${k}"`); });
    (a.images || []).forEach((img: any) => { if (!(a.solution || []).some((f: any) => String(f.code).toLowerCase().includes(`{{img:${img.key.toLowerCase()}}}`))) fail(aw, `image "${img.key}" is listed but the solution never uses it`); });
    a = { ...a,
      solution: (a.solution || []).map((f: any) => ({ ...f, code: fillTokens(f.code, urls) })),
      starter: (a.starter || []).map((f: any) => ({ ...f, code: fillTokens(f.code, urls) })),
      checks: (a.checks || []).map((c: any) => (c.value ? { ...c, value: fillTokens(c.value, urls) } : c)) };
    const reqs = (a.checks || []).map((c: any, i: number) => ({ id: `r${i + 1}`, ...c }));
    const p = requirementProblem(reqs);
    if (p) fail(aw, p);
    if (reqs.length < 4) fail(aw, `only ${reqs.length} checks`);
    const sol = evaluateWebChecks({ stack: a.stack, files: a.solution, requirements: reqs });
    sol.filter((r) => !r.passed).forEach((r) => fail(aw, `solution fails check "${r.text}" (${r.detail})`));
    const st = evaluateWebChecks({ stack: a.stack, files: a.starter, requirements: reqs });
    const earned = st.filter((r) => r.passed).reduce((s, r) => s + r.points, 0);
    const total = st.reduce((s, r) => s + r.points, 0);
    if (total && earned / total > 0.34) fail(aw, `the starter already earns ${earned} of ${total} checklist points`);
    if (!(a.rubric || []).length) fail(aw, 'no rubric');
  } else if (a.type === 'coding') checkCoding(aw, a);
  else if (a.type === 'sql') checkSql(aw, a);
  else if (a.type === 'project') {
    if ((a.deliverables || []).length < 2) fail(aw, 'needs at least 2 deliverables');
    const sum = (a.rubric || []).reduce((s: number, r: any) => s + r.points, 0);
    if (sum !== a.points) fail(aw, `rubric adds up to ${sum}, points are ${a.points}`);
  } else fail(aw, 'unknown assignment type');
  return pos;
}

function main() {
  const [key, onlyModule, onlyTopicsArg] = process.argv.slice(2);
  const onlyTopics = onlyTopicsArg ? new Set(onlyTopicsArg.split(',').map((x) => x.trim())) : null;
  const track: LibTrack | undefined = (TRACKS as any)[key];
  if (!track) { console.error(`Unknown track "${key}". Known: ${Object.keys(TRACKS).join(', ')}`); process.exit(1); }
  TRACK_ASSETS = track.assets || track.code.toLowerCase();
  const seen = new Map<string, string>();
  const codes = new Set<string>();
  const pos = [0, 0, 0, 0];
  let topics = 0;
  const types: Record<string, number> = {};
  for (const m of track.modules) {
    if (onlyModule && m.code !== onlyModule) continue;
    for (const t of m.topics) {
      if (onlyTopics && !onlyTopics.has(t.code)) continue;
      const where = `${m.code}.${t.code}`;
      if (codes.has(where)) fail(where, 'duplicate topic code'); codes.add(where);
      const p = checkTopic(where, t, seen);
      p.forEach((n, i) => { pos[i] += n; });
      topics++;
      types[(t.assignment as any)?.type] = (types[(t.assignment as any)?.type] || 0) + 1;
    }
  }
  console.log(`${track.title}${onlyModule ? ` / ${onlyModule}` : ''}: ${topics} topics, ${topics * 15} questions, assignments ${JSON.stringify(types)}, answer positions ${pos.join('/')}`);
  if (problems.length) { console.log(problems.join('\n')); console.log(`\n${problems.length} problem(s).`); process.exit(1); }
  console.log('✅ All checks pass.');
}

main();
