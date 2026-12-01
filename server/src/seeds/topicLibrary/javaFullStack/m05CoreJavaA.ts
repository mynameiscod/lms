import { LibTopic } from '../types';

export const coreJavaA: LibTopic[] = [
  // ───────────────────────────── JAVA_INTRO ─────────────────────────────
  {
    code: 'JAVA_INTRO',
    title: 'Introduction to Java: JVM, JRE & JDK',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "You run javac Hello.java and it compiles without errors. What new file do you get?",
          options: ["Hello.exe, which holds machine code for your computer", "Hello.class, which holds bytecode", "Hello.jar, which holds the whole project", "Hello.obj, which the linker turns into a program"],
          answer: 1,
          level: 'easy',
          why: "javac turns Java source into bytecode and writes it to a .class file named after the class. Java never produces an .exe; the JVM runs the .class file.",
        },
        {
          q: "A fresher wants to write Java programs AND compile them on a new laptop. What must be installed?",
          options: ["Only the JVM", "Only the JRE", "The JDK", "Only a text editor such as Notepad"],
          answer: 2,
          level: 'easy',
          why: "The JDK contains the compiler javac plus the JRE needed to run programs. The JRE (and the JVM inside it) can only run already-compiled code; it has no compiler.",
        },
        {
          q: "Java is called \"Write Once, Run Anywhere\". What makes this possible?",
          options: ["The same bytecode runs on any machine that has a JVM for its operating system", "javac creates a separate .exe for Windows, Linux and Mac at the same time", "Java programs run directly inside the web browser", "Java source code is sent to every computer and compiled there by the operating system"],
          answer: 0,
          level: 'easy',
          why: "javac produces platform-neutral bytecode, and each operating system has its own JVM that understands that bytecode. That is why one .class file runs on Windows, Linux and Mac.",
        },
        {
          q: "Which main method will the JVM start when you run java Main?",
          options: ["public void main(String[] args)", "public static int main(String[] args)", "public static main(String[] args)", "public static void main(String[] args)"],
          answer: 3,
          level: 'easy',
          why: "The JVM looks for a method that is public, static, returns void, is named main and takes a String array. Without static or void it is not the entry point (and a method with no return type at all does not compile).",
        },
        {
          q: "Which company first released Java, and in which year?",
          options: ["Microsoft, in 2001", "Sun Microsystems (team led by James Gosling), in 1995", "Google, in 2008", "Oracle, in 1990"],
          answer: 1,
          level: 'easy',
          why: "Java was created at Sun Microsystems by James Gosling's team and released in 1995. Oracle bought Sun in 2010, which is why Oracle owns Java today.",
        },
        {
          q: "This code is saved in a file named Hello.java. What happens when you run javac Hello.java?\n```java\npublic class Main {\n    public static void main(String[] args) {\n        System.out.println(\"Hi\");\n    }\n}\n```",
          options: ["It compiles and creates Hello.class", "It compiles and creates Main.class", "Compile error: a public class Main must be in a file named Main.java", "It compiles, but java Hello prints nothing"],
          answer: 2,
          level: 'medium',
          why: "A public class must be saved in a file with exactly the same name, so public class Main belongs in Main.java. javac refuses to compile it, so no .class file is made at all.",
        },
        {
          q: "What is printed?\n```java\npublic class Main {\n    public static void main(String[] args) {\n        System.out.println(\"Hello\");\n        System.out.print(\"Java\");\n        System.out.println(\" World\");\n    }\n}\n```",
          options: ["Hello on the first line, Java World on the second line", "Hello Java World, all on one line", "Hello, Java and World, each on its own line", "HelloJava on the first line, World on the second line"],
          answer: 0,
          level: 'medium',
          why: "println moves to a new line after printing, so Hello ends line 1. print does not add a new line, so \" World\" continues right after Java on line 2.",
        },
        {
          q: "Which line stops this program from compiling?\n```java\npublic class Main {                         // line 1\n    public static void main(String[] args) {  // line 2\n        int marks = 90;                       // line 3\n        String name = \"Asha\"                  // line 4\n        System.out.println(name + marks);     // line 5\n    }\n}\n```",
          options: ["Line 3", "Line 5", "Line 2", "Line 4"],
          answer: 3,
          level: 'medium',
          why: "Line 4 is missing the semicolon at the end, so javac reports \"';' expected\" there. Joining a String and an int with + on line 5 is perfectly legal.",
        },
        {
          q: "The word static is missing from main. What happens?\n```java\npublic class Main {\n    public void main(String[] args) {\n        System.out.println(\"Hi\");\n    }\n}\n```",
          options: ["Compile error: main must be static", "It compiles, but java Main fails with an error saying the main method is not static", "It compiles and prints Hi", "It compiles and runs, but prints nothing"],
          answer: 1,
          level: 'medium',
          why: "A non-static method named main is legal Java, so javac is happy. But the JVM needs a static main to start the program without creating an object, so running it fails with \"Main method is not static\".",
        },
        {
          q: "Which statement about the JDK, JRE and JVM is correct?",
          options: ["The JVM contains the JRE, and the JRE contains the JDK", "The JRE contains javac, so you can compile with only the JRE", "The JDK contains the JRE (which contains the JVM) plus tools like javac", "The JDK and the JRE are the same thing with different names"],
          answer: 2,
          level: 'medium',
          why: "JDK = JRE + development tools (javac, jar, javadoc). JRE = JVM + the standard class libraries. So the JDK is the biggest box, and only the JDK can compile.",
        },
        {
          q: "What happens when you compile this?\n```java\npublic class Main {\n    public static void main(String[] args) {\n        system.out.println(\"Hello\");\n    }\n}\n```",
          options: ["It prints Hello", "It compiles, but crashes when run", "It prints system.out.println(\"Hello\")", "Compile error, because Java is case-sensitive and system is not System"],
          answer: 3,
          level: 'medium',
          why: "Java is case-sensitive: the class is System with a capital S. javac cannot find anything called system, so it reports an error and nothing runs.",
        },
        {
          q: "This program is run with java Main (no extra words after Main). What is printed?\n```java\npublic class Main {\n    public static void main(String[] args) {\n        System.out.println(args.length);\n    }\n}\n```",
          options: ["0", "1", "null", "It throws NullPointerException"],
          answer: 0,
          level: 'medium',
          why: "args holds the command-line arguments. With none given, the JVM passes an empty array, not null, so its length is 0. Running java Main Ravi Asha would print 2.",
        },
        {
          q: "What does the JIT (Just-In-Time) compiler inside the JVM do?",
          options: ["It turns .java files into .class files before the program runs", "It turns bytecode that runs often into native machine code while the program runs, to make it faster", "It checks the source code for syntax errors as you type", "It converts a .class file into an .exe so the JVM is no longer needed"],
          answer: 1,
          level: 'hard',
          why: "javac makes bytecode ahead of time; then, while the program runs, the JIT compiles the \"hot\" (frequently used) bytecode into native code. That is why Java is fast even though it starts from bytecode.",
        },
        {
          q: "Main.java compiled fine and Main.class is in the folder. A student types java Main.class. What happens?",
          options: ["The program runs normally", "javac is started again and recompiles the file", "Error: Could not find or load main class Main.class", "The JVM prints the bytecode on the screen"],
          answer: 2,
          level: 'hard',
          why: "The java command expects a class name, not a file name. It looks for a class literally called \"Main.class\" and fails. The correct command is java Main.",
        },
        {
          q: "Which of these is NOT a main method the JVM can start a program from?",
          options: ["public static void main(String... args)", "static public void main(String[] data)", "public static void main(String args[])", "public static void main(String args)"],
          answer: 3,
          level: 'hard',
          why: "main must take a String array. String... is varargs (an array underneath), the order of public/static does not matter, the parameter name is free, and String args[] is the old array syntax. A single String is not an array, so the JVM will not start it.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'My First Java Setup Card',
      difficulty: 'beginner',
      points: 100,
      description: "You have just installed the JDK. Write a program that prints a small \"setup card\" reminding you how to compile and run a class, and how old Java is.\n\nInput (4 lines):\nLine 1: your name (may contain spaces, for example Ravi Kumar)\nLine 2: the JDK version you installed, a whole number (for example 17)\nLine 3: the name of the class you will write (one word, for example Hello)\nLine 4: the current year, a whole number (for example 2025)\n\nOutput (exactly 6 lines):\nWelcome, <name>!\nInstalled: JDK <version>\nCompile: javac <class>.java\nBytecode: <class>.class\nRun: java <class>\nJava 1.0 came out in 1996, <year - 1996> years before <year>.\n\nExample input:\nRavi Kumar\n17\nHello\n2025\n\nExample output:\nWelcome, Ravi Kumar!\nInstalled: JDK 17\nCompile: javac Hello.java\nBytecode: Hello.class\nRun: java Hello\nJava 1.0 came out in 1996, 29 years before 2025.",
      hints: [
        "The input is already read for you; build each output line by joining text and variables with +.",
        "Do the subtraction in brackets, (year - 1996), so it is calculated as a number before it is joined to the text.",
        "Notice that java Hello runs the class: there is no .class at the end of the run command.",
      ],
      starter: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String name = sc.nextLine().trim();
        int version = Integer.parseInt(sc.nextLine().trim());
        String className = sc.nextLine().trim();
        int year = Integer.parseInt(sc.nextLine().trim());

        // TODO: print the 6 lines of the setup card
    }
}
`,
      solution: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String name = sc.nextLine().trim();
        int version = Integer.parseInt(sc.nextLine().trim());
        String className = sc.nextLine().trim();
        int year = Integer.parseInt(sc.nextLine().trim());

        System.out.println("Welcome, " + name + "!");
        System.out.println("Installed: JDK " + version);
        System.out.println("Compile: javac " + className + ".java");
        System.out.println("Bytecode: " + className + ".class");
        System.out.println("Run: java " + className);
        System.out.println("Java 1.0 came out in 1996, " + (year - 1996) + " years before " + year + ".");
    }
}
`,
      tests: [
        { input: "Ravi Kumar\n17\nHello\n2025", output: "Welcome, Ravi Kumar!\nInstalled: JDK 17\nCompile: javac Hello.java\nBytecode: Hello.class\nRun: java Hello\nJava 1.0 came out in 1996, 29 years before 2025." },
        { input: "Asha\n21\nMain\n2024", output: "Welcome, Asha!\nInstalled: JDK 21\nCompile: javac Main.java\nBytecode: Main.class\nRun: java Main\nJava 1.0 came out in 1996, 28 years before 2024." },
        { input: "Mohammed Irfan Shaikh\n8\nStudentApp\n2030", output: "Welcome, Mohammed Irfan Shaikh!\nInstalled: JDK 8\nCompile: javac StudentApp.java\nBytecode: StudentApp.class\nRun: java StudentApp\nJava 1.0 came out in 1996, 34 years before 2030." },
        { input: "Lakshmi\n11\nCalc\n2026", output: "Welcome, Lakshmi!\nInstalled: JDK 11\nCompile: javac Calc.java\nBytecode: Calc.class\nRun: java Calc\nJava 1.0 came out in 1996, 30 years before 2026." },
        { input: "K\n15\nA\n1996", output: "Welcome, K!\nInstalled: JDK 15\nCompile: javac A.java\nBytecode: A.class\nRun: java A\nJava 1.0 came out in 1996, 0 years before 1996.", hidden: true },
        { input: "Priya Sharma\n25\nBankAccount\n2100", output: "Welcome, Priya Sharma!\nInstalled: JDK 25\nCompile: javac BankAccount.java\nBytecode: BankAccount.class\nRun: java BankAccount\nJava 1.0 came out in 1996, 104 years before 2100.", hidden: true },
      ],
    },
  },

  // ───────────────────────────── VARIABLES ─────────────────────────────
  {
    code: 'VARIABLES',
    title: 'Variables, Data Types & Keywords',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "How many bits does an int take in Java?",
          options: ["16 bits", "32 bits", "64 bits", "It depends on the operating system"],
          answer: 1,
          level: 'easy',
          why: "An int is always 32 bits (4 bytes) in Java, on every machine. Fixed sizes are part of what makes Java platform independent; long is the 64-bit type.",
        },
        {
          q: "You want to store a 10-digit mobile number such as 9876543210 as a number. Which type works?",
          options: ["int", "short", "long", "byte"],
          answer: 2,
          level: 'easy',
          why: "The largest int is 2147483647 (about 2.1 billion), so a 10-digit number like 9876543210 does not fit. long goes up to about 9.2 x 10^18.",
        },
        {
          q: "What is the default value of a boolean field (instance variable) that you never assign?",
          options: ["false", "true", "null", "0"],
          answer: 0,
          level: 'easy',
          why: "Fields get default values: 0 for numbers, false for boolean, '\\u0000' for char and null for objects. A primitive boolean can never be null.",
        },
        {
          q: "Which of these is a valid variable name in Java?",
          options: ["2total", "total-amount", "class", "_total2"],
          answer: 3,
          level: 'easy',
          why: "A name may start with a letter, _ or $, and may contain digits after the first character. 2total starts with a digit, - is not allowed, and class is a keyword.",
        },
        {
          q: "Which of these literals has the type float?",
          options: ["3.5", "3.5f", "3.5d", "\"3.5\""],
          answer: 1,
          level: 'easy',
          why: "A decimal literal is a double by default (3.5 and 3.5d are both double). You need the f suffix to make it a float. \"3.5\" is a String.",
        },
        {
          q: "What happens when this main method is compiled?\n```java\nint count;\nSystem.out.println(count);\n```",
          options: ["It prints 0", "It prints null", "Compile error: variable count might not have been initialized", "It compiles, but throws an exception when run"],
          answer: 2,
          level: 'medium',
          why: "Local variables (declared inside a method) get no default value, and javac refuses to let you read one before assigning it. Only fields get default values like 0.",
        },
        {
          q: "This line does not compile. Which version fixes it?\n```java\nlong population = 3000000000;\n```",
          options: ["long population = 3000000000L;", "int population = 3000000000;", "long population = (long) 3000000000;", "long population = 3000000000f;"],
          answer: 0,
          level: 'medium',
          why: "A whole-number literal is an int unless it ends with L, and 3000000000 is too big for an int, so even the literal is an error. The cast does not help because the literal itself is already invalid; 3000000000f would be a float, which cannot go into a long without a cast.",
        },
        {
          q: "What is printed?\n```java\nint a = Integer.MAX_VALUE;\na = a + 1;\nSystem.out.println(a);\n```",
          options: ["2147483648", "An ArithmeticException is thrown", "0", "-2147483648"],
          answer: 3,
          level: 'medium',
          why: "int arithmetic silently wraps around (overflows): one more than the largest int becomes the smallest int, -2147483648. Java throws no exception for integer overflow.",
        },
        {
          q: "What is printed?\n```java\ndouble price = 99.99;\nint rupees = (int) price;\nSystem.out.println(rupees);\n```",
          options: ["100", "99", "99.99", "Compile error: cannot cast double to int"],
          answer: 1,
          level: 'medium',
          why: "Casting a double to int simply cuts off the decimal part; it does not round. So 99.99 becomes 99. Math.round(price) would give 100.",
        },
        {
          q: "Which line fails to compile?\n```java\nint x = 10;      // line 1\nlong y = x;      // line 2\nfloat f = y;     // line 3\nbyte b = x;      // line 4\n```",
          options: ["Line 2", "Line 3", "Line 4", "None, all four compile"],
          answer: 2,
          level: 'medium',
          why: "int to long and long to float are widening conversions, done automatically. int to byte is narrowing (it could lose data), so it needs an explicit cast: byte b = (byte) x;",
        },
        {
          q: "What is printed?\n```java\nchar c = 'A';\nc++;\nSystem.out.println(c);\nSystem.out.println('A' + 1);\n```",
          options: ["B, then 66", "B, then B", "66, then 66", "Compile error: ++ cannot be used on a char"],
          answer: 0,
          level: 'medium',
          why: "char is a number underneath, so c++ moves 'A' to 'B' and c is still a char. But 'A' + 1 is int arithmetic (65 + 1), so println prints the number 66.",
        },
        {
          q: "What is printed?\n```java\nint fee = 1_25_000;\nSystem.out.println(fee);\n```",
          options: ["1_25_000", "1,25,000", "Compile error: underscores are not allowed in numbers", "125000"],
          answer: 3,
          level: 'medium',
          why: "Since Java 7 you may put underscores between digits to make big numbers readable; they are ignored by the compiler. The value is simply 125000.",
        },
        {
          q: "Which line fails to compile?\n```java\nfinal int MAX;      // line 1\nMAX = 10;           // line 2\nSystem.out.println(MAX); // line 3\nMAX = 20;           // line 4\n```",
          options: ["Line 1, because a final variable must get its value on the same line", "Line 2", "Line 4, because a final variable can be assigned only once", "None of the lines; it prints 10"],
          answer: 2,
          level: 'hard',
          why: "A final local variable may be declared first and assigned later, but only once. Line 2 is that one assignment; line 4 tries a second one, so javac reports that MAX might already have been assigned.",
        },
        {
          q: "What is printed?\n```java\nbyte b = (byte) 200;\nSystem.out.println(b);\n```",
          options: ["200", "127", "-56", "Compile error: 200 does not fit in a byte"],
          answer: 2,
          level: 'hard',
          why: "A byte holds -128 to 127. The explicit cast keeps only the lowest 8 bits of 200, which as a signed byte is 200 - 256 = -56. The cast is what lets it compile.",
        },
        {
          q: "Which of these lines compiles in Java 15?",
          options: ["var count;", "var name = null;", "var total = 10L;", "var a = 1, b = 2;"],
          answer: 2,
          level: 'hard',
          why: "var needs an initial value from which the compiler can work out the type: 10L makes total a long. var with no value or with null gives no type, and var cannot declare two variables in one statement.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Mobile Recharge Bill',
      difficulty: 'beginner',
      points: 100,
      description: "A mobile shop wants a recharge bill printed. The point of this program is choosing the right data type for each value: the mobile number does not fit in an int, prices need decimals, and the final total is also shown with the paise cut off using a cast.\n\nInput (5 lines):\nLine 1: customer name (may contain spaces)\nLine 2: 10-digit mobile number (store it in a long)\nLine 3: plan price per month in rupees (a decimal number, store it in a double)\nLine 4: number of months (a whole number, int)\nLine 5: GST percent (a whole number, int, for example 18)\n\nCalculate:\nsubtotal = price x months\ngst = subtotal x GST percent / 100\ntotal = subtotal + gst\n\nOutput (exactly 7 lines; money with 2 decimal places):\nCustomer: <name>\nMobile: <number>\nPlan: <price> x <months> months\nSubtotal: <subtotal>\nGST (<percent>%): <gst>\nTotal: <total>\nTotal without paise: <total cast to int>\n\nExample input:\nRavi Kumar\n9876543210\n239\n3\n18\n\nExample output:\nCustomer: Ravi Kumar\nMobile: 9876543210\nPlan: 239.00 x 3 months\nSubtotal: 717.00\nGST (18%): 129.06\nTotal: 846.06\nTotal without paise: 846",
      hints: [
        "Use long for the mobile number: Long.parseLong(...). An int stops at 2147483647.",
        "Multiply with doubles so the GST keeps its decimals: subtotal * gstPercent / 100.0. Print money with String.format(\"%.2f\", value).",
        "(int) total cuts off the decimal part without rounding.",
      ],
      starter: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String name = sc.nextLine().trim();
        String mobileText = sc.nextLine().trim();
        String priceText = sc.nextLine().trim();
        String monthsText = sc.nextLine().trim();
        String gstText = sc.nextLine().trim();

        // TODO: turn each text into the right type (long, double, int, int)
        // TODO: calculate subtotal, gst and total
        // TODO: print the 7 lines of the bill
    }
}
`,
      solution: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String name = sc.nextLine().trim();
        long mobile = Long.parseLong(sc.nextLine().trim());
        double price = Double.parseDouble(sc.nextLine().trim());
        int months = Integer.parseInt(sc.nextLine().trim());
        int gstPercent = Integer.parseInt(sc.nextLine().trim());

        double subtotal = price * months;
        double gst = subtotal * gstPercent / 100.0;
        double total = subtotal + gst;

        System.out.println("Customer: " + name);
        System.out.println("Mobile: " + mobile);
        System.out.println("Plan: " + String.format("%.2f", price) + " x " + months + " months");
        System.out.println("Subtotal: " + String.format("%.2f", subtotal));
        System.out.println("GST (" + gstPercent + "%): " + String.format("%.2f", gst));
        System.out.println("Total: " + String.format("%.2f", total));
        System.out.println("Total without paise: " + (int) total);
    }
}
`,
      tests: [
        { input: "Ravi Kumar\n9876543210\n239\n3\n18", output: "Customer: Ravi Kumar\nMobile: 9876543210\nPlan: 239.00 x 3 months\nSubtotal: 717.00\nGST (18%): 129.06\nTotal: 846.06\nTotal without paise: 846" },
        { input: "Asha\n9000000001\n199.50\n1\n18", output: "Customer: Asha\nMobile: 9000000001\nPlan: 199.50 x 1 months\nSubtotal: 199.50\nGST (18%): 35.91\nTotal: 235.41\nTotal without paise: 235" },
        { input: "Kiran Reddy\n7012345678\n666\n12\n18", output: "Customer: Kiran Reddy\nMobile: 7012345678\nPlan: 666.00 x 12 months\nSubtotal: 7992.00\nGST (18%): 1438.56\nTotal: 9430.56\nTotal without paise: 9430" },
        { input: "Meena\n8123456789\n100\n6\n0", output: "Customer: Meena\nMobile: 8123456789\nPlan: 100.00 x 6 months\nSubtotal: 600.00\nGST (0%): 0.00\nTotal: 600.00\nTotal without paise: 600" },
        { input: "Suresh Babu\n9999999999\n2999.99\n24\n28", output: "Customer: Suresh Babu\nMobile: 9999999999\nPlan: 2999.99 x 24 months\nSubtotal: 71999.76\nGST (28%): 20159.93\nTotal: 92159.69\nTotal without paise: 92159", hidden: true },
        { input: "Farhan\n6000000000\n49\n1\n5", output: "Customer: Farhan\nMobile: 6000000000\nPlan: 49.00 x 1 months\nSubtotal: 49.00\nGST (5%): 2.45\nTotal: 51.45\nTotal without paise: 51", hidden: true },
      ],
    },
  },

  // ───────────────────────────── IO_SCANNER ─────────────────────────────
  {
    code: 'IO_SCANNER',
    title: 'Scanner Input & Displaying Output',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "Which import statement do you need to use Scanner?",
          options: ["import java.io.Scanner;", "import java.util.Scanner;", "import java.lang.Scanner;", "import java.input.Scanner;"],
          answer: 1,
          level: 'easy',
          why: "Scanner lives in the java.util package. Classes in java.lang (like String and System) need no import, but Scanner does.",
        },
        {
          q: "What is the difference between System.out.print and System.out.println?",
          options: ["print adds a new line at the end, println does not", "println can print numbers, print can print only text", "println moves to a new line after printing, print stays on the same line", "There is no difference"],
          answer: 2,
          level: 'easy',
          why: "println = print + a line break at the end. Both can print any type: Strings, numbers, booleans and so on.",
        },
        {
          q: "In printf, which format specifier prints a String?",
          options: ["%s", "%d", "%c", "%f"],
          answer: 0,
          level: 'easy',
          why: "%s is for Strings, %d for whole numbers, %f for decimals and %c for a single char.",
        },
        {
          q: "Which escape sequence inside a String starts a new line?",
          options: ["\\t", "/n", "\\b", "\\n"],
          answer: 3,
          level: 'easy',
          why: "\\n is the new-line escape. \\t is a tab, \\b is a backspace, and /n (forward slash) is just the two characters / and n.",
        },
        {
          q: "The user types Ravi Kumar and presses Enter. Which Scanner method reads the whole name, including the space?",
          options: ["next()", "nextLine()", "nextWord()", "nextString()"],
          answer: 1,
          level: 'easy',
          why: "nextLine() reads everything up to the end of the line. next() stops at the first space and would return only Ravi; nextWord and nextString do not exist.",
        },
        {
          q: "The user types 21, presses Enter, then types Ravi Kumar and presses Enter. What is printed?\n```java\nScanner sc = new Scanner(System.in);\nint age = sc.nextInt();\nString name = sc.nextLine();\nSystem.out.println(\"[\" + name + \"]\");\n```",
          options: ["[Ravi Kumar]", "[Ravi]", "[21]", "[]"],
          answer: 3,
          level: 'medium',
          why: "nextInt() reads 21 but leaves the Enter (line break) behind. nextLine() then reads the rest of that same line, which is empty. Add an extra sc.nextLine() after nextInt() to skip it.",
        },
        {
          q: "The user types Ravi Kumar and presses Enter. What is printed?\n```java\nScanner sc = new Scanner(System.in);\nString name = sc.next();\nSystem.out.println(\"Hello \" + name);\n```",
          options: ["Hello Ravi", "Hello Ravi Kumar", "Hello Kumar", "Hello "],
          answer: 0,
          level: 'medium',
          why: "next() reads one token: it skips spaces, then reads until the next space. So it returns Ravi and leaves Kumar for the next read.",
        },
        {
          q: "What is printed?\n```java\nSystem.out.println(\"C:\\\\new\\\\test\");\n```",
          options: ["C:\\\\new\\\\test", "C:\\new\\test", "C: (then a new line) ew (then a tab) est", "Compile error: illegal escape character"],
          answer: 1,
          level: 'medium',
          why: "Inside a String, \\\\ is the escape for one backslash. So each pair prints as a single \\. With only one backslash, \\n and \\t would have become a new line and a tab.",
        },
        {
          q: "What is printed? (Look carefully at the spaces.)\n```java\nString s = String.format(\"%5d|%-5d|\", 42, 42);\nSystem.out.println(s);\n```",
          options: ["42|42|", "42   |   42|", "   42|42   |", "00042|42000|"],
          answer: 2,
          level: 'medium',
          why: "%5d prints the number in a width of 5, right-aligned (spaces on the left). The minus in %-5d left-aligns it, so the spaces go on the right.",
        },
        {
          q: "What happens when this runs?\n```java\nSystem.out.printf(\"%d%n\", 5.0);\n```",
          options: ["It prints 5", "It prints 5.0", "Compile error: wrong type for %d", "It compiles, but throws IllegalFormatConversionException at run time"],
          answer: 3,
          level: 'medium',
          why: "printf takes its values as Objects, so javac cannot check them. At run time %d finds a Double, which it cannot format, and throws IllegalFormatConversionException. Use %.0f or %f for a double.",
        },
        {
          q: "The program asks for an age and the user types abc. What happens?\n```java\nScanner sc = new Scanner(System.in);\nint age = sc.nextInt();\nSystem.out.println(age);\n```",
          options: ["It prints 0", "It throws InputMismatchException", "It prints abc", "It waits forever for a valid number"],
          answer: 1,
          level: 'medium',
          why: "nextInt() expects a whole number. When the next token is not one, Scanner throws InputMismatchException. It does not quietly return 0.",
        },
        {
          q: "What is printed?\n```java\nSystem.out.printf(\"%.2f%n\", 3.14159);\nSystem.out.printf(\"%.1f%n\", 2.0);\n```",
          options: ["3.14, then 2.0", "3.14159, then 2", "3.15, then 2.00", "3.1, then 2"],
          answer: 0,
          level: 'medium',
          why: "%.2f prints exactly 2 digits after the decimal point (3.14159 rounds to 3.14) and %.1f prints exactly 1 (so 2.0). %n prints a new line.",
        },
        {
          q: "What is printed?\n```java\nSystem.out.printf(\"%s scored %d%% in %s%n\", \"Asha\", 92, \"Java\");\n```",
          options: ["Asha scored 92 in Java", "It throws an exception, because % is not followed by a valid letter", "Asha scored 92% in Java", "%s scored %d%% in %s"],
          answer: 2,
          level: 'hard',
          why: "In a format string, %% is the way to print one % sign. The three values fill %s, %d and %s in order, and %n ends the line.",
        },
        {
          q: "The input is exactly two lines: 10 20 and then 30. What is printed?\n```java\nScanner sc = new Scanner(System.in);\nint a = sc.nextInt();\nString rest = sc.nextLine();\nint c = sc.nextInt();\nSystem.out.println(a + \"|\" + rest + \"|\" + c);\n```",
          options: ["10|20|30", "10||20", "10|20 30|", "10| 20|30"],
          answer: 3,
          level: 'hard',
          why: "nextInt() reads 10 and stops; nextLine() returns the rest of that line, which is \" 20\" with its leading space. Then nextInt() reads 30 from the next line.",
        },
        {
          q: "What is printed?\n```java\nSystem.out.printf(\"%08.3f%n\", 3.14159);\n```",
          options: ["0003.142", "3.142000", "00003.14", "    3.142"],
          answer: 0,
          level: 'hard',
          why: ".3 means 3 digits after the point (3.142), 8 is the total width including the point, and the 0 flag pads with zeros instead of spaces. 3.142 is 5 characters, so three zeros are added in front.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Formatted Salary Slip',
      difficulty: 'easy',
      points: 100,
      description: "Print a neat salary slip using printf. Watch out: the employee ID is read with nextInt(), and the name on the next line must still be read correctly.\n\nInput (5 lines):\nLine 1: employee ID (a whole number)\nLine 2: employee name (may contain spaces)\nLine 3: basic salary (a decimal number)\nLine 4: HRA percent (a whole number, for example 20)\nLine 5: total deductions (a decimal number)\n\nCalculate:\nhra = basic x HRA percent / 100\ngross = basic + hra\nnet = gross - deductions\n\nOutput (exactly 10 lines):\nLine 1 and line 10: 30 = signs\nLine 2: SALARY SLIP - <name>\nLine 3: the label Employee ID padded to 12 characters, then \": \", then the ID\nLine 4: 30 - signs\nLines 5 to 9: a label padded to 12 characters (left-aligned), then \": \", then the amount right-aligned in a width of 10 with 2 decimal places. The labels, in order, are: Basic, HRA (<percent>%), Gross, Deductions, Net Pay\n\nIn printf terms, the amount lines use the pattern \"%-12s: %10.2f\".\n\nExample input:\n1042\nRavi Kumar\n25000\n20\n1800\n\nExample output:\n==============================\nSALARY SLIP - Ravi Kumar\nEmployee ID : 1042\n------------------------------\nBasic       :   25000.00\nHRA (20%)   :    5000.00\nGross       :   30000.00\nDeductions  :    1800.00\nNet Pay     :   28200.00\n==============================",
      hints: [
        "After sc.nextInt(), call sc.nextLine() once to throw away the rest of that line before reading the name.",
        "Build the HRA label with String.format(\"HRA (%d%%)\", percent) - %% prints a % sign.",
        "Use System.out.printf(\"%-12s: %10.2f%n\", label, amount) for each amount line.",
      ],
      starter: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);

        // TODO: read the ID with sc.nextInt() - then deal with the leftover line break
        // TODO: read the name with sc.nextLine()
        // TODO: read basic (nextDouble), HRA percent (nextInt) and deductions (nextDouble)
        // TODO: calculate hra, gross and net
        // TODO: print the 10-line slip with printf
    }
}
`,
      solution: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int id = sc.nextInt();
        sc.nextLine();
        String name = sc.nextLine().trim();
        double basic = sc.nextDouble();
        int hraPercent = sc.nextInt();
        double deductions = sc.nextDouble();

        double hra = basic * hraPercent / 100.0;
        double gross = basic + hra;
        double net = gross - deductions;

        String line = "==============================";
        System.out.println(line);
        System.out.println("SALARY SLIP - " + name);
        System.out.printf("%-12s: %d%n", "Employee ID", id);
        System.out.println("------------------------------");
        System.out.printf("%-12s: %10.2f%n", "Basic", basic);
        System.out.printf("%-12s: %10.2f%n", String.format("HRA (%d%%)", hraPercent), hra);
        System.out.printf("%-12s: %10.2f%n", "Gross", gross);
        System.out.printf("%-12s: %10.2f%n", "Deductions", deductions);
        System.out.printf("%-12s: %10.2f%n", "Net Pay", net);
        System.out.println(line);
    }
}
`,
      tests: [
        { input: "1042\nRavi Kumar\n25000\n20\n1800", output: "==============================\nSALARY SLIP - Ravi Kumar\nEmployee ID : 1042\n------------------------------\nBasic       :   25000.00\nHRA (20%)   :    5000.00\nGross       :   30000.00\nDeductions  :    1800.00\nNet Pay     :   28200.00\n==============================" },
        { input: "7\nAsha\n18500.50\n10\n0", output: "==============================\nSALARY SLIP - Asha\nEmployee ID : 7\n------------------------------\nBasic       :   18500.50\nHRA (10%)   :    1850.05\nGross       :   20350.55\nDeductions  :       0.00\nNet Pay     :   20350.55\n==============================" },
        { input: "20031\nKiran Kumar Reddy\n64000\n40\n7250.75", output: "==============================\nSALARY SLIP - Kiran Kumar Reddy\nEmployee ID : 20031\n------------------------------\nBasic       :   64000.00\nHRA (40%)   :   25600.00\nGross       :   89600.00\nDeductions  :    7250.75\nNet Pay     :   82349.25\n==============================" },
        { input: "501\nMeena\n12000\n0\n500", output: "==============================\nSALARY SLIP - Meena\nEmployee ID : 501\n------------------------------\nBasic       :   12000.00\nHRA (0%)    :       0.00\nGross       :   12000.00\nDeductions  :     500.00\nNet Pay     :   11500.00\n==============================" },
        { input: "99999\nSuresh Babu Naidu\n150000\n50\n32500.40", output: "==============================\nSALARY SLIP - Suresh Babu Naidu\nEmployee ID : 99999\n------------------------------\nBasic       :  150000.00\nHRA (50%)   :   75000.00\nGross       :  225000.00\nDeductions  :   32500.40\nNet Pay     :  192499.60\n==============================", hidden: true },
        { input: "3\nLata\n9999.99\n15\n10000", output: "==============================\nSALARY SLIP - Lata\nEmployee ID : 3\n------------------------------\nBasic       :    9999.99\nHRA (15%)   :    1500.00\nGross       :   11499.99\nDeductions  :   10000.00\nNet Pay     :    1499.99\n==============================", hidden: true },
      ],
    },
  },

  // ───────────────────────────── OPERATORS ─────────────────────────────
  {
    code: 'OPERATORS',
    title: 'Operators',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What is printed?\n```java\nSystem.out.println(7 / 2);\n```",
          options: ["3.5", "4", "3", "3.0"],
          answer: 2,
          level: 'easy',
          why: "When both numbers are int, / does integer division and throws away the decimal part, so 7 / 2 is 3. Write 7 / 2.0 to get 3.5.",
        },
        {
          q: "What is printed?\n```java\nSystem.out.println(17 % 5);\n```",
          options: ["2", "3", "3.4", "12"],
          answer: 0,
          level: 'easy',
          why: "% gives the remainder after division: 17 = 5 x 3 + 2, so the remainder is 2. The quotient 3 is what 17 / 5 would give.",
        },
        {
          q: "Which operator checks whether two int values are equal?",
          options: ["=", "===", "equals", "=="],
          answer: 3,
          level: 'easy',
          why: "== compares two primitive values. A single = assigns a value, === does not exist in Java, and equals() is a method used for objects like String.",
        },
        {
          q: "What is printed?\n```java\nint x = 5;\nx += 3;\nx *= 2;\nSystem.out.println(x);\n```",
          options: ["11", "16", "13", "10"],
          answer: 1,
          level: 'easy',
          why: "x += 3 makes x 8, then x *= 2 makes it 16. Compound operators update the variable with its own current value.",
        },
        {
          q: "What is printed?\n```java\nSystem.out.println(10 > 5 && 3 > 4);\n```",
          options: ["true", "false", "1", "Compile error"],
          answer: 1,
          level: 'easy',
          why: "&& is true only when both sides are true. 10 > 5 is true but 3 > 4 is false, so the result is false.",
        },
        {
          q: "What is printed?\n```java\nint a = 5;\nint b = a++ + ++a;\nSystem.out.println(a + \" \" + b);\n```",
          options: ["7 12", "6 11", "7 11", "6 12"],
          answer: 0,
          level: 'medium',
          why: "a++ gives the old value 5 and then makes a 6. ++a first makes a 7 and gives 7. So b = 5 + 7 = 12, and a ends at 7.",
        },
        {
          q: "Which line fails to compile?\n```java\nbyte b = 10;   // line 1\nb += 5;        // line 2\nb = b + 5;     // line 3\nb++;           // line 4\n```",
          options: ["Line 2", "Line 4", "Line 3", "None, all compile"],
          answer: 2,
          level: 'medium',
          why: "b + 5 is calculated as an int, and an int cannot be stored in a byte without a cast. Compound operators like += and ++ include a hidden cast back to byte, so lines 2 and 4 compile.",
        },
        {
          q: "What is printed?\n```java\nSystem.out.println(-7 % 3);\n```",
          options: ["2", "1", "-2", "-1"],
          answer: 3,
          level: 'medium',
          why: "In Java the result of % takes the sign of the left number. -7 / 3 is -2 (it cuts towards zero), and -7 - (3 x -2) = -1.",
        },
        {
          q: "What is printed?\n```java\nint count = 0;\nboolean r = (count > 0) && (++count > 0);\nSystem.out.println(count + \" \" + r);\n```",
          options: ["1 true", "0 false", "1 false", "0 true"],
          answer: 1,
          level: 'medium',
          why: "&& short-circuits: the left side is false, so the right side (with ++count) never runs. count stays 0 and r is false. With & instead of &&, both sides would run.",
        },
        {
          q: "What is printed?\n```java\nint n = 0;\nString s = n > 0 ? \"positive\" : n < 0 ? \"negative\" : \"zero\";\nSystem.out.println(s);\n```",
          options: ["positive", "negative", "zero", "Compile error: ?: cannot be nested"],
          answer: 2,
          level: 'medium',
          why: "n > 0 is false, so the second ternary runs; n < 0 is also false, so its last value \"zero\" is chosen. Nesting ternaries is legal, though if-else is often easier to read.",
        },
        {
          q: "What is printed?\n```java\nSystem.out.println(2 + 3 * 4 - 6 / 2);\n```",
          options: ["11", "17", "7", "14"],
          answer: 0,
          level: 'medium',
          why: "* and / are done before + and -. So it is 2 + 12 - 3 = 11. Going strictly left to right would wrongly give 7.",
        },
        {
          q: "What is printed?\n```java\nSystem.out.println((5 & 3) + \" \" + (5 | 3) + \" \" + (5 ^ 3));\n```",
          options: ["1 7 6", "true true false", "8 8 2", "1 7 125"],
          answer: 0,
          level: 'medium',
          why: "On ints these work bit by bit: 5 is 101 and 3 is 011. AND keeps bits set in both (001 = 1), OR keeps bits set in either (111 = 7), XOR keeps bits set in only one (110 = 6). ^ is not power in Java.",
        },
        {
          q: "What is printed?\n```java\nSystem.out.println(-8 >> 1);\nSystem.out.println(-8 >>> 28);\n```",
          options: ["4, then 0", "-4, then -1", "-4, then 15", "4, then 15"],
          answer: 2,
          level: 'hard',
          why: ">> is a signed shift: it keeps the sign, so -8 >> 1 is -4. >>> fills with zeros from the left; -8 is 1111...1000 in 32 bits, and shifting right by 28 leaves 1111, which is 15.",
        },
        {
          q: "What is printed?\n```java\nint i = 5;\ni = i++;\nSystem.out.println(i);\n```",
          options: ["6", "Compile error", "7", "5"],
          answer: 3,
          level: 'hard',
          why: "i++ first saves the old value (5), then makes i 6, and then the assignment puts the saved 5 back into i. So the increment is lost and 5 is printed.",
        },
        {
          q: "What is printed?\n```java\nSystem.out.println(~5 + \" \" + (1 << 10));\n```",
          options: ["-5 10", "-6 1024", "4 1024", "-6 11"],
          answer: 1,
          level: 'hard',
          why: "~ flips every bit, and for any int ~x equals -x - 1, so ~5 is -6. 1 << 10 shifts 1 left by 10 places, which is 2 to the power 10 = 1024.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Number Analyser',
      difficulty: 'easy',
      points: 100,
      description: "Write a program that reads two whole numbers and reports what Java's operators give for them. Use only operators (arithmetic, relational, logical and the ternary ?:) - no if statements are needed.\n\nInput (2 lines):\nLine 1: a (a whole number, may be negative)\nLine 2: b (a whole number, never 0, may be negative)\n\nOutput (exactly 9 lines):\nSum: a + b\nProduct: a x b (use long so that big products do not overflow)\nQuotient: a / b as Java int division gives it\nRemainder: a % b as Java gives it\nExact: a / b as a decimal with 2 decimal places\na is even: true or false\nBoth positive: true or false (both a and b greater than 0)\nLarger: the larger of a and b (either one if equal)\nLast digit of a: the last digit of a, always shown as a positive digit (for -47 it is 7)\n\nExample input:\n17\n5\n\nExample output:\nSum: 22\nProduct: 85\nQuotient: 3\nRemainder: 2\nExact: 3.40\na is even: false\nBoth positive: true\nLarger: 17\nLast digit of a: 7",
      hints: [
        "For the product, cast one side first: (long) a * b. Casting the result after multiplying is too late.",
        "For the exact division, make one side a double: (double) a / b, and print it with String.format(\"%.2f\", ...).",
        "a % 10 is negative when a is negative; Math.abs(...) makes it positive. The ternary a >= b ? a : b gives the larger number.",
      ],
      starter: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int a = sc.nextInt();
        int b = sc.nextInt();

        // TODO: print the 9 lines using operators only
    }
}
`,
      solution: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int a = sc.nextInt();
        int b = sc.nextInt();

        System.out.println("Sum: " + (a + b));
        System.out.println("Product: " + ((long) a * b));
        System.out.println("Quotient: " + (a / b));
        System.out.println("Remainder: " + (a % b));
        System.out.println("Exact: " + String.format("%.2f", (double) a / b));
        System.out.println("a is even: " + (a % 2 == 0));
        System.out.println("Both positive: " + (a > 0 && b > 0));
        System.out.println("Larger: " + (a >= b ? a : b));
        System.out.println("Last digit of a: " + Math.abs(a % 10));
    }
}
`,
      tests: [
        { input: "17\n5", output: "Sum: 22\nProduct: 85\nQuotient: 3\nRemainder: 2\nExact: 3.40\na is even: false\nBoth positive: true\nLarger: 17\nLast digit of a: 7" },
        { input: "-47\n6", output: "Sum: -41\nProduct: -282\nQuotient: -7\nRemainder: -5\nExact: -7.83\na is even: false\nBoth positive: false\nLarger: 6\nLast digit of a: 7" },
        { input: "100\n8", output: "Sum: 108\nProduct: 800\nQuotient: 12\nRemainder: 4\nExact: 12.50\na is even: true\nBoth positive: true\nLarger: 100\nLast digit of a: 0" },
        { input: "9\n-2", output: "Sum: 7\nProduct: -18\nQuotient: -4\nRemainder: 1\nExact: -4.50\na is even: false\nBoth positive: false\nLarger: 9\nLast digit of a: 9" },
        { input: "2000000000\n3", output: "Sum: 2000000003\nProduct: 6000000000\nQuotient: 666666666\nRemainder: 2\nExact: 666666666.67\na is even: true\nBoth positive: true\nLarger: 2000000000\nLast digit of a: 0", hidden: true },
        { input: "-12\n-12", output: "Sum: -24\nProduct: 144\nQuotient: 1\nRemainder: 0\nExact: 1.00\na is even: true\nBoth positive: false\nLarger: -12\nLast digit of a: 2", hidden: true },
      ],
    },
  },

  // ───────────────────────────── STRINGS ─────────────────────────────
  {
    code: 'STRINGS',
    title: 'Strings, String Methods & StringBuilder',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What does it mean that String objects in Java are immutable?",
          options: ["A String variable can never be given a new value", "Once a String object is created, its characters can never be changed", "A String can hold at most 255 characters", "Strings cannot be passed to methods"],
          answer: 1,
          level: 'easy',
          why: "The String object itself never changes; methods like toUpperCase() return a new String. The variable can still be pointed at a different String (unless it is final).",
        },
        {
          q: "What is printed?\n```java\nString s = \"Java\";\nSystem.out.println(s.length());\n```",
          options: ["3", "5", "4", "Compile error: use s.length instead"],
          answer: 2,
          level: 'easy',
          why: "For a String, length() is a method (with brackets) and counts the characters: J, a, v, a = 4. Arrays use .length without brackets.",
        },
        {
          q: "What is printed?\n```java\nSystem.out.println(\"hello\".charAt(1));\n```",
          options: ["e", "h", "l", "StringIndexOutOfBoundsException"],
          answer: 0,
          level: 'easy',
          why: "String positions start at 0, so charAt(0) is 'h' and charAt(1) is 'e'.",
        },
        {
          q: "Which is the correct way to check whether two Strings have the same characters?",
          options: ["s1 == s2", "s1 = s2", "s1.compare(s2)", "s1.equals(s2)"],
          answer: 3,
          level: 'easy',
          why: "equals() compares the contents. == only checks whether both variables point to the very same object, which can be false even when the text is the same.",
        },
        {
          q: "What is printed?\n```java\nSystem.out.println(\"CodeBegun\".substring(4));\n```",
          options: ["Code", "Begun", "eBegun", "CodeB"],
          answer: 1,
          level: 'easy',
          why: "substring(4) starts at index 4 and goes to the end. C-o-d-e are indexes 0 to 3, so index 4 is 'B' and the result is \"Begun\".",
        },
        {
          q: "What is printed?\n```java\nString a = \"hi\";\nString b = \"hi\";\nString c = new String(\"hi\");\nSystem.out.println((a == b) + \" \" + (a == c) + \" \" + a.equals(c));\n```",
          options: ["true true true", "false false true", "true false false", "true false true"],
          answer: 3,
          level: 'medium',
          why: "String literals are shared from the string pool, so a and b are the same object (true). new String always creates a separate object, so a == c is false, but equals() compares text and is true.",
        },
        {
          q: "What is printed?\n```java\nSystem.out.println(\"1\" + 2 + 3);\nSystem.out.println(1 + 2 + \"3\");\n```",
          options: ["123, then 33", "6, then 6", "15, then 33", "123, then 123"],
          answer: 0,
          level: 'medium',
          why: "+ works left to right. \"1\" + 2 is already a String (\"12\"), so 3 is joined too: \"123\". In the second line 1 + 2 is done as numbers first (3), then joined with \"3\": \"33\".",
        },
        {
          q: "What is printed?\n```java\nString s = \"java\";\ns.toUpperCase();\nSystem.out.println(s);\n```",
          options: ["JAVA, because toUpperCase() changes s", "An empty String", "java", "Compile error: the result must be stored"],
          answer: 2,
          level: 'medium',
          why: "toUpperCase() returns a new String; it cannot change s because Strings are immutable. The result was thrown away, so s is still \"java\". Write s = s.toUpperCase(); to keep it.",
        },
        {
          q: "What is printed?\n```java\nString name = \"  Ravi Kumar  \";\nSystem.out.println(name.trim().length());\n```",
          options: ["14", "10", "9", "12"],
          answer: 1,
          level: 'medium',
          why: "trim() removes spaces only from the start and the end, giving \"Ravi Kumar\". The space in the middle stays, so the length is 10.",
        },
        {
          q: "What is printed?\n```java\nSystem.out.println(\"Apple\".compareTo(\"Banana\"));\n```",
          options: ["false", "1", "0", "-1"],
          answer: 3,
          level: 'medium',
          why: "compareTo returns a negative number when the first String comes earlier in dictionary order. Here the first letters differ, so it returns 'A' - 'B' = -1. It returns 0 only for equal Strings.",
        },
        {
          q: "What is printed?\n```java\nStringBuilder sb = new StringBuilder(\"abc\");\nsb.append(\"d\").insert(0, \"x\").reverse();\nSystem.out.println(sb);\n```",
          options: ["dcbax", "xdcba", "abcdx", "abc"],
          answer: 0,
          level: 'medium',
          why: "StringBuilder changes itself. append makes \"abcd\", insert(0, \"x\") makes \"xabcd\", and reverse makes \"dcbax\". Each method returns the same builder, which is why they can be chained.",
        },
        {
          q: "What is the main difference between StringBuilder and StringBuffer?",
          options: ["StringBuilder is immutable, StringBuffer is mutable", "StringBuffer is synchronized (thread-safe) and slower; StringBuilder is not synchronized and faster", "Only StringBuffer has a reverse() method", "StringBuilder can hold only 16 characters"],
          answer: 1,
          level: 'medium',
          why: "Both are mutable and have the same methods. StringBuffer's methods are synchronized for use by many threads, which costs speed, so StringBuilder is the usual choice in single-threaded code. 16 is only the starting capacity; it grows.",
        },
        {
          q: "What is printed?\n```java\nString s1 = \"Java\";\nString s2 = \"Ja\" + \"va\";\nString part = \"Ja\";\nString s3 = part + \"va\";\nSystem.out.println((s1 == s2) + \" \" + (s1 == s3));\n```",
          options: ["true true", "false false", "true false", "false true"],
          answer: 2,
          level: 'hard',
          why: "\"Ja\" + \"va\" is joined by the compiler, so s2 is the same pooled literal as s1 (true). part + \"va\" uses a variable, so it is joined at run time and creates a new object (false).",
        },
        {
          q: "What is printed?\n```java\nString[] parts = \"a,b,,c,,\".split(\",\");\nSystem.out.println(parts.length);\n```",
          options: ["6", "3", "5", "4"],
          answer: 3,
          level: 'hard',
          why: "split gives a, b, \"\" (the empty piece between the two commas) and c. Empty pieces at the very end are dropped by split, so the result has 4 elements.",
        },
        {
          q: "What is printed?\n```java\nStringBuilder sb = new StringBuilder(\"12345\");\nsb.deleteCharAt(1).deleteCharAt(1);\nSystem.out.println(sb);\n```",
          options: ["145", "1345", "345", "125"],
          answer: 0,
          level: 'hard',
          why: "The first deleteCharAt(1) removes '2', giving \"1345\". Now index 1 is '3', so the second call removes it, giving \"145\".",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Sign-up Details Checker',
      difficulty: 'medium',
      points: 100,
      description: "A sign-up form sends a full name, a password typed twice and an email. Clean up and check these using String methods and a StringBuilder. You only need String methods, StringBuilder and the ternary operator ?: (no loops or if statements are needed).\n\nInput (4 lines):\nLine 1: full name - exactly two words (first and last name). The line may have extra spaces at the start or end and the letters may be in any case, but there is exactly one space between the two words.\nLine 2: password (at least 2 characters, no spaces)\nLine 3: the password typed again\nLine 4: email address (contains exactly one @)\n\nOutput (exactly 8 lines):\nName: the two words with the first letter capital and the rest small (for example Ravi Kumar)\nUsername: first name and last name in small letters joined by a dot (ravi.kumar)\nInitials: the two first letters in capitals (RK)\nReversed: the formatted Name written backwards, using StringBuilder\nEmail domain: the part after @, in small letters\nPasswords match: Yes if both password lines are exactly equal (case matters), otherwise No\nPassword has name: Yes if the password contains the first name, ignoring case, otherwise No\nMasked: the first and last characters of the password, with a * for every character in between\n\nExample input:\n  rAVI kumar \nravi@123\nravi@123\nRavi.K@GMail.com\n\nExample output:\nName: Ravi Kumar\nUsername: ravi.kumar\nInitials: RK\nReversed: ramuK ivaR\nEmail domain: gmail.com\nPasswords match: Yes\nPassword has name: Yes\nMasked: r******3",
      hints: [
        "trim() the name, then use indexOf(' ') with substring to cut out the first and last names.",
        "To capitalise a word: word.substring(0, 1).toUpperCase() + word.substring(1).toLowerCase().",
        "new StringBuilder(name).reverse() reverses the name; \"*\".repeat(n) gives n stars; use toLowerCase() on both sides before contains().",
      ],
      starter: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String fullName = sc.nextLine();
        String password = sc.nextLine().trim();
        String confirm = sc.nextLine().trim();
        String email = sc.nextLine().trim();

        // TODO: split the name into first and last (trim, indexOf, substring)
        // TODO: build Name, Username, Initials and Reversed (StringBuilder)
        // TODO: print Email domain, Passwords match, Password has name and Masked
    }
}
`,
      solution: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String fullName = sc.nextLine();
        String password = sc.nextLine().trim();
        String confirm = sc.nextLine().trim();
        String email = sc.nextLine().trim();

        String trimmed = fullName.trim();
        int space = trimmed.indexOf(' ');
        String first = trimmed.substring(0, space);
        String last = trimmed.substring(space + 1);

        String firstCap = first.substring(0, 1).toUpperCase() + first.substring(1).toLowerCase();
        String lastCap = last.substring(0, 1).toUpperCase() + last.substring(1).toLowerCase();
        String name = firstCap + " " + lastCap;

        String username = first.toLowerCase() + "." + last.toLowerCase();
        String initials = firstCap.substring(0, 1) + lastCap.substring(0, 1);
        String reversed = new StringBuilder(name).reverse().toString();
        String domain = email.substring(email.indexOf('@') + 1).toLowerCase();
        String match = password.equals(confirm) ? "Yes" : "No";
        String hasName = password.toLowerCase().contains(first.toLowerCase()) ? "Yes" : "No";
        String masked = password.charAt(0) + "*".repeat(password.length() - 2) + password.charAt(password.length() - 1);

        System.out.println("Name: " + name);
        System.out.println("Username: " + username);
        System.out.println("Initials: " + initials);
        System.out.println("Reversed: " + reversed);
        System.out.println("Email domain: " + domain);
        System.out.println("Passwords match: " + match);
        System.out.println("Password has name: " + hasName);
        System.out.println("Masked: " + masked);
    }
}
`,
      tests: [
        { input: "  rAVI kumar \nravi@123\nravi@123\nRavi.K@GMail.com", output: "Name: Ravi Kumar\nUsername: ravi.kumar\nInitials: RK\nReversed: ramuK ivaR\nEmail domain: gmail.com\nPasswords match: Yes\nPassword has name: Yes\nMasked: r******3" },
        { input: "asha verma\nS3cure#Pass\nS3cure#pass\nasha@codebegun.com", output: "Name: Asha Verma\nUsername: asha.verma\nInitials: AV\nReversed: amreV ahsA\nEmail domain: codebegun.com\nPasswords match: No\nPassword has name: No\nMasked: S*********s" },
        { input: "KIRAN REDDY\nmyKIRAN99\nmyKIRAN99\nkiran99@Yahoo.CO.IN", output: "Name: Kiran Reddy\nUsername: kiran.reddy\nInitials: KR\nReversed: yddeR nariK\nEmail domain: yahoo.co.in\nPasswords match: Yes\nPassword has name: Yes\nMasked: m*******9" },
        { input: "meena iyer\nab\nab\nm@x.org", output: "Name: Meena Iyer\nUsername: meena.iyer\nInitials: MI\nReversed: reyI aneeM\nEmail domain: x.org\nPasswords match: Yes\nPassword has name: No\nMasked: ab" },
        { input: "   aL b  \nAL!\nal!\nAL@Example.COM", output: "Name: Al B\nUsername: al.b\nInitials: AB\nReversed: B lA\nEmail domain: example.com\nPasswords match: No\nPassword has name: Yes\nMasked: A*!", hidden: true },
        { input: "priyanka chopra\nchopra_2024\nchopra_2024\npriyanka.c@outlook.com   ", output: "Name: Priyanka Chopra\nUsername: priyanka.chopra\nInitials: PC\nReversed: arpohC aknayirP\nEmail domain: outlook.com\nPasswords match: Yes\nPassword has name: No\nMasked: c*********4", hidden: true },
      ],
    },
  },

  // ───────────────────────────── DECISIONS ─────────────────────────────
  {
    code: 'DECISIONS',
    title: 'Decision Making: if-else & switch',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What is printed?\n```java\nint x = 15;\nif (x > 10)\n    System.out.println(\"Big\");\nelse\n    System.out.println(\"Small\");\n```",
          options: ["Small", "Big", "Big, then Small", "Nothing"],
          answer: 1,
          level: 'easy',
          why: "15 > 10 is true, so only the if branch runs. The else branch runs only when the condition is false.",
        },
        {
          q: "In a classic switch statement, which keyword stops the code from running on into the next case?",
          options: ["stop", "continue", "break", "exit"],
          answer: 2,
          level: 'easy',
          why: "break jumps out of the switch. Without it, execution falls through into the following case. continue is for loops, and stop and exit are not Java keywords.",
        },
        {
          q: "In a switch, which label runs when none of the case values match?",
          options: ["default", "else", "otherwise", "case _"],
          answer: 0,
          level: 'easy',
          why: "default is the switch's catch-all, like the final else of an if-else ladder. It is optional in a switch statement.",
        },
        {
          q: "Which of these types can NOT be used as the value of a switch?",
          options: ["int", "char", "String", "double"],
          answer: 3,
          level: 'easy',
          why: "switch works with int (and byte, short), char, String and enums, plus their wrappers. double, float, long and boolean are not allowed.",
        },
        {
          q: "What is printed?\n```java\nint marks = 75;\nif (marks >= 90) System.out.println(\"A\");\nelse if (marks >= 60) System.out.println(\"B\");\nelse System.out.println(\"C\");\n```",
          options: ["A", "C", "B, then C", "B"],
          answer: 3,
          level: 'easy',
          why: "The ladder checks from the top: 75 >= 90 is false, 75 >= 60 is true, so B is printed and the rest of the ladder is skipped.",
        },
        {
          q: "What is printed?\n```java\nint day = 2;\nswitch (day) {\n    case 1: System.out.print(\"Mon \");\n    case 2: System.out.print(\"Tue \");\n    case 3: System.out.print(\"Wed \");\n        break;\n    default: System.out.print(\"Other\");\n}\n```",
          options: ["Tue ", "Tue Wed ", "Tue Wed Other", "Mon Tue Wed "],
          answer: 1,
          level: 'medium',
          why: "The switch jumps to case 2 and prints Tue. There is no break after it, so it falls through into case 3 and prints Wed, then the break ends the switch.",
        },
        {
          q: "What happens when this is compiled?\n```java\nint x = 5;\nif (x = 5) {\n    System.out.println(\"Five\");\n}\n```",
          options: ["It prints Five", "It prints nothing", "Compile error: incompatible types: int cannot be converted to boolean", "It compiles, but throws an exception"],
          answer: 2,
          level: 'medium',
          why: "x = 5 is an assignment whose value is the int 5, and an if condition must be a boolean. Unlike C, Java refuses it at compile time. The comparison is x == 5.",
        },
        {
          q: "What is printed? (The indentation is misleading.)\n```java\nint a = 5, b = 20;\nif (a > 10)\n    if (b > 10)\n        System.out.println(\"X\");\nelse\n    System.out.println(\"Y\");\nSystem.out.println(\"Z\");\n```",
          options: ["Z", "Y, then Z", "X, then Z", "X, then Y, then Z"],
          answer: 0,
          level: 'medium',
          why: "An else always belongs to the nearest if without an else, which is the inner if (b > 10). The outer condition a > 10 is false, so neither X nor Y runs; only Z is printed. Use braces to avoid this trap.",
        },
        {
          q: "What is printed?\n```java\nString course = \"Java\";\nswitch (course) {\n    case \"java\": System.out.println(\"lower\"); break;\n    case \"JAVA\": System.out.println(\"upper\"); break;\n    default: System.out.println(\"no match\");\n}\n```",
          options: ["lower", "upper", "Compile error: switch cannot use a String", "no match"],
          answer: 3,
          level: 'medium',
          why: "A String switch compares with equals(), which is case-sensitive, so \"Java\" matches neither \"java\" nor \"JAVA\". Switch on course.toLowerCase() to ignore case.",
        },
        {
          q: "What is printed? (Java 14+ switch expression)\n```java\nint day = 6;\nString type = switch (day) {\n    case 1, 7 -> \"Weekend\";\n    case 2, 3, 4, 5, 6 -> \"Weekday\";\n    default -> \"Invalid\";\n};\nSystem.out.println(type);\n```",
          options: ["Weekend", "Weekday", "Invalid", "Weekday, then Invalid"],
          answer: 1,
          level: 'medium',
          why: "A case can list several values separated by commas; 6 matches the second case. Arrow cases never fall through, so only \"Weekday\" is chosen.",
        },
        {
          q: "What is printed?\n```java\nint x = 3;\nif (x > 5); {\n    System.out.println(\"Inside\");\n}\nSystem.out.println(\"Done\");\n```",
          options: ["Done", "Compile error: unexpected semicolon", "Inside, then Done", "Nothing"],
          answer: 2,
          level: 'medium',
          why: "The semicolon right after if (x > 5) is an empty statement that becomes the whole body of the if. The block in braces is then just a normal block that always runs, so both lines print.",
        },
        {
          q: "What is printed?\n```java\nchar grade = 'B';\nswitch (grade) {\n    case 'A':\n    case 'B':\n        System.out.println(\"Good\");\n        break;\n    case 'C':\n        System.out.println(\"Okay\");\n        break;\n    default:\n        System.out.println(\"Try again\");\n}\n```",
          options: ["Good", "Okay", "Good, then Okay", "Try again"],
          answer: 0,
          level: 'medium',
          why: "Stacking case 'A': and case 'B': with nothing between them lets both values share the same code. 'B' prints Good, and break stops before case 'C'.",
        },
        {
          q: "Does this compile?\n```java\nint code = 2;\nString msg = switch (code) {\n    case 1 -> \"One\";\n    case 2 -> \"Two\";\n};\nSystem.out.println(msg);\n```",
          options: ["Yes, it prints Two", "Yes, it prints Two and then null", "No: a switch expression on an int must cover every value, so it needs a default", "No: switch expressions cannot return a String"],
          answer: 2,
          level: 'hard',
          why: "A switch expression must always produce a value. For an int, only a default case can cover all the other possible values, so javac reports that the switch expression does not cover all possible input values.",
        },
        {
          q: "What happens when this runs?\n```java\nString city = null;\nswitch (city) {\n    case \"Pune\": System.out.println(\"Pune\"); break;\n    default: System.out.println(\"Other\");\n}\n```",
          options: ["It prints Other", "It prints nothing", "Compile error: city might be null", "It throws NullPointerException"],
          answer: 3,
          level: 'hard',
          why: "A String switch calls methods on the value to find the matching case, so a null value throws NullPointerException. default does not catch null (in Java 15).",
        },
        {
          q: "What is printed?\n```java\nint marks = 85;\nString g = switch (marks / 10) {\n    case 10, 9 -> \"A\";\n    case 8 -> {\n        String t = \"B\";\n        yield t + \"+\";\n    }\n    default -> \"C\";\n};\nSystem.out.println(g);\n```",
          options: ["B", "B+", "A", "Compile error: yield is not allowed here"],
          answer: 1,
          level: 'hard',
          why: "85 / 10 is 8 (integer division), so the case 8 block runs. Inside a block in a switch expression, yield gives the value of the case, here \"B\" + \"+\" = \"B+\".",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Shop Discount Calculator',
      difficulty: 'medium',
      points: 100,
      description: "A shop gives discounts based on the customer's membership and the bill amount, and charges a small fee for card payments. Use a switch for the membership, an if-else ladder for the amount and a switch (statement or expression) for the payment mode.\n\nInput (3 lines):\nLine 1: membership code, one letter: G (Gold), S (Silver) or R (Regular). Small letters are also allowed.\nLine 2: bill amount (a decimal number)\nLine 3: payment mode: UPI, CARD or CASH (any mix of small and capital letters)\n\nRules:\nMembership discount: Gold 15%, Silver 10%, Regular 5%.\nExtra discount by amount: 5000 or more gives 5% extra, 2000 or more (but below 5000) gives 2% extra, below 2000 gives nothing extra.\nDiscount percent = membership discount + extra discount.\nDiscount amount = amount x discount percent / 100. After discount = amount - discount amount.\nCard fee: 2% of the after-discount amount for CARD, 0 for UPI and CASH.\nPayable = after discount + card fee.\n\nOutput:\nIf the membership code is not G, S or R, print only: Invalid membership\nOtherwise, if the payment mode is not UPI, CARD or CASH, print only: Invalid payment mode\nOtherwise print exactly 5 lines (money with 2 decimal places):\nMembership: Gold / Silver / Regular\nDiscount: <discount percent>%\nDiscount amount: <discount amount>\nCard fee: <card fee>\nPayable: <payable>\n\nExample input:\ng\n6000\nCard\n\nExample output:\nMembership: Gold\nDiscount: 20%\nDiscount amount: 1200.00\nCard fee: 96.00\nPayable: 4896.00",
      hints: [
        "Turn the code into a capital letter first: Character.toUpperCase(codeText.charAt(0)), then switch on that char.",
        "Check the bigger amount first in the ladder: if (amount >= 5000) ... else if (amount >= 2000) ...",
        "Switch on mode.toUpperCase() so that upi, Upi and UPI all match the same case.",
      ],
      starter: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        char code = Character.toUpperCase(sc.nextLine().trim().charAt(0));
        double amount = Double.parseDouble(sc.nextLine().trim());
        String mode = sc.nextLine().trim().toUpperCase();

        // TODO: switch on code to get the membership name and discount (or print Invalid membership)
        // TODO: if-else ladder on amount for the extra discount
        // TODO: switch on mode for the card fee (or print Invalid payment mode)
        // TODO: print the 5 result lines
    }
}
`,
      solution: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        char code = Character.toUpperCase(sc.nextLine().trim().charAt(0));
        double amount = Double.parseDouble(sc.nextLine().trim());
        String mode = sc.nextLine().trim().toUpperCase();

        String membership;
        int discount;
        switch (code) {
            case 'G':
                membership = "Gold";
                discount = 15;
                break;
            case 'S':
                membership = "Silver";
                discount = 10;
                break;
            case 'R':
                membership = "Regular";
                discount = 5;
                break;
            default:
                System.out.println("Invalid membership");
                return;
        }

        if (amount >= 5000) {
            discount += 5;
        } else if (amount >= 2000) {
            discount += 2;
        }

        double feeRate = switch (mode) {
            case "CARD" -> 0.02;
            case "UPI", "CASH" -> 0.0;
            default -> -1;
        };
        if (feeRate < 0) {
            System.out.println("Invalid payment mode");
            return;
        }

        double discountAmount = amount * discount / 100.0;
        double afterDiscount = amount - discountAmount;
        double fee = afterDiscount * feeRate;
        double payable = afterDiscount + fee;

        System.out.println("Membership: " + membership);
        System.out.println("Discount: " + discount + "%");
        System.out.printf("Discount amount: %.2f%n", discountAmount);
        System.out.printf("Card fee: %.2f%n", fee);
        System.out.printf("Payable: %.2f%n", payable);
    }
}
`,
      tests: [
        { input: "g\n6000\nCard", output: "Membership: Gold\nDiscount: 20%\nDiscount amount: 1200.00\nCard fee: 96.00\nPayable: 4896.00" },
        { input: "S\n2500\nUPI", output: "Membership: Silver\nDiscount: 12%\nDiscount amount: 300.00\nCard fee: 0.00\nPayable: 2200.00" },
        { input: "R\n1999.99\ncash", output: "Membership: Regular\nDiscount: 5%\nDiscount amount: 100.00\nCard fee: 0.00\nPayable: 1899.99" },
        { input: "X\n3000\nUPI", output: "Invalid membership" },
        { input: "r\n5000\nCARD", output: "Membership: Regular\nDiscount: 10%\nDiscount amount: 500.00\nCard fee: 90.00\nPayable: 4590.00", hidden: true },
        { input: "G\n2000\nNetBanking", output: "Invalid payment mode", hidden: true },
      ],
    },
  },
];
