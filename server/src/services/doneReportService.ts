import mongoose from 'mongoose';
import Batch from '../models/Batch';
import AssessmentSchedule from '../models/AssessmentSchedule';

/**
 * "Done / Not done" for one assignment or quiz (Assignment Reports and Quiz Reports tabs, 2026-12-15).
 * Like the Communication / Thinking Lab day report: who has submitted and who has not, per
 * batch, so staff can copy the names into the batch's WhatsApp group.
 *
 * Who it was given to and what counts as submitted come from the existing screens (assignment
 * Completion tab, quiz "Not attempted"), so the numbers agree with them. Read only.
 *   - done      = at least one submitted try (owner decision: one try is enough, pass or not)
 *   - not done  = never submitted; `started` when a try is open
 *   - late      = submitted after the due date of the student's batch (its schedule), else the
 *                 item's own due date
 */

export interface StudentState { done: boolean; started: boolean; submittedAt?: Date | null; lateFlag?: boolean }

export interface DoneReportRow {
  _id: string; name: string; email: string; batchId: string | null; batchName: string;
  submittedAt?: Date | null; late?: boolean; started?: boolean;
}

export interface DoneReport {
  item: { _id: string; title: string; kind: 'assignment' | 'quiz'; dueDate: Date | null };
  batches: { _id: string; name: string; total: number; done: number }[];
  done: DoneReportRow[];
  notDone: DoneReportRow[];
}

const name = (s: any) => `${s.firstName || ''} ${s.lastName || ''}`.trim() || s.email || 'Student';

export async function buildDoneReport(opts: {
  tenantId: string;
  kind: 'assignment' | 'quiz';
  item: { _id: any; title: string; dueDate?: Date | null };
  students: any[];
  states: Map<string, StudentState>;
}): Promise<DoneReport> {
  const { tenantId, kind, item, students, states } = opts;
  const batchIds = [...new Set(students.map((s) => (s.batchId ? String(s.batchId) : '')).filter(Boolean))];
  const [batches, schedules] = await Promise.all([
    Batch.find({ _id: { $in: batchIds.filter((id) => mongoose.isValidObjectId(id)) } }).select('name').lean(),
    AssessmentSchedule.find({ tenantId: String(tenantId), contentType: kind, contentId: item._id, status: 'active', batchId: { $ne: null } })
      .select('batchId dueAt').lean(),
  ]);
  const batchName = new Map((batches as any[]).map((b) => [String(b._id), String(b.name || 'Batch')]));
  const dueByBatch = new Map((schedules as any[]).filter((s) => s.dueAt).map((s) => [String(s.batchId), new Date(s.dueAt)]));
  const itemDue = item.dueDate ? new Date(item.dueDate) : null;

  const done: DoneReportRow[] = [];
  const notDone: DoneReportRow[] = [];
  const perBatch = new Map<string, { total: number; done: number }>();
  for (const s of students) {
    const bid = s.batchId ? String(s.batchId) : null;
    const row: DoneReportRow = {
      _id: String(s._id), name: name(s), email: s.email || '', batchId: bid,
      batchName: bid ? batchName.get(bid) || 'Batch' : 'No batch',
    };
    const key = bid || '';
    const pb = perBatch.get(key) || { total: 0, done: 0 };
    pb.total++;
    const st = states.get(String(s._id));
    if (st?.done) {
      pb.done++;
      const due = (bid && dueByBatch.get(bid)) || itemDue;
      row.submittedAt = st.submittedAt || null;
      row.late = !!st.lateFlag || !!(due && st.submittedAt && new Date(st.submittedAt).getTime() > due.getTime());
      done.push(row);
    } else {
      row.started = !!st?.started;
      notDone.push(row);
    }
    perBatch.set(key, pb);
  }
  const byName = (a: DoneReportRow, b: DoneReportRow) => a.batchName.localeCompare(b.batchName) || a.name.localeCompare(b.name);
  done.sort(byName); notDone.sort(byName);
  return {
    item: { _id: String(item._id), title: item.title, kind, dueDate: itemDue },
    batches: [...perBatch.entries()]
      .map(([id, c]) => ({ _id: id, name: id ? batchName.get(id) || 'Batch' : 'No batch', ...c }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    done,
    notDone,
  };
}
