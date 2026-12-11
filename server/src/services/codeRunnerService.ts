import { ProgrammingLanguage } from '../models/Assignment';
import { withExecutionSlot, isQueueTimeout, busyMessage, QueueScope } from './executionQueue';
import * as settings from './settingsService';

interface ExecutionInput {
  code: string;
  language: ProgrammingLanguage;
  input: string;
  expectedOutput: string;
  timeLimit: number;  // in ms
  memoryLimit: number; // in MB
  comparisonMode?: 'lenient' | 'exact' | 'case_insensitive' | 'numeric';
  /**
   * Let JavaScript read its input with browser-style `prompt()`.
   *
   * OPT-IN, AND OFF BY DEFAULT, because this service is shared by six callers — the
   * playground, interactive lessons, public assessments, drills, CareerPilot practice and
   * assignments. Only the assignment module asks for it, so everything else keeps exactly
   * the behaviour it has today.
   *
   * Ignored for every language but JavaScript: Java keeps Scanner, Python keeps input().
   */
  enablePromptInput?: boolean;
  /** Which slots to queue in. Only Interview Pilot's judge passes 'judge'; everyone else is 'lms'. */
  queueScope?: QueueScope;
  /**
   * Overrides the 30 s run ceiling. The judge passes a shorter one so an infinite loop in an
   * interview is reported as a time limit before Interview Pilot stops waiting (20 s).
   * Compiled languages still need room for compilation inside the run stage.
   */
  runLimitMs?: number;
}

/**
 * Where the time actually went.
 *
 * `executionTime` alone could not answer the one question that mattered while planning
 * compile-once: of the ~7s a Java run took, how much was javac, how much was the JVM, how
 * much was queueing, and how much was the student's own logic. Piston reports the compile and
 * run stages separately and both were being thrown away, so the 7s was a single opaque number
 * and every claim about it was a guess.
 *
 * Every field is milliseconds, and every field is 0 when this Piston build does not report it
 * rather than being invented — a fabricated metric is worse than a missing one.
 */
export interface ExecutionTiming {
  /** Waiting for a concurrency slot. Under load this dominates, and it is not the code's fault. */
  queuedMs: number;
  /** The compile stage, when the language has one that Piston reports separately. */
  compileMs: number;
  /** The run stage. For Java this INCLUDES compilation: the single-file launcher compiles in-process. */
  runMs: number;
  /** Wall clock for the run stage, which includes time the process spent descheduled. */
  wallMs: number;
  /** Our own round trip to the sandbox, queue wait excluded. Covers network and Piston overhead. */
  sandboxMs: number;
}

interface ExecutionResult {
  passed: boolean;
  output: string;
  error?: string;
  executionTime: number; // in ms
  memoryUsed: number; // in MB
  compilationError?: string;
  /**
   * The runner could not judge the program — busy, unreachable, or refused — so `passed: false` says
   * nothing about the student's code. A grade containing one is not evidence of skill.
   */
  graderUnavailable?: boolean;
  /** Present for real executions. Absent for the simulator and for markup "execution". */
  timing?: ExecutionTiming;
  /** Set by withExecutionSlot. Kept for callers that read it directly. */
  queuedMs?: number;
  /** The sandbox stopped the program (signal, or no exit code) — a time limit or starvation. */
  killed?: boolean;
  /** Process exit code when it ran to an end; null when killed. */
  exitCode?: number | null;
}

/**
 * Code Runner Service
 * 
 * For real code execution, self-host Piston (already in docker-compose.yml as
 * the `piston` service). After it is up, install the language runtimes once:
 *   ./scripts/piston-init.sh
 * The server reaches it via PISTON_URL=http://piston:2000/api/v2 (set in compose).
 *
 * Falls back to smart simulation mode if no Piston URL configured. Simulation
 * does NOT run real code — it pattern-matches common problems — so always use
 * Piston for trustworthy output/grading.
 */
/**
 * `prompt()` for Node, so a student can write the JavaScript they were taught.
 *
 * Browsers have prompt(); Node does not. Without this, a JavaScript assignment has to be
 * written against `readline` or `readFileSync(0)` — neither of which is what a beginner has
 * been shown, and the async one is a reliable source of wrong answers because output order
 * and program exit both stop being obvious.
 *
 * THE STDIN READ IS LAZY, AND THAT IS THE WHOLE SAFETY ARGUMENT. Nothing is consumed until
 * the first prompt() call, so code that reads stdin the old way is completely undisturbed —
 * this can only ever add a capability, never take one away. That is what makes it safe to
 * switch on for every JavaScript assignment, including ones written before it existed.
 *
 * ONE LINE, deliberately: it is prepended to the student's file, so every line number in a
 * stack trace shifts by exactly one and can be shifted back. See shiftJsLineNumbers.
 *
 * Returns STRINGS, like the browser does — `Number(prompt())` stays the student's decision.
 * The message argument is discarded rather than printed: prompt("Enter a number:") must not
 * put "Enter a number:" in stdout, or the output being graded is not the program's answer.
 */
export const JS_PROMPT_PRELUDE =
  `globalThis.prompt=(function(){var L=null,i=0;return function(){if(L===null){var r='';try{r=require('fs').readFileSync(0,'utf8')}catch(e){r=''}r=String(r).replace(/\\r\\n?/g,'\\n').replace(/\\n+$/,'');L=r.length?r.split('\\n'):[]}if(i>=L.length){throw new Error('Your program asked for more input than this test case provides — it called prompt() '+(i+1)+' time(s), but only '+L.length+' input value(s) were given.')}return String(L[i++])}})();`;

/** How many lines the prelude adds. Kept next to it so the two cannot drift apart. */
const JS_PROMPT_PRELUDE_LINES = 1;

/** How many times to try reaching the runner before telling the student it is busy. */
export const RUNNER_ATTEMPTS = 3;
/** Said plainly: nothing ran, and it is not their code. */
export const RUNNER_BUSY_MESSAGE = 'The code runner is busy right now, so your code did not run. This is not a problem with your code. Please press Run again in a few seconds.';
/** The error text of a request that never reached Piston (as opposed to one Piston answered). */
export const isRunnerUnreachable = (e?: string): boolean => /fetch failed|ConnectTimeout|ECONNRESET|ECONNREFUSED|EAI_AGAIN|ETIMEDOUT|socket hang up|UND_ERR|network/i.test(String(e || ''));

class CodeRunnerService {
  private pistonUrl: string | null;
  private useRealExecution: boolean;

