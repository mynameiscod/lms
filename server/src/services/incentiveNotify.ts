import Employee from '../models/Employee';

/**
 * Sales incentives: bell notifications to the people in a program (their portal login). Never throws —
 * a notification that fails must not undo an approval or a payment.
 */

export const PORTAL_LINK = '/employee#incentives';

export async function notifyEmployees(tenantId: any, employeeIds: any[], title: string, body: string) {
  try {
    const ids = [...new Set(employeeIds.filter(Boolean).map(String))];
    if (!ids.length) return;
    const emps: any[] = await Employee.find({ _id: { $in: ids }, userId: { $type: 'objectId' }, status: { $ne: 'exited' } }).select('userId').lean();
    const userIds = emps.map((e) => String(e.userId));
    if (!userIds.length) return;
    const { createNotifications } = await import('../notifications/notificationService');
    await createNotifications(String(tenantId), userIds, 'general', title, body, PORTAL_LINK);
  } catch (e: any) {
    console.error('[incentives] notify failed', e?.message);
  }
}

export const rupees = (n: number) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

export function monthName(m: string): string {
  if (!/^\d{4}-\d{2}$/.test(m || '')) return m;
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}
