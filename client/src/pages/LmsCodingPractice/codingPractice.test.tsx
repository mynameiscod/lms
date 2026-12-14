import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { codingPracticeApi, LearnerSetSummary } from '../../api/problemSetApi';
import { MySets } from './index';
import { dueInfo, topicNames } from './shared';

jest.mock('../../api/problemSetApi', () => ({ codingPracticeApi: { sets: jest.fn() } }));
jest.mock('../../api/problemBankApi', () => ({ pbError: (e: any) => String(e) }));

const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();
const make = (title: string, over: Partial<LearnerSetSummary>): LearnerSetSummary => ({
  _id: title, title, description: '', kind: 'assignment', status: 'published', allowLate: true,
  problemCount: 2, solved: 0, score: 0, totalMarks: 20, counts: { easy: 2, medium: 0, hard: 0 }, ...over,
});

const show = async (sets: LearnerSetSummary[]) => {
  (codingPracticeApi.sets as jest.Mock).mockResolvedValue(sets);
  render(<MemoryRouter initialEntries={['/coding-practice']}><Routes>
    <Route path="/coding-practice" element={<MySets base="/coding-practice" />} />
    <Route path="/coding-practice/:setId/:problemId" element={<p>solving</p>} />
  </Routes></MemoryRouter>);
  await screen.findByRole('group', { name: 'Show' });
};
const order = () => screen.getAllByRole('article').map((a) => a.querySelector('h2')!.textContent);

describe('Coding practice list', () => {
  it('puts the nearest due date first and finished or closed work last', async () => {
    await show([make('Done', { solved: 2 }), make('No date', {}), make('Overdue', { dueAt: inDays(-2) }), make('Later', { dueAt: inDays(9) }), make('Soon', { dueAt: inDays(1) }), make('Shut', { status: 'closed' })]);
    expect(order()).toEqual(['Soon', 'Later', 'No date', 'Overdue', 'Done', 'Shut']);
  });

  it('opens the next unsolved problem from "Solve now"', async () => {
    await show([make('Week 1', { dueAt: inDays(1), next: { _id: 'p2', order: 2, title: 'Two Sum' } })]);
    expect(screen.getByRole('heading', { name: 'Two Sum' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Solve now/ }));
    expect(screen.getByText('solving')).toBeInTheDocument();
  });

  it('never offers a set whose due date passed and that takes no late work', async () => {
    await show([make('Ended', { dueAt: inDays(-1), allowLate: false })]);
    expect(screen.queryByRole('button', { name: /Solve now/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Review' })).toBeInTheDocument();
  });
});

describe('labels', () => {
  it('says when a set is due', () => {
    expect(dueInfo(undefined)).toBeNull();
    expect(dueInfo(inDays(1))!.text).toBe('Due tomorrow');
    expect(dueInfo(inDays(-3), false)!.full).toMatch(/Late submissions are not accepted/);
  });
  it('shows each topic once, starting with a capital', () => {
    expect(topicNames(['basics', 'hash table', 'basics'])).toEqual(['Basics', 'Hash table']);
  });
});
