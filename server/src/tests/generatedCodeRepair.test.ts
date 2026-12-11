/**
 * The three small pieces behind "Test case 1: reference solution errored — /box/submission/file0.code:2".
 *
 *   tidyGeneratedCode   — the model sometimes sends a program as one line with the text "\n"
 *                         for its line breaks, or wrapped in a markdown fence. Neither runs.
 *   describeRunError    — the first line of an error is its location, not its reason.
 *   shiftJsLineNumbers  — matched only `*.js:` while Piston names the file `file0.code`, so
 *                         every JavaScript error pointed one line too low.
 */

import { tidyGeneratedCode, describeRunError } from '../services/aiService';
import codeRunner from '../services/codeRunnerService';

describe('tidyGeneratedCode', () => {
  it('turns the text "\\n" back into line breaks when the program is all on one line', () => {
    expect(tidyGeneratedCode('let a = Number(prompt());\\nlet b = Number(prompt());\\nconsole.log(a + b);'))
      .toBe('let a = Number(prompt());\nlet b = Number(prompt());\nconsole.log(a + b);');
  });

  it('keeps escapes the program itself meant, one level down', () => {
    // Mangled text `console.log(\"a\\nb\");` is the program `console.log("a\nb");`.
    expect(tidyGeneratedCode('let x = 1;\\nconsole.log(\\"a\\\\nb\\");'))
      .toBe('let x = 1;\nconsole.log("a\\nb");');
  });

  it('leaves a genuine one-line program alone, even with \\n inside a string', () => {
    const code = 'console.log("a\\nb");';
    expect(tidyGeneratedCode(code)).toBe(code);
  });

  it('leaves normal multi-line code alone', () => {
    const code = 'let s = "x\\ny";\nconsole.log(s);';
    expect(tidyGeneratedCode(code)).toBe(code);
  });

  it('repairs Python and Java the same way', () => {
    expect(tidyGeneratedCode('n = int(input())\\nfor i in range(n):\\n    print(i)'))
      .toBe('n = int(input())\nfor i in range(n):\n    print(i)');
    expect(tidyGeneratedCode('public class Main {\\n  public static void main(String[] a) {}\\n}'))
      .toBe('public class Main {\n  public static void main(String[] a) {}\n}');
  });

  it('strips a markdown fence, with or without a language name', () => {
    expect(tidyGeneratedCode('```javascript\nconsole.log(1);\n```')).toBe('console.log(1);');
    expect(tidyGeneratedCode('```\nprint(1)\n```')).toBe('print(1)');
  });

  it('handles both problems at once', () => {
    expect(tidyGeneratedCode('```js\nlet a = 1;\\nconsole.log(a);\n```')).toBe('let a = 1;\nconsole.log(a);');
  });

  it('treats a missing value as empty code', () => {
    expect(tidyGeneratedCode(undefined as any)).toBe('');
  });
});

describe('describeRunError', () => {
  it('gives the reason and the line for a Node error, not the location header', () => {
    const node = '/box/submission/file0.code:1\nlet a = ;\n        ^\n\nSyntaxError: Unexpected token \';\'\n    at internalCompileFunction (node:internal/vm:76:18)';
    expect(describeRunError(node)).toBe('SyntaxError: Unexpected token \';\' (line 1)');
  });

  it('reads a Python traceback', () => {
    const py = 'Traceback (most recent call last):\n  File "/box/submission/file0.code", line 3, in <module>\n    print(x)\nNameError: name \'x\' is not defined';
    expect(describeRunError(py)).toBe('NameError: name \'x\' is not defined (line 3)');
  });

  it('reads a Java exception', () => {
    const java = 'Exception in thread "main" java.lang.ArithmeticException: / by zero\n\tat Main.main(Main.java:5)';
    expect(describeRunError(java)).toBe('Exception in thread "main" java.lang.ArithmeticException: / by zero (line 5)');
  });

  it('falls back to the first line when there is no recognisable reason', () => {
    expect(describeRunError('Main.java:4: error: \';\' expected\n  int x = 1\n           ^')).toBe('Main.java:4: error: \';\' expected');
    expect(describeRunError('')).toBe('no error message was given');
  });
});

describe('shiftJsLineNumbers', () => {
  it('shifts Piston\'s file0.code line numbers back by the prelude', () => {
    const err = '/box/submission/file0.code:3\nconsole.log(x);\n            ^\n\nReferenceError: x is not defined\n    at Object.<anonymous> (/box/submission/file0.code:3:13)';
    expect(codeRunner.shiftJsLineNumbers(err, 1))
      .toBe('/box/submission/file0.code:2\nconsole.log(x);\n            ^\n\nReferenceError: x is not defined\n    at Object.<anonymous> (/box/submission/file0.code:2:13)');
  });

  it('still shifts *.js names, and never below line 1', () => {
    expect(codeRunner.shiftJsLineNumbers('at main (/tmp/a.js:4:2)', 1)).toBe('at main (/tmp/a.js:3:2)');
    expect(codeRunner.shiftJsLineNumbers('/box/submission/file0.code:1', 1)).toBe('/box/submission/file0.code:1');
  });

  it('leaves the text alone when no prelude was added', () => {
    expect(codeRunner.shiftJsLineNumbers('/box/submission/file0.code:3', 0)).toBe('/box/submission/file0.code:3');
  });

  it('does not touch numbers that only look similar', () => {
    expect(codeRunner.shiftJsLineNumbers('myfile0.coder:5 and node:internal/vm:76:18', 1))
      .toBe('myfile0.coder:5 and node:internal/vm:76:18');
  });
});
