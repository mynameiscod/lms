import { LibTopic } from '../types';

export const coreJavaB: LibTopic[] = [
  // ───────────────────────────── LOOPS ─────────────────────────────
  {
    code: 'LOOPS',
    title: 'Loops & Jump Statements',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "How many times is Hi printed?\n```java\nfor (int i = 0; i < 5; i++) {\n  System.out.println(\"Hi\");\n}\n```",
          options: ["4", "5", "6", "It never stops"],
          answer: 1,
          level: 'easy',
          why: "i takes the values 0, 1, 2, 3 and 4, which is five values, and the loop stops when i becomes 5. Starting from 0 with i < 5 always gives exactly 5 rounds.",
        },
        {
          q: "How many times is Hi printed?\n```java\nfor (int i = 0; i < 5; i += 2) {\n    System.out.println(\"Hi\");\n}\n```",
          options: ["5", "2", "3", "4"],
          answer: 2,
          level: 'easy',
          why: "i takes the values 0, 2 and 4; at 6 the condition i < 5 is false and the loop stops, so Hi prints 3 times. Counting 5 forgets that i grows by 2 each time.",
        },
        {
          q: "What does the continue statement do inside a loop?",
          options: ["Skips the rest of the current round and moves to the next round", "Stops the whole loop immediately", "Restarts the loop from the very first round", "Ends the program"],
          answer: 0,
          level: 'easy',
          why: "continue jumps to the next round (for a for loop, the update part runs next). break is the one that stops the loop completely.",
        },
        {
          q: "What is printed?\n```java\nint i = 1;\nwhile (i <= 10) {\n  i = i * 2;\n}\nSystem.out.println(i);\n```",
          options: ["8", "10", "16", "32"],
          answer: 2,
          level: 'easy',
          why: "i goes 1, 2, 4, 8, 16. When i is 8 the condition 8 <= 10 is still true, so it doubles once more to 16, and then 16 <= 10 is false. 8 is a common wrong answer because people stop one round early.",
        },
        {
          q: "marks is an int array. Which loop header correctly visits every value in it with an enhanced for loop?",
          options: ["for (marks : int m)", "for (int m in marks)", "for (int m = marks)", "for (int m : marks)"],
          answer: 3,
          level: 'easy',
          why: "The enhanced for loop is written as for (Type variable : arrayOrCollection). Java uses a colon, not the word in like some other languages.",
        },
        {
          q: "What is printed?\n```java\nfor (int i = 1; i <= 10; i++) {\n  if (i % 4 == 0) break;\n  System.out.print(i + \" \");\n}\n```",
          options: ["1 2 3 ", "1 2 3 4 ", "1 2 3 5 6 7 9 10 ", "4 8 "],
          answer: 0,
          level: 'medium',
          why: "When i reaches 4, i % 4 == 0 is true and break ends the loop before 4 is printed. The option that skips 4 and 8 would be the result of continue, not break.",
        },
        {
          q: "What is printed?\n```java\nint sum = 0;\nfor (int i = 1; i <= 6; i++) {\n  if (i % 2 == 0) continue;\n  sum += i;\n}\nSystem.out.println(sum);\n```",
          options: ["21", "12", "9", "6"],
          answer: 2,
          level: 'medium',
          why: "continue skips the even numbers, so only 1 + 3 + 5 = 9 is added. 12 would be the sum of the even numbers and 21 the sum of all six.",
        },
        {
          q: "Does this code compile?\n```java\nfor (int i = 0; i < 3; i++) {\n}\nSystem.out.println(i);\n```",
          options: ["Yes, it prints 3", "No, because i is declared inside the for header and does not exist after the loop", "Yes, it prints 2", "No, because a for loop cannot have an empty body"],
          answer: 1,
          level: 'medium',
          why: "A variable declared in the for header lives only inside the loop, so the println line gives a cannot find symbol error. To use it later, declare int i; before the loop. An empty body {} is allowed.",
        },
        {
          q: "What is printed?\n```java\nint n = 10;\ndo {\n  System.out.print(n + \" \");\n  n++;\n} while (n < 5);\n```",
          options: ["Nothing is printed", "10 11 12 13 14 ", "It runs forever", "10 "],
          answer: 3,
          level: 'medium',
          why: "The do-while body runs once and prints 10, then n becomes 11 and 11 < 5 is false, so the loop ends. A while loop with the same condition would print nothing.",
        },
        {
          q: "How many stars are printed in total?\n```java\nfor (int i = 1; i <= 3; i++) {\n  for (int j = 1; j <= i; j++) {\n    System.out.print(\"*\");\n  }\n  System.out.println();\n}\n```",
          options: ["3", "6", "9", "5"],
          answer: 1,
          level: 'medium',
          why: "The inner loop runs i times for each row, so the rows have 1, 2 and 3 stars: 1 + 2 + 3 = 6. 9 would be right only if the inner loop always ran 3 times (j <= 3).",
        },
        {
          q: "What is printed?\n```java\nouter:\nfor (int i = 1; i <= 3; i++) {\n  for (int j = 1; j <= 3; j++) {\n    if (j == 2) break outer;\n    System.out.print(i + \"\" + j + \" \");\n  }\n}\n```",
          options: ["11 ", "11 21 31 ", "11 12 13 ", "Nothing, it does not compile"],
          answer: 0,
          level: 'medium',
          why: "break outer ends the loop that has the label outer, which is the outer loop, so everything stops the first time j becomes 2. A plain break would only end the inner loop and give 11 21 31.",
        },
        {
          q: "What is printed?\n```java\nint[] a = {1, 2, 3};\nfor (int x : a) {\n  x = x * 10;\n}\nSystem.out.println(a[0] + a[1] + a[2]);\n```",
          options: ["60", "6", "123", "It does not compile"],
          answer: 1,
          level: 'medium',
          why: "In an enhanced for loop, x is a copy of each element. Changing x does not change the array, so the sum is still 1 + 2 + 3 = 6. To change elements, use a normal for loop with a[i] = a[i] * 10.",
        },
        {
          q: "What happens with this code?\n```java\nwhile (true) {\n  System.out.println(\"running\");\n}\nSystem.out.println(\"done\");\n```",
          options: ["It prints running forever and then prints done", "It prints done once and stops", "It does not compile, because the last line can never be reached", "It compiles but throws an exception at runtime"],
          answer: 2,
          level: 'hard',
          why: "The compiler knows while (true) with no break never ends, so the line after it is an unreachable statement, which is a compile error. Adding a break inside the loop would make the last line reachable.",
        },
        {
          q: "What is printed?\n```java\nint count = 0;\nfor (int i = 0; i < 5; i++)\n  for (int j = i; j < 5; j++)\n    count++;\nSystem.out.println(count);\n```",
          options: ["25", "10", "20", "15"],
          answer: 3,
          level: 'hard',
          why: "The inner loop starts at j = i, so it runs 5, 4, 3, 2 and 1 times: 5 + 4 + 3 + 2 + 1 = 15. 25 would be right only if j always started at 0.",
        },
        {
          q: "What is printed?\n```java\nouter:\nfor (int i = 1; i <= 3; i++) {\n  for (int j = 1; j <= 3; j++) {\n    if (j == i) continue outer;\n    System.out.print(j);\n  }\n}\n```",
          options: ["1213", "112", "11223", "121"],
          answer: 1,
          level: 'hard',
          why: "continue outer moves straight to the next value of i. For i = 1 nothing prints, for i = 2 only 1 prints, for i = 3 it prints 1 and 2, giving 112. A plain continue would keep the inner loop going and print more.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Number Pattern & Prime Report',
      difficulty: 'easy',
      points: 100,
      description: "A maths trainer wants a small console program that draws a number triangle and lists the prime numbers in a range.\n\nYou must use nested for loops for the triangle, and a loop with break to stop checking a number as soon as you find a divisor.\n\nInput:\nLine 1: N, the number of rows in the triangle (1 to 20).\nLine 2: A B, the start and end of the range (1 <= A <= B <= 10000).\n\nOutput:\nFirst N lines: row i has the numbers 1 to i separated by single spaces.\nThen: Primes from A to B: followed by the primes in the range separated by single spaces, or the word none if there are no primes.\nThen: Count: K, the number of primes found.\n\nRemember that 1 is not a prime number. A prime is a number greater than 1 that is divisible only by 1 and itself.\n\nExample input:\n4\n1 10\n\nExample output:\n1\n1 2\n1 2 3\n1 2 3 4\nPrimes from 1 to 10: 2 3 5 7\nCount: 4",
      hints: [
        "For the triangle, the outer loop goes over rows (i from 1 to N) and the inner loop prints 1 to i.",
        "To check a number, try divisors from 2 while d * d <= num; break as soon as num % d == 0.",
        "Keep a count of primes; if it is 0 at the end, print none instead of the list.",
      ],
      starter: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        int a = sc.nextInt();
        int b = sc.nextInt();

        // TODO: print the number triangle with N rows using nested for loops

        // TODO: find the primes from a to b (use break when a divisor is found)

        // TODO: print "Primes from A to B: ..." (or none) and "Count: K"
    }
}
`,
      solution: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        int a = sc.nextInt();
        int b = sc.nextInt();

        for (int i = 1; i <= n; i++) {
            for (int j = 1; j <= i; j++) {
                if (j > 1) {
                    System.out.print(" ");
                }
                System.out.print(j);
            }
            System.out.println();
        }

        StringBuilder primes = new StringBuilder();
        int count = 0;
        for (int num = a; num <= b; num++) {
            if (num < 2) {
                continue;
            }
            boolean isPrime = true;
            for (int d = 2; d * d <= num; d++) {
                if (num % d == 0) {
                    isPrime = false;
                    break;
                }
            }
            if (isPrime) {
                if (count > 0) {
                    primes.append(" ");
                }
                primes.append(num);
                count++;
            }
        }

        if (count == 0) {
            System.out.println("Primes from " + a + " to " + b + ": none");
        } else {
            System.out.println("Primes from " + a + " to " + b + ": " + primes);
        }
        System.out.println("Count: " + count);
    }
}
`,
      tests: [
        { input: "4\n1 10", output: "1\n1 2\n1 2 3\n1 2 3 4\nPrimes from 1 to 10: 2 3 5 7\nCount: 4" },
        { input: "1\n14 16", output: "1\nPrimes from 14 to 16: none\nCount: 0" },
        { input: "3\n2 2", output: "1\n1 2\n1 2 3\nPrimes from 2 to 2: 2\nCount: 1" },
        { input: "5\n20 50", output: "1\n1 2\n1 2 3\n1 2 3 4\n1 2 3 4 5\nPrimes from 20 to 50: 23 29 31 37 41 43 47\nCount: 7" },
        { input: "2\n1 1", output: "1\n1 2\nPrimes from 1 to 1: none\nCount: 0", hidden: true },
        { input: "6\n90 110", output: "1\n1 2\n1 2 3\n1 2 3 4\n1 2 3 4 5\n1 2 3 4 5 6\nPrimes from 90 to 110: 97 101 103 107 109\nCount: 5", hidden: true },
      ],
    },
  },

  // ───────────────────────────── METHODS ─────────────────────────────
  {
    code: 'METHODS',
    title: 'Methods, the Call Stack & Recursion',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "Which return type do you write for a method that does its work but gives back no value?",
          options: ["null", "void", "empty", "Object"],
          answer: 1,
          level: 'easy',
          why: "void means the method returns nothing. null is a value, not a type, and Object would mean the method must return some object.",
        },
        {
          q: "What is printed?\n```java\npublic class Main {\n  static int square(int x) {\n    return x * x;\n  }\n  public static void main(String[] args) {\n    System.out.println(square(3) + square(4));\n  }\n}\n```",
          options: ["34", "7", "25", "49"],
          answer: 2,
          level: 'easy',
          why: "square(3) returns 9 and square(4) returns 16; both are ints, so + adds them to 25. 34 would only appear if they were joined as strings.",
        },
        {
          q: "Every recursive method must have a condition where it stops calling itself. What is this condition called?",
          options: ["The base case", "The return type", "The loop guard", "The overload"],
          answer: 0,
          level: 'easy',
          why: "The base case returns an answer directly without another recursive call. Without it, the method keeps calling itself until the stack runs out.",
        },
        {
          q: "A recursive method has no base case and keeps calling itself. What does the program end with?",
          options: ["OutOfMemoryError", "ArithmeticException", "It runs forever without any error", "StackOverflowError"],
          answer: 3,
          level: 'easy',
          why: "Each call adds a frame to the call stack. With no base case the stack fills up and Java throws StackOverflowError. OutOfMemoryError is about the heap, not the stack.",
        },
        {
          q: "Inside public static void main, you want to call a method void greet() that is NOT static, in the same class Main. What do you need?",
          options: ["Nothing, just write greet();", "An object: new Main().greet();", "Write static greet(); inside main", "Mark main as non-static"],
          answer: 1,
          level: 'easy',
          why: "An instance (non-static) method belongs to an object, so a static method like main must first create one. Calling greet(); directly from main is a compile error. main must stay static for the JVM to start the program.",
        },
        {
          q: "What is printed?\n```java\npublic class Main {\n  static void change(int n) {\n    n = 100;\n  }\n  public static void main(String[] args) {\n    int a = 5;\n    change(a);\n    System.out.println(a);\n  }\n}\n```",
          options: ["5", "100", "0", "It does not compile"],
          answer: 0,
          level: 'medium',
          why: "Java passes a copy of the value. change gets its own n with the value 5 and changes only that copy, so a in main stays 5.",
        },
        {
          q: "What is printed?\n```java\npublic class Main {\n  static void fill(int[] arr) {\n    arr[0] = 99;\n  }\n  public static void main(String[] args) {\n    int[] a = {1, 2, 3};\n    fill(a);\n    System.out.println(a[0]);\n  }\n}\n```",
          options: ["1", "0", "99", "It throws an exception"],
          answer: 2,
          level: 'medium',
          why: "The copy that is passed is a copy of the reference, so arr and a point to the same array. Changing arr[0] changes the one array that both see. Java is still pass-by-value; the value here is a reference.",
        },
        {
          q: "What is printed?\n```java\npublic class Main {\n  static void reset(int[] arr) {\n    arr = new int[]{0, 0, 0};\n    arr[0] = 7;\n  }\n  public static void main(String[] args) {\n    int[] a = {1, 2, 3};\n    reset(a);\n    System.out.println(a[0]);\n  }\n}\n```",
          options: ["7", "0", "3", "1"],
          answer: 3,
          level: 'medium',
          why: "arr = new int[]{...} points the local copy arr at a brand-new array, so the change to arr[0] goes into that new array. The array a points to is never touched and still starts with 1.",
        },
        {
          q: "Does this class compile?\n```java\npublic class Main {\n  static int add(int a, int b) { return a + b; }\n  static double add(int a, int b) { return a + b; }\n  public static void main(String[] args) { }\n}\n```",
          options: ["Yes, because the return types are different", "Yes, but calling add(1, 2) would be an error", "No, because two methods cannot have the same name and the same parameter types", "No, because static methods cannot be overloaded"],
          answer: 2,
          level: 'medium',
          why: "Overloads must differ in their parameter list (number, types or order). The return type alone does not count, so this is a 'method already defined' error. Static methods can be overloaded normally.",
        },
        {
          q: "What is printed?\n```java\npublic class Main {\n  static int f(int n) {\n    if (n <= 1) return 1;\n    return n * f(n - 1);\n  }\n  public static void main(String[] args) {\n    System.out.println(f(5));\n  }\n}\n```",
          options: ["120", "24", "15", "5"],
          answer: 0,
          level: 'medium',
          why: "f(5) = 5 * f(4) = 5 * 4 * 3 * 2 * f(1), and f(1) is the base case 1, giving 120. 15 would be the sum 5 + 4 + 3 + 2 + 1, not the product.",
        },
        {
          q: "What is printed?\n```java\npublic class Main {\n  static int s(int n) {\n    if (n == 0) return 0;\n    return n % 10 + s(n / 10);\n  }\n  public static void main(String[] args) {\n    System.out.println(s(4072));\n  }\n}\n```",
          options: ["4072", "13", "2704", "4"],
          answer: 1,
          level: 'medium',
          why: "n % 10 takes the last digit and n / 10 drops it, so the method adds 2 + 7 + 0 + 4 = 13. It stops when n becomes 0.",
        },
        {
          q: "This method does not compile (missing return statement). Which change fixes it?\n```java\nstatic int sign(int n) {\n  if (n > 0) return 1;\n  else if (n < 0) return -1;\n}\n```",
          options: ["Change the return type to void", "Add return 0; as the last line of the method", "Remove the else keyword", "Add a break after each return"],
          answer: 1,
          level: 'medium',
          why: "When n is 0 neither if is true, so the method could end without returning an int. Adding return 0; at the end covers that path. Making it void would break the return 1 and return -1 lines.",
        },
        {
          q: "What is printed?\n```java\npublic class Main {\n  static void show(int n) {\n    if (n == 0) return;\n    show(n - 1);\n    System.out.print(n + \" \");\n  }\n  public static void main(String[] args) {\n    show(3);\n  }\n}\n```",
          options: ["3 2 1 ", "3 2 1 0 ", "1 2 3 ", "0 1 2 3 "],
          answer: 2,
          level: 'hard',
          why: "The print comes after the recursive call, so each call waits until the deeper calls finish. show(1) prints first as the stack unwinds, then show(2), then show(3). If the print were before the call, it would be 3 2 1.",
        },
        {
          q: "What is printed?\n```java\npublic class Main {\n  static int calls = 0;\n  static int fib(int n) {\n    calls++;\n    if (n < 2) return n;\n    return fib(n - 1) + fib(n - 2);\n  }\n  public static void main(String[] args) {\n    int r = fib(5);\n    System.out.println(r + \" \" + calls);\n  }\n}\n```",
          options: ["5 9", "8 15", "5 5", "5 15"],
          answer: 3,
          level: 'hard',
          why: "fib(5) is 5 (0, 1, 1, 2, 3, 5). Each call makes two more calls, so the same values are worked out again and again: fib(5) makes 15 calls in total. This repeated work is why plain recursive Fibonacci is slow.",
        },
        {
          q: "What is printed?\n```java\npublic class Main {\n  static void p(long x) { System.out.println(\"long\"); }\n  static void p(Integer x) { System.out.println(\"Integer\"); }\n  public static void main(String[] args) {\n    p(5);\n  }\n}\n```",
          options: ["long", "Integer", "It does not compile: the call is ambiguous", "int"],
          answer: 0,
          level: 'hard',
          why: "When choosing an overload, Java first tries widening a primitive (int to long) before boxing it (int to Integer). So p(long) wins and long is printed; there is no ambiguity.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Recursive Number Toolkit',
      difficulty: 'medium',
      points: 100,
      description: "Build a small number toolkit that answers commands. Every calculation must be done by a recursive static method (no loops inside these methods):\n\nlong digitSum(long n) returns the sum of the digits of n.\nlong power(long base, int exp) returns base raised to exp.\nlong factorial(int n) returns n! (0! is 1).\nint countDigits(long n) returns how many digits n has (0 has 1 digit).\n\nInput:\nLine 1: Q, the number of commands.\nNext Q lines, one command each:\nSUM n\nPOWER base exp\nFACT n\nDIGITS n\nAll numbers are whole and not negative. n for SUM and DIGITS is at most 10^15, n for FACT is at most 20, and every POWER answer fits in a long. Commands are case-sensitive; any other word is an unknown command and the rest of its line must be ignored.\n\nOutput, one line per command:\nSUM: Sum of digits of n = S\nPOWER: base^exp = P\nFACT: n! = F\nDIGITS: Digits in n = D\nUnknown: Unknown command: WORD\n\nExample input:\n5\nSUM 4072\nPOWER 2 10\nFACT 5\nDIGITS 0\nSQRT 49\n\nExample output:\nSum of digits of 4072 = 13\n2^10 = 1024\n5! = 120\nDigits in 0 = 1\nUnknown command: SQRT",
      hints: [
        "Base cases: digitSum and countDigits stop when n < 10, power stops when exp == 0, factorial stops when n <= 1.",
        "Use n % 10 for the last digit and n / 10 to drop it.",
        "Read the command with sc.next(); for an unknown command call sc.nextLine() to skip the rest of the line.",
      ],
      starter: `import java.util.Scanner;

public class Main {
    static long digitSum(long n) {
        // TODO: recursive sum of digits
        return 0;
    }

    static long power(long base, int exp) {
        // TODO: recursive power
        return 0;
    }

    static long factorial(int n) {
        // TODO: recursive factorial
        return 0;
    }

    static int countDigits(long n) {
        // TODO: recursive digit count
        return 0;
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int q = sc.nextInt();
        for (int i = 0; i < q; i++) {
            String cmd = sc.next();
            // TODO: read the numbers for this command, call the right method and print the line
        }
    }
}
`,
      solution: `import java.util.Scanner;

public class Main {
    static long digitSum(long n) {
        if (n < 10) {
            return n;
        }
        return n % 10 + digitSum(n / 10);
    }

    static long power(long base, int exp) {
        if (exp == 0) {
            return 1;
        }
        return base * power(base, exp - 1);
    }

    static long factorial(int n) {
        if (n <= 1) {
            return 1;
        }
        return n * factorial(n - 1);
    }

    static int countDigits(long n) {
        if (n < 10) {
            return 1;
        }
        return 1 + countDigits(n / 10);
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int q = sc.nextInt();
        for (int i = 0; i < q; i++) {
            String cmd = sc.next();
            switch (cmd) {
                case "SUM": {
                    long n = sc.nextLong();
                    System.out.println("Sum of digits of " + n + " = " + digitSum(n));
                    break;
                }
                case "POWER": {
                    long base = sc.nextLong();
                    int exp = sc.nextInt();
                    System.out.println(base + "^" + exp + " = " + power(base, exp));
                    break;
                }
                case "FACT": {
                    int n = sc.nextInt();
                    System.out.println(n + "! = " + factorial(n));
                    break;
                }
                case "DIGITS": {
                    long n = sc.nextLong();
                    System.out.println("Digits in " + n + " = " + countDigits(n));
                    break;
                }
                default:
                    sc.nextLine();
                    System.out.println("Unknown command: " + cmd);
            }
        }
    }
}
`,
      tests: [
        { input: "5\nSUM 4072\nPOWER 2 10\nFACT 5\nDIGITS 0\nSQRT 49", output: "Sum of digits of 4072 = 13\n2^10 = 1024\n5! = 120\nDigits in 0 = 1\nUnknown command: SQRT" },
        { input: "3\nSUM 0\nDIGITS 9\nFACT 1", output: "Sum of digits of 0 = 0\nDigits in 9 = 1\n1! = 1" },
        { input: "4\nPOWER 7 0\nPOWER 3 4\nSUM 999999\nDIGITS 100000", output: "7^0 = 1\n3^4 = 81\nSum of digits of 999999 = 54\nDigits in 100000 = 6" },
        { input: "3\nsum 12\nFACT 10\nAVG 1 2 3", output: "Unknown command: sum\n10! = 3628800\nUnknown command: AVG" },
        { input: "4\nFACT 0\nFACT 20\nPOWER 0 5\nPOWER 1 60", output: "0! = 1\n20! = 2432902008176640000\n0^5 = 0\n1^60 = 1", hidden: true },
        { input: "3\nDIGITS 1000000000000000\nSUM 987654321012345\nPOWER 2 62", output: "Digits in 1000000000000000 = 16\nSum of digits of 987654321012345 = 60\n2^62 = 4611686018427387904", hidden: true },
      ],
    },
  },

  // ───────────────────────────── OOP_BASICS ─────────────────────────────
  {
    code: 'OOP_BASICS',
    title: 'Classes, Objects & Constructors',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "Which sentence best describes the difference between a class and an object?",
          options: ["A class is an object that has no methods", "A class is a blueprint; an object is a real thing created from that blueprint", "An object is a blueprint; a class is created from it", "They are two names for the same thing"],
          answer: 1,
          level: 'easy',
          why: "A class like Student describes what fields and methods every student has. Each new Student(...) creates an object, an actual student with its own values. One class can give many objects.",
        },
        {
          q: "Which keyword creates a new object of a class?",
          options: ["create", "this", "class", "new"],
          answer: 3,
          level: 'easy',
          why: "new allocates memory for the object and calls a constructor, for example new Student(\"Asha\"). this refers to the current object; it does not create one.",
        },
        {
          q: "When does Java add a default (no-argument) constructor to your class automatically?",
          options: ["Only when you do not write any constructor at all", "Always, for every class", "Only when the class has static fields", "Only when the class is public"],
          answer: 0,
          level: 'easy',
          why: "The compiler adds a default constructor only if the class has no constructor. As soon as you write any constructor, even one with parameters, the free no-argument constructor is gone.",
        },
        {
          q: "What is printed?\n```java\nclass Box {\n  int size;\n  String label;\n}\npublic class Main {\n  public static void main(String[] args) {\n    Box b = new Box();\n    System.out.println(b.size + \" \" + b.label);\n  }\n}\n```",
          options: ["It does not compile: the fields are not set", "0 \"\"", "0 null", "null null"],
          answer: 2,
          level: 'easy',
          why: "Fields get default values: 0 for int and null for references like String. Only local variables inside methods must be set before use.",
        },
        {
          q: "Which of these is a correct constructor for a class named Laptop?",
          options: ["void Laptop() { }", "Laptop() { }", "public static Laptop() { }", "constructor Laptop() { }"],
          answer: 1,
          level: 'easy',
          why: "A constructor has exactly the same name as the class and no return type, not even void. Writing void Laptop() makes an ordinary method that happens to share the class name.",
        },
        {
          q: "Which line does NOT compile?\n```java\nclass Student {\n  String name;\n  Student(String name) {\n    this.name = name;\n  }\n}\npublic class Main {\n  public static void main(String[] args) {\n    Student s1 = new Student(\"Asha\");   // line A\n    Student s2 = new Student();         // line B\n  }\n}\n```",
          options: ["Line A", "Both lines", "Neither line", "Line B"],
          answer: 3,
          level: 'medium',
          why: "Because Student has a constructor that takes a String, Java does not add the no-argument one. new Student() therefore has no matching constructor. Line A matches Student(String) and is fine.",
        },
        {
          q: "What is printed?\n```java\nclass Pen {\n  String color;\n  Pen(String color) {\n    color = color;\n  }\n}\npublic class Main {\n  public static void main(String[] args) {\n    System.out.println(new Pen(\"blue\").color);\n  }\n}\n```",
          options: ["null", "blue", "It does not compile", "An empty line"],
          answer: 0,
          level: 'medium',
          why: "Inside the constructor, color means the parameter, so color = color just copies the parameter to itself. The field is never set and stays null. this.color = color is the fix.",
        },
        {
          q: "What is printed?\n```java\nclass Ticket {\n  static int count = 0;\n  int id;\n  Ticket() {\n    count++;\n    id = count;\n  }\n}\npublic class Main {\n  public static void main(String[] args) {\n    Ticket a = new Ticket();\n    Ticket b = new Ticket();\n    Ticket c = new Ticket();\n    System.out.println(a.id + \" \" + Ticket.count);\n  }\n}\n```",
          options: ["3 3", "1 1", "1 3", "0 3"],
          answer: 2,
          level: 'medium',
          why: "count is static, so all tickets share one counter that reaches 3. id is an instance field, so a keeps the value it got when it was created, which was 1.",
        },
        {
          q: "What is printed by new Room(); ?\n```java\nclass Room {\n  int beds;\n  String type;\n  Room() {\n    this(2);\n    System.out.print(\"A\");\n  }\n  Room(int beds) {\n    this(beds, \"Standard\");\n    System.out.print(\"B\");\n  }\n  Room(int beds, String type) {\n    this.beds = beds;\n    this.type = type;\n    System.out.print(\"C\");\n  }\n}\n```",
          options: ["ABC", "CBA", "A", "AC"],
          answer: 1,
          level: 'medium',
          why: "this(...) calls another constructor first and only then runs the rest of the current one. Room() calls Room(int), which calls Room(int, String) that prints C; then control returns and B, then A are printed.",
        },
        {
          q: "What is printed?\n```java\nclass Point {\n  int x;\n}\npublic class Main {\n  public static void main(String[] args) {\n    Point a = new Point();\n    a.x = 1;\n    Point b = a;\n    b.x = 9;\n    System.out.println(a.x);\n  }\n}\n```",
          options: ["9", "1", "0", "10"],
          answer: 0,
          level: 'medium',
          why: "b = a copies the reference, not the object, so a and b point to the same Point. Changing b.x changes the only object there is. new Point() would be needed to get a second object.",
        },
        {
          q: "What happens when this runs?\n```java\nclass Student {\n  String name = \"Ravi\";\n}\npublic class Main {\n  public static void main(String[] args) {\n    Student s = null;\n    System.out.println(s.name);\n  }\n}\n```",
          options: ["It prints Ravi", "It prints null", "It compiles, but throws NullPointerException at runtime", "It does not compile"],
          answer: 2,
          level: 'medium',
          why: "s is a valid Student variable, so the code compiles, but it points to no object. Reading a field through a null reference throws NullPointerException. The field value Ravi exists only inside an object.",
        },
        {
          q: "Why does this class NOT compile?\n```java\nclass Car {\n  String model;\n  int year;\n  Car(String model, int year) {\n    this.model = model;\n    this.year = year;\n  }\n  Car(String model) {\n    System.out.println(\"Creating car\");\n    this(model, 2024);\n  }\n}\n```",
          options: ["Two constructors cannot both use the parameter name model", "this(...) can only be used inside methods, not constructors", "A constructor cannot call println", "this(...) must be the very first statement in the constructor"],
          answer: 3,
          level: 'medium',
          why: "A call to another constructor with this(...) is allowed only as the first statement. Moving the println below this(model, 2024) fixes it. Constructor overloading with the same parameter names is perfectly fine.",
        },
        {
          q: "What is printed?\n```java\nclass Counter {\n  static int s = 0;\n  int i = 0;\n  Counter() {\n    s++;\n    i++;\n  }\n}\npublic class Main {\n  public static void main(String[] args) {\n    Counter c1 = new Counter();\n    Counter c2 = new Counter();\n    System.out.println(c1.s + \" \" + c1.i + \" \" + c2.s + \" \" + c2.i);\n  }\n}\n```",
          options: ["1 1 2 1", "2 2 2 2", "1 1 1 1", "2 1 2 1"],
          answer: 3,
          level: 'hard',
          why: "There is one s shared by every object, so after two objects it is 2 whether you read it through c1 or c2. Each object has its own i, which went from 0 to 1 once.",
        },
        {
          q: "What is printed?\n```java\nclass Lamp {\n  int watts = 10;\n  void Lamp() {\n    watts = 60;\n  }\n}\npublic class Main {\n  public static void main(String[] args) {\n    System.out.println(new Lamp().watts);\n  }\n}\n```",
          options: ["10", "60", "It does not compile", "0"],
          answer: 0,
          level: 'hard',
          why: "Because of the void return type, void Lamp() is an ordinary method, not a constructor, and nothing calls it. Java uses the default constructor, so watts keeps its starting value 10.",
        },
        {
          q: "What is printed?\n```java\nclass Pt {\n  int x;\n  Pt(int x) {\n    this.x = x;\n  }\n}\npublic class Main {\n  public static void main(String[] args) {\n    Pt a = new Pt(5);\n    Pt b = new Pt(5);\n    Pt c = a;\n    System.out.println((a == b) + \" \" + (a == c));\n  }\n}\n```",
          options: ["true true", "false true", "true false", "false false"],
          answer: 1,
          level: 'hard',
          why: "== on objects checks whether two references point to the same object, not whether the fields match. a and b are two separate objects (false); c points to the same object as a (true).",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Student Result Cards',
      difficulty: 'easy',
      points: 100,
      description: "Build result cards for a batch using a Student class.\n\nWrite a class Student with the fields name, m1, m2 and m3 and a static field count that counts how many Student objects were created. Give it two constructors:\nStudent(String name, int m1, int m2, int m3) sets all the fields (use this.name = name and so on) and increases count.\nStudent(String name) is for an absent student: it must call the other constructor with this(name, 0, 0, 0).\nAdd the methods int total(), double average() (total divided by 3.0) and String grade(): A if the average is 80 or more, B if 60 or more, C if 40 or more, otherwise F.\n\nInput:\nLine 1: N, the number of students.\nNext N lines: either name m1 m2 m3 (for example Asha 90 85 80), or only a name (an absent student). Names are single words; marks are whole numbers from 0 to 100.\n\nOutput:\nOne line per student in input order: NAME | Total: T | Average: A | Grade: G (average with exactly 2 decimals).\nThen: Topper: NAME (T), the student with the highest total; if there is a tie, the one who came first.\nThen: Students created: C, using the static count.\n\nExample input:\n3\nAsha 90 85 80\nRavi 50 60 70\nKiran\n\nExample output:\nAsha | Total: 255 | Average: 85.00 | Grade: A\nRavi | Total: 180 | Average: 60.00 | Grade: B\nKiran | Total: 0 | Average: 0.00 | Grade: F\nTopper: Asha (255)\nStudents created: 3",
      hints: [
        "Read each student line with sc.nextLine().trim().split(\" +\"); one part means absent, four parts means marks are given.",
        "Only the four-argument constructor should do count++; the one-argument constructor reaches it through this(...).",
        "Use String.format(\"%.2f\", s.average()) for the average.",
      ],
      starter: `import java.util.Scanner;

class Student {
    static int count = 0;
    String name;
    int m1;
    int m2;
    int m3;

    Student(String name, int m1, int m2, int m3) {
        // TODO: set the fields with this. and increase count
    }

    Student(String name) {
        // TODO: call the other constructor with this(name, 0, 0, 0)
        this.name = name;
    }

    int total() {
        // TODO
        return 0;
    }

    double average() {
        // TODO
        return 0;
    }

    String grade() {
        // TODO
        return "";
    }
}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
        Student[] students = new Student[n];
        for (int i = 0; i < n; i++) {
            String[] parts = sc.nextLine().trim().split(" +");
            // TODO: create the Student with the right constructor
        }

        // TODO: print each result card, the topper and Students created
    }
}
`,
      solution: `import java.util.Scanner;

class Student {
    static int count = 0;
    String name;
    int m1;
    int m2;
    int m3;

    Student(String name, int m1, int m2, int m3) {
        this.name = name;
        this.m1 = m1;
        this.m2 = m2;
        this.m3 = m3;
        count++;
    }

    Student(String name) {
        this(name, 0, 0, 0);
    }

    int total() {
        return m1 + m2 + m3;
    }

    double average() {
        return total() / 3.0;
    }

    String grade() {
        double avg = average();
        if (avg >= 80) {
            return "A";
        } else if (avg >= 60) {
            return "B";
        } else if (avg >= 40) {
            return "C";
        }
        return "F";
    }
}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
        Student[] students = new Student[n];
        for (int i = 0; i < n; i++) {
            String[] parts = sc.nextLine().trim().split(" +");
            if (parts.length == 1) {
                students[i] = new Student(parts[0]);
            } else {
                students[i] = new Student(parts[0], Integer.parseInt(parts[1]),
                        Integer.parseInt(parts[2]), Integer.parseInt(parts[3]));
            }
        }

        Student topper = null;
        for (Student s : students) {
            System.out.println(s.name + " | Total: " + s.total() + " | Average: "
                    + String.format("%.2f", s.average()) + " | Grade: " + s.grade());
            if (topper == null || s.total() > topper.total()) {
                topper = s;
            }
        }
        System.out.println("Topper: " + topper.name + " (" + topper.total() + ")");
        System.out.println("Students created: " + Student.count);
    }
}
`,
      tests: [
        { input: "3\nAsha 90 85 80\nRavi 50 60 70\nKiran", output: "Asha | Total: 255 | Average: 85.00 | Grade: A\nRavi | Total: 180 | Average: 60.00 | Grade: B\nKiran | Total: 0 | Average: 0.00 | Grade: F\nTopper: Asha (255)\nStudents created: 3" },
        { input: "1\nMeena 40 40 41", output: "Meena | Total: 121 | Average: 40.33 | Grade: C\nTopper: Meena (121)\nStudents created: 1" },
        { input: "4\nArjun 70 70 70\nNeha 100 50 60\nSuresh 39 40 40\nLata 79 80 80", output: "Arjun | Total: 210 | Average: 70.00 | Grade: B\nNeha | Total: 210 | Average: 70.00 | Grade: B\nSuresh | Total: 119 | Average: 39.67 | Grade: F\nLata | Total: 239 | Average: 79.67 | Grade: B\nTopper: Lata (239)\nStudents created: 4" },
        { input: "2\nVikram 100 100 100\nPriya 60 59 61", output: "Vikram | Total: 300 | Average: 100.00 | Grade: A\nPriya | Total: 180 | Average: 60.00 | Grade: B\nTopper: Vikram (300)\nStudents created: 2" },
        { input: "2\nZoya\nRahul", output: "Zoya | Total: 0 | Average: 0.00 | Grade: F\nRahul | Total: 0 | Average: 0.00 | Grade: F\nTopper: Zoya (0)\nStudents created: 2", hidden: true },
        { input: "3\nAmit 80 80 79\nGeeta 88 72 80\nFarhan", output: "Amit | Total: 239 | Average: 79.67 | Grade: B\nGeeta | Total: 240 | Average: 80.00 | Grade: A\nFarhan | Total: 0 | Average: 0.00 | Grade: F\nTopper: Geeta (240)\nStudents created: 3", hidden: true },
      ],
    },
  },

  // ───────────────────────────── INHERITANCE ─────────────────────────────
  {
    code: 'INHERITANCE',
    title: 'Inheritance',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "Which keyword makes the class Car inherit from the class Vehicle?",
          options: ["class Car implements Vehicle", "class Car inherits Vehicle", "class Car extends Vehicle", "class Car super Vehicle"],
          answer: 2,
          level: 'easy',
          why: "A class inherits from another class with extends. implements is used for interfaces, and inherits is not a Java keyword.",
        },
        {
          q: "Inheritance should be used when the relationship between two classes is...",
          options: ["IS-A, for example a Car is a Vehicle", "HAS-A, for example a Car has an Engine", "USES-A, for example a Driver uses a Car", "Any relationship at all"],
          answer: 0,
          level: 'easy',
          why: "Inheritance models IS-A: every Car is a Vehicle, so Car extends Vehicle. HAS-A is modelled by putting an Engine field inside Car (composition), not by extending.",
        },
        {
          q: "Every class in Java, directly or indirectly, extends which class?",
          options: ["Main", "System", "Class", "Object"],
          answer: 3,
          level: 'easy',
          why: "If a class does not extend anything, the compiler makes it extend java.lang.Object. That is why every object has methods like toString() and equals().",
        },
        {
          q: "Why does Java NOT allow a class to extend two classes, like class C extends A, B?",
          options: ["Because it would make programs run slower", "To avoid confusion when both parents have the same method (the diamond problem)", "Because a class can only have one constructor", "Because Object can have only one child"],
          answer: 1,
          level: 'easy',
          why: "If A and B both had a method show(), C would not know which one to inherit. Java avoids this ambiguity by allowing only one parent class (interfaces are handled differently).",
        },
        {
          q: "What does it mean when a class is declared final, like final class Rupee { }?",
          options: ["No other class can extend it", "Its objects cannot be changed", "It cannot have any methods", "It can be created only once"],
          answer: 0,
          level: 'easy',
          why: "A final class cannot be a parent: class Coin extends Rupee would not compile. String is a well-known final class. final on a class says nothing about whether its objects can change.",
        },
        {
          q: "What is printed by new C(); ?\n```java\nclass A { A() { System.out.print(\"A\"); } }\nclass B extends A { B() { System.out.print(\"B\"); } }\nclass C extends B { C() { System.out.print(\"C\"); } }\n```",
          options: ["CBA", "C", "ABC", "CAB"],
          answer: 2,
          level: 'medium',
          why: "Every constructor first calls its parent constructor (an invisible super() is added). So A finishes first, then B, then C. The parent part of an object is always built before the child part.",
        },
        {
          q: "This code does not compile. Which change fixes it?\n```java\nclass Animal {\n  String type;\n  Animal(String type) {\n    this.type = type;\n  }\n}\nclass Dog extends Animal {\n  Dog() {\n    System.out.println(\"Dog created\");\n  }\n}\n```",
          options: ["Make the field type private", "Add super(\"Dog\"); as the first line of the Dog constructor", "Add super(\"Dog\"); as the last line of the Dog constructor", "Remove the extends Animal part only from the constructor"],
          answer: 1,
          level: 'medium',
          why: "Without an explicit call, Java inserts super(), but Animal has no no-argument constructor. You must call super(\"Dog\") yourself, and it must be the first statement, not the last.",
        },
        {
          q: "What is printed by new Q().show(); ?\n```java\nclass P {\n  int x = 10;\n}\nclass Q extends P {\n  int x = 20;\n  void show() {\n    System.out.println(x + super.x);\n  }\n}\n```",
          options: ["40", "20", "1020", "30"],
          answer: 3,
          level: 'medium',
          why: "Inside Q, x means Q's own field (20) and super.x means the parent's field (10). Both are ints, so they add up to 30.",
        },
        {
          q: "What is printed?\n```java\nclass Emp {\n  String role() { return \"Emp\"; }\n}\nclass Mgr extends Emp {\n  String role() { return \"Mgr>\" + super.role(); }\n}\npublic class Main {\n  public static void main(String[] args) {\n    System.out.println(new Mgr().role());\n  }\n}\n```",
          options: ["Mgr>Emp", "Mgr>", "Emp", "It runs forever, because role() calls itself"],
          answer: 0,
          level: 'medium',
          why: "super.role() calls the parent's version of the method, not Mgr's own, so there is no endless loop. The result is Mgr> joined with Emp.",
        },
        {
          q: "Car extends Vehicle and Bike extends Vehicle. Which type of inheritance is this?",
          options: ["Single", "Multilevel", "Multiple", "Hierarchical"],
          answer: 3,
          level: 'medium',
          why: "Hierarchical means one parent with several children. Multilevel would be a chain like Vehicle, then Car, then SportsCar. Multiple (one child with two parent classes) is not allowed for classes.",
        },
        {
          q: "Why does this NOT compile?\n```java\nclass Account {\n  private int pin = 1234;\n}\nclass Savings extends Account {\n  int getPin() {\n    return pin;\n  }\n}\n```",
          options: ["A child class cannot have methods of its own", "getPin must be declared static", "pin is private, so it cannot be used by name outside Account, not even in a child class", "An int field cannot have a starting value"],
          answer: 2,
          level: 'medium',
          why: "private members are visible only inside the class that declares them. The Savings object still contains pin, but its code cannot name it. A protected field or a getter in Account would solve this.",
        },
        {
          q: "Which statement is true about this code?\n```java\nclass Payment {\n  final double fee() { return 10; }\n}\nclass UpiPayment extends Payment {\n  double fee() { return 0; }\n}\n```",
          options: ["It compiles; UpiPayment's fee() is used for UPI payments", "It does not compile, because a final method cannot be overridden", "It does not compile, because Payment must also be final", "It compiles, but calling fee() throws an exception"],
          answer: 1,
          level: 'medium',
          why: "final on a method means child classes may use it but not override it. The class itself is not final, so extending Payment is fine; only redefining fee() fails.",
        },
        {
          q: "What is printed by new B(5); ?\n```java\nclass A {\n  A(int n) { System.out.print(\"A\" + n); }\n}\nclass B extends A {\n  B() {\n    super(1);\n    System.out.print(\"B\");\n  }\n  B(int n) {\n    this();\n    System.out.print(\"b\" + n);\n  }\n}\n```",
          options: ["b5", "A5b5", "BA1b5", "A1Bb5"],
          answer: 3,
          level: 'hard',
          why: "B(5) first calls this(), the B() constructor. B() first calls super(1), which prints A1, then prints B. Control returns to B(5), which prints b5.",
        },
        {
          q: "What is printed by new Child(); ?\n```java\nclass Base {\n  Base() { show(); }\n  void show() { System.out.print(\"Base\"); }\n}\nclass Child extends Base {\n  int v = 5;\n  void show() { System.out.print(\"Child\" + v); }\n}\n```",
          options: ["Base", "Child0", "Child5", "BaseChild5"],
          answer: 1,
          level: 'hard',
          why: "The object is a Child, so the overridden show() runs even from Base's constructor. But Base's constructor runs before Child's fields are set, so v still has its default value 0. This is why calling overridable methods from constructors is risky.",
        },
        {
          q: "What is printed?\n```java\nclass Item { }\npublic class Main {\n  public static void main(String[] args) {\n    System.out.println(new Item().equals(new Item()));\n  }\n}\n```",
          options: ["true", "It does not compile, because Item has no equals method", "false", "It throws NullPointerException"],
          answer: 2,
          level: 'hard',
          why: "Item inherits equals() from Object, so it compiles. Object's equals() checks whether both references point to the same object, and here there are two different objects, so it returns false.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Vehicle Fare Calculator',
      difficulty: 'medium',
      points: 100,
      description: "A ride booking app charges different fares for different vehicles. Model them with inheritance.\n\nWrite a class Vehicle with the fields number (String) and km (double), a constructor Vehicle(String number, double km), and a method double fare() that returns km * 10.\n\nWrite three child classes that extend Vehicle. Each constructor must call super(number, km), and each fare() must start from super.fare():\nAuto: fare is super.fare() + 20.\nCar: has an extra field boolean ac. Fare is super.fare() + 50 booking fee, plus km * 2 more if ac is true.\nBike: fare is super.fare() * 0.5, but never less than 25.\n\nInput:\nLine 1: N, the number of rides.\nNext N lines, one ride each:\nAUTO number km\nCAR number km AC or CAR number km NONAC\nBIKE number km\n\nOutput:\nOne line per ride in input order: TYPE NUMBER | KM km | Fare: FARE, where KM has exactly 1 decimal and FARE exactly 2 decimals.\nThen: Total fare: TOTAL (2 decimals).\n\nExample input:\n3\nCAR KA01AB1234 12.5 AC\nBIKE TS09XY4321 4\nAUTO AP28CD1111 6\n\nExample output:\nCAR KA01AB1234 | 12.5 km | Fare: 200.00\nBIKE TS09XY4321 | 4.0 km | Fare: 25.00\nAUTO AP28CD1111 | 6.0 km | Fare: 80.00\nTotal fare: 305.00",
      hints: [
        "In each child constructor, the first line is super(number, km);.",
        "Inside a child's fare(), call super.fare() to get km * 10 and then add the extra charge.",
        "Math.max(value, 25) keeps the bike fare at 25 or more; use String.format(\"%.1f\", km) and String.format(\"%.2f\", fare).",
      ],
      starter: `import java.util.Scanner;

class Vehicle {
    String number;
    double km;

    Vehicle(String number, double km) {
        // TODO: store number and km
    }

    double fare() {
        // TODO: km * 10
        return 0;
    }
}

// TODO: class Auto extends Vehicle

// TODO: class Car extends Vehicle (with a boolean ac field)

// TODO: class Bike extends Vehicle

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        for (int i = 0; i < n; i++) {
            String type = sc.next();
            String number = sc.next();
            double km = sc.nextDouble();
            // TODO: for CAR also read AC or NONAC, create the right object and print its line
        }
        // TODO: print the total fare
    }
}
`,
      solution: `import java.util.Scanner;

class Vehicle {
    String number;
    double km;

    Vehicle(String number, double km) {
        this.number = number;
        this.km = km;
    }

    double fare() {
        return km * 10;
    }
}

class Auto extends Vehicle {
    Auto(String number, double km) {
        super(number, km);
    }

    double fare() {
        return super.fare() + 20;
    }
}

class Car extends Vehicle {
    boolean ac;

    Car(String number, double km, boolean ac) {
        super(number, km);
        this.ac = ac;
    }

    double fare() {
        double total = super.fare() + 50;
        if (ac) {
            total += km * 2;
        }
        return total;
    }
}

class Bike extends Vehicle {
    Bike(String number, double km) {
        super(number, km);
    }

    double fare() {
        return Math.max(super.fare() * 0.5, 25);
    }
}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        double total = 0;
        for (int i = 0; i < n; i++) {
            String type = sc.next();
            String number = sc.next();
            double km = sc.nextDouble();
            Vehicle v;
            if (type.equals("CAR")) {
                boolean ac = sc.next().equals("AC");
                v = new Car(number, km, ac);
            } else if (type.equals("BIKE")) {
                v = new Bike(number, km);
            } else {
                v = new Auto(number, km);
            }
            double fare = v.fare();
            total += fare;
            System.out.println(type + " " + v.number + " | " + String.format("%.1f", v.km)
                    + " km | Fare: " + String.format("%.2f", fare));
        }
        System.out.println("Total fare: " + String.format("%.2f", total));
    }
}
`,
      tests: [
        { input: "3\nCAR KA01AB1234 12.5 AC\nBIKE TS09XY4321 4\nAUTO AP28CD1111 6", output: "CAR KA01AB1234 | 12.5 km | Fare: 200.00\nBIKE TS09XY4321 | 4.0 km | Fare: 25.00\nAUTO AP28CD1111 | 6.0 km | Fare: 80.00\nTotal fare: 305.00" },
        { input: "2\nCAR MH12QW9876 10 NONAC\nCAR MH12QW9877 10 AC", output: "CAR MH12QW9876 | 10.0 km | Fare: 150.00\nCAR MH12QW9877 | 10.0 km | Fare: 170.00\nTotal fare: 320.00" },
        { input: "2\nBIKE KA05BB1111 5\nBIKE KA05BB2222 7.5", output: "BIKE KA05BB1111 | 5.0 km | Fare: 25.00\nBIKE KA05BB2222 | 7.5 km | Fare: 37.50\nTotal fare: 62.50" },
        { input: "1\nAUTO TN10ZZ0001 0", output: "AUTO TN10ZZ0001 | 0.0 km | Fare: 20.00\nTotal fare: 20.00" },
        { input: "4\nBIKE DL01AA0001 0.5\nAUTO DL01AA0002 3.2\nCAR DL01AA0003 25.4 AC\nCAR DL01AA0004 0 NONAC", output: "BIKE DL01AA0001 | 0.5 km | Fare: 25.00\nAUTO DL01AA0002 | 3.2 km | Fare: 52.00\nCAR DL01AA0003 | 25.4 km | Fare: 354.80\nCAR DL01AA0004 | 0.0 km | Fare: 50.00\nTotal fare: 481.80", hidden: true },
        { input: "2\nBIKE GJ01CC1234 100\nAUTO GJ01CC5678 15.75", output: "BIKE GJ01CC1234 | 100.0 km | Fare: 500.00\nAUTO GJ01CC5678 | 15.8 km | Fare: 177.50\nTotal fare: 677.50", hidden: true },
      ],
    },
  },

  // ───────────────────────────── PACKAGES_ACCESS ─────────────────────────────
  {
    code: 'PACKAGES_ACCESS',
    title: 'Packages, Access Modifiers & Encapsulation',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "Which access modifier gives the most restricted visibility?",
          options: ["public", "protected", "private", "default (no modifier)"],
          answer: 2,
          level: 'easy',
          why: "A private member can be used only inside its own class. Default allows the whole package, protected adds subclasses, and public allows everyone.",
        },
        {
          q: "Which line lets you use ArrayList without writing java.util.ArrayList every time?",
          options: ["import java.util.ArrayList;", "package java.util.ArrayList;", "include java.util.ArrayList;", "using java.util.ArrayList;"],
          answer: 0,
          level: 'easy',
          why: "import brings a class name from another package into your file. package declares which package your own file belongs to; include and using are from other languages.",
        },
        {
          q: "A method has no access modifier at all, like void show() { }. Where can it be used?",
          options: ["Everywhere in the project", "Only inside its own class", "Only in subclasses", "Only by classes in the same package"],
          answer: 3,
          level: 'easy',
          why: "No modifier means default (package-private) access: any class in the same package can use it, and classes outside the package cannot, even subclasses.",
        },
        {
          q: "Which choice best describes encapsulation?",
          options: ["Keeping fields private and letting other code use them only through methods", "Writing every class in its own file", "Making every method static", "Putting all classes into one package"],
          answer: 0,
          level: 'easy',
          why: "Encapsulation hides an object's data (private fields) and exposes safe operations (public methods such as getters, setters and deposit). This lets the class protect its data from bad values.",
        },
        {
          q: "Where must the package statement appear in a Java source file?",
          options: ["After the import statements", "Anywhere outside the class body", "As the first statement, before any import", "Inside the class, before the fields"],
          answer: 2,
          level: 'easy',
          why: "The package line must come first (only comments may come before it), then the imports, then the classes. Putting it after an import is a compile error.",
        },
        {
          q: "A field is declared protected in class Account in the package com.bank. Who can access it?",
          options: ["Only the class Account", "Classes in com.bank, and subclasses of Account in any package", "Only subclasses of Account", "Every class in every package"],
          answer: 1,
          level: 'medium',
          why: "protected includes everything default access gives (the same package) plus subclasses in other packages. It is wider than default but narrower than public.",
        },
        {
          q: "Which line does NOT compile?\n```java\nclass Account {\n  private double balance;\n  public double getBalance() { return balance; }\n}\npublic class Main {\n  public static void main(String[] args) {\n    Account a = new Account();      // line 1\n    a.balance = 500;                // line 2\n    System.out.println(a.getBalance()); // line 3\n  }\n}\n```",
          options: ["Line 1", "Line 3", "None, it prints 500.0", "Line 2"],
          answer: 3,
          level: 'medium',
          why: "balance is private, so Main cannot touch it directly: 'balance has private access in Account'. Reading it through the public getter on line 3 is fine.",
        },
        {
          q: "What is printed?\n```java\nclass Student {\n  private int age;\n  public void setAge(int age) {\n    if (age > 0) {\n      this.age = age;\n    }\n  }\n  public int getAge() { return age; }\n}\npublic class Main {\n  public static void main(String[] args) {\n    Student s = new Student();\n    s.setAge(20);\n    s.setAge(-5);\n    System.out.println(s.getAge());\n  }\n}\n```",
          options: ["-5", "20", "0", "It throws an exception"],
          answer: 1,
          level: 'medium',
          why: "The setter accepts only positive ages, so setAge(-5) is ignored and age keeps 20. This validation is only possible because age is private and all changes go through the setter.",
        },
        {
          q: "You use String and System in every program but never write an import for them. Why?",
          options: ["Every class in java.lang is imported automatically", "They are Java keywords", "The JVM loads every class in the JDK automatically", "Main is in the same package as them"],
          answer: 0,
          level: 'medium',
          why: "The compiler adds import java.lang.*; to every file, and String and System live in java.lang. Classes from other packages, like Scanner in java.util, still need an import.",
        },
        {
          q: "Which modifier is NOT allowed on a top-level class (a class not inside another class)?",
          options: ["public", "final", "private", "abstract"],
          answer: 2,
          level: 'medium',
          why: "A top-level class can only be public or have default access; private (and protected) make sense only for members. final and abstract are about inheritance, not visibility, and are allowed.",
        },
        {
          q: "A file has import java.util.*; at the top. Which statement is true?",
          options: ["It also imports the classes of java.util.function and other sub-packages", "It makes the program larger because every class in java.util is copied in", "It is not allowed; you must import each class separately", "It imports the classes of java.util, but not those of sub-packages like java.util.function"],
          answer: 3,
          level: 'medium',
          why: "A wildcard import covers only the classes directly in that package. java.util.function is a separate package and needs its own import. Imports never copy code; they only let you use short names.",
        },
        {
          q: "A BankAccount class has a private balance field and a public deposit(double amount) method that rejects amounts of 0 or less. What is the main benefit compared with a public balance field?",
          options: ["The program runs faster", "Other code cannot set balance to a wrong value; every change passes through the class's checks", "The field uses less memory", "It allows other classes to change balance more easily"],
          answer: 1,
          level: 'medium',
          why: "With a public field anyone could write acc.balance = -1000. Making it private forces changes through deposit and withdraw, where the class checks the rules. Speed and memory stay the same.",
        },
        {
          q: "Does this compile, and if so what is printed?\n```java\nclass Pt {\n  private int x;\n  Pt(int x) { this.x = x; }\n  boolean same(Pt other) {\n    return this.x == other.x;\n  }\n}\npublic class Main {\n  public static void main(String[] args) {\n    System.out.println(new Pt(3).same(new Pt(3)));\n  }\n}\n```",
          options: ["It prints true", "It does not compile, because other.x is private to the other object", "It prints false", "It compiles but throws an exception"],
          answer: 0,
          level: 'hard',
          why: "private is checked per class, not per object. Code inside Pt may read the private fields of any Pt object, so other.x is allowed and both values are 3.",
        },
        {
          q: "Why does this file NOT compile?\n```java\nimport java.util.Date;\nimport java.sql.Date;\npublic class Main {\n  public static void main(String[] args) { }\n}\n```",
          options: ["java.sql cannot be imported in a normal program", "Imports must be inside the class", "The Date class is never used", "Two single-type imports bring in two different classes with the same short name Date"],
          answer: 3,
          level: 'hard',
          why: "After both imports, the name Date would be ambiguous, so the compiler refuses the second import. Import one and write the other with its full name, like java.sql.Date. Unused imports are only a style issue, not an error.",
        },
        {
          q: "What is printed?\n```java\nclass Team {\n  private int[] scores = {10, 20};\n  public int[] getScores() { return scores; }\n  public int total() { return scores[0] + scores[1]; }\n}\npublic class Main {\n  public static void main(String[] args) {\n    Team t = new Team();\n    t.getScores()[0] = 99;\n    System.out.println(t.total());\n  }\n}\n```",
          options: ["30", "It does not compile, because scores is private", "119", "99"],
          answer: 2,
          level: 'hard',
          why: "The getter returns a reference to the same private array, so outside code changed scores[0] to 99 and the total is 99 + 20 = 119. Returning a copy (scores.clone()) would keep the data truly encapsulated.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Safe Bank Account',
      difficulty: 'medium',
      points: 100,
      description: "Build a bank account that protects its own data.\n\nWrite a class BankAccount whose fields accountNumber, holder and balance are all private. Give it:\nA constructor BankAccount(String accountNumber, String holder, double balance). If the starting balance is negative, store 0 instead.\nPublic getters getAccountNumber(), getHolder() and getBalance(). Do NOT write a setter for balance.\npublic boolean setHolder(String name): accepts the name only if it has at least 3 characters.\npublic boolean deposit(double amount): accepts only amounts greater than 0.\npublic String withdraw(double amount): returns INVALID if the amount is 0 or less, INSUFFICIENT if it is more than the balance, otherwise takes the money out and returns OK.\n\nMain must use only these methods; it must never touch the fields directly.\n\nInput:\nLine 1: accountNumber holder startingBalance (for example ACC101 Ravi 1000).\nLine 2: N, the number of commands.\nNext N lines, one each: DEPOSIT amount, WITHDRAW amount, RENAME name or BALANCE.\n\nOutput, one line per command (all money with exactly 2 decimals):\nDEPOSIT: Deposited AMOUNT. Balance: BALANCE, or Invalid deposit amount\nWITHDRAW: Withdrew AMOUNT. Balance: BALANCE, or Invalid withdrawal amount, or Insufficient balance\nRENAME: Holder changed to NAME, or Invalid name\nBALANCE: ACCOUNT | HOLDER | Balance: BALANCE\n\nExample input:\nACC101 Ravi 1000\n5\nDEPOSIT 500\nWITHDRAW 2000\nWITHDRAW 300.50\nRENAME Al\nBALANCE\n\nExample output:\nDeposited 500.00. Balance: 1500.00\nInsufficient balance\nWithdrew 300.50. Balance: 1199.50\nInvalid name\nACC101 | Ravi | Balance: 1199.50",
      hints: [
        "Mark all three fields private, and put every check inside the BankAccount methods, not in main.",
        "In main, read the command with sc.next(), then read a double for DEPOSIT and WITHDRAW, a word for RENAME and nothing for BALANCE.",
        "Use String.format(\"%.2f\", value) for every amount you print.",
      ],
      starter: `import java.util.Scanner;

class BankAccount {
    // TODO: private fields accountNumber, holder and balance

    BankAccount(String accountNumber, String holder, double balance) {
        // TODO: store the values (a negative balance becomes 0)
    }

    // TODO: getters getAccountNumber(), getHolder(), getBalance()

    public boolean setHolder(String name) {
        // TODO: accept names with at least 3 characters
        return false;
    }

    public boolean deposit(double amount) {
        // TODO
        return false;
    }

    public String withdraw(double amount) {
        // TODO: return INVALID, INSUFFICIENT or OK
        return "INVALID";
    }
}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String accountNumber = sc.next();
        String holder = sc.next();
        double start = sc.nextDouble();
        BankAccount acc = new BankAccount(accountNumber, holder, start);
        int n = sc.nextInt();
        for (int i = 0; i < n; i++) {
            String cmd = sc.next();
            // TODO: handle DEPOSIT, WITHDRAW, RENAME and BALANCE using only the methods
        }
    }
}
`,
      solution: `import java.util.Scanner;

class BankAccount {
    private String accountNumber;
    private String holder;
    private double balance;

    BankAccount(String accountNumber, String holder, double balance) {
        this.accountNumber = accountNumber;
        this.holder = holder;
        if (balance < 0) {
            this.balance = 0;
        } else {
            this.balance = balance;
        }
    }

    public String getAccountNumber() {
        return accountNumber;
    }

    public String getHolder() {
        return holder;
    }

    public double getBalance() {
        return balance;
    }

    public boolean setHolder(String name) {
        if (name == null || name.length() < 3) {
            return false;
        }
        holder = name;
        return true;
    }

    public boolean deposit(double amount) {
        if (amount <= 0) {
            return false;
        }
        balance += amount;
        return true;
    }

    public String withdraw(double amount) {
        if (amount <= 0) {
            return "INVALID";
        }
        if (amount > balance) {
            return "INSUFFICIENT";
        }
        balance -= amount;
        return "OK";
    }
}

public class Main {
    static String money(double value) {
        return String.format("%.2f", value);
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String accountNumber = sc.next();
        String holder = sc.next();
        double start = sc.nextDouble();
        BankAccount acc = new BankAccount(accountNumber, holder, start);
        int n = sc.nextInt();
        for (int i = 0; i < n; i++) {
            String cmd = sc.next();
            if (cmd.equals("DEPOSIT")) {
                double amount = sc.nextDouble();
                if (acc.deposit(amount)) {
                    System.out.println("Deposited " + money(amount) + ". Balance: " + money(acc.getBalance()));
                } else {
                    System.out.println("Invalid deposit amount");
                }
            } else if (cmd.equals("WITHDRAW")) {
                double amount = sc.nextDouble();
                String result = acc.withdraw(amount);
                if (result.equals("OK")) {
                    System.out.println("Withdrew " + money(amount) + ". Balance: " + money(acc.getBalance()));
                } else if (result.equals("INSUFFICIENT")) {
                    System.out.println("Insufficient balance");
                } else {
                    System.out.println("Invalid withdrawal amount");
                }
            } else if (cmd.equals("RENAME")) {
                String name = sc.next();
                if (acc.setHolder(name)) {
                    System.out.println("Holder changed to " + acc.getHolder());
                } else {
                    System.out.println("Invalid name");
                }
            } else if (cmd.equals("BALANCE")) {
                System.out.println(acc.getAccountNumber() + " | " + acc.getHolder() + " | Balance: " + money(acc.getBalance()));
            }
        }
    }
}
`,
      tests: [
        { input: "ACC101 Ravi 1000\n5\nDEPOSIT 500\nWITHDRAW 2000\nWITHDRAW 300.50\nRENAME Al\nBALANCE", output: "Deposited 500.00. Balance: 1500.00\nInsufficient balance\nWithdrew 300.50. Balance: 1199.50\nInvalid name\nACC101 | Ravi | Balance: 1199.50" },
        { input: "SB2002 Asha -500\n3\nBALANCE\nDEPOSIT 0\nDEPOSIT -20", output: "SB2002 | Asha | Balance: 0.00\nInvalid deposit amount\nInvalid deposit amount" },
        { input: "CA77 Kiran 250\n4\nRENAME Kiran_Kumar\nWITHDRAW 250\nWITHDRAW 0.01\nBALANCE", output: "Holder changed to Kiran_Kumar\nWithdrew 250.00. Balance: 0.00\nInsufficient balance\nCA77 | Kiran_Kumar | Balance: 0.00" },
        { input: "AC9 Meena 100\n3\nWITHDRAW -50\nWITHDRAW 0\nRENAME Raj", output: "Invalid withdrawal amount\nInvalid withdrawal amount\nHolder changed to Raj" },
        { input: "X1 Neha 0\n4\nDEPOSIT 0.75\nWITHDRAW 0.25\nRENAME Ab\nBALANCE", output: "Deposited 0.75. Balance: 0.75\nWithdrew 0.25. Balance: 0.50\nInvalid name\nX1 | Neha | Balance: 0.50", hidden: true },
        { input: "ACC500 Suresh 10000\n2\nDEPOSIT 2500.5\nWITHDRAW 12500.5", output: "Deposited 2500.50. Balance: 12500.50\nWithdrew 12500.50. Balance: 0.00", hidden: true },
      ],
    },
  },

  // ───────────────────────────── POLYMORPHISM ─────────────────────────────
  {
    code: 'POLYMORPHISM',
    title: 'Polymorphism: Overloading & Overriding',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "Method overloading is an example of which kind of polymorphism?",
          options: ["Runtime polymorphism", "Compile-time polymorphism", "Inheritance polymorphism", "Dynamic dispatch"],
          answer: 1,
          level: 'easy',
          why: "The compiler picks which overloaded method to call by looking at the argument types, before the program runs. Overriding is the runtime kind, decided by the actual object.",
        },
        {
          q: "When does a child class override a method of its parent?",
          options: ["When it writes a method with the same name but different parameters", "When it calls the parent method with super", "When it writes a method with the same name and the same parameter list", "When it declares the method static"],
          answer: 2,
          level: 'easy',
          why: "Overriding needs the same name and the same parameters, so the child's version replaces the parent's. Same name with different parameters is overloading.",
        },
        {
          q: "What is the main use of the @Override annotation?",
          options: ["The compiler checks that the method really overrides a parent method, and reports an error if it does not", "It makes the method run faster", "It makes the parent method private", "It is required, or overriding does not work"],
          answer: 0,
          level: 'easy',
          why: "@Override is optional, but it catches mistakes such as a typo in the name or wrong parameters, which would silently create a new method instead of overriding.",
        },
        {
          q: "Can two methods in the same class be overloaded by changing only their return type?",
          options: ["Yes, if one returns int and the other returns double", "Yes, if one of them is static", "Only in a child class", "No, the parameter list must be different"],
          answer: 3,
          level: 'easy',
          why: "The compiler chooses an overload from the arguments in the call, and the return type is not part of that. Two methods with the same name and parameters are a compile error.",
        },
        {
          q: "Dog extends Animal. What is the line Animal a = new Dog(); called?",
          options: ["Upcasting", "Downcasting", "Overloading", "Boxing"],
          answer: 0,
          level: 'easy',
          why: "Storing a child object in a parent-type variable is upcasting. It is always safe and needs no cast, because every Dog is an Animal. Going the other way, (Dog) a, is downcasting.",
        },
        {
          q: "What is printed?\n```java\nclass Animal {\n  void sound() { System.out.println(\"...\"); }\n}\nclass Dog extends Animal {\n  void sound() { System.out.println(\"Woof\"); }\n}\npublic class Main {\n  public static void main(String[] args) {\n    Animal a = new Dog();\n    a.sound();\n  }\n}\n```",
          options: ["...", "It does not compile", "Woof", "...\nWoof"],
          answer: 2,
          level: 'medium',
          why: "For overridden methods, Java looks at the real object at runtime (a Dog), not the variable type (Animal). This is dynamic method dispatch, so Dog's sound() runs.",
        },
        {
          q: "Why does this NOT compile?\n```java\nclass Report {\n  public void print() { System.out.println(\"Report\"); }\n}\nclass SalesReport extends Report {\n  void print() { System.out.println(\"Sales\"); }\n}\n```",
          options: ["SalesReport must use @Override", "An overriding method cannot have weaker access than the method it overrides", "Two classes cannot both have a print method", "print must return a String"],
          answer: 1,
          level: 'medium',
          why: "The parent's print() is public, and the child's has default access, which is weaker. An override may keep or widen access but never reduce it. @Override is optional.",
        },
        {
          q: "What is printed?\n```java\nclass P { String name = \"P\"; }\nclass C extends P { String name = \"C\"; }\npublic class Main {\n  public static void main(String[] args) {\n    P obj = new C();\n    System.out.println(obj.name);\n  }\n}\n```",
          options: ["C", "PC", "It does not compile", "P"],
          answer: 3,
          level: 'medium',
          why: "Fields are not polymorphic. Which field is read depends on the variable type (P), not on the object, so obj.name is P's field. Only overridden methods are chosen by the real object.",
        },
        {
          q: "This does not compile because Animal has no fetch() method. Which line fixes the call?\n```java\nclass Animal { }\nclass Dog extends Animal {\n  void fetch() { System.out.println(\"Fetching\"); }\n}\n// in main:\nAnimal a = new Dog();\na.fetch();\n```",
          options: ["((Dog) a).fetch();", "(Dog) a.fetch();", "a.super.fetch();", "Animal.fetch(a);"],
          answer: 0,
          level: 'medium',
          why: "The compiler only allows methods of the variable type, Animal. Downcasting with ((Dog) a) lets you call Dog's methods. (Dog) a.fetch() casts the result of a.fetch(), so it still fails.",
        },
        {
          q: "Why does this NOT compile?\n```java\nclass Shape {\n  double area() { return 0; }\n}\nclass Circle extends Shape {\n  double r = 2;\n  @Override\n  double area(int scale) { return 3.14 * r * r * scale; }\n}\n```",
          options: ["Circle cannot have a field named r", "area must be declared static", "area(int) has a different parameter list, so it does not override area() and @Override reports an error", "3.14 must be written as Math.PI"],
          answer: 2,
          level: 'medium',
          why: "area(int) is an overload, not an override, because its parameters differ from area(). @Override makes the compiler check this and complain. Without @Override it would compile and quietly not override.",
        },
        {
          q: "What is printed?\n```java\npublic class Main {\n  static void print(Object o) { System.out.print(\"Object \"); }\n  static void print(String s) { System.out.print(\"String \"); }\n  public static void main(String[] args) {\n    Object x = \"hi\";\n    print(x);\n    print(\"hi\");\n  }\n}\n```",
          options: ["String String ", "Object String ", "Object Object ", "String Object "],
          answer: 1,
          level: 'medium',
          why: "Overloads are chosen at compile time from the declared type of the argument. x is declared as Object, so print(Object) is chosen even though it holds a String. The literal \"hi\" is a String, so print(String) is chosen.",
        },
        {
          q: "Animal has the method Animal create(). Which method in Dog (which extends Animal) is a valid override?",
          options: ["Object create()", "void create()", "Animal create(String name)", "Dog create()"],
          answer: 3,
          level: 'medium',
          why: "An override may return a subtype of the original return type (a covariant return), and Dog is an Animal. Object or void are not allowed, and adding a parameter makes it an overload instead.",
        },
        {
          q: "What is printed?\n```java\nclass P {\n  static String id() { return \"P\"; }\n  String name() { return \"P\"; }\n}\nclass C extends P {\n  static String id() { return \"C\"; }\n  String name() { return \"C\"; }\n}\npublic class Main {\n  public static void main(String[] args) {\n    P obj = new C();\n    System.out.println(obj.id() + obj.name());\n  }\n}\n```",
          options: ["CC", "PP", "PC", "CP"],
          answer: 2,
          level: 'hard',
          why: "Static methods are not overridden, they are hidden: obj.id() is decided by the variable type P. name() is an instance method, so the real object (C) decides. Together: PC.",
        },
        {
          q: "What is printed?\n```java\nclass A {\n  String who() { return \"A\"; }\n  String hello() { return \"Hi \" + who(); }\n}\nclass B extends A {\n  String who() { return \"B\"; }\n}\npublic class Main {\n  public static void main(String[] args) {\n    System.out.println(new B().hello());\n  }\n}\n```",
          options: ["Hi B", "Hi A", "It does not compile, because B has no hello()", "Hi AB"],
          answer: 0,
          level: 'hard',
          why: "hello() is inherited from A, but the who() call inside it is still dispatched on the real object, a B. So B's who() runs even though the calling code is written in A.",
        },
        {
          q: "What happens when this runs?\n```java\nclass Animal { }\nclass Dog extends Animal { }\nclass Cat extends Animal { }\npublic class Main {\n  public static void main(String[] args) {\n    Animal a = new Cat();\n    Dog d = (Dog) a;\n    System.out.println(\"done\");\n  }\n}\n```",
          options: ["It prints done", "It does not compile, because Cat cannot be cast to Dog", "It prints done, and d becomes null", "It compiles, but throws ClassCastException at runtime"],
          answer: 3,
          level: 'hard',
          why: "The compiler allows the cast because an Animal variable could hold a Dog. At runtime the object is a Cat, which is not a Dog, so Java throws ClassCastException before done is printed.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Shape Area Report',
      difficulty: 'medium',
      points: 100,
      description: "Print an area report for a list of shapes using overriding and dynamic method dispatch.\n\nWrite a class Shape with two methods: String name() returning Shape and double area() returning 0.\nWrite these classes, each overriding both name() and area() with @Override:\nCircle (radius): area is Math.PI * r * r.\nRectangle (width, height): area is width * height.\nSquare (side): extends Rectangle, and its constructor calls super(side, side); it only needs to override name().\nTriangle (base, height): area is 0.5 * base * height.\n\nStore every shape in a Shape[] array (upcasting), and print the report with one loop that just calls name() and area() on each element: no if/else on the shape type inside that loop.\n\nInput:\nLine 1: N, the number of shapes (at least 1).\nNext N lines, one each: CIRCLE r, RECTANGLE w h, SQUARE s or TRIANGLE b h (numbers may have decimals).\n\nOutput (areas with exactly 2 decimals):\nOne line per shape in input order: INDEX. NAME: AREA (index starts at 1).\nThen: Total area: TOTAL\nThen: Largest: NAME (AREA), the shape with the biggest area; if there is a tie, the one that came first.\n\nExample input:\n4\nCIRCLE 5\nRECTANGLE 4 6\nSQUARE 3\nTRIANGLE 10 4\n\nExample output:\n1. Circle: 78.54\n2. Rectangle: 24.00\n3. Square: 9.00\n4. Triangle: 20.00\nTotal area: 131.54\nLargest: Circle (78.54)",
      hints: [
        "Create each object while reading, for example shapes[i] = new Circle(sc.nextDouble());.",
        "Square extends Rectangle, so it gets area() for free; it only changes name().",
        "Use a strict > when looking for the largest, so the first one wins a tie.",
      ],
      starter: `import java.util.Scanner;

class Shape {
    String name() {
        return "Shape";
    }

    double area() {
        return 0;
    }
}

// TODO: class Circle extends Shape

// TODO: class Rectangle extends Shape

// TODO: class Square extends Rectangle

// TODO: class Triangle extends Shape

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        Shape[] shapes = new Shape[n];
        for (int i = 0; i < n; i++) {
            String type = sc.next();
            // TODO: read the numbers and store the right shape in shapes[i]
            shapes[i] = new Shape();
        }

        // TODO: one loop over shapes: print each line, add up the total, find the largest
    }
}
`,
      solution: `import java.util.Scanner;

class Shape {
    String name() {
        return "Shape";
    }

    double area() {
        return 0;
    }
}

class Circle extends Shape {
    double r;

    Circle(double r) {
        this.r = r;
    }

    @Override
    String name() {
        return "Circle";
    }

    @Override
    double area() {
        return Math.PI * r * r;
    }
}

class Rectangle extends Shape {
    double width;
    double height;

    Rectangle(double width, double height) {
        this.width = width;
        this.height = height;
    }

    @Override
    String name() {
        return "Rectangle";
    }

    @Override
    double area() {
        return width * height;
    }
}

class Square extends Rectangle {
    Square(double side) {
        super(side, side);
    }

    @Override
    String name() {
        return "Square";
    }
}

class Triangle extends Shape {
    double base;
    double height;

    Triangle(double base, double height) {
        this.base = base;
        this.height = height;
    }

    @Override
    String name() {
        return "Triangle";
    }

    @Override
    double area() {
        return 0.5 * base * height;
    }
}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        Shape[] shapes = new Shape[n];
        for (int i = 0; i < n; i++) {
            String type = sc.next();
            if (type.equals("CIRCLE")) {
                shapes[i] = new Circle(sc.nextDouble());
            } else if (type.equals("RECTANGLE")) {
                double w = sc.nextDouble();
                double h = sc.nextDouble();
                shapes[i] = new Rectangle(w, h);
            } else if (type.equals("SQUARE")) {
                shapes[i] = new Square(sc.nextDouble());
            } else {
                double b = sc.nextDouble();
                double h = sc.nextDouble();
                shapes[i] = new Triangle(b, h);
            }
        }

        double total = 0;
        Shape largest = null;
        for (int i = 0; i < n; i++) {
            Shape s = shapes[i];
            System.out.println((i + 1) + ". " + s.name() + ": " + String.format("%.2f", s.area()));
            total += s.area();
            if (largest == null || s.area() > largest.area()) {
                largest = s;
            }
        }
        System.out.println("Total area: " + String.format("%.2f", total));
        System.out.println("Largest: " + largest.name() + " (" + String.format("%.2f", largest.area()) + ")");
    }
}
`,
      tests: [
        { input: "4\nCIRCLE 5\nRECTANGLE 4 6\nSQUARE 3\nTRIANGLE 10 4", output: "1. Circle: 78.54\n2. Rectangle: 24.00\n3. Square: 9.00\n4. Triangle: 20.00\nTotal area: 131.54\nLargest: Circle (78.54)" },
        { input: "1\nSQUARE 2.5", output: "1. Square: 6.25\nTotal area: 6.25\nLargest: Square (6.25)" },
        { input: "3\nRECTANGLE 3 3\nSQUARE 3\nTRIANGLE 6 3", output: "1. Rectangle: 9.00\n2. Square: 9.00\n3. Triangle: 9.00\nTotal area: 27.00\nLargest: Rectangle (9.00)" },
        { input: "3\nTRIANGLE 7 3\nCIRCLE 1\nRECTANGLE 2.5 4", output: "1. Triangle: 10.50\n2. Circle: 3.14\n3. Rectangle: 10.00\nTotal area: 23.64\nLargest: Triangle (10.50)" },
        { input: "2\nCIRCLE 0\nTRIANGLE 0 5", output: "1. Circle: 0.00\n2. Triangle: 0.00\nTotal area: 0.00\nLargest: Circle (0.00)", hidden: true },
        { input: "4\nCIRCLE 10\nSQUARE 17.73\nRECTANGLE 100 0.5\nTRIANGLE 12.5 8", output: "1. Circle: 314.16\n2. Square: 314.35\n3. Rectangle: 50.00\n4. Triangle: 50.00\nTotal area: 728.51\nLargest: Square (314.35)", hidden: true },
      ],
    },
  },
];
