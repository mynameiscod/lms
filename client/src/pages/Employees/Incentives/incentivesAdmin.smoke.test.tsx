import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import IncentivesHome from './index';

jest.mock('axios', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() } }));
jest.mock('../../../hooks', () => ({ useAuth: () => ({ user: { role: 'TENANT_ADMIN', permissions: [] } }) }));
jest.mock('../../../utils/permissions', () => ({ userCan: () => true }));

const mockApprove = jest.fn();
const program = {
  _id: 'p1', name: 'Sales Champions', status: 'active', startDate: '2027-01-01',
  settings: { minFeeMode: 'amount', minFeeValue: 10000, holdDays: 30, cutoffDay: 5, autoFromLeads: true, leaderboard: false },
  terms: { version: 1, text: 'Terms' },
};
const credit = {
  _id: 'c1', source: 'lead', studentName: 'Ravi Kumar', phone: '+919000000001', courseName: 'Java Full Stack', courseFee: 40000, feeReceived: 12000, feeThreshold: 10000,
  month: '2027-01', creditTo: [{ employeeId: 'e1', share: 100, name: 'Asha' }], status: 'waiting_approval', history: [{ action: 'Enrolled', byName: 'System', at: '2027-01-03' }], updatedAt: '2027-01-03',
};
jest.mock('../../../api/incentivesApi', () => {
  const real = jest.requireActual('../../../api/incentivesApi');
  return {
    ...real,
    incentivesApi: {
      programs: async () => [program],
      overview: async () => ({
        program, month: '2027-01', teams: [],
        rows: [{ employeeId: 'e1', name: 'Asha', planName: 'Sales Executive', basis: 'own', teamName: 'Alpha', status: 'active', termsOk: false, count: 4, pending: 1, levelName: '⏳ Rising Star', next: '1 more → Bronze', amount: 500, confirmedAmount: 0, onHoldAmount: 500 }],
        totals: { admissions: 4, pendingThisMonth: 1, payable: 500, confirmed: 0, waitingApproval: 1, waitingFee: 2, termsPending: 1 },
      }),
      credits: async () => ({ credits: [credit], counts: { waiting_approval: 1, waiting_fee: 2 } }),
      participants: async () => [{ _id: 'pp1', employeeId: 'e1', name: 'Asha', planId: 'pl1', planName: 'Sales Executive', basis: 'own', status: 'active', termsOk: false }],
      approve: (...a: any[]) => mockApprove(...a),
    },
  };
});

beforeEach(() => { mockApprove.mockReset(); mockApprove.mockImplementation(async () => ({})); });

it('shows where everyone stands this month', async () => {
  render(<MemoryRouter><IncentivesHome /></MemoryRouter>);
  expect(await screen.findByText('Asha')).toBeInTheDocument();
  expect(screen.getByText('⏳ Rising Star')).toBeInTheDocument();
  expect(screen.getByText('Terms not accepted')).toBeInTheDocument();
});

it('approves an admission from the queue', async () => {
  render(<MemoryRouter initialEntries={['/employees/incentives?tab=admissions']}><IncentivesHome /></MemoryRouter>);
  fireEvent.click(await screen.findByText('Ravi Kumar'));
  fireEvent.click(await screen.findByRole('button', { name: /approve \(hold 30 days\)/i }));
  await waitFor(() => expect(mockApprove).toHaveBeenCalledWith('p1', 'c1', {}));
});
