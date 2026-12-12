/** Add problems to a set: every published problem can be reached, and ones the set cannot use are marked. */
import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ProblemPicker, { productsNeeded } from './ProblemPicker';
import { problemBankApi } from '../../api/problemBankApi';

jest.mock('axios', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() } }));
jest.mock('../../api/problemBankApi', () => ({
  ...jest.requireActual('../../api/problemBankApi'),
  problemBankApi: { meta: jest.fn(), list: jest.fn() },
}));
const api = problemBankApi as any;
const TOTAL = 120;
const make = (n: number) => ({ _id: `p${n}`, number: n, title: `Problem ${n}`, difficulty: 'easy', languages: ['python'], testCount: 2, topics: [], audiences: n === 2 ? [] : n === 3 ? ['careerpilot'] : ['lms'] });
const all = Array.from({ length: TOTAL }, (_, i) => make(i + 1));

beforeEach(() => {
  jest.useFakeTimers();
  api.meta.mockResolvedValue({ topics: [{ key: 'arrays', label: 'Arrays', group: 'Basics' }], languages: [] });
  api.list.mockReset();
  api.list.mockImplementation(async ({ page, limit }: any) => ({ items: all.slice((page - 1) * limit, page * limit), total: TOTAL, page, limit, pages: Math.ceil(TOTAL / limit) }));
});
afterEach(() => jest.useRealTimers());

const settle = () => act(async () => { jest.advanceTimersByTime(300); await Promise.resolve(); await Promise.resolve(); });
const open = async (props: any = {}) => {
  const onAdd = jest.fn();
  render(<ProblemPicker exclude={new Set()} needs={['lms']} onAdd={onAdd} onClose={() => {}} {...props} />);
  await settle();
  return onAdd;
};

it('reaches every problem: 50, then 100, then all 120', async () => {
  await open();
  expect(screen.getByText('Showing 50 of 120 published problems')).toBeTruthy();
  await act(async () => { fireEvent.click(screen.getByText('Load more (70 left)')); });
  expect(screen.getByText('Showing 100 of 120 published problems')).toBeTruthy();
  await act(async () => { fireEvent.click(screen.getByText('Load more (20 left)')); });
  expect(screen.getByText('Problem 120')).toBeTruthy();
  expect(screen.queryByText(/Load more/)).toBeNull();
});

it('marks problems the set cannot use, and "select all shown" leaves them out', async () => {
  const onAdd = await open({ exclude: new Set(['p1']) });
  expect(screen.getAllByText('Not available to LMS')).toHaveLength(2);
  expect((screen.getByLabelText('Select Problem 2') as HTMLInputElement).disabled).toBe(true);
  fireEvent.click(screen.getByText('Select all 47 shown'));
  fireEvent.click(screen.getByText('Add 47'));
  const ids = onAdd.mock.calls[0][0].map((p: any) => p._id);
  expect(ids).toHaveLength(47);
  expect(ids).not.toEqual(expect.arrayContaining(['p1']));
  expect(ids).not.toEqual(expect.arrayContaining(['p2']));
});

it('keeps ticks when the topic changes, and starts the new list at page 1', async () => {
  await open();
  fireEvent.click(screen.getByLabelText('Select Problem 5'));
  await act(async () => { fireEvent.click(screen.getByText('Load more (70 left)')); });
  fireEvent.change(screen.getByLabelText('Topic'), { target: { value: 'arrays' } });
  await settle();
  expect(api.list.mock.calls.at(-1)[0]).toMatchObject({ topic: 'arrays', page: 1, status: 'published' });
  expect(screen.getByText('Add 1')).toBeTruthy();
});

it('a failed search says so, and Try again repeats that search from page 1', async () => {
  await open();
  api.list.mockRejectedValueOnce(new Error('down'));
  fireEvent.change(screen.getByLabelText('Difficulty'), { target: { value: 'hard' } });
  await settle();
  expect(screen.getByRole('alert')).toBeTruthy();
  await act(async () => { fireEvent.click(screen.getByText('Try again')); });
  expect(api.list.mock.calls.at(-1)[0]).toMatchObject({ difficulty: 'hard', page: 1 });
  expect(screen.queryByRole('alert')).toBeNull();
});

it('what a set needs follows who it is for', () => {
  expect(productsNeeded([{ type: 'batch', id: 'b' }] as any)).toEqual(['lms']);
  expect(productsNeeded([{ type: 'all_lms' }, { type: 'all_careerpilot' }] as any)).toEqual(['lms', 'careerpilot']);
  expect(productsNeeded([{ type: 'user', id: 'u' }] as any)).toEqual([]);
});
