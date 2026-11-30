import { e164, telHref, waNumber, displayPhone, phoneNeedsCheck } from './phone';

describe('lead phone links', () => {
  it.each([
    ['919876543210', '+919876543210'],
    ['9876543210', '+919876543210'],
    ['1 9876543210', '+919876543210'],
    ['09876543210', '+919876543210'],
    ['+91 98765-43210', '+919876543210'],
  ])('%s dials %s', (raw, want) => {
    expect(e164(raw)).toBe(want);
    expect(telHref(raw)).toBe(`tel:${want}`);
    expect(waNumber(raw)).toBe(want.slice(1));
  });

  it('shows the number readably and flags one it cannot read', () => {
    expect(displayPhone('919876543210')).toBe('+91 98765 43210');
    expect(displayPhone('+16505551234')).toBe('+16505551234');
    expect(phoneNeedsCheck('12345')).toBe(true);
    expect(phoneNeedsCheck('+919876543210')).toBe(false);
    expect(phoneNeedsCheck('')).toBe(false);
  });
});
