import React, { useEffect, useState } from 'react';
import { hmsClassApi, HmsClass } from '../../api';
import { codingPracticeApi, LearnerSetSummary } from '../../api/problemSetApi';
import { communicationApi } from '../../api/communicationApi';
import { interviewHubApi } from '../../api/interviewHubApi';
import { thinkingLabApi } from '../../api/thinkingLabApi';
import PracticeTodayCard from '../../components/practice/PracticeTodayCard';
import { Bar, Box, Empty, Figures, Icon, Page, Strip, Tone, clock, day, daysTo, whenWord } from '../../components/studentUi';
import { useStudentFeatures } from '../../contexts/StudentFeaturesContext';
import './StudentDashboard.css';

interface Props {
  firstName: string;
  data: any;
  attendance: any;
  todayPlan: any;
  allDeadlines: any[];
  quizAvg: number | null;
  navigate: (to: string) => void;
}

/** The LMS student's home. It answers, in order: what do I do now, what is due, how am I doing. */

const LESSON: Record<string, string> = {
  video: 'Video', notes: 'Notes', interactive_lesson: 'Interactive lesson', interactive_activity: 'Activity',
  tech_qa: 'Technical Q&A', behavioral_qa: 'Behavioural Q&A', practice_coding: 'Coding practice', practice_theory: 'Practice', aptitude: 'Aptitude',
};
const KIND: Record<string, { icon: string; verb: string; label: string }> = {
  content: { icon: 'book-open', verb: 'Open', label: 'Lesson' },
  quiz: { icon: 'list-check', verb: 'Start', label: 'Quiz' },
  assignment: { icon: 'clipboard', verb: 'Open', label: 'Assignment' },
  snippet: { icon: 'code', verb: 'Solve', label: 'Code snippet' },
  codeSnippet: { icon: 'code', verb: 'Solve', label: 'Code snippet' },
  mockInterview: { icon: 'microphone', verb: 'Open', label: 'Mock interview' },
};
const LEVELS = ['Beginner', 'Explorer', 'Code Explorer', 'Problem Solver', 'Analyst', 'Strategist', 'Master'];
const XP_PER_LEVEL = 250; // the server's own step

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const bareTitle = (t?: string) => String(t || '').replace(/^\s*day\s*\d+\s*[:\-–—]\s*/i, '');
const dueWord = (n: number) => (n <= 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : `${n} days left`);
const share = (a = 0, b = 0) => (b ? Math.round((a / b) * 100) : 0);
const toneOf = (v: number): Tone => (v >= 75 ? 'ok' : v >= 50 ? 'warn' : 'bad');

/** The class that is on now, else the next one still to come. */
const nextClassOf = (list: HmsClass[]) => list.find((c) => c.status === 'live')
  || list.filter((c) => c.status === 'scheduled' && +new Date(c.scheduledAt) + c.durationMin * 60000 > Date.now())
    .sort((a, b) => +new Date(a.scheduledAt) - +new Date(b.scheduledAt))[0] || null;

/** The open set that closes first and still has something to solve. */
const nextSetOf = (list: LearnerSetSummary[]) => list
  .filter((s) => s.status !== 'closed' && s.solved < s.problemCount && (s.allowLate || !s.dueAt || +new Date(s.dueAt) > Date.now()))
  .sort((a, b) => +new Date(a.dueAt || '9999') - +new Date(b.dueAt || '9999'))[0] || null;

const leaderboard = async () => {
  const token = localStorage.getItem('token'); const tenant = localStorage.getItem('tenantId');
  const r = await fetch(`${process.env.REACT_APP_API_URL || '/api/v1'}/lab-tracks/leaderboard?limit=3`, { headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(tenant && { 'X-Tenant-Id': tenant }) } });
  return r.ok ? (await r.json())?.data : null;
};