  constructor() {
    // Read once here only so start-up logs say which sandbox is configured. The
    // VALUE USED AT EXECUTION TIME comes from the getters below, never from this.
    this.pistonUrl = this.resolveUrl();
    this.useRealExecution = !!this.pistonUrl;

    if (this.useRealExecution) {
      console.log('🚀 [CODE RUNNER] Using Piston API at:', this.pistonUrl);
    } else {
      console.log('⚠️ [CODE RUNNER] Using simulation mode. Set PISTON_URL for real execution.');
    }
  }

  /**
   * Whether a result for this language comes from really running the program.
   *
   * Only Piston is. Without it every program is SIMULATED — pattern-matched against the expected output —
   * and HTML/CSS are compared token by token; both are fine for feedback while practising and neither is
   * a grade Skill DNA may learn from.
   */
  executesForReal(language: ProgrammingLanguage | string): boolean {
    if (language === ProgrammingLanguage.HTML || language === ProgrammingLanguage.CSS) return false;
    return this.realExecutionEnabled;
  }

  /**
   * Where student code runs, resolved on every call.
   *
   * WHY NOT CACHE IT. This used to be captured once in the constructor, on a
   * singleton, so the only way to change sandbox was to recreate the container —
   * a deploy. That is the wrong rollback story for moving execution to its own
   * host: if the new sandbox misbehaves at 10am during a class, the fix has to be
   * a settings change measured in seconds, not a deploy performed under pressure.
   *
   * settingsService resolves DB first, then process.env, so an admin can point at
   * a new host, confirm it, and point back, without touching the deployment.
   *
   * emkc.org is Piston's PUBLIC demo instance. Sending student code there means
   * shipping it to a third party and accepting their rate limits mid-exam, so it
   * is treated as "not configured" rather than as a sandbox.
   */
  private resolveUrl(): string | null {
    const raw = (settings.getStr('PISTON_URL', '') || process.env.PISTON_URL || '').trim();
    if (!raw || raw.includes('emkc.org')) return null;
    return raw.replace(/\/+$/, '');
  }

  /** True only when a real sandbox is reachable-by-configuration right now. */
  private get realExecutionEnabled(): boolean {
    return !!this.resolveUrl();
  }

  /**
   * Public form of the check above, for callers that must refuse rather than simulate —
   * the Code Visualizer, where a simulated trace would be fabricated runtime evidence.
   */
  isRealExecutionEnabled(): boolean {
    return this.realExecutionEnabled;
  }

  /**
   * The languages the sandbox can actually run right now: our mapping intersected with the
   * runtimes installed on Piston (name or alias, exact version). Throws when the sandbox is
   * unreachable, so a caller can say "the judge is down" instead of "no languages".
   */
  async installedLanguages(): Promise<ProgrammingLanguage[]> {
    const url = this.resolveUrl();
    if (!url) return [];
    const res = await fetch(`${url}/runtimes`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`Sandbox answered ${res.status}`);
    const runtimes: { language: string; version: string; aliases?: string[] }[] = await res.json() as any;
    return (Object.values(ProgrammingLanguage) as ProgrammingLanguage[]).filter((l) => {
      if (l === ProgrammingLanguage.HTML || l === ProgrammingLanguage.CSS) return false;
      const want = this.mapToPistonLanguage(l);
      return runtimes.some((r) => r.version === want.version && (r.language === want.language || (r.aliases || []).includes(want.language)));
    });
  }

  async execute(input: ExecutionInput): Promise<ExecutionResult> {
    // HTML / CSS are markup, not executable programs. Piston has no runtime for
    // them ("html-5 runtime is unknown"), so never send them there — grade them
    // by comparing the rendered markup/structure against the expected output.
    if (input.language === ProgrammingLanguage.HTML || input.language === ProgrammingLanguage.CSS) {
      return this.evaluateMarkup(input);
    }
    if (this.realExecutionEnabled) {
      return this.executeWithPiston(input);
    }
    return this.simulateExecution(input);
  }

  /**
   * Grade HTML/CSS (web) submissions without code execution.
   *
   * There is no browser/DOM on the server, so we can't render the page. Instead
   * we check that the student's markup contains the structure (tags) and the
   * visible data (text) described by the test case's expected output. This is
   * forgiving about whitespace, attributes, casing and ordering, while still
   * verifying the required elements and content are present.
   */
  private evaluateMarkup(input: ExecutionInput): ExecutionResult {
    const { code, expectedOutput } = input;

    // No expected output configured → nothing to assert against; treat as a pass
    // so the student at least sees their markup echoed back.
    if (!expectedOutput || !expectedOutput.trim()) {
      return { passed: true, output: code || '', executionTime: 1, memoryUsed: 0 };
    }

    if (!code || !code.trim()) {
      return { passed: false, output: '', error: 'No markup submitted', executionTime: 0, memoryUsed: 0 };
    }

    // Visible text content (tags stripped), normalized for comparison
    const textOf = (s: string) =>
      s.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    const codeLower = code.toLowerCase();
    const expectedText = textOf(expectedOutput);
    const actualText = textOf(code);

    // 1) Every meaningful token from the expected output must appear in the markup
    const tokens = expectedText.split(' ').filter(t => t.length > 0);
    const missingTokens = tokens.filter(t => !actualText.includes(t));

    // 2) Every HTML tag used in the expected output must appear in the markup
    const expectedTags = Array.from(expectedOutput.matchAll(/<\s*([a-zA-Z][a-zA-Z0-9]*)/g)).map(m => m[1].toLowerCase());
    const requiredTags = Array.from(new Set(expectedTags));
    const missingTags = requiredTags.filter(t => !new RegExp(`<\\s*${t}[\\s/>]`).test(codeLower));

    const passed = missingTokens.length === 0 && missingTags.length === 0;

    let error: string | undefined;
    if (!passed) {
      const parts: string[] = [];
      if (missingTags.length) parts.push(`missing element(s): ${missingTags.map(t => `<${t}>`).join(', ')}`);
      if (missingTokens.length) parts.push(`missing content: ${missingTokens.slice(0, 8).join(', ')}${missingTokens.length > 8 ? '…' : ''}`);
      error = `Output does not match the expected structure — ${parts.join('; ')}`;
    }

    return { passed, output: code, executionTime: 1, memoryUsed: 0, error };
  }

