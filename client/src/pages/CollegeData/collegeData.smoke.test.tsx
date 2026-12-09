import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CollegeData from './index';

jest.mock('axios', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() } }));
jest.mock('../../hooks', () => ({ useAuth: () => ({ user: { role: 'TENANT_ADMIN', permissions: [] } }) }));
jest.mock('../../utils/permissions', () => ({ userCan: () => true }));

const mockImport = jest.fn();
const mockCreate = jest.fn();
const mockCollege = { _id: 'c1', name: 'ABC Engineering College', archived: false, total: 2, optedOut: 0, messaged: 1, contacted30: 1, converted: 0, replied: 0, years: [2026] };
const mockContact = {
  _id: 'k1', name: 'Ravi Kumar', phone: '919848012345', phoneKey: '9848012345', tags: [], collegeId: 'c1', collegeName: 'ABC Engineering College', passoutYear: 2026,
  createdAt: '2026-12-01', last: { at: new Date(Date.now() - 3 * 86_400_000).toISOString(), how: 'whatsapp', what: 'Diwali wishes', status: 'read' }, lead: null, student: null,
};
jest.mock('../../api/collegeDataApi', () => {
  const real = jest.requireActual('../../api/collegeDataApi');
  return {
    ...real,
    collegeDataApi: {
      overview: async () => ({ colleges: 1, contacts: 2, optedOut: 0, converted: 0, contacted30: 1, never: 1, imports: 1 }),
      colleges: async () => [mockCollege],
      uploadChoices: async () => [],
      facets: async () => ({ years: [{ value: 2026, count: 2 }], branches: [], sources: [], tags: [] }),
      contacts: async () => ({ rows: [mockContact], total: 1, page: 1, limit: 50 }),
      templates: async () => [{ _id: 't1', name: 'course_launch', language: 'en', category: 'MARKETING', body: 'Hi {{1}}, new batch!', shape: { bodyVarCount: 1, urlButtonIndex: -1, headerFormat: 'NONE' } }],
      campaigns: async () => [],
      preview: async () => ({ count: 120, matched: 125, optedOut: 3, quietSkipped: 5, label: 'All colleges', cost: { low: 96, high: 108 }, dailyLimit: 1000, sentToday: 0, quietDays: 7, firstBatch: 100, days: 1, sample: [] }),
      createCampaign: (...a: any[]) => mockCreate(...a),
      importChunk: (...a: any[]) => mockImport(...a),
      uploads: async () => [],
    },
  };
});

beforeEach(() => {
  mockImport.mockReset(); mockImport.mockImplementation(async () => ({ importId: 'i1', chunk: {}, totals: { total: 2, added: 2, updated: 0, duplicates: 0, rejected: 0 }, status: 'done' }));
  mockCreate.mockReset(); mockCreate.mockImplementation(async () => ({ _id: 'cp1' }));
  jest.spyOn(window, 'confirm').mockReturnValue(true);
});

it('lists contacts with when we last connected', async () => {
  render(<MemoryRouter><CollegeData /></MemoryRouter>);
  expect(await screen.findByText('Ravi Kumar')).toBeInTheDocument();
  expect(screen.getByText('3 days ago')).toBeInTheDocument();
  expect(screen.getByText('Diwali wishes')).toBeInTheDocument();
});

it('imports pasted rows with the columns matched', async () => {
  render(<MemoryRouter initialEntries={['/college-data?tab=add']}><CollegeData /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: /copy & paste/i }));
  fireEvent.change(screen.getByPlaceholderText(/copy the rows/i), { target: { value: 'Student Name\tMobile No\tYear of passing\nRavi Kumar\t9848012345\t2026\nSita\t9848012346\t2025' } });
  fireEvent.click(screen.getByRole('button', { name: /read rows/i }));
  expect((screen.getByLabelText('Column Mobile No') as HTMLSelectElement).value).toBe('phone');
  expect((screen.getByLabelText('Column Year of passing') as HTMLSelectElement).value).toBe('passoutYear');
  fireEvent.change(screen.getByPlaceholderText(/TPO – ABC College/), { target: { value: 'TPO – ABC' } });
  fireEvent.change(screen.getByDisplayValue('Pick a college…'), { target: { value: 'c1' } });
  fireEvent.click(screen.getByRole('button', { name: /import 2 rows/i }));
  await waitFor(() => expect(mockImport).toHaveBeenCalled());
  expect(mockImport.mock.calls[0][0]).toMatchObject({ method: 'paste', source: 'TPO – ABC', collegeId: 'c1', done: true, rows: [{ name: 'Ravi Kumar', phone: '9848012345', passoutYear: '2026' }, { name: 'Sita' }] });
});

it('sets up a WhatsApp send with the first batch from settings', async () => {
  render(<MemoryRouter initialEntries={['/college-data?tab=send']}><CollegeData /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: /new send/i }));
  fireEvent.change(screen.getByPlaceholderText(/Java batch launch/), { target: { value: 'Jan launch' } });
  await screen.findByRole('option', { name: /course_launch/ });
  fireEvent.change(screen.getByDisplayValue('Pick an approved template…'), { target: { value: 't1' } });
  expect(await screen.findByText(/120/)).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: /^Send$/ })).not.toBeDisabled());
  fireEvent.click(screen.getByRole('button', { name: /^Send$/ }));
  await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ name: 'Jan launch', templateId: 't1', values: ['{name}'], purpose: 'update', firstBatch: 100 })));
});
