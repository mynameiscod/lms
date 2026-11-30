/**
 * One phone format for leads (2026-11-30): every way a lead is saved stores +91XXXXXXXXXX for an
 * Indian mobile however it was typed; an unreadable number is kept and flagged phoneCheck.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';
import Lead from '../../models/Lead';
import { normalizeLeadPhone } from '../../utils/leadPhone';

jest.setTimeout(120_000);
const TENANT = new mongoose.Types.ObjectId();
const base = { tenantId: TENANT, name: 'Ravi', source: 'manual', stageId: new mongoose.Types.ObjectId(), createdBy: new mongoose.Types.ObjectId() };

describe('normalizeLeadPhone', () => {
  it.each([
    ['9876543210', '+919876543210'],
    ['919876543210', '+919876543210'],          // WhatsApp
    ['+91 98765-43210', '+919876543210'],
    ['+91 (98765) 43210', '+919876543210'],
    ['09876543210', '+919876543210'],
    ['19876543210', '+919876543210'],           // a stray 1 in front
    ['1 9876543210', '+919876543210'],
    ['0919876543210', '+919876543210'],
    ['0091 98765 43210', '+919876543210'],
    ['+919876543210', '+919876543210'],
  ])('%s → %s', (raw, want) => {
    expect(normalizeLeadPhone(raw)).toMatchObject({ phone: want, ok: true, kind: 'india' });
  });

  it('keeps an explicit international number', () => {
    expect(normalizeLeadPhone('+1 650 555 1234')).toMatchObject({ phone: '+16505551234', ok: true, kind: 'international' });
    expect(normalizeLeadPhone('+44 20 7946 0958')).toMatchObject({ phone: '+442079460958', kind: 'international' });
  });

  it('keeps an unreadable number as typed and says so', () => {
    expect(normalizeLeadPhone('12345')).toMatchObject({ phone: '12345', ok: false, kind: 'unknown' });
    expect(normalizeLeadPhone('040 2345 6789')).toMatchObject({ ok: false });        // a landline
    expect(normalizeLeadPhone('5876543210')).toMatchObject({ ok: false });            // not a mobile
    expect(normalizeLeadPhone('')).toMatchObject({ phone: '', kind: 'empty' });
  });
});

describe('Lead model', () => {
  beforeAll(startMongo);
  afterAll(stopMongo);
  afterEach(clearCollections);

  it('formats the number on create, edit, update and bulk insert', async () => {
    const a: any = await Lead.create({ ...base, phone: '919876543210' });
    expect(a.phone).toBe('+919876543210');
    expect(a.phoneCheck).toBe(false);

    a.phone = '1 9123456789';
    await a.save();
    expect((await Lead.findById(a._id).lean() as any).phone).toBe('+919123456789');

    await Lead.findOneAndUpdate({ _id: a._id }, { $set: { phone: '09000012345' } });
    expect((await Lead.findById(a._id).lean() as any).phone).toBe('+919000012345');

    await Lead.updateOne({ _id: a._id }, { phone: 'call me' });
    const flagged: any = await Lead.findById(a._id).lean();
    expect(flagged).toMatchObject({ phone: 'call me', phoneCheck: true });

    const [b]: any[] = await Lead.insertMany([{ ...base, name: 'Sneha', phone: '+91 81234 56789' }]);
    expect(b.phone).toBe('+918123456789');

    await Lead.findOneAndUpdate({ tenantId: TENANT, phone: { $regex: '7012345678$' } },
      { $setOnInsert: { ...base, name: 'Kiran', phone: '917012345678' } }, { upsert: true });
    expect((await Lead.findOne({ name: 'Kiran' }).lean() as any).phone).toBe('+917012345678');
  });

  it('an update that does not touch the phone leaves it alone', async () => {
    const a: any = await Lead.create({ ...base, phone: '9876543210' });
    await Lead.updateOne({ _id: a._id }, { $set: { name: 'Ravi Kumar' } });
    expect((await Lead.findById(a._id).lean() as any)).toMatchObject({ phone: '+919876543210', name: 'Ravi Kumar' });
  });
});