  // Smart simulation - tries to understand the code logic
  private async simulateExecution(input: ExecutionInput): Promise<ExecutionResult> {
    const { code, language, input: stdin, expectedOutput } = input;

    // Simulate execution time
    const executionTime = Math.floor(Math.random() * 150) + 20;
    const memoryUsed = Math.floor(Math.random() * 30) + 10;

    try {
      // First check for syntax errors
      const syntaxError = this.checkSyntaxErrors(code, language);
      if (syntaxError) {
        return {
          passed: false,
          output: '',
          compilationError: syntaxError,
          executionTime: 0,
          memoryUsed: 0
        };
      }

      // Try to simulate the output based on code analysis
      const simulatedOutput = this.analyzeAndSimulate(code, language, stdin);
      
      const normalizedExpected = this.normalizeOutput(expectedOutput);
      const normalizedActual = this.normalizeOutput(simulatedOutput);
      
      /**
       * ── A SIMULATED RUN IS NOT A GRADE ──────────────────────────────────────────────────
       *
       * This does not execute the program. It reads the source for keywords — "prime",
       * "fibonacci", "factorial" — and then computes the right answer ITSELF, in TypeScript,
       * from the stdin. The output it reports is not what the student's code does; it is what
       * CORRECT code would do.
       *
       * So any program mentioning the right word passed. A student could write nothing but a
       * comment saying `# prime` and be told every test passed, be awarded the XP, and have the
       * problem marked solved. That is worse than having no practice lab: it teaches that wrong
       * code is right, and writes the fiction into their record as evidence.
       *
       * It therefore comes back marked the way a busy or unreachable grader does — the flag
       * whose doctrine is already written on the interface above: a grade containing one is not
       * evidence of skill. The output is still returned, because seeing what correct code would
       * print is a useful preview. What it must not do is award a pass.
       *
       * Set PISTON_URL to grade for real. Markup is unaffected — evaluateMarkup inspects the
       * student's own HTML rather than guessing, so it judges and stays trusted.
       */
      return {
        passed: normalizedExpected === normalizedActual,
        output: simulatedOutput,
        executionTime,
        memoryUsed,
        graderUnavailable: true,
      };
    } catch (error) {
      return {
        passed: false,
        output: '',
        error: error instanceof Error ? error.message : 'Simulation error',
        executionTime: 0,
        memoryUsed: 0
      };
    }
  }

  // Basic syntax error checking
  private checkSyntaxErrors(code: string, language: ProgrammingLanguage): string | null {
    // Check for balanced braces/brackets/parentheses
    const balanceError = this.checkBracketBalance(code);
    if (balanceError) return balanceError;

    // Language-specific checks
    switch (language) {
      case ProgrammingLanguage.JAVA:
        return this.checkJavaSyntax(code);
      case ProgrammingLanguage.C:
      case ProgrammingLanguage.CPP:
        return this.checkCSyntax(code);
      case ProgrammingLanguage.PYTHON:
        return this.checkPythonSyntax(code);
      case ProgrammingLanguage.JAVASCRIPT:
      case ProgrammingLanguage.TYPESCRIPT:
        return this.checkJSSyntax(code);
      default:
        return null;
    }
  }

