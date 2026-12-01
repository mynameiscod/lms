import { LibTopic } from '../types';

export const javascriptA: LibTopic[] = [
  // ───────────────────────────── INTRO ─────────────────────────────
  {
    code: 'INTRO',
    title: 'Introduction to JavaScript & the Console',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "What is ECMAScript?",
          options: ["A JavaScript library for building web pages", "The official standard (specification) that JavaScript follows", "A different programming language used only on servers", "The browser tool that shows console messages"],
          answer: 1,
          level: 'easy',
          why: "ECMAScript is the standard that defines how JavaScript must work; browsers and Node.js implement it. It is not a library or a separate language.",
        },
        {
          q: "Which statement prints a message to the console in JavaScript?",
          options: ["console.log(\"Hi\");", "print(\"Hi\");", "System.out.println(\"Hi\");", "echo(\"Hi\");"],
          answer: 0,
          level: 'easy',
          why: "console.log() writes to the console in both the browser and Node.js. System.out.println() is Java, and print/echo belong to other languages.",
        },
        {
          q: "How do you write a single-line comment in JavaScript?",
          options: ["# This is a comment", "<!-- This is a comment -->", "// This is a comment", "-- This is a comment"],
          answer: 2,
          level: 'easy',
          why: "Two slashes start a comment that runs to the end of the line. <!-- --> is an HTML comment and # is used in Python, not JavaScript.",
        },
        {
          q: "Which ECMAScript version, released in 2015, added let, const, arrow functions and classes?",
          options: ["ES3", "ES5", "ES2020", "ES6 (also called ES2015)"],
          answer: 3,
          level: 'easy',
          why: "ES6, officially named ES2015, was the big update that brought let, const, arrow functions and classes. ES5 (2009) had only var.",
        },
        {
          q: "Where can JavaScript code run?",
          options: ["Only inside a web browser", "In the browser, and also outside it using Node.js", "Only inside the Java Virtual Machine", "Only inside a database server"],
          answer: 1,
          level: 'easy',
          why: "Every browser has a JavaScript engine, and Node.js lets the same language run on servers and on your own computer. JavaScript does not run on the JVM; that is Java.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(\"Hello\", \"World\");\n```",
          options: ["Hello World", "HelloWorld", "Hello,World", "\"Hello\" \"World\""],
          answer: 0,
          level: 'medium',
          why: "When console.log gets several values, it prints them separated by a single space. It does not join them without a space and does not print the commas or quotes.",
        },
        {
          q: "What is printed?\n```javascript\n// console.log(\"A\");\nconsole.log(\"B\"); // console.log(\"C\");\n/* console.log(\"D\"); */\n```",
          options: ["A, B, C and D on separate lines", "B and C", "B only", "B and D"],
          answer: 2,
          level: 'medium',
          why: "Line 1 is fully commented out, everything after // on line 2 is a comment, and /* */ hides line 3. Only console.log(\"B\") actually runs.",
        },
        {
          q: "Which statement about Java and JavaScript is true?",
          options: ["JavaScript is a lighter version of Java", "JavaScript code must be compiled by javac before it runs", "Java and JavaScript are the same language with different file extensions", "They are different languages; the similar name was mainly a marketing choice"],
          answer: 3,
          level: 'medium',
          why: "Java and JavaScript have different designs, rules and uses. The name JavaScript was picked in 1995 to ride on Java's popularity; javac compiles only Java.",
        },
        {
          q: "What happens when this code runs?\n```javascript\nlet a = 5\nlet b = 10\nconsole.log(a + b)\n```",
          options: ["SyntaxError: missing semicolon", "15 is printed", "510 is printed", "undefined is printed"],
          answer: 1,
          level: 'medium',
          why: "JavaScript inserts semicolons automatically at the end of these lines (Automatic Semicolon Insertion), so the code runs and prints 15. Writing semicolons yourself is still good practice.",
        },
        {
          q: "Which statement best describes how JavaScript runs in a browser?",
          options: ["A JavaScript engine inside the browser (like V8 in Chrome) reads and runs the code directly", "The browser sends the code to a server, which runs it and returns the result", "The code must first be converted to a .class file", "JavaScript runs only after the page is closed"],
          answer: 0,
          level: 'medium',
          why: "Each browser has a built-in engine (V8 in Chrome, SpiderMonkey in Firefox) that runs JavaScript on your own machine. There is no .class file; that is Java bytecode.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(\"Sum:\", 2 + 3);\n```",
          options: ["Sum: 2 + 3", "Sum:23", "Sum: 5", "Sum:5"],
          answer: 2,
          level: 'medium',
          why: "2 + 3 is worked out first and gives 5, then console.log prints both values with a space between them: Sum: 5. The expression is not printed as text.",
        },
        {
          q: "Which line has the bug?\n```javascript\nconsole.log(\"Start\");   // line 1\nConsole.log(\"Middle\");  // line 2\nconsole.log(\"End\");     // line 3\n```",
          options: ["Line 1", "Line 2", "Line 3", "No line; JavaScript ignores capital letters"],
          answer: 1,
          level: 'medium',
          why: "JavaScript is case-sensitive, so Console is not the same as console. Line 2 throws a ReferenceError (Console is not defined) and line 3 never runs.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(\"A\");\n/* console.log(\"B\");\n// console.log(\"C\"); */\nconsole.log(\"D\");\n```",
          options: ["A, C and D", "A only", "A then a SyntaxError", "A and D"],
          answer: 3,
          level: 'hard',
          why: "A block comment runs from /* to the first */, and anything inside it, including the //, is ignored. So only A and D are printed.",
        },
        {
          q: "What happens when this code runs?\n```javascript\nlet x = 1\nlet y = x\n(2 + 3)\nconsole.log(y)\n```",
          options: ["1 is printed", "5 is printed", "TypeError: x is not a function", "SyntaxError: missing semicolon"],
          answer: 2,
          level: 'hard',
          why: "No semicolon is inserted before a line that starts with (, so JavaScript reads let y = x(2 + 3) and tries to call x as a function. This is why semicolons are safer to write yourself.",
        },
        {
          q: "In the browser console you type console.log(\"Hi\") and press Enter. You see Hi and then undefined. Why does undefined appear?",
          options: ["console.log prints Hi but returns nothing (undefined), and the console also shows that return value", "The browser could not find the variable Hi", "The semicolon is missing, so the statement failed", "console.log always prints undefined after every second message"],
          answer: 0,
          level: 'hard',
          why: "The console shows the result of whatever you type. console.log prints its message but its own return value is undefined, so the console displays that too. It is not an error.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'javascript',
      title: 'Print a Student ID Card',
      difficulty: 'beginner',
      points: 100,
      description: "CodeBegun prints a simple ID card for every new student in the console. Write a program that reads a student's details and prints the card exactly as shown.\n\nInput (each line is read with prompt()):\nLine 1: the student's name\nLine 2: the student's city\nLine 3: the course name\n\nOutput: print these 6 lines exactly:\n==============================\nName: <name>\nCity: <city>\nCourse: <course>\n==============================\nWelcome to CodeBegun, <name>!\n\nThe border line is exactly 30 = signs.\n\nExample\nInput:\nRavi\nHyderabad\nJava Full Stack\n\nOutput:\n==============================\nName: Ravi\nCity: Hyderabad\nCourse: Java Full Stack\n==============================\nWelcome to CodeBegun, Ravi!",
      starter: `// Each prompt() returns the next line of input as a string
let name = prompt();
let city = prompt();
let course = prompt();

// TODO: print the ID card using console.log (one console.log per line)
`,
      solution: `let name = prompt();
let city = prompt();
let course = prompt();

console.log("==============================");
console.log("Name: " + name);
console.log("City: " + city);
console.log("Course: " + course);
console.log("==============================");
console.log("Welcome to CodeBegun, " + name + "!");
`,
      tests: [
        { input: "Ravi\nHyderabad\nJava Full Stack", output: "==============================\nName: Ravi\nCity: Hyderabad\nCourse: Java Full Stack\n==============================\nWelcome to CodeBegun, Ravi!" },
        { input: "Priya\nVijayawada\nPython Full Stack", output: "==============================\nName: Priya\nCity: Vijayawada\nCourse: Python Full Stack\n==============================\nWelcome to CodeBegun, Priya!" },
        { input: "Sai Kiran\nWarangal\nData Analytics", output: "==============================\nName: Sai Kiran\nCity: Warangal\nCourse: Data Analytics\n==============================\nWelcome to CodeBegun, Sai Kiran!" },
        { input: "Anu\nGuntur\nJava", output: "==============================\nName: Anu\nCity: Guntur\nCourse: Java\n==============================\nWelcome to CodeBegun, Anu!" },
        { input: "Mohammed Irfan\nBengaluru\nMERN Stack", output: "==============================\nName: Mohammed Irfan\nCity: Bengaluru\nCourse: MERN Stack\n==============================\nWelcome to CodeBegun, Mohammed Irfan!", hidden: true },
        { input: "K\nPune\nQA Testing", output: "==============================\nName: K\nCity: Pune\nCourse: QA Testing\n==============================\nWelcome to CodeBegun, K!", hidden: true },
      ],
      hints: [
        "Use one console.log() for each output line.",
        "Join text and a variable with +, for example \"Name: \" + name.",
        "Do not forget the ! at the end of the welcome line.",
      ],
    },
  },

  // ───────────────────────────── VARIABLES ─────────────────────────────
  {
    code: 'VARIABLES',
    title: 'Variables & Data Types',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "Which keyword declares a variable that cannot be reassigned later?",
          options: ["let", "var", "const", "static"],
          answer: 2,
          level: 'easy',
          why: "A const variable must get a value when declared and cannot be reassigned. let and var both allow reassignment; static is not used to declare variables.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(typeof \"hello\");\n```",
          options: ["text", "string", "char", "word"],
          answer: 1,
          level: 'easy',
          why: "typeof returns a lowercase string naming the type, and text values are of type \"string\". JavaScript has no separate char type for single letters.",
        },
        {
          q: "Which of these is a valid variable name in JavaScript?",
          options: ["2ndPlace", "my-name", "let", "$total"],
          answer: 3,
          level: 'easy',
          why: "Names may start with a letter, _ or $, so $total is valid. A name cannot start with a digit, cannot contain a hyphen, and cannot be a reserved word like let.",
        },
        {
          q: "What is printed?\n```javascript\nlet score;\nconsole.log(score);\n```",
          options: ["undefined", "null", "0", "ReferenceError"],
          answer: 0,
          level: 'easy',
          why: "A variable that is declared but not given a value holds undefined. null is only there if you assign it yourself, and there is no error because score was declared.",
        },
        {
          q: "Which of these is NOT a primitive data type in JavaScript?",
          options: ["number", "symbol", "array", "undefined"],
          answer: 2,
          level: 'easy',
          why: "The primitives are number, string, boolean, undefined, null, bigint and symbol. Arrays are objects, not primitives (typeof [] gives \"object\").",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(typeof null);\n```",
          options: ["object", "null", "undefined", "number"],
          answer: 0,
          level: 'medium',
          why: "typeof null returns \"object\". This is a well-known old bug in JavaScript that was never fixed; null is still a primitive value.",
        },
        {
          q: "What happens when this code runs?\n```javascript\nconst pi = 3.14;\npi = 3.14159;\nconsole.log(pi);\n```",
          options: ["3.14159 is printed", "3.14 is printed", "undefined is printed", "TypeError: Assignment to constant variable."],
          answer: 3,
          level: 'medium',
          why: "A const cannot be reassigned, so line 2 throws a TypeError and console.log never runs. JavaScript does not silently keep the old value.",
        },
        {
          q: "What is printed?\n```javascript\nlet count = 5;\ncount = count + 2;\ncount = \"seven\";\nconsole.log(typeof count);\n```",
          options: ["number", "string", "TypeError", "undefined"],
          answer: 1,
          level: 'medium',
          why: "JavaScript is dynamically typed: a let variable can hold a value of any type at any time. Its last value is \"seven\", so typeof gives \"string\".",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(typeof 10n);\n```",
          options: ["number", "long", "bigint", "integer"],
          answer: 2,
          level: 'medium',
          why: "The n at the end makes 10n a BigInt, a primitive for very large whole numbers, and typeof gives \"bigint\". JavaScript has no long or integer type.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(city);\nvar city = \"Chennai\";\n```",
          options: ["Chennai", "undefined", "ReferenceError", "null"],
          answer: 1,
          level: 'medium',
          why: "var declarations are hoisted to the top and start as undefined, so the log runs before the value is assigned. With let instead of var, it would throw a ReferenceError.",
        },
        {
          q: "Which line has the bug?\n```javascript\nlet total = 100;    // line 1\nlet total = 200;    // line 2\nconsole.log(total); // line 3\n```",
          options: ["Line 1", "Line 3", "No bug; it prints 200", "Line 2: total cannot be declared again with let in the same scope"],
          answer: 3,
          level: 'medium',
          why: "let does not allow the same name to be declared twice in the same scope, so line 2 is a SyntaxError. To change the value, write total = 200; without let.",
        },
        {
          q: "What is printed?\n```javascript\nconst marks = { maths: 80 };\nmarks.maths = 95;\nconsole.log(marks.maths);\n```",
          options: ["95", "80", "TypeError: Assignment to constant variable.", "undefined"],
          answer: 0,
          level: 'medium',
          why: "const stops the variable from pointing to a different object, but the object's contents can still change. Changing marks.maths is allowed, so 95 is printed.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(typeof typeof 42);\n```",
          options: ["number", "string", "typeof", "undefined"],
          answer: 1,
          level: 'hard',
          why: "typeof 42 gives the string \"number\", and typeof of any string is \"string\". The inner typeof runs first.",
        },
        {
          q: "What is printed?\n```javascript\nlet a;\nlet b = null;\nconsole.log(a == b, a === b);\n```",
          options: ["true true", "false false", "true false", "false true"],
          answer: 2,
          level: 'hard',
          why: "a is undefined and b is null. Loose equality (==) treats null and undefined as equal, but strict equality (===) also checks the type, and they are different types.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(9007199254740992 + 1);\n```",
          options: ["9007199254740992", "9007199254740993", "Infinity", "An error: number too large"],
          answer: 0,
          level: 'hard',
          why: "Normal numbers are exact only up to Number.MAX_SAFE_INTEGER (9007199254740991). Beyond that, the result is rounded, so adding 1 gives the same number back. This is why bigint exists.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'javascript',
      title: 'Stationery Shop Bill',
      difficulty: 'beginner',
      points: 100,
      description: "A small stationery shop near the college wants a quick bill printer. Every order has a delivery charge of Rs. 20. Store the delivery charge in a const and the other values in let or const variables.\n\nInput (each line is read with prompt()):\nLine 1: item name\nLine 2: price of one item in whole rupees\nLine 3: quantity (a whole number, may be 0)\n\nOutput: print these 6 lines:\nItem: <item>\nPrice: <price>\nQuantity: <quantity>\nTotal: <price x quantity>\nDelivery: 20\nGrand Total: <total + 20>\n\nRemember that prompt() gives you a string, so turn price and quantity into numbers with Number() before adding.\n\nExample\nInput:\nNotebook\n45\n3\n\nOutput:\nItem: Notebook\nPrice: 45\nQuantity: 3\nTotal: 135\nDelivery: 20\nGrand Total: 155",
      starter: `const item = prompt();
const price = Number(prompt());
const quantity = Number(prompt());
const DELIVERY = 20;

// TODO: work out the total and the grand total, then print the 6 lines
`,
      solution: `const item = prompt();
const price = Number(prompt());
const quantity = Number(prompt());
const DELIVERY = 20;

const total = price * quantity;
const grandTotal = total + DELIVERY;

console.log("Item: " + item);
console.log("Price: " + price);
console.log("Quantity: " + quantity);
console.log("Total: " + total);
console.log("Delivery: " + DELIVERY);
console.log("Grand Total: " + grandTotal);
`,
      tests: [
        { input: "Notebook\n45\n3", output: "Item: Notebook\nPrice: 45\nQuantity: 3\nTotal: 135\nDelivery: 20\nGrand Total: 155" },
        { input: "Gel Pen\n10\n12", output: "Item: Gel Pen\nPrice: 10\nQuantity: 12\nTotal: 120\nDelivery: 20\nGrand Total: 140" },
        { input: "Scientific Calculator\n850\n1", output: "Item: Scientific Calculator\nPrice: 850\nQuantity: 1\nTotal: 850\nDelivery: 20\nGrand Total: 870" },
        { input: "Eraser\n5\n7", output: "Item: Eraser\nPrice: 5\nQuantity: 7\nTotal: 35\nDelivery: 20\nGrand Total: 55" },
        { input: "Drawing Sheet\n15\n0", output: "Item: Drawing Sheet\nPrice: 15\nQuantity: 0\nTotal: 0\nDelivery: 20\nGrand Total: 20", hidden: true },
        { input: "Record Book\n120\n25", output: "Item: Record Book\nPrice: 120\nQuantity: 25\nTotal: 3000\nDelivery: 20\nGrand Total: 3020", hidden: true },
      ],
      hints: [
        "total = price * quantity, and grand total = total + DELIVERY.",
        "If the Grand Total looks like 13520, you added a string: make sure the values went through Number().",
        "Build each line with + between the label and the value.",
      ],
    },
  },

  // ───────────────────────────── TYPE CONVERSION ─────────────────────────────
  {
    code: 'TYPE_CONVERSION',
    title: 'Type Conversion',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "What is printed?\n```javascript\nconsole.log(\"5\" + 2);\n```",
          options: ["7", "52", "NaN", "TypeError"],
          answer: 1,
          level: 'easy',
          why: "When one side of + is a string, + joins text, so 2 becomes \"2\" and the result is \"52\". It does not add them as numbers.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(\"5\" - 2);\n```",
          options: ["52", "NaN", "3", "-3"],
          answer: 2,
          level: 'easy',
          why: "The - operator only works with numbers, so \"5\" is converted to 5 and the result is 3. Only + joins strings.",
        },
        {
          q: "Which expression converts the string \"42\" into the number 42?",
          options: ["Number(\"42\")", "String(\"42\")", "Boolean(\"42\")", "\"42\".length"],
          answer: 0,
          level: 'easy',
          why: "Number() converts a value to a number explicitly. String() keeps it a string, Boolean() gives true, and .length gives 2 (the number of characters).",
        },
        {
          q: "Which of these values is falsy?",
          options: ["\"0\"", "\"false\"", "\" \"", "0"],
          answer: 3,
          level: 'easy',
          why: "The number 0 is falsy. Any non-empty string is truthy, even \"0\", \"false\" and a string with just a space.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(Number(\"abc\"));\n```",
          options: ["0", "NaN", "undefined", "abc"],
          answer: 1,
          level: 'easy',
          why: "\"abc\" is not a valid number, so Number() returns NaN (Not a Number). It does not return 0 or throw an error.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(parseInt(\"42px\"), Number(\"42px\"));\n```",
          options: ["42 42", "NaN NaN", "42 NaN", "NaN 42"],
          answer: 2,
          level: 'medium',
          why: "parseInt reads digits from the start and stops at the first non-digit, giving 42. Number() needs the whole string to be a valid number, so it gives NaN.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(parseInt(\"3.99\"));\n```",
          options: ["3", "4", "3.99", "NaN"],
          answer: 0,
          level: 'medium',
          why: "parseInt reads only the whole-number part and stops at the dot; it does not round, so the result is 3. Use parseFloat to keep 3.99.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(Boolean(\"false\"));\n```",
          options: ["false", "true", "NaN", "undefined"],
          answer: 1,
          level: 'medium',
          why: "\"false\" is a non-empty string, and every non-empty string is truthy, so Boolean gives true. Only the empty string \"\" is falsy.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(typeof NaN);\n```",
          options: ["NaN", "undefined", "object", "number"],
          answer: 3,
          level: 'medium',
          why: "NaN is a special value of the number type, so typeof gives \"number\", even though its name means Not a Number.",
        },
        {
          q: "Which of these gives NaN?",
          options: ["Number(\"\")", "Number(null)", "Number(undefined)", "Number(false)"],
          answer: 2,
          level: 'medium',
          why: "Number(undefined) is NaN. The empty string, null and false all convert to 0, which surprises many beginners.",
        },
        {
          q: "The variable x holds NaN. Which expression correctly checks for it?",
          options: ["x === NaN", "x == NaN", "typeof x === \"NaN\"", "Number.isNaN(x)"],
          answer: 3,
          level: 'medium',
          why: "NaN is not equal to anything, not even itself, so x === NaN is always false. Number.isNaN(x) is the correct test; typeof x gives \"number\".",
        },
        {
          q: "The user types 20. What is printed?\n```javascript\nlet age = prompt(\"Enter your age\");\nlet next = age + 1;\nconsole.log(next);\n```",
          options: ["21", "201", "NaN", "TypeError"],
          answer: 1,
          level: 'medium',
          why: "prompt() always returns a string, so \"20\" + 1 joins text and gives \"201\". Convert first: Number(age) + 1 gives 21.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(1 + 2 + \"3\" + 4 + 5);\n```",
          options: ["15", "12345", "3345", "339"],
          answer: 2,
          level: 'hard',
          why: "+ works left to right: 1 + 2 is 3, then 3 + \"3\" is \"33\", and after that everything is joined as text: \"334\", then \"3345\".",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(\"10\" * \"2\" + \"5\");\n```",
          options: ["205", "25", "1025", "NaN"],
          answer: 0,
          level: 'hard',
          why: "* runs first and converts both strings to numbers: 10 * 2 = 20. Then 20 + \"5\" joins text and gives \"205\".",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(true + true + \"1\");\n```",
          options: ["3", "truetrue1", "NaN", "21"],
          answer: 3,
          level: 'hard',
          why: "With numbers, true becomes 1, so true + true is 2. Then 2 + \"1\" joins text and gives \"21\".",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'javascript',
      title: 'Temperature Converter',
      difficulty: 'beginner',
      points: 100,
      description: "A weather app shows every temperature in three scales. Write a program that reads a temperature in Celsius and prints it in Celsius, Fahrenheit and Kelvin.\n\nFormulas:\nFahrenheit = Celsius x 9 / 5 + 32\nKelvin = Celsius + 273.15\n\nInput (read with prompt()):\nLine 1: temperature in Celsius (can be negative or have a decimal part)\n\nOutput: print these 3 lines:\nCelsius: <celsius as a number>\nFahrenheit: <fahrenheit with exactly 2 decimal places>\nKelvin: <kelvin with exactly 2 decimal places>\n\nUse toFixed(2) to print 2 decimal places.\n\nExample\nInput:\n37\n\nOutput:\nCelsius: 37\nFahrenheit: 98.60\nKelvin: 310.15",
      starter: `// prompt() gives a STRING, for example "37"
const input = prompt();

// TODO: convert input to a number, work out fahrenheit and kelvin,
// then print the 3 lines (use toFixed(2) for the last two)
`,
      solution: `const input = prompt();
const celsius = Number(input);

const fahrenheit = celsius * 9 / 5 + 32;
const kelvin = celsius + 273.15;

console.log("Celsius: " + celsius);
console.log("Fahrenheit: " + fahrenheit.toFixed(2));
console.log("Kelvin: " + kelvin.toFixed(2));
`,
      tests: [
        { input: "37", output: "Celsius: 37\nFahrenheit: 98.60\nKelvin: 310.15" },
        { input: "100", output: "Celsius: 100\nFahrenheit: 212.00\nKelvin: 373.15" },
        { input: "25", output: "Celsius: 25\nFahrenheit: 77.00\nKelvin: 298.15" },
        { input: "36.5", output: "Celsius: 36.5\nFahrenheit: 97.70\nKelvin: 309.65" },
        { input: "0", output: "Celsius: 0\nFahrenheit: 32.00\nKelvin: 273.15", hidden: true },
        { input: "-40", output: "Celsius: -40\nFahrenheit: -40.00\nKelvin: 233.15", hidden: true },
      ],
      hints: [
        "Use Number(input) once and store the result in a variable.",
        "If Kelvin prints like 37273.15, you added 273.15 to the string, not to the number.",
        "value.toFixed(2) returns the number as text with exactly 2 decimals.",
      ],
    },
  },

  // ───────────────────────────── OPERATORS ─────────────────────────────
  {
    code: 'OPERATORS',
    title: 'Operators, Expressions & BODMAS',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "What is printed?\n```javascript\nconsole.log(17 % 5);\n```",
          options: ["3", "2", "3.4", "12"],
          answer: 1,
          level: 'easy',
          why: "% gives the remainder of a division. 17 divided by 5 is 3 with remainder 2, so the answer is 2; 3 is the quotient, not the remainder.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(2 ** 3);\n```",
          options: ["6", "9", "8", "5"],
          answer: 2,
          level: 'easy',
          why: "** is the power (exponent) operator: 2 ** 3 is 2 x 2 x 2 = 8. It is not 2 x 3 = 6.",
        },
        {
          q: "What is the value of x after this code?\n```javascript\nlet x = 10;\nx += 5;\n```",
          options: ["15", "5", "105", "10"],
          answer: 0,
          level: 'easy',
          why: "x += 5 is short for x = x + 5, so x becomes 15. Since x is a number, nothing is joined as text.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(10 / 4);\n```",
          options: ["2", "3", "2 remainder 2", "2.5"],
          answer: 3,
          level: 'easy',
          why: "JavaScript has a single number type, so / always gives the exact decimal result: 2.5. Unlike Java, it does not cut off the decimal part for whole numbers.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(2 + 3 * 4);\n```",
          options: ["20", "14", "24", "9"],
          answer: 1,
          level: 'easy',
          why: "Multiplication happens before addition (BODMAS), so 3 * 4 = 12 and then 2 + 12 = 14. Going left to right would give 20.",
        },
        {
          q: "What is printed?\n```javascript\nlet a = 5;\nlet b = a++;\nconsole.log(a, b);\n```",
          options: ["6 6", "5 5", "6 5", "5 6"],
          answer: 2,
          level: 'medium',
          why: "Postfix a++ gives the old value (5) to b first and then increases a to 6. So a is 6 and b is 5.",
        },
        {
          q: "What is printed?\n```javascript\nlet a = 5;\nlet b = ++a;\nconsole.log(a, b);\n```",
          options: ["6 6", "6 5", "5 6", "5 5"],
          answer: 0,
          level: 'medium',
          why: "Prefix ++a increases a to 6 first and then gives the new value to b. Both are 6.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(20 - 4 * 2 + 6 / 3);\n```",
          options: ["10", "14", "12", "34"],
          answer: 1,
          level: 'medium',
          why: "* and / go first: 4 * 2 = 8 and 6 / 3 = 2. Then left to right: 20 - 8 + 2 = 14.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(-7 % 3);\n```",
          options: ["2", "1", "-2", "-1"],
          answer: 3,
          level: 'medium',
          why: "In JavaScript the remainder takes the sign of the left number: 7 % 3 is 1, so -7 % 3 is -1. It is not 2, which is what the maths 'mod' would give.",
        },
        {
          q: "What is the value of x after this code?\n```javascript\nlet x = 10;\nx *= 2 + 3;\n```",
          options: ["50", "23", "25", "60"],
          answer: 0,
          level: 'medium',
          why: "The whole right side is worked out first, so it means x = x * (2 + 3) = 10 * 5 = 50. It is not (x * 2) + 3 = 23.",
        },
        {
          q: "What is the value of n after this code?\n```javascript\nlet n = 7;\nn %= 4;\nn **= 2;\n```",
          options: ["9", "6", "1", "49"],
          answer: 0,
          level: 'medium',
          why: "n %= 4 makes n = 7 % 4 = 3, then n **= 2 makes n = 3 ** 2 = 9. 49 would be 7 squared without the first step.",
        },
        {
          q: "This code should print the average of three marks, but the result is too big. Which line fixes it?\n```javascript\nlet m1 = 60, m2 = 70, m3 = 80;\nlet avg = m1 + m2 + m3 / 3;\nconsole.log(avg);\n```",
          options: ["let avg = m1 + m2 + (m3 / 3);", "let avg = m1 + m2 + m3 // 3;", "let avg = (m1 + m2 + m3) / 3;", "let avg = m1 + m2 + m3 % 3;"],
          answer: 2,
          level: 'medium',
          why: "Division happens before addition, so only m3 was divided by 3. Brackets make the sum happen first: (60 + 70 + 80) / 3 = 70. In JavaScript, // starts a comment, not division.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(2 ** 3 ** 2);\n```",
          options: ["64", "512", "36", "SyntaxError"],
          answer: 1,
          level: 'hard',
          why: "** is worked out from right to left, so it means 2 ** (3 ** 2) = 2 ** 9 = 512. Going left to right would give 8 ** 2 = 64.",
        },
        {
          q: "What is printed?\n```javascript\nlet i = 3;\nlet r = i++ + ++i;\nconsole.log(r, i);\n```",
          options: ["7 5", "6 5", "8 4", "8 5"],
          answer: 3,
          level: 'hard',
          why: "i++ gives 3 and makes i 4. Then ++i makes i 5 and gives 5. So r = 3 + 5 = 8 and i ends as 5.",
        },
        {
          q: "What is the value of x after this code?\n```javascript\nlet x = 5;\nx += x++ * 2;\n```",
          options: ["17", "16", "15", "11"],
          answer: 2,
          level: 'hard',
          why: "x += ... means x = x + (...), and the left x is read first as 5. x++ gives 5 (x briefly becomes 6), so 5 * 2 = 10 and x is set to 5 + 10 = 15, overwriting the 6.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'javascript',
      title: 'Video Duration Converter',
      difficulty: 'easy',
      points: 100,
      description: "The LMS stores the length of every recorded class in seconds, but students want to see it in hours, minutes and seconds. Write a program that converts a number of seconds.\n\nInput (read with prompt()):\nLine 1: total seconds (a whole number, 0 or more)\n\nOutput: print these 4 lines:\nHours: <full hours>\nMinutes: <minutes left after the hours, 0 to 59>\nSeconds: <seconds left after the minutes, 0 to 59>\nTotal minutes: <total seconds divided by 60, whole number only>\n\nUse Math.floor() to drop the decimal part of a division, and % to get what is left over.\n\nExample\nInput:\n3725\n\nOutput:\nHours: 1\nMinutes: 2\nSeconds: 5\nTotal minutes: 62\n\n(3725 seconds = 1 hour (3600) + 2 minutes (120) + 5 seconds.)",
      starter: `const totalSeconds = Number(prompt());

// TODO: use Math.floor() and % to work out hours, minutes, seconds
// and total minutes, then print the 4 lines
`,
      solution: `const totalSeconds = Number(prompt());

const hours = Math.floor(totalSeconds / 3600);
const minutes = Math.floor((totalSeconds % 3600) / 60);
const seconds = totalSeconds % 60;
const totalMinutes = Math.floor(totalSeconds / 60);

console.log("Hours: " + hours);
console.log("Minutes: " + minutes);
console.log("Seconds: " + seconds);
console.log("Total minutes: " + totalMinutes);
`,
      tests: [
        { input: "3725", output: "Hours: 1\nMinutes: 2\nSeconds: 5\nTotal minutes: 62" },
        { input: "5400", output: "Hours: 1\nMinutes: 30\nSeconds: 0\nTotal minutes: 90" },
        { input: "59", output: "Hours: 0\nMinutes: 0\nSeconds: 59\nTotal minutes: 0" },
        { input: "10861", output: "Hours: 3\nMinutes: 1\nSeconds: 1\nTotal minutes: 181" },
        { input: "0", output: "Hours: 0\nMinutes: 0\nSeconds: 0\nTotal minutes: 0", hidden: true },
        { input: "86399", output: "Hours: 23\nMinutes: 59\nSeconds: 59\nTotal minutes: 1439", hidden: true },
      ],
      hints: [
        "One hour is 3600 seconds and one minute is 60 seconds.",
        "totalSeconds % 3600 gives the seconds left after taking out the full hours; divide that by 60 for minutes.",
        "Wrap divisions in Math.floor() so 3725 / 3600 gives 1, not 1.03.",
      ],
    },
  },

  // ───────────────────────────── CONDITIONALS ─────────────────────────────
  {
    code: 'CONDITIONALS',
    title: 'Conditions: Relational, Logical, if, switch & Ternary',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "What is printed?\n```javascript\nconsole.log(5 === \"5\");\n```",
          options: ["true", "false", "TypeError", "undefined"],
          answer: 1,
          level: 'easy',
          why: "=== checks the value and the type. 5 is a number and \"5\" is a string, so the result is false.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(5 == \"5\");\n```",
          options: ["false", "undefined", "true", "NaN"],
          answer: 2,
          level: 'easy',
          why: "== converts the types before comparing, so \"5\" becomes 5 and the values match. This hidden conversion is why === is preferred.",
        },
        {
          q: "Which operator is the logical NOT in JavaScript?",
          options: ["!", "~", "!=", "not"],
          answer: 0,
          level: 'easy',
          why: "! turns true into false and false into true. != means 'not equal to', and not is not a JavaScript operator.",
        },
        {
          q: "What is printed?\n```javascript\nlet age = 20;\nlet msg = age >= 18 ? \"Adult\" : \"Minor\";\nconsole.log(msg);\n```",
          options: ["Minor", "true", "age", "Adult"],
          answer: 3,
          level: 'easy',
          why: "The ternary condition ? valueIfTrue : valueIfFalse picks the first value when the condition is true. 20 >= 18 is true, so msg is \"Adult\".",
        },
        {
          q: "Which keyword stops a switch from running into the next case?",
          options: ["break", "stop", "exit", "end"],
          answer: 0,
          level: 'easy',
          why: "break leaves the switch. Without it, execution falls through into the following case. stop, exit and end are not JavaScript keywords.",
        },
        {
          q: "What is printed?\n```javascript\nlet marks = 85;\nif (marks >= 35) {\n  console.log(\"Pass\");\n} else if (marks >= 75) {\n  console.log(\"Distinction\");\n} else {\n  console.log(\"Fail\");\n}\n```",
          options: ["Distinction", "Pass", "Pass and Distinction", "Fail"],
          answer: 1,
          level: 'medium',
          why: "Conditions are checked from top to bottom and only the first true block runs. 85 >= 35 is true, so Pass is printed and the rest is skipped. The bigger check should come first.",
        },
        {
          q: "What is printed?\n```javascript\nlet day = 2;\nswitch (day) {\n  case 1: console.log(\"Mon\");\n  case 2: console.log(\"Tue\");\n  case 3: console.log(\"Wed\"); break;\n  default: console.log(\"Other\");\n}\n```",
          options: ["Tue", "Tue, Wed and Other", "Tue and Wed (on separate lines)", "Mon, Tue and Wed"],
          answer: 2,
          level: 'medium',
          why: "The switch jumps to case 2 and prints Tue. With no break there, it falls through to case 3, prints Wed and then stops at the break, so Other is not printed.",
        },
        {
          q: "What is printed?\n```javascript\nlet name = \"\" || \"Guest\";\nconsole.log(name);\n```",
          options: ["An empty line", "Guest", "true", "false"],
          answer: 1,
          level: 'medium',
          why: "|| returns the first truthy value. The empty string is falsy, so it moves on and returns \"Guest\". It returns the value itself, not true or false.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(0 && \"Hello\");\n```",
          options: ["Hello", "false", "0", "true"],
          answer: 2,
          level: 'medium',
          why: "&& stops at the first falsy value and returns it. 0 is falsy, so it returns 0 without looking at \"Hello\" (short-circuit).",
        },
        {
          q: "Which line has the bug?\n```javascript\nlet marks = 40;              // line 1\nif (marks = 100) {           // line 2\n  console.log(\"Full marks\"); // line 3\n}\n```",
          options: ["Line 1", "Line 3", "No bug; nothing is printed because 40 is not 100", "Line 2: = assigns 100 instead of comparing, so the condition is truthy and it always prints"],
          answer: 3,
          level: 'medium',
          why: "A single = is assignment. marks = 100 sets marks to 100 and the expression's value 100 is truthy, so Full marks is printed. It should be marks === 100.",
        },
        {
          q: "What is printed?\n```javascript\nlet choice = \"1\";\nswitch (choice) {\n  case 1: console.log(\"One\"); break;\n  default: console.log(\"Unknown\");\n}\n```",
          options: ["One", "Unknown", "One and Unknown", "Nothing is printed"],
          answer: 1,
          level: 'medium',
          why: "switch compares with strict equality (===). The string \"1\" is not equal to the number 1, so the default case runs.",
        },
        {
          q: "What is printed?\n```javascript\nlet n = 0;\nconsole.log(n > 0 ? \"Positive\" : n < 0 ? \"Negative\" : \"Zero\");\n```",
          options: ["Positive", "Negative", "Zero", "SyntaxError"],
          answer: 2,
          level: 'medium',
          why: "n > 0 is false, so the second ternary is checked. n < 0 is also false, so the final value \"Zero\" is chosen. Nested ternaries are valid syntax.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(null == undefined, null === undefined, NaN == NaN);\n```",
          options: ["true false false", "true true false", "false false false", "true false true"],
          answer: 0,
          level: 'hard',
          why: "== treats null and undefined as equal, but === sees two different types. NaN is never equal to anything, not even itself, so NaN == NaN is false.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(\"10\" > \"9\", 10 > \"9\");\n```",
          options: ["true true", "true false", "false false", "false true"],
          answer: 3,
          level: 'hard',
          why: "Two strings are compared character by character, and \"1\" comes before \"9\", so \"10\" > \"9\" is false. When one side is a number, \"9\" is converted to 9 and 10 > 9 is true.",
        },
        {
          q: "What is printed?\n```javascript\nlet x = 5;\nlet y = x > 10 && ++x;\nlet z = x > 1 || ++x;\nconsole.log(x, y, z);\n```",
          options: ["5 false true", "7 false true", "6 6 true", "5 false 6"],
          answer: 0,
          level: 'hard',
          why: "x > 10 is false, so && stops and ++x never runs: y is false. x > 1 is true, so || stops and that ++x never runs either: z is true. x stays 5.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'javascript',
      title: 'Electricity Bill Calculator',
      difficulty: 'medium',
      points: 100,
      description: "The state electricity board charges homes by slabs. Write a program that reads the units used in a month and prints the bill.\n\nSlab rates:\nFirst 100 units (1 to 100): Rs. 3 per unit\nNext 100 units (101 to 200): Rs. 5 per unit\nEvery unit above 200: Rs. 8 per unit\nA fixed charge of Rs. 50 is added to every bill.\n\nInput (read with prompt()):\nLine 1: units used (a whole number)\n\nOutput:\nIf the units are negative, print only one line: Invalid units\n\nOtherwise print these 5 lines:\nUnits: <units>\nEnergy charge: <slab charge>\nFixed charge: 50\nTotal bill: <energy charge + 50>\nStatus: <High usage if units are more than 200, otherwise Normal usage>\n\nExample\nInput:\n250\n\nOutput:\nUnits: 250\nEnergy charge: 1200\nFixed charge: 50\nTotal bill: 1250\nStatus: High usage\n\n(100 x 3 = 300, 100 x 5 = 500, 50 x 8 = 400, so the energy charge is 1200.)",
      starter: `const units = Number(prompt());
const FIXED = 50;

// TODO: if units are negative, print "Invalid units".
// Otherwise work out the energy charge slab by slab (if / else if),
// add the fixed charge, pick the status (try a ternary) and print the 5 lines.
`,
      solution: `const units = Number(prompt());
const FIXED = 50;

if (units < 0) {
  console.log("Invalid units");
} else {
  let energy;
  if (units <= 100) {
    energy = units * 3;
  } else if (units <= 200) {
    energy = 100 * 3 + (units - 100) * 5;
  } else {
    energy = 100 * 3 + 100 * 5 + (units - 200) * 8;
  }
  const total = energy + FIXED;
  const status = units > 200 ? "High usage" : "Normal usage";

  console.log("Units: " + units);
  console.log("Energy charge: " + energy);
  console.log("Fixed charge: " + FIXED);
  console.log("Total bill: " + total);
  console.log("Status: " + status);
}
`,
      tests: [
        { input: "250", output: "Units: 250\nEnergy charge: 1200\nFixed charge: 50\nTotal bill: 1250\nStatus: High usage" },
        { input: "80", output: "Units: 80\nEnergy charge: 240\nFixed charge: 50\nTotal bill: 290\nStatus: Normal usage" },
        { input: "100", output: "Units: 100\nEnergy charge: 300\nFixed charge: 50\nTotal bill: 350\nStatus: Normal usage" },
        { input: "200", output: "Units: 200\nEnergy charge: 800\nFixed charge: 50\nTotal bill: 850\nStatus: Normal usage" },
        { input: "0", output: "Units: 0\nEnergy charge: 0\nFixed charge: 50\nTotal bill: 50\nStatus: Normal usage", hidden: true },
        { input: "-5", output: "Invalid units", hidden: true },
      ],
      hints: [
        "Check for negative units first, before any slab calculation.",
        "For 150 units: the first 100 cost 100 x 3, and the remaining (150 - 100) cost 5 each.",
        "Exactly 200 units is still Normal usage; only more than 200 is High usage.",
      ],
    },
  },
];
