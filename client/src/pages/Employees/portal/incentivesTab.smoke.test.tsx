import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import IncentivesTab from './IncentivesTab';

jest.mock('axios', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() } }));
const mockAccept = jest.fn();
let mockAccepted = false;
const levels = [{ icon: '⏳', name: 'Rising Star', min: 3, amount: 500 }, { icon: '🥉', name: 'Bronze', min: 5, amount: 2000 }];
const base = {
  programId: 'p1', programName: 'Sales Champions', programStatus: 'active', participantStatus: 'active',
  terms: { version: 2, text: '1. Eligibility. Only employees added…' }, acceptedAt: null,
  settings: { holdDays: 30, cutoffDay: 5, minFeeMode: 'amount', minFeeValue: 10000 },
};
jest.mock('../../../api/incentivesApi', () => {
  const real = jest.requireActual('../../../api/incentivesApi');
  return {
    ...real,
    incentivesApi: {
      mine: async () => ({
        month: '2027-01',
        programs: [mockAccepted ? {
          ...base, accepted: true, acceptedAt: '2027-01-02T00:00:00Z', month: real.istMonthNow(), daysLeft: 9, planName: 'Sales Executive', basis: 'own',
          levels, perExtra: 0,
          progress: { count: 4, pending: 1, level: levels[0], next: { ...levels[1], need: 1, gain: 1500 }, amount: 500, confirmedAmount: 0, onHoldAmount: 500, pendingGain: 1500 },
          team: null, credits: [{ _id: 'c1', studentName: 'Ravi', courseName: 'Java', status: 'on_hold', holdUntil: '2027-02-01', share: 100, feeReceived: 12000, feeThreshold: 10000, creditTo: [], history: [] }],
          history: [], leaderboard: null,
        } : { ...base, accepted: false }],
      }),
      accept: (...a: any[]) => mockAccept(...a),
    },
  };
});

beforeEach(() => { mockAccepted = false; mockAccept.mockReset(); mockAccept.mockImplementation(async () => { mockAccepted = true; return { accepted: true }; }); });

it('asks for the terms first and shows no numbers until they are accepted', async () => {
  render(<IncentivesTab />);
  expect(await screen.findByText(/Only employees added/)).toBeInTheDocument();
  expect(screen.queryByText(/more admission/)).not.toBeInTheDocument();
  const btn = screen.getByRole('button', { name: /accept and continue/i });
  expect(btn).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/I have read and accept/));
  fireEvent.click(btn);
  await waitFor(() => expect(mockAccept).toHaveBeenCalledWith('p1', 2));
  expect(await screen.findByText('1 more admission')).toBeInTheDocument();
});

it('shows the level, the next target and the admissions', async () => {
  mockAccepted = true;
  render(<IncentivesTab />);
  expect(await screen.findByText('1 more admission')).toBeInTheDocument();
  expect(screen.getByText('9 days left')).toBeInTheDocument();
  expect(screen.getByText('Ravi')).toBeInTheDocument();
  expect(screen.getByText('On hold')).toBeInTheDocument();
  expect(screen.getByText('+₹1,500')).toBeInTheDocument();
});
