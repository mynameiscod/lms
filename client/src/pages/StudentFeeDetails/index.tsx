import React, { useCallback, useEffect, useState } from 'react';
import { seatReservationApi } from '../../api';
import { feeApi } from '../../api/feeApi';
import { paymentApi, payFeeCheckout, FeeInfo } from '../../api/paymentApi';
import { useStudentFeatures } from '../../contexts/StudentFeaturesContext';
import { Bar, Box, Empty, Head, Icon, Loading, Note, Page, Tone, daysTo, longDay, rupees } from '../../components/studentUi';
import './StudentFeeDetails.css';

interface Reservation {
  _id: string; courseName: string; batchName?: string; seatNumber?: string; discountAmount: number; discountReason?: string;
  finalPrice: number; paidAmount: number; balanceAmount: number; status: string; reservedAt: string; notes?: string;
  demoEnabled?: boolean; demoEndDate?: string; demoStatus?: string;
  payments: { _id: string; amount: number; method: string; transactionId?: string; paidAt: string; proofUrl?: string; installmentLabel?: string }[];
  refunds?: { _id: string; amount: number; reason?: string; refundedAt: string }[];
  installmentPlan?: { label: string; amount: number; dueDate?: string; status: string }[];
}
interface Installment { id?: string; label: string; amount: number; dueDate?: string; status: string }