  // Check bracket balance
  private checkBracketBalance(code: string): string | null {
    // Remove strings and comments to avoid false positives
    const cleaned = code
      .replace(/"(?:[^"\\]|\\.)*"/g, '""')
      .replace(/'(?:[^'\\]|\\.)*'/g, "''")
      .replace(/\/\/.*$/gm, '')
      .replace(/\/\*[\s\S]*?\*\//g, '');

    const stack: string[] = [];
    const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
    const opens = new Set(['(', '[', '{']);

    for (let i = 0; i < cleaned.length; i++) {
      const char = cleaned[i];
      if (opens.has(char)) {
        stack.push(char);
      } else if (pairs[char]) {
        if (stack.length === 0 || stack.pop() !== pairs[char]) {
          return `Syntax Error: Unmatched '${char}' at position ${i}`;
        }
      }
    }

    if (stack.length > 0) {
      const unclosed = stack[stack.length - 1];
      return `Syntax Error: Unclosed '${unclosed}'`;
    }

    return null;
  }

  // Java-specific syntax checks
  private checkJavaSyntax(code: string): string | null {
    // Check for loops with missing semicolons: for(int i = 0 i < n; i++)
    const forLoopPattern = /for\s*\(\s*(?:int|long|float|double|var)\s+\w+\s*=\s*[^;]+\s+\w+\s*[<>=!]/;
    if (forLoopPattern.test(code)) {
      return 'Syntax Error: Missing semicolon in for loop initialization';
    }

    // Check for missing semicolons after statements (but not after braces)
    const lines = code.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      // Skip empty lines, comments, lines ending with { } or starting with keywords
      if (!line || 
          line.startsWith('//') || 
          line.startsWith('/*') ||
          line.startsWith('*') ||
          line.endsWith('{') || 
          line.endsWith('}') ||
          line.endsWith(',') ||
          line.startsWith('import') ||
          line.startsWith('package') ||
          line.startsWith('public class') ||
          line.startsWith('class') ||
          line.startsWith('if') ||
          line.startsWith('else') ||
          line.startsWith('for') ||
          line.startsWith('while') ||
          line.startsWith('try') ||
          line.startsWith('catch') ||
          line.startsWith('@')) {
        continue;
      }
    }

    // Check for class name not matching Main (common requirement)
    if (!code.includes('class Main') && !code.includes('class Solution')) {
      // Just a warning, not an error for now
    }

    return null;
  }

  // C/C++ syntax checks
  private checkCSyntax(code: string): string | null {
    // Check for loops with missing semicolons
    const forLoopPattern = /for\s*\(\s*(?:int|long|float|double|auto)\s+\w+\s*=\s*[^;]+\s+\w+\s*[<>=!]/;
    if (forLoopPattern.test(code)) {
      return 'Syntax Error: Missing semicolon in for loop initialization';
    }
    return null;
  }

  // Python syntax checks
  private checkPythonSyntax(code: string): string | null {
    // Check for using { } instead of indentation
    if (code.includes('{') && !code.includes('dict') && !code.includes('set')) {
      // Might be using C-style braces
    }

    // Check for missing colons after if/for/while/def/class
    const lines = code.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trimEnd();
      const trimmed = line.trim();
      if ((trimmed.startsWith('if ') || 
           trimmed.startsWith('elif ') ||
           trimmed.startsWith('else') ||
           trimmed.startsWith('for ') ||
           trimmed.startsWith('while ') ||
           trimmed.startsWith('def ') ||
           trimmed.startsWith('class ')) && 
          !trimmed.endsWith(':') && 
          !trimmed.includes('#')) {
        return `Syntax Error: Missing colon at line ${i + 1}: "${trimmed}"`;
      }
    }

    // Check for using semicolons
    if (code.includes(';') && !code.includes('";') && !code.includes("';")) {
      // Just a style warning - semicolons are valid in Python
    }

    return null;
  }

  // JavaScript/TypeScript syntax checks
  private checkJSSyntax(code: string): string | null {
    // Check for common JS mistakes
    // Missing closing parenthesis in arrow functions
    const arrowCount = (code.match(/=>/g) || []).length;
    if (arrowCount > 0) {
      // Basic check - could be expanded
    }
    return null;
  }

  // Analyze code and try to produce simulated output
  private analyzeAndSimulate(code: string, language: ProgrammingLanguage, input: string): string {
    const codeLower = code.toLowerCase();
    const inputTrimmed = input.trim();
    const inputNum = parseInt(inputTrimmed, 10);
    
    // ============================================
    // Prime Number Detection
    // ============================================
    if (codeLower.includes('prime') || 
        codeLower.includes('isprime') || 
        codeLower.includes('is_prime') ||
        (codeLower.includes('%') && codeLower.includes('for') && codeLower.includes('sqrt'))) {
      
      if (!isNaN(inputNum)) {
        const isPrime = this.checkPrime(inputNum);
        
        // Detect output format from code
        if (code.includes('"Prime"') || code.includes("'Prime'")) {
          return isPrime ? 'Prime' : 'Not Prime';
        }
        if (code.includes('"prime"') || code.includes("'prime'")) {
          return isPrime ? 'prime' : 'not prime';
        }
        if (code.includes('Yes') || code.includes('YES')) {
          return isPrime ? 'Yes' : 'No';
        }
        if (code.includes('true') || code.includes('True')) {
          return isPrime ? 'true' : 'false';
        }
        // Default format
        return isPrime ? 'Prime' : 'Not Prime';
      }
    }

    // ============================================
    // Even/Odd Detection
    // ============================================
    if ((codeLower.includes('even') || codeLower.includes('odd')) && 
        (codeLower.includes('%') || codeLower.includes('mod'))) {
      if (!isNaN(inputNum)) {
        const isEven = inputNum % 2 === 0;
        if (code.includes('Even') || code.includes('Odd')) {
          return isEven ? 'Even' : 'Odd';
        }
        return isEven ? 'even' : 'odd';
      }
    }

    // ============================================
    // Fibonacci Detection
    // ============================================
    if (codeLower.includes('fibonacci') || codeLower.includes('fib')) {
      if (!isNaN(inputNum) && inputNum >= 0 && inputNum <= 30) {
        return String(this.fibonacci(inputNum));
      }
    }

    // ============================================
    // Factorial Detection
    // ============================================
    if (codeLower.includes('factorial') || codeLower.includes('fact')) {
      if (!isNaN(inputNum) && inputNum >= 0 && inputNum <= 20) {
        return String(this.factorial(inputNum));
      }
    }

    // ============================================
    // Remove Duplicates from Array
    // ============================================
    if (codeLower.includes('duplicate') || codeLower.includes('unique') || 
        codeLower.includes('linkedhashset') || codeLower.includes('set<')) {
      const arrayMatch = inputTrimmed.match(/^\[(.+)\]$/);
      if (arrayMatch) {
        try {
          const elements = arrayMatch[1].split(',').map(s => s.trim());
          const uniqueElements = [...new Set(elements)];
          return '[' + uniqueElements.join(', ') + ']';
        } catch (e) {
          // Continue to fallback
        }
      }
    }

    // ============================================
    // Reverse String Detection
    // ============================================
    if (codeLower.includes('reverse') && !codeLower.includes('array')) {
      if (inputTrimmed && !inputTrimmed.startsWith('[')) {
        return inputTrimmed.split('').reverse().join('');
      }
    }

    // ============================================
    // Palindrome Detection
    // ============================================
    if (codeLower.includes('palindrome')) {
      if (inputTrimmed) {
        const cleaned = inputTrimmed.toLowerCase().replace(/[^a-z0-9]/g, '');
        const isPalindrome = cleaned === cleaned.split('').reverse().join('');
        if (code.includes('true') || code.includes('True') || code.includes('false')) {
          return isPalindrome ? 'true' : 'false';
        }
        return isPalindrome ? 'Yes' : 'No';
      }
    }

    // ============================================
    // Second Largest Element
    // ============================================
    if (codeLower.includes('second') && (codeLower.includes('largest') || codeLower.includes('max'))) {
      const arrayMatch = inputTrimmed.match(/^\[(.+)\]$/);
      if (arrayMatch) {
        try {
          const nums = arrayMatch[1].split(',').map(s => parseInt(s.trim(), 10));
          const uniqueSorted = [...new Set(nums)].sort((a, b) => b - a);
          if (uniqueSorted.length >= 2) {
            return String(uniqueSorted[1]);
          }
        } catch (e) {
          // Continue to fallback
        }
      }
    }

    // ============================================
    // Binary Search
    // ============================================
    if (codeLower.includes('binary') && codeLower.includes('search')) {
      // Input format: [1,2,3,4,5],3
      const bsMatch = inputTrimmed.match(/^\[(.+)\],\s*(\d+)$/);
      if (bsMatch) {
        try {
          const nums = bsMatch[1].split(',').map(s => parseInt(s.trim(), 10));
          const target = parseInt(bsMatch[2], 10);
          const index = nums.indexOf(target);
          return String(index);
        } catch (e) {
          // Continue to fallback
        }
      }
    }

    // ============================================
    // Two Sum Problem
    // ============================================
    if (codeLower.includes('two') && codeLower.includes('sum')) {
      const twoSumMatch = inputTrimmed.match(/^\[(.+)\],\s*(\d+)$/);
      if (twoSumMatch) {
        try {
          const nums = twoSumMatch[1].split(',').map(s => parseInt(s.trim(), 10));
          const target = parseInt(twoSumMatch[2], 10);
          for (let i = 0; i < nums.length; i++) {
            for (let j = i + 1; j < nums.length; j++) {
              if (nums[i] + nums[j] === target) {
                return '[' + i + ', ' + j + ']';
              }
            }
          }
          return '[-1, -1]';
        } catch (e) {
          // Continue to fallback
        }
      }
    }

    // ============================================
    // Reverse Array/Linked List
    // ============================================
    if (codeLower.includes('reverse') && (codeLower.includes('array') || codeLower.includes('list') || codeLower.includes('linked'))) {
      const arrayMatch = inputTrimmed.match(/^\[(.+)\]$/);
      if (arrayMatch) {
        try {
          const elements = arrayMatch[1].split(',').map(s => s.trim());
          return '[' + elements.reverse().join(', ') + ']';
        } catch (e) {
          // Continue to fallback
        }
      }
    }

    // Fallback to pattern extraction
    return this.extractSimulatedOutput(code, language, input);
  }

  // Helper: Check if number is prime
  private checkPrime(n: number): boolean {
    if (n <= 1) return false;
    if (n <= 3) return true;
    if (n % 2 === 0 || n % 3 === 0) return false;
    for (let i = 5; i * i <= n; i += 6) {
      if (n % i === 0 || n % (i + 2) === 0) return false;
    }
    return true;
  }

  // Helper: Calculate fibonacci
  private fibonacci(n: number): number {
    if (n <= 1) return n;
    let a = 0, b = 1;
    for (let i = 2; i <= n; i++) {
      const temp = a + b;
      a = b;
      b = temp;
    }
    return b;
  }

  // Helper: Calculate factorial
  private factorial(n: number): number {
    if (n <= 1) return 1;
    let result = 1;
    for (let i = 2; i <= n; i++) {
      result *= i;
    }
    return result;
  }

  /**
   * Real execution, behind the concurrency cap.
   *
   * Everything that reaches Piston goes through here, so the cap is global: assignments,
   * the Practice Lab and drills all draw from the same pool of slots rather than each
   * having their own and collectively overwhelming the box.
   */
  private async executeWithPiston(input: ExecutionInput): Promise<ExecutionResult> {
    try {
      return await withExecutionSlot(() => this.executeOnPiston(input), input.language, input.queueScope || 'lms');
    } catch (e: any) {
      if (isQueueTimeout(e)) {
        // Say what actually happened. The old code called every kill a time limit and
        // told students to look for an infinite loop in code that had none.
        return {
          passed: false, output: '',
          /* Says WHERE they are in the queue, not just that something is wrong. A wait with a
             number in it reads as a wait; a bare "server is busy" reads as broken, and that is
             how students reported it. */
          error: busyMessage(input.language),
          executionTime: 0, memoryUsed: 0, graderUnavailable: true,
        };
      }
      throw e;
    }
  }

  /**
   * One run, with a few quiet retries when the code runner could not be REACHED.
   *
   * "fetch failed" / ConnectTimeoutError means the request never got to Piston (its web server was
   * too busy to accept the connection, as it can be when a whole class presses Run at once). The code
   * did not run, so running it again is safe, and it usually works a second later. Without this the
   * student was shown the words "fetch failed" and zero passing tests, for a program that was fine.
   * Anything Piston actually ANSWERED (a failing test, a compile error, a 429) is never retried.
   */
  private async executeOnPiston(input: ExecutionInput): Promise<ExecutionResult> {
    let last: ExecutionResult | null = null;
    for (let attempt = 0; attempt < RUNNER_ATTEMPTS; attempt++) {
      last = await this.executeOnPistonOnce(input);
      if (!(last.graderUnavailable && isRunnerUnreachable(last.error))) return last;
      if (attempt < RUNNER_ATTEMPTS - 1) {
        console.warn(`[PISTON] runner unreachable (attempt ${attempt + 1}/${RUNNER_ATTEMPTS}), retrying: ${last.error}`);
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1) + Math.floor(Math.random() * 400)));
      }
    }
    return { ...(last as ExecutionResult), error: RUNNER_BUSY_MESSAGE };
  }

  private async executeOnPistonOnce(input: ExecutionInput): Promise<ExecutionResult> {
    const { code, language, input: stdin, expectedOutput, timeLimit } = input;
    const startedAt = Date.now();

    try {
      const pistonLanguage = this.mapToPistonLanguage(language);

      /**
       * The only place a student's file is assembled, so the only place the prompt() shim
       * needs to exist. Both the reference solution (during generation) and the student's
       * submission come through here, which is what makes their outputs comparable at all.
       */
      const usePromptShim = !!input.enablePromptInput && language === ProgrammingLanguage.JAVASCRIPT;
      const sourceCode = usePromptShim ? `${JS_PROMPT_PRELUDE}\n${code}` : code;
      const lineOffset = usePromptShim ? JS_PROMPT_PRELUDE_LINES : 0;

      // For Java, filename MUST match the public class name or Piston fails to compile
      let fileName: string | undefined;
      if (language === ProgrammingLanguage.JAVA) {
        const classMatch = code.match(/public\s+class\s+(\w+)/);
        fileName = classMatch ? `${classMatch[1]}.java` : 'Main.java';
      }
      
      // On this Piston build, compiled languages (Java/C++/…) compile INSIDE the
      // run stage, and a cold javac+JVM start alone can use ~13-14s of CPU. So run
      // limits must be generous enough to cover compilation, otherwise the job is
      // SIGKILLed mid-run ("Killed") AFTER printing output and a correct solution
      // is scored 0. A clean Java run measured ~13.5s CPU, so floor at 20s and
      // allow up to 30s (matches PISTON_RUN_* caps in docker-compose) rather than
      // the per-test timeLimit, which is far too small for compiled languages.
      // Floor raised 20s -> 30s to match Piston's own PISTON_RUN_TIMEOUT cap. Under any
      // queueing at all a cold javac plus JVM start can pass 20s, and the extra ten
      // seconds is free — it only ever applies to a program that would otherwise be
      // killed for being slow rather than wrong.
      const runLimit = input.runLimitMs
        ? Math.min(Math.max(input.runLimitMs, 1000), 30000)
        : Math.min(Math.max(timeLimit || 5000, 30000), 30000);
      const requestBody = {
        language: pistonLanguage.language,
        version: pistonLanguage.version,
        files: [{ name: fileName, content: sourceCode }],
        stdin: stdin || '',
        run_timeout: runLimit,
        run_cpu_time: runLimit,
        // Must not exceed Piston's configured caps (PISTON_COMPILE_* = 20000),
        // or Piston rejects the request with HTTP 400.
        compile_timeout: 20000,
        compile_cpu_time: 20000,
      };

      console.log('[PISTON] Request:', JSON.stringify({
        language: requestBody.language,
        version: requestBody.version,
        fileName,
        codeLength: code?.length,
        stdin: stdin?.substring(0, 50),
        run_timeout: requestBody.run_timeout
      }));

      const response = await fetch(`${this.resolveUrl()}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
      });

      if (!response.ok) {
        const errorBody = await response.text();
        // Piston refuses with 429 when its own job limit is reached. That is the sandbox
        // saying "busy", not the student's code failing, and it must not surface as a
        // scary API error.
        if (response.status === 429) {
          return {
            passed: false, output: '',
            /* Piston's own 429: its job limit, not ours. Same message, same reason. */
            error: busyMessage(language),
            executionTime: Date.now() - startedAt, memoryUsed: 0, graderUnavailable: true,
          };
        }
        // The sandbox's request-size limit, not the student's code. Piston answers 400 (not
        // 413) with body-parser's stack trace; say so plainly instead of a runtime error.
        if (response.status === 413 || /PayloadTooLarge|request entity too large/i.test(errorBody)) {
          return {
            passed: false, output: '',
            error: 'This test input is too large for the code runner. Ask your admin to raise the runner\'s request limit.',
            executionTime: Date.now() - startedAt, memoryUsed: 0, graderUnavailable: true,
          };
        }
        console.error('[PISTON] Error response:', response.status, errorBody);
        throw new Error(`Piston API error: ${response.statusText} - ${errorBody}`);
      }

      const result: any = await response.json();

      /*
       * Decompose the cost while we still have the stages. Piston reports compile and run
       * separately with cpu_time and wall_time on each; all of it used to be collapsed into one
       * `executionTime` and the rest discarded, which is why "a Java run takes 7 seconds" could
       * not be broken down into javac, JVM start, queue wait and the student's own logic.
       *
       * num() returns 0 rather than NaN or a guess when a field is missing, so a caller can
       * tell "not reported" from "fast".
       */
      const num = (v: unknown): number => {
        const n = Number(v);
        return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
      };
      const timing: ExecutionTiming = {
        queuedMs: 0, // filled in by withExecutionSlot, which is the only place that knows
        compileMs: num(result.compile?.cpu_time ?? result.compile?.wall_time),
        runMs: num(result.run?.cpu_time),
        wallMs: num(result.run?.wall_time),
        sandboxMs: Date.now() - startedAt,
      };

      /*
       * One structured line per execution, so the numbers can be read out of the logs instead
       * of measured by hand. Deliberately machine-greppable: `grep PISTON-TIMING`.
       */
      console.log('[PISTON-TIMING] ' + JSON.stringify({
        lang: pistonLanguage.language,
        ver: pistonLanguage.version,
        bytes: sourceCode?.length ?? 0,
        ...timing,
        exit: result.run?.code ?? null,
        signal: result.run?.signal ?? null,
      }));

      // Compilation errors from the dedicated compile stage
      if (result.compile && result.compile.code !== 0) {
        return {
          passed: false,
          output: '',
          compilationError: result.compile.stderr || result.compile.output || 'Compilation failed',
          executionTime: 0,
          memoryUsed: 0,
          timing,
        };
      }

      // Reported against the student's own line numbering, not the file we actually sent.
      // Without this a syntax error on their line 3 is reported as line 4, and they go
      // looking at the wrong line of their own code.
      const runStderr = this.shiftJsLineNumbers((result.run.stderr || '').trim(), lineOffset);

      // Run stage failed or was killed
      if (result.run.code !== 0 || result.run.signal) {
        // Some packages (Java) compile in the run stage and report compile
        // failures via run.stderr — surface those as a compilation error.
        if (/\berror:|compilation failed|cannot find symbol|';' expected|is public, should be declared/i.test(runStderr)) {
          return {
            passed: false,
            output: '',
            compilationError: runStderr,
            executionTime: 0,
            memoryUsed: 0,
            timing,
          };
        }

        const elapsed = Date.now() - startedAt;
        const killed = !!result.run.signal || result.run.code === null;

        /**
         * A SIGKILL means "we stopped it", not "it looped forever".
         *
         * Under load a correct program is killed for being slow, and the old message
         * accused the student of an infinite loop — so they hunted a bug that did not
         * exist and reported the product as broken. A program that produced output before
         * dying, or that died well under the limit, was starved of CPU, not looping.
         */
        const producedOutput = !!(result.run.stdout || '').trim();
        const wellUnderLimit = elapsed < runLimit * 0.6;
        const starved = killed && (producedOutput || wellUnderLimit);

        const errorMsg = runStderr
          || (starved
              ? 'The server was busy and had to stop your program before it finished. This is not a problem with your code — press Run again in a few seconds.'
              : killed
                ? 'Time limit exceeded — your program ran too long (check for an infinite loop, or reading input that was never provided).'
                : `Program exited with code ${result.run.code}`);

        return {
          passed: false,
          output: result.run.stdout || '',
          error: errorMsg,
          // Real elapsed time. This was hardcoded to 0, which is why every failed test
          // showed "0ms" and made a 32-second starvation look instantaneous.
          executionTime: elapsed,
          memoryUsed: 0,
          timing,
          killed,
          exitCode: result.run.code ?? null,
        };
      }

      const actualOutput = result.run.stdout || '';

      // Report REAL figures when this Piston build provides them, and 0 when it
      // doesn't, so callers can hide the metric. These used to be Math.random(),
      // which meant every "Execution Time / Memory Used" the students saw was
      // fabricated. `memory` is bytes; wall/cpu_time are milliseconds.
      const wall = Number(result.run.wall_time ?? result.run.cpu_time ?? 0);
      const memBytes = Number(result.run.memory ?? 0);

      return {
        passed: this.compareOutputs(expectedOutput, actualOutput, input.comparisonMode),
        output: actualOutput,
        executionTime: Number.isFinite(wall) && wall > 0 ? Math.round(wall) : 0,
        memoryUsed: Number.isFinite(memBytes) && memBytes > 0 ? Math.round((memBytes / (1024 * 1024)) * 10) / 10 : 0,
        timing,
      };

    } catch (error) {
      console.error('Piston execution error:', error);
      return {
        passed: false,
        output: '',
        error: error instanceof Error ? error.message : 'Execution failed',
        executionTime: 0,
        memoryUsed: 0,
        graderUnavailable: true,
      };
    }
  }

  // Map our language enum to Piston language/version
  private mapToPistonLanguage(language: ProgrammingLanguage): { language: string; version: string } {
    const mapping: Record<ProgrammingLanguage, { language: string; version: string }> = {
      [ProgrammingLanguage.JAVASCRIPT]: { language: 'javascript', version: '18.15.0' },
      [ProgrammingLanguage.TYPESCRIPT]: { language: 'typescript', version: '5.0.3' },
      [ProgrammingLanguage.PYTHON]: { language: 'python', version: '3.10.0' },
      [ProgrammingLanguage.JAVA]: { language: 'java', version: '15.0.2' },
      [ProgrammingLanguage.CPP]: { language: 'c++', version: '10.2.0' },
      [ProgrammingLanguage.C]: { language: 'c', version: '10.2.0' },
      [ProgrammingLanguage.CSHARP]: { language: 'csharp', version: '6.12.0' },
      [ProgrammingLanguage.GO]: { language: 'go', version: '1.16.2' },
      [ProgrammingLanguage.RUST]: { language: 'rust', version: '1.68.2' },
      [ProgrammingLanguage.SQL]: { language: 'sqlite3', version: '3.36.0' },
      [ProgrammingLanguage.HTML]: { language: 'html', version: '5' },
      [ProgrammingLanguage.CSS]: { language: 'css', version: '3' }
    };

    return mapping[language] || { language: 'javascript', version: '18.15.0' };
  }

  // Extract simulated output from code (basic pattern matching)
  private extractSimulatedOutput(code: string, language: ProgrammingLanguage, input: string): string {
    // This is a simplified simulation
    // In reality, you would need actual code execution
    
    // For demo purposes, look for console.log, print, System.out.println patterns
    
    // Pattern 1: Direct print statements with values
    const printPatterns = [
      /console\.log\s*\(\s*['"`](.+?)['"`]\s*\)/g,  // JavaScript
      /print\s*\(\s*['"`](.+?)['"`]\s*\)/g,          // Python
      /System\.out\.println\s*\(\s*['"`](.+?)['"`]\s*\)/g, // Java
      /printf\s*\(\s*['"`](.+?)['"`]/g,              // C/C++
      /Console\.WriteLine\s*\(\s*['"`](.+?)['"`]\s*\)/g // C#
    ];

    for (const pattern of printPatterns) {
      const matches = code.matchAll(pattern);
      const outputs: string[] = [];
      for (const match of matches) {
        outputs.push(match[1]);
      }
      if (outputs.length > 0) {
        return outputs.join('\n');
      }
    }

    // Pattern 2: Check for arithmetic operations with output
    // Look for simple Hello World type patterns
    if (code.toLowerCase().includes('hello')) {
      if (code.includes('Hello World') || code.includes('Hello, World')) {
        return 'Hello World';
      }
      return 'Hello';
    }

    // Pattern 3: Try to extract computed values (basic math)
    if (input) {
      try {
        const numbers = input.split(/[\s,]+/).map(Number).filter(n => !isNaN(n));
        if (numbers.length >= 2) {
          // Check if code looks like sum operation
          if (code.includes('+') && (code.includes('sum') || code.includes('add'))) {
            return String(numbers.reduce((a, b) => a + b, 0));
          }
          // Check if code looks like multiplication
          if (code.includes('*') && (code.includes('product') || code.includes('multiply'))) {
            return String(numbers.reduce((a, b) => a * b, 1));
          }
          // Check if code looks like finding max
          if (code.includes('max') || code.includes('Math.max')) {
            return String(Math.max(...numbers));
          }
          // Check if code looks like finding min
          if (code.includes('min') || code.includes('Math.min')) {
            return String(Math.min(...numbers));
          }
        }
      } catch {
        // Ignore parsing errors
      }
    }

    // Default: Return empty or simulated success
    // In a real scenario, this should be actual code execution
    return '';
  }

  // Normalize output for comparison. Ignores differences that are invisible to
  // the student and never meaningful to a problem: line-ending style, trailing
  // whitespace on each line (e.g. a stray space from print(x + " ")), and
  // trailing blank lines. Content and internal spacing are preserved.
  /**
   * Put stack-trace line numbers back into the student's coordinate system.
   *
   * The prompt() prelude is prepended to their file, so Node reports every line one higher
   * than the student wrote. Matches both `file.js:4` and `file.js:4:11`, which is how Node
   * prints the offending line and each stack frame. A no-op when no prelude was added.
   *
   * Piston names a JavaScript file `file0.code` (no name is sent for it), not `*.js`. This
   * used to match only `.js:`, so it never fired, and every JavaScript error a student saw
   * pointed one line below the real one.
   */
  shiftJsLineNumbers(text: string, offset: number): string {
    if (!text || !offset) return text;
    return text.replace(/((?:\.js|\bfile\d+\.code):)(\d+)/g, (_m, prefix: string, n: string) =>
      `${prefix}${Math.max(1, Number(n) - offset)}`);
  }

  private normalizeOutput(output: string, mode: string = 'lenient'): string {
    let s = (output || '')
      .replace(/\r\n?/g, '\n')                 // normalize CRLF / CR → LF
      .split('\n')
      .map((line) => line.replace(/[ \t]+$/, '')) // strip trailing spaces/tabs per line
      .join('\n')
      .replace(/\n+$/, '')                      // drop trailing blank lines
      .trim();
    if (mode === 'exact') return s;
    // Lenient (default): also trim leading whitespace per line and collapse internal
    // runs of spaces/tabs — a correct answer shouldn't fail on stray/extra spacing.
    s = s.split('\n').map((line) => line.trim().replace(/[ \t]+/g, ' ')).join('\n');
    if (mode === 'case_insensitive') s = s.toLowerCase();
    return s;
  }

  // Compare expected vs actual output under the assignment's comparison mode.
  private compareOutputs(expected: string, actual: string, mode: string = 'lenient'): boolean {
    const m = mode || 'lenient';
    if (m === 'numeric') {
      // Token-wise compare; numbers match within a small tolerance (5.0 == 5).
      const toks = (s: string) => (s || '').replace(/\r\n?/g, '\n').trim().split(/\s+/).filter(Boolean);
      const e = toks(expected), a = toks(actual);
      if (e.length !== a.length) return false;
      for (let i = 0; i < e.length; i++) {
        const en = Number(e[i]), an = Number(a[i]);
        if (!isNaN(en) && !isNaN(an)) { if (Math.abs(en - an) > 1e-6) return false; }
        else if (e[i] !== a[i]) return false;
      }
      return true;
    }
    return this.normalizeOutput(expected, m) === this.normalizeOutput(actual, m);
  }

  // Get available languages
  async getAvailableLanguages(): Promise<string[]> {
    try {
      const response = await fetch(`${this.resolveUrl()}/runtimes`);
      const runtimes = await response.json() as any[];
      return runtimes.map((r: any) => r.language);
    } catch {
      console.error('Failed to fetch Piston runtimes');
      return Object.values(ProgrammingLanguage);
    }
  }

  // Check if service is healthy
  async healthCheck(): Promise<boolean> {
    try {
      const response = await fetch(`${this.resolveUrl()}/runtimes`);
      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * Run one program against MANY test cases: compile once, fresh process per case.
   *
   * ── WHY ───────────────────────────────────────────────────────────────────
   *
   * Grading called execute() once per test case, so a five-case assignment compiled
   * identical Java five times. Measured on the execution host: a Java job costs
   * ~420ms and almost all of it is javac plus JVM start — the student's own logic is
   * microseconds. Five cases took 2,177ms to do about a millisecond of work.
   *
   * Compiling once and forking a fresh JVM per case costs ~935ms fixed and ~67ms per
   * case. Marginal cost drops 6x, so the saving grows with the number of cases:
   * 5 cases 2,177 -> ~1,320ms, 20 cases ~8,700 -> ~2,320ms.
   *
   * ── WHY A FRESH PROCESS RATHER THAN A LOOP IN ONE JVM ─────────────────────
   *
   * Calling main() five times inside one JVM would be faster still, and wrong.
   * Static state would carry between cases, System.exit() in the student's code
   * would end the whole batch, and an uncaught exception would abandon the rest.
   * Separate Piston jobs gave isolation for free; a separate process keeps it.
   * Verified on the sandbox: a static counter reads 1 in every case, System.exit(3)
   * ends only its own case, a thrown exception ends only its own case, and an
   * infinite loop is killed on its own timeout while the remaining cases still run.
   *
   * ── IT DECLINES MORE OFTEN THAN IT ACCEPTS ────────────────────────────────
   *
   * The fixed cost only pays back from about three cases, and this path exists for
   * Java, where startup dominates. Everything else — other languages, one or two
   * cases, simulation mode — falls through to the original per-case path, which is
   * unchanged. A caller can always use this; it decides whether it is worth it.
   */
  async executeBatch(args: {
    code: string;
    language: ProgrammingLanguage;
    cases: { input: string; expectedOutput: string; timeLimit?: number }[];
    memoryLimit?: number;
    comparisonMode?: 'lenient' | 'exact' | 'case_insensitive' | 'numeric';
    enablePromptInput?: boolean;
  }): Promise<ExecutionResult[]> {
    const { code, language, cases, memoryLimit = 256, comparisonMode = 'lenient', enablePromptInput } = args;

    /* The fallback must reproduce execute()'s arguments EXACTLY, including the
       JavaScript prompt() opt-in. Dropping it here would silently break every JS
       assignment that reads input the way students were taught — and it would only
       show up as wrong answers, never as an error. */
    /* At most this many of ONE caller's cases in flight at a time. The global semaphore
       already caps total concurrency; this caps one submission's share of it, so a
       seven-case answer cannot hold every slot on the platform while the people behind it
       time out waiting. Two keeps a little parallelism for the cheap languages. */
    const PER_CALLER_LIMIT = 2;

    const oneByOne = async (): Promise<ExecutionResult[]> => {
      const out: ExecutionResult[] = new Array(cases.length);
      let next = 0;
      const worker = async () => {
        for (;;) {
          const i = next++;
          if (i >= cases.length) return;
          const tc = cases[i];
          out[i] = await this.execute({
            code, language, input: tc.input, expectedOutput: tc.expectedOutput,
            timeLimit: tc.timeLimit || 5000, memoryLimit, comparisonMode, enablePromptInput,
          });
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(PER_CALLER_LIMIT, cases.length) }, worker),
      );
      return out;
    };

    // Java only, three cases or more, and never against the simulator — a
    // simulated batch would be fabricated grading.
    if (language !== ProgrammingLanguage.JAVA || cases.length < 3 || !this.realExecutionEnabled) {
      return oneByOne();
    }

    const cls = (code.match(/public\s+class\s+(\w+)/) || [])[1] || 'Main';
    // Control lines are tagged with a per-request nonce and carry base64 payloads,
    // so a student printing our marker cannot forge a result or corrupt parsing.
    const nonce = Math.random().toString(36).slice(2, 10);
    const perCaseMs = Math.max(1000, Math.min(...cases.map(c => c.timeLimit || 5000)));

    const runner = `
import java.io.*; import java.nio.charset.StandardCharsets;
import java.util.Base64; import java.util.concurrent.TimeUnit;
public class CBRunner {
  static String b64(byte[] b){ return Base64.getEncoder().encodeToString(b); }
  public static void main(String[] a) throws Exception {
    Process c = new ProcessBuilder("javac","${cls}.java").redirectErrorStream(true).start();
    byte[] cerr = c.getInputStream().readAllBytes();
    if (c.waitFor() != 0) { System.out.println("##${nonce}##C|"+b64(cerr)); return; }
    String[] inputs = new String[]{${cases.map(c => JSON.stringify(c.input ?? '')).join(',')}};
    for (int i = 0; i < inputs.length; i++) {
      long t0 = System.currentTimeMillis();
      Process p = new ProcessBuilder("java","-Xmx${memoryLimit}m","${cls}").start();
      OutputStream os = p.getOutputStream();
      os.write(inputs[i].getBytes(StandardCharsets.UTF_8)); os.write('\\n'); os.close();
      boolean done = p.waitFor(${perCaseMs}, TimeUnit.MILLISECONDS);
      byte[] out, err;
      if (!done) { p.destroyForcibly(); p.waitFor();
        out = p.getInputStream().readAllBytes(); err = "TIMEOUT".getBytes(StandardCharsets.UTF_8); }
      else { out = p.getInputStream().readAllBytes(); err = p.getErrorStream().readAllBytes(); }
      System.out.println("##${nonce}##R|"+i+"|"+(done?p.exitValue():-1)+"|"
        +(System.currentTimeMillis()-t0)+"|"+b64(out)+"|"+b64(err));
    }
  }
}`;

    try {
      const res = await withExecutionSlot(() => fetch(`${this.resolveUrl()}/execute`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: 'java', version: '15.0.2',
          files: [{ name: 'CBRunner', content: runner }, { name: `${cls}.java`, content: code }],
          stdin: '', run_timeout: 30000, run_cpu_time: 30000,
          compile_timeout: 20000, compile_cpu_time: 20000,
        }),
      }), language);

      if (!res.ok) return oneByOne();
      const j: any = await res.json();
      const lines: string[] = String(j?.run?.stdout || '').split('\n');
      const dec = (s: string) => Buffer.from(s || '', 'base64').toString('utf8');

      const compileLine = lines.find(l => l.startsWith(`##${nonce}##C|`));
      if (compileLine) {
        const msg = dec(compileLine.split('|')[1]);
        return cases.map(() => ({
          passed: false, output: '', compilationError: msg, error: msg,
          executionTime: 0, memoryUsed: 0,
        }));
      }

      const out: ExecutionResult[] = [];
      for (let i = 0; i < cases.length; i++) {
        const line = lines.find(l => l.startsWith(`##${nonce}##R|${i}|`));
        // A missing line means the batch died partway (job timeout, OOM). Fall back
        // rather than score a case nobody ran.
        if (!line) return oneByOne();
        const [, , exit, ms, so, se] = line.split('|');
        const stdout = dec(so); const stderr = dec(se);
        const timedOut = exit === '-1';
        out.push({
          passed: !timedOut && exit === '0' && this.compareOutputs(cases[i].expectedOutput, stdout, comparisonMode),
          output: stdout,
          error: timedOut ? 'Time limit exceeded' : (stderr || undefined),
          executionTime: Number(ms) || 0,
          memoryUsed: 0,
        });
      }
      return out;
    } catch {
      return oneByOne();
    }
  }
}

export default new CodeRunnerService();
