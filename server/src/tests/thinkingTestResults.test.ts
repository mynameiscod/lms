/**
 * Thinking Lab coding results (2026-11-30): every test is shown, hidden ones included, with the
 * input, expected output, what the code printed, and the error it raised.
 */
jest.mock('../services/codeRunnerService', () => ({
  __esModule: true,
  default: {
    executeBatch: jest.fn(async ({ cases }: any) => cases.map((c: any) => (
      c.input === 'boom'
        ? { output: '', error: 'Traceback (most recent call last):\n  File "main.py", line 2\nZeroDivisionError: division by zero' }
        : { output: String(Number(c.input) * 2) }
    ))),
  },
}));

import codeRunner from '../services/codeRunnerService';
import { runAgainstTests, testResultsView, firstError } from '../services/drillService';

const TESTS = [
  { input: '2', expectedOutput: '4', hidden: false },
  { input: '5', expectedOutput: '11', hidden: true },
  { input: 'boom', expectedOutput: '0', hidden: true },
];

it('shows every test — hidden ones too — with output and error', async () => {
  const run = await runAgainstTests('python', 'print(int(input())*2)', TESTS);
  const view = testResultsView(run.results as any);
  expect(view).toHaveLength(3);
  expect(view[0]).toMatchObject({ index: 0, hidden: false, passed: true, input: '2', expected: '4', actual: '4', error: '' });
  expect(view[1]).toMatchObject({ index: 1, hidden: true, passed: false, input: '5', expected: '11', actual: '10' });
  expect(view[2]).toMatchObject({ hidden: true, passed: false, input: 'boom' });
  expect(view[2].error).toMatch(/ZeroDivisionError/);
  expect(firstError(run.results as any, run.compileError)).toMatch(/ZeroDivisionError/);
});

it('a compile error is shown on every test and as the banner', async () => {
  (codeRunner.executeBatch as jest.Mock).mockResolvedValueOnce(TESTS.map(() => ({ output: '', compilationError: 'SyntaxError: invalid syntax (line 1)' })));
  const run = await runAgainstTests('python', 'print(', TESTS);
  const view = testResultsView(run.results as any);
  expect(view.every((r) => r.error.includes('SyntaxError'))).toBe(true);
  expect(view[1]).toMatchObject({ input: '5', expected: '11', hidden: true });
  expect(firstError(run.results as any, run.compileError)).toMatch(/SyntaxError/);
});

it('cuts very long output', () => {
  const view = testResultsView([{ index: 0, hidden: false, passed: false, input: 'x', expected: 'y', actual: 'a'.repeat(9000), error: '' }]);
  expect(view[0].actual.length).toBeLessThan(4100);
  expect(view[0].actual).toMatch(/cut off/);
});
