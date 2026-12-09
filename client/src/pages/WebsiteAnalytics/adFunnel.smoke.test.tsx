import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AdFunnel from './AdFunnel';
import OpenAiAds from './OpenAiAds';

const mockSave = jest.fn();
jest.mock('../../api', () => ({
  websiteAnalyticsApi: {
    adFunnel: async () => ({ success: true, data: {
      range: { from: '2026-12-01', to: '2026-12-09', clipped: false }, truncated: false,
      kpis: { sessions: 5, engagedSessions: 5, visitors: 5, coursePageVisitors: 5, formStarts: 4, abandonmentRate: 66.7, otpVerificationRate: 50, otpVerified: 1, otpRequested: 2, submissions: 1, technicalFailures: 1, leads: 2, visitorToLeadRate: 40, qualified: 2, admissions: 1, leadToAdmissionRate: 50, revenue: 30000, validationFailures: 0 },
      stages: [{ key: 'visitors', label: 'Website visitors', unit: 'visitors', count: 5, fromPrevious: 100, dropOff: 0 }, { key: 'leads', label: 'CRM leads', unit: 'leads', count: 2, fromPrevious: 40, dropOff: 3 }],
      courses: [{ key: 'java', name: 'Java Full Stack', visitors: 3, formStarts: 2, leads: 1, qualified: 1, admissions: 1, revenue: 30000, conversionRate: 33.3, dropOffRate: 50 }],
      channels: [{ key: 'chatgpt_ads', label: 'ChatGPT Ads', sessions: 3, visitors: 3, formStarts: 2, leads: 1, qualified: 1, admissions: 1, revenue: 30000, conversionRate: 33.3 }],
      channelOptions: [{ key: 'chatgpt_ads', label: 'ChatGPT Ads' }], courseOptions: [{ key: 'java', name: 'Java Full Stack' }], notes: ['Cost per lead and ROAS are not shown.'],
    } }),
  },
  openAiAdsApi: {
    status: async () => ({ success: true, data: {
      configuredForThisInstitute: true, enabled: true, validateOnly: true, pixelId: 'MCqN…J4F2', credentialConfigured: true, problems: [],
      counts: { pending: 0, processing: 0, retry_scheduled: 1, delivered: 0, validated: 3, failed: 1, skipped: 2 }, retries: 2,
    } }),
    conversions: async () => ({ success: true, data: { rows: [{ _id: 'c1', leadId: 'l1', eventId: 'cb-lead-l1-lead_created', status: 'failed', attempts: 1, eventTime: '2026-12-09T05:00:00Z', lastError: 'HTTP 400: invalid' }], total: 1, page: 1, limit: 50 } }),
    validate: jest.fn(), retryFailed: jest.fn(), retryOne: jest.fn(),
    saveSettings: (...a: any[]) => mockSave(...a),
  },
}));

beforeEach(() => { mockSave.mockReset(); mockSave.mockResolvedValue({ success: true, data: {} }); });

it('shows the funnel, channel and course rows with rupees', async () => {
  render(<AdFunnel from="2026-12-01" to="2026-12-09" />);
  expect(await screen.findByText('Website visitors')).toBeInTheDocument();
  expect(screen.getAllByText('ChatGPT Ads').length).toBeGreaterThan(0);
  expect(screen.getByText('Java Full Stack', { selector: 'td' })).toBeInTheDocument();
  expect(screen.getAllByText('₹30,000').length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('button', { name: /show as table/i }));
  expect(screen.getByRole('columnheader', { name: 'Dropped' })).toBeInTheDocument();
});

it('ChatGPT Ads delivery: mode, history, and the key is write-only', async () => {
  render(<OpenAiAds canManage />);
  expect(await screen.findByText('Validation-only')).toBeInTheDocument();
  expect(await screen.findByText('HTTP 400: invalid')).toBeInTheDocument();
  const key = screen.getByLabelText('Conversion API key') as HTMLInputElement;
  expect(key.type).toBe('password');
  expect(key.value).toBe('');
  fireEvent.change(key, { target: { value: 'a-new-conversion-key-123456' } });
  fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
  await waitFor(() => expect(mockSave).toHaveBeenCalledWith({ apiKey: 'a-new-conversion-key-123456' }));
  await waitFor(() => expect(key.value).toBe(''));
});

it('people who may only view see no settings', async () => {
  render(<OpenAiAds canManage={false} />);
  expect(await screen.findByText('Validation-only')).toBeInTheDocument();
  expect(screen.queryByLabelText('Conversion API key')).toBeNull();
  expect(screen.queryByRole('button', { name: /retry/i })).toBeNull();
});