const StudentDashboard: React.FC<Props> = ({ firstName, data, attendance, todayPlan, allDeadlines, quizAvg, navigate }) => {
  const { isFeatureEnabled } = useStudentFeatures();
  const [klass, setKlass] = useState<HmsClass | null>(null);
  const [klassState, setKlassState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [set, setSet] = useState<LearnerSetSummary | null>(null);
  const [talk, setTalk] = useState<any>(null);
  const [think, setThink] = useState<any>(null);
  const [game, setGame] = useState<any>(null);
  const [board, setBoard] = useState<any>(null);
  const [prep, setPrep] = useState<any>(null);

  const live = isFeatureEnabled('liveClasses');
  const coding = isFeatureEnabled('codingPractice');
  const speaking = isFeatureEnabled('aiCommunicationLab');
  const thinking = isFeatureEnabled('thinkingLab');
  const drives = isFeatureEnabled('drives');
  // Every block is optional: one that fails or has nothing to say is simply not drawn.
  useEffect(() => {
    let alive = true;
    const put = (p: Promise<any>, f: (v: any) => void) => { p.then((v) => { if (alive) f(v); }).catch(() => undefined); };
    // The class box is always drawn, so it must not say "none" when the list never arrived.
    if (live) {
      hmsClassApi.list()
        .then((r) => { if (alive) { setKlass(nextClassOf(r?.data || [])); setKlassState('ready'); } })
        .catch(() => { if (alive) setKlassState('failed'); });
    }
    if (coding) put(codingPracticeApi.sets(), (r) => setSet(nextSetOf(r)));
    if (speaking) put(communicationApi.coach(), setTalk);
    if (thinking) put(thinkingLabApi.getToday(), (r) => setThink(r?.empty ? null : r?.challenge || null));
    if (drives) put(interviewHubApi.prepList(), (r) => setPrep(r[0] || null));
    put(thinkingLabApi.stats(), setGame);
    put(leaderboard(), setBoard);
    return () => { alive = false; };
  }, [live, coding, speaking, thinking, drives]);

  const stats = data?.stats || {};
  const items: any[] = todayPlan?.items || [];
  const left = items.filter((i) => !i.isCompleted).length;
  const total: number = todayPlan?.totalDays || 0;
  const doneDays: number[] = todayPlan?.completedDays || [];
  const dayNo = todayPlan?.dayNumber;
  const planPath = todayPlan ? `/my-learning/${todayPlan.enrollmentId}/day/${dayNo}` : '/my-learning';
  const title = bareTitle(todayPlan?.dayTitle || todayPlan?.topic?.title);
  const activity: any[] = (data?.recentActivity || []).slice(0, 4);

  const attPct = attendance?.attendancePercentage || 0;
  const attDays = (attendance?.totalPresent || 0) + (attendance?.totalAbsent || 0);
  const standing = [
    isFeatureEnabled('attendance') && { label: 'Attendance', value: attDays ? `${attPct}%` : '—', note: attDays ? `${attendance.totalPresent} present, ${attendance.totalAbsent} absent` : 'No classes marked yet', pct: attPct, tone: toneOf(attPct), to: '/my-attendance' },
    isFeatureEnabled('assignments') && { label: 'Assignments', value: `${stats.completedAssignments ?? 0} of ${stats.totalAssignments ?? 0}`, note: stats.pendingAssignments ? `${stats.pendingAssignments} still to submit` : 'Nothing pending', pct: share(stats.completedAssignments, stats.totalAssignments), tone: '' as Tone, to: '/assignments' },
    isFeatureEnabled('quizzes') && { label: 'Quiz average', value: quizAvg === null ? '—' : `${quizAvg}%`, note: quizAvg === null ? 'Take your first quiz' : `${stats.completedQuizzes} ${stats.completedQuizzes === 1 ? 'quiz' : 'quizzes'} taken`, pct: quizAvg || 0, tone: toneOf(quizAvg || 0), to: '/quizzes' },
    total > 0 && { label: 'Course', value: `${share(doneDays.length, total)}%`, note: `${doneDays.length} of ${total} days finished`, pct: share(doneDays.length, total), tone: '' as Tone, to: `/my-learning/${todayPlan.enrollmentId}/journey` },
  ].filter(Boolean) as { label: string; value: string; note: string; pct: number; tone: Tone; to: string }[];

  // What to practise besides the day's lessons: only what this student really has.
  const talkDone = talk && talk.mode !== 'baseline' && talk.totalSteps > 0 && talk.stepsDone >= talk.totalSteps;
  const practice = [
    set && { icon: 'laptop-code', title: set.title, sub: `${set.solved} of ${set.problemCount} problems solved${set.dueAt ? `, due ${whenWord(set.dueAt).replace(/^To/, 'to')}` : ''}`, go: set.solved ? 'Continue' : 'Start', to: `/coding-practice/${set._id}${set.next ? `/${set.next._id}` : ''}`, done: false },
    talk && { icon: 'microphone-lines', title: 'Speaking practice', sub: talk.mode === 'baseline' ? `Find your starting point: ${talk.baselineAreasDone} of 4 questions answered` : talkDone ? "Today's session is finished" : `${talk.stepsDone} of ${talk.totalSteps} steps done today`, go: talkDone ? 'Review' : 'Start', to: '/ai-communication-lab', done: talkDone },
    think?.problem && { icon: 'brain', title: think.problem.title, sub: `Today's thinking challenge, ${think.problem.xp} XP`, go: think.status === 'solved' ? 'Review' : 'Solve', to: '/thinking-lab', done: think.status === 'solved' },
    prep && { icon: 'building', title: `${prep.companyName} prep pack`, sub: prep.driveDate ? `Drive on ${day(prep.driveDate)}. See what they asked before.` : 'See what they asked the candidates before you.', go: 'Open', to: `/drives/${prep.driveId}/prep`, done: false },
  ].filter(Boolean) as { icon: string; title: string; sub: string; go: string; to: string; done: boolean }[];

  const xp = game?.xpTotal ?? 0;
  const level = game?.level ?? 1;
  const onAir = klass?.status === 'live';

  return (
    <Page className="sdb">
      <section className="sdb-hero">
        <div className="sdb-hero-main">
          <span className="sdb-date">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <h1>{greeting()}, {firstName}</h1>
          {todayPlan ? (
            <>
              <p>Day {dayNo}{title ? `: ${title}` : ''}. {items.length === 0 ? 'Nothing is planned for this day.' : left === 0 ? 'You have finished everything for this day.' : `${left} of ${items.length} ${items.length === 1 ? 'task' : 'tasks'} left.`}</p>
              <div className="sdb-hero-act">
                <button type="button" className="su-btn on-navy" onClick={() => navigate(planPath)}>{left === 0 && items.length ? 'Review' : left < items.length ? 'Continue' : 'Start'} day {dayNo} <Icon name="arrow-right" /></button>
                <button type="button" className="sdb-ghost" onClick={() => navigate(`/my-learning/${todayPlan.enrollmentId}/journey`)}>See all days</button>
              </div>
            </>
          ) : <p>You are not in a learning plan yet. Once your institute adds you, each day's lessons appear here.</p>}
        </div>
        {live && (
          <div className={`sdb-class ${onAir ? 'live' : ''}`}>
            <span className="sdb-class-k">{onAir ? <><i /> Live now</> : 'Next class'}</span>
            {klass ? (
              <>
                <b>{klass.title}</b>
                <span className="sdb-class-s">{onAir ? `With ${klass.instructorName}` : `${whenWord(klass.scheduledAt)}, ${clock(klass.scheduledAt)} with ${klass.instructorName}`}</span>
                <button type="button" className={onAir ? 'su-btn on-navy' : 'sdb-ghost'} onClick={() => navigate(onAir ? `/hms-classes/${klass._id}/room` : '/hms-classes')}>{onAir ? 'Join class' : 'All classes'}</button>
              </>
            ) : klassState === 'ready' ? <><b>No class scheduled</b><span className="sdb-class-s">New classes show here as soon as they are added.</span></>
              : klassState === 'loading' ? <span className="sdb-class-s" role="status">Loading your classes</span>
                : <><b>Could not load your classes</b><button type="button" className="sdb-ghost" onClick={() => navigate('/hms-classes')}>Open live classes</button></>}
          </div>
        )}
        {total > 0 && (
          <div className="sdb-days">
            <div><span>{todayPlan.curriculumTitle || 'Your course'}</span><span>{doneDays.length} of {total} days done</span></div>
            <Strip label={`${doneDays.length} of ${total} days finished`} steps={Array.from({ length: total }, (_, i) => (doneDays.includes(i + 1) ? 'done' : i + 1 === dayNo ? 'now' : ''))} />
          </div>
        )}
      </section>

      {standing.length > 0 && <Figures label="How you are doing" items={standing.map(({ to, ...s }) => ({ ...s, onClick: () => navigate(to) }))} />}

      <div className="sdb-cols">
        <div className="sdb-col">
          <Box title="Today's plan" className="sdb-first" side={todayPlan && <span>Day {dayNo}{todayPlan.dayDate ? `, ${day(todayPlan.dayDate)}` : ''}</span>}>
            {items.length === 0 ? <Empty slim icon="calendar-check" title="Nothing planned for today"><p>{todayPlan ? 'Use the time to catch up on anything due.' : 'You are not in a learning plan yet.'}</p></Empty> : (
              <ul className="su-rows">
                {items.map((it, i) => {
                  const kind = it.kind || 'content';
                  const inPerson = kind === 'mockInterview' && (it.sourceModel === 'physical' || it.moduleStatus === 'in_person');
                  const k = KIND[kind] || KIND.content;
                  const what = [
                    it.slot && it.slot !== 'anytime' && it.slot.charAt(0).toUpperCase() + it.slot.slice(1),
                    inPerson ? 'Mock interview in person' : kind === 'content' ? LESSON[it.contentType] || 'Lesson' : k.label,
                    kind === 'content' && it.estimatedDuration && `${it.estimatedDuration} min`,
                  ].filter(Boolean).join(', ');
                  return (
                    <li key={it._id || i} className={`su-row sdb-item ${it.isCompleted ? 'is-done' : ''}`}>
                      <span className={`su-ic ${it.isCompleted ? 'ok' : kind === 'content' ? 'teal' : ''}`}><Icon name={it.isCompleted ? 'check' : it.contentType === 'video' ? 'play' : k.icon} /></span>
                      <span className="su-row-main"><span className="su-row-t">{it.content?.title || it.contentTitle || 'Activity'}</span><span className="su-row-s">{what}</span></span>
                      {it.isCompleted ? <span className="su-due ok">Done</span>
                        : <button type="button" className="su-btn small quiet" onClick={() => navigate(kind === 'content' ? planPath : it.launchPath || '/my-tasks')}>{inPerson ? 'Details' : k.verb}</button>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Box>

          {practice.length > 0 && (
            <Box title="Practise next">
              <ul className="su-rows">
                {practice.map((p) => (
                  <li key={p.to}>
                    <button type="button" className="su-row sdb-item" onClick={() => navigate(p.to)}>
                      <span className={`su-ic ${p.done ? 'ok' : ''}`}><Icon name={p.done ? 'check' : p.icon} /></span>
                      <span className="su-row-main"><span className="su-row-t">{p.title}</span><span className="su-row-s">{p.sub}</span></span>
                      <span className="su-link">{p.go} <Icon name="arrow-right" /></span>
                    </button>
                  </li>
                ))}
              </ul>
            </Box>
          )}

          {activity.length > 0 && (
            <Box title="Recent results">
              <ul className="su-rows">
                {activity.map((a) => ({ ...a, score: a.type === 'quiz' ? a.percentage : a.score })).map((a, i) => (
                  <li key={i} className="su-row">
                    <span className="su-row-main"><span className="su-row-t">{a.title}</span><span className="su-row-s">{(KIND[a.type] || KIND.content).label}{a.timestamp ? `, ${day(a.timestamp)}` : ''}</span></span>
                    {typeof a.score === 'number' ? <b className="sdb-score">{Math.round(a.score)}{a.type === 'quiz' ? '%' : <small> marks</small>}</b> : <span className="su-tag">Submitted</span>}
                  </li>
                ))}
              </ul>
            </Box>
          )}

          {game && (
            <Box title="Your progress" side={board?.me?.rank ? <span>Rank {board.me.rank} of {board.me.of}</span> : undefined}>
              <div className="sdb-level">
                <div><b>Level {level}</b><span>{LEVELS[Math.min(Math.max(level - 1, 0), LEVELS.length - 1)]}</span></div>
                <Bar pct={((xp - (level - 1) * XP_PER_LEVEL) / XP_PER_LEVEL) * 100} label={`${xp} XP`} />
                <small>{xp.toLocaleString('en-IN')} XP, {Math.max(0, level * XP_PER_LEVEL - xp).toLocaleString('en-IN')} more to level {level + 1}</small>
              </div>
              <dl className="sdb-facts">
                <div><dt>Day streak</dt><dd>{game.streak ?? 0}</dd></div>
                <div><dt>Best streak</dt><dd>{game.longestStreak ?? 0}</dd></div>
                <div><dt>Badges</dt><dd>{game.badgeCount ?? 0}</dd></div>
              </dl>
              {board?.top?.length > 0 && (
                <>
                  <h3 className="sdb-top-h">Top performers</h3>
                  <ol className="sdb-top">
                    {board.top.map((r: any) => <li key={r.rank}><i>{r.rank}</i><span>{r.name}</span><b>{(r.xp || 0).toLocaleString('en-IN')} XP</b></li>)}
                  </ol>
                </>
              )}
            </Box>
          )}
        </div>

        <div className="sdb-col">
          <PracticeTodayCard />

          <Box title="Due next" className="sdb-second" side={<button type="button" className="su-link" onClick={() => navigate('/my-tasks')}>All tasks</button>}>
            {allDeadlines.length === 0 ? <Empty slim icon="circle-check" title="Nothing due soon"><p>You are up to date.</p></Empty> : (
              <ul className="su-rows">
                {allDeadlines.map((d) => {
                  const n = d.due ? Math.max(0, daysTo(d.due)) : d.daysLeft;
                  const to = d.kind === 'assignment' ? `/assignments/${d._id}/workspace` : d.kind === 'quiz' ? `/quiz/${d._id}/take` : '/coding-snippets';
                  return (
                    <li key={`${d.kind}${d._id}`}>
                      <button type="button" className="su-row" onClick={() => navigate(to)}>
                        <span className="su-row-main"><span className="su-row-t">{d.title}</span><span className="su-row-s">{KIND[d.kind].label}{d.due ? `, ${day(d.due)}` : ''}</span></span>
                        <span className={`su-due ${n <= 1 ? 'bad' : n <= 3 ? 'warn' : ''}`}>{dueWord(n)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Box>
        </div>
      </div>
    </Page>
  );
};

export default StudentDashboard;