const words = (s: string) => { const t = String(s || '').replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
const dueTone = (i: Installment): Tone => (i.status === 'paid' ? 'ok' : i.status === 'overdue' || (i.dueDate && daysTo(i.dueDate) < 0) ? 'bad' : 'warn');
const dueText = (i: Installment) => {
  if (i.status === 'paid') return 'Paid';
  const n = i.dueDate ? daysTo(i.dueDate) : null;
  if (i.status === 'overdue' || (n !== null && n < 0)) return 'Overdue';
  return n === null ? 'To pay' : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : `Due in ${n} days`;
};

/**
 * A student's fee: what is left, the next installment, the plan and every payment. The fee the institute recorded
 * is the main record; seat reservations are a second, older one that many students do not have.
 */
const StudentFeeDetailsPage: React.FC = () => {
  const { isFeatureEnabled } = useStudentFeatures();
  const [info, setInfo] = useState<FeeInfo | null>(null);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [amount, setAmount] = useState('');
  const [msg, setMsg] = useState<{ tone: Tone; text: string } | null>(null);

  const load = useCallback(async () => {
    const [i, r] = await Promise.allSettled([paymentApi.getFeeInfo(), seatReservationApi.getMyReservations()]);
    setInfo(i.status === 'fulfilled' ? i.value : null);
    setReservations(r.status === 'fulfilled' ? (r.value as any)?.data?.data || [] : []);
    if (i.status === 'rejected' && r.status === 'rejected') setMsg({ tone: 'bad', text: 'Could not load your fee details. Refresh the page to try again.' });
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!isFeatureEnabled('feeDetails')) return <Page><Empty icon="lock" title="Fee details are not available"><p>Your institute has not switched on fee details for students.</p></Empty></Page>;

  const fee = info?.fee || null;
  const sum = (k: 'finalPrice' | 'paidAmount' | 'balanceAmount') => reservations.reduce((n, r) => n + (r[k] || 0), 0);
  const total = reservations.length ? sum('finalPrice') : fee?.totalAmount || 0;
  const paid = reservations.length ? sum('paidAmount') : fee?.paidAmount || 0;
  const left = reservations.length ? sum('balanceAmount') : fee?.dueAmount || 0;
  const pct = total ? Math.round((paid / total) * 100) : 0;
  const plan: Installment[] = fee?.installments.length ? fee.installments.map((x, i) => ({ ...x, label: x.label || `Installment ${i + 1}` })) : reservations.flatMap((r) => r.installmentPlan || []);
  const next = plan.filter((i) => i.status !== 'paid').sort((a, b) => +new Date(a.dueDate || '9999') - +new Date(b.dueDate || '9999'))[0];
  const online = !!info?.available && (fee?.dueAmount || 0) > 0;
  const payments = reservations.flatMap((r) => r.payments || []).sort((a, b) => +new Date(b.paidAt) - +new Date(a.paidAt));
  const refunds = reservations.flatMap((r) => r.refunds || []);

  const pay = async (body: { installmentId?: string; amount?: number }, key: string) => {
    setBusy(key); setMsg(null);
    try {
      if (await payFeeCheckout({ feeId: fee!.feeId, ...body })) { setMsg({ tone: 'ok', text: 'Payment received. Thank you.' }); setAmount(''); await load(); }
    } catch (e: any) { setMsg({ tone: 'bad', text: e?.response?.data?.message || e?.message || 'The payment did not go through. Try again.' }); }
    setBusy('');
  };
  const receipt = async (email: boolean) => {
    setBusy(email ? 'email' : 'print'); setMsg(null);
    try {
      const res = await feeApi.getMyReceipt(email);
      if (email) setMsg({ tone: 'ok', text: 'Receipt sent to your email.' });
      else {
        const w = window.open('', '_blank');
        if (w) { w.document.write(`<html><head><title>Fee Receipt</title></head><body>${res.data.data.html}<script>window.onload=function(){window.print();}</script></body></html>`); w.document.close(); }
      }
    } catch (e: any) { setMsg({ tone: 'warn', text: e?.response?.data?.message || (email ? 'Could not email the receipt.' : 'No receipt is available yet.') }); }
    setBusy('');
  };

  return (
    <Page>
      <Head title="Fee details" sub="Your course fee, what you have paid and what is left.">
        {paid > 0 && <>
          <button type="button" className="su-btn quiet small" onClick={() => receipt(false)} disabled={!!busy}><Icon name="download" /> {busy === 'print' ? 'Preparing' : 'Receipt'}</button>
          <button type="button" className="su-btn quiet small" onClick={() => receipt(true)} disabled={!!busy}><Icon name="envelope" /> {busy === 'email' ? 'Sending' : 'Email receipt'}</button>
        </>}
      </Head>
      {msg && <Note tone={msg.tone}>{msg.text}</Note>}

      {loading ? <Loading rows={3} height={170} /> : !total ? (
        <Empty icon="wallet" title="No fee recorded yet"><p>Your institute has not recorded a fee for you. Contact them if you think this is wrong.</p></Empty>
      ) : <>
        <section className="su-box fee-sum">
          <div className="fee-left">
            <span>{left > 0 ? 'Left to pay' : 'Fully paid'}</span>
            <b>{rupees(left > 0 ? left : total)}</b>
            <Bar pct={pct} tone="ok" label={`${pct}% of the fee paid`} />
            <small>{rupees(paid)} paid of {rupees(total)}</small>
          </div>
          {left > 0 && (next || online) && (
            <div className="fee-next">
              {next && <><span>Next installment</span><b>{rupees(next.amount)}</b><small className={`su-due ${dueTone(next)}`}>{dueText(next)}{next.dueDate ? `, ${longDay(next.dueDate)}` : ''}</small></>}
              {online && info?.mode === 'full' && <button type="button" className="su-btn" disabled={!!busy} onClick={() => pay({}, 'full')}>{busy === 'full' ? 'Opening payment' : `Pay ${rupees(fee!.dueAmount)}`}</button>}
              {online && info?.mode === 'installments' && next?.id && <button type="button" className="su-btn" disabled={!!busy} onClick={() => pay({ installmentId: next.id }, next.id!)}>{busy === next.id ? 'Opening payment' : `Pay ${rupees(next.amount)}`}</button>}
              {online && info?.mode === 'partial' && (
                <form onSubmit={(e) => { e.preventDefault(); pay({ amount: Number(amount) }, 'partial'); }}>
                  <label htmlFor="fee-amount">Amount to pay now</label>
                  <div><input id="fee-amount" className="su-input" type="number" min={1} max={fee!.dueAmount} value={amount} placeholder={String(next?.amount || fee!.dueAmount)} onChange={(e) => setAmount(e.target.value)} />
                    <button className="su-btn" disabled={!!busy || !(Number(amount) > 0) || Number(amount) > fee!.dueAmount}>{busy === 'partial' ? 'Opening' : 'Pay'}</button></div>
                </form>
              )}
              {!online && <small>Pay at your institute's office. Your payment shows here once they record it.</small>}
            </div>
          )}
        </section>

        {plan.length > 0 && (
          <Box title="Installments" side={<span>{plan.filter((i) => i.status === 'paid').length} of {plan.length} paid</span>}>
            <ul className="fee-plan">
              {plan.map((i, n) => (
                <li key={i.id || n} className={i === next ? 'next' : ''}>
                  <span className={`su-ic ${dueTone(i)}`}><Icon name={i.status === 'paid' ? 'check' : dueTone(i) === 'bad' ? 'exclamation' : 'clock'} /></span>
                  <span className="su-row-main"><span className="su-row-t">{i.label}</span><span className="su-row-s">{i.dueDate ? `Due ${longDay(i.dueDate)}` : 'No due date'}</span></span>
                  <span className="fee-amt"><b>{rupees(i.amount)}</b><span className={`su-due ${dueTone(i)}`}>{dueText(i)}</span></span>
                  {online && info?.mode === 'installments' && i.id && i.status !== 'paid' && i !== next && <button type="button" className="su-btn small quiet" disabled={!!busy} onClick={() => pay({ installmentId: i.id }, i.id!)}>Pay</button>}
                </li>
              ))}
            </ul>
          </Box>
        )}

        {reservations.map((r) => (
          <Box key={r._id} title={r.courseName} side={<span className="su-tag">{words(r.status)}</span>}>
            <dl className="fee-facts">
              {r.batchName && <div><dt>Batch</dt><dd>{r.batchName}</dd></div>}
              {r.seatNumber && <div><dt>Seat</dt><dd>{r.seatNumber}</dd></div>}
              <div><dt>Joined</dt><dd>{longDay(r.reservedAt)}</dd></div>
              {r.discountAmount > 0 && <div><dt>Discount</dt><dd>{rupees(r.discountAmount)}{r.discountReason ? `, ${r.discountReason}` : ''}</dd></div>}
              {r.demoEnabled && <div><dt>Demo period</dt><dd>{words(r.demoStatus || 'active')}{r.demoEndDate ? `, until ${longDay(r.demoEndDate)}` : ''}</dd></div>}
            </dl>
            {r.notes && <Note>{r.notes}</Note>}
          </Box>
        ))}

        {payments.length > 0 && (
          <Box title="Payments">
            <table className="su-table">
              <thead><tr><th>Date</th><th>For</th><th>Paid by</th><th>Reference</th><th className="num">Amount</th></tr></thead>
              <tbody>{payments.map((p) => (
                <tr key={p._id}><td data-l="Date">{longDay(p.paidAt)}</td><td data-l="For">{p.installmentLabel || 'Course fee'}</td><td data-l="Paid by">{words(p.method)}</td>
                  <td data-l="Reference">{p.proofUrl ? <a className="su-link" href={p.proofUrl} target="_blank" rel="noopener noreferrer">{p.transactionId || 'View proof'}</a> : p.transactionId || '—'}</td><td data-l="Amount" className="num"><b>{rupees(p.amount)}</b></td></tr>
              ))}</tbody>
            </table>
          </Box>
        )}
        {refunds.length > 0 && (
          <Box title="Refunds">
            <table className="su-table"><thead><tr><th>Date</th><th>Reason</th><th className="num">Amount</th></tr></thead>
              <tbody>{refunds.map((r) => <tr key={r._id}><td data-l="Date">{longDay(r.refundedAt)}</td><td data-l="Reason">{r.reason || '—'}</td><td data-l="Amount" className="num"><b>{rupees(r.amount)}</b></td></tr>)}</tbody></table>
          </Box>
        )}
      </>}
    </Page>
  );
};

export default StudentFeeDetailsPage;
