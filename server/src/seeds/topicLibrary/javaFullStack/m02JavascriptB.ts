import { LibTopic } from '../types';

export const javascriptB: LibTopic[] = [
  // ───────────────────────────── STRINGS ─────────────────────────────
  {
    code: 'STRINGS',
    title: 'Strings & String Methods',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "What is printed?\n```javascript\nlet city = \"Hello\";\nconsole.log(city.length);\n```",
          options: ["4", "5", "6", "undefined"],
          answer: 1,
          level: 'easy',
          why: "length counts the characters: H, e, l, l, o is 5. The last index is 4, which is why some people wrongly answer 4.",
        },
        {
          q: "The variable name holds \"Asha\". Which line prints Hi Asha by putting the value of name inside the text?",
          options: ["console.log(\"Hi ${name}\");", "console.log('Hi ${name}');", "console.log(`Hi $name`);", "console.log(`Hi ${name}`);"],
          answer: 3,
          level: 'easy',
          why: "Only a template literal, written with backticks, replaces ${name} with the value. Inside normal single or double quotes ${name} is printed exactly as typed.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(\"ab\".repeat(3));\n```",
          options: ["ababab", "ab ab ab", "ab3", "aaabbb"],
          answer: 0,
          level: 'easy',
          why: "repeat(3) returns a new string made of the original joined to itself 3 times, with nothing in between. It does not add spaces and it does not repeat each letter separately.",
        },
        {
          q: "What is the value of word[0]?\n```javascript\nconst word = \"Code\";\n```",
          options: ["\"o\"", "\"C\"", "\"Code\"", "undefined"],
          answer: 1,
          level: 'easy',
          why: "String indexes start at 0, so word[0] is the first character, \"C\". Index 1 would give \"o\".",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(\"5\" + 3);\n```",
          options: ["8", "35", "53", "NaN"],
          answer: 2,
          level: 'easy',
          why: "When one side of + is a string, JavaScript joins the values as text, so \"5\" + 3 becomes \"53\". It does not add them to make 8.",
        },
        {
          q: "What is printed in a normal (non-strict) script?\n```javascript\nlet pet = \"cat\";\npet[0] = \"b\";\nconsole.log(pet);\n```",
          options: ["bat", "b", "cat", "An error is thrown"],
          answer: 2,
          level: 'medium',
          why: "Strings are immutable: you cannot change one character. The assignment is silently ignored, so pet is still \"cat\". To change it you must build a new string, such as \"b\" + pet.slice(1).",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(\"JavaScript\".slice(-6));\n```",
          options: ["Script", "JavaSc", "cript", "avaScr"],
          answer: 0,
          level: 'medium',
          why: "A negative index counts from the end, so slice(-6) gives the last 6 characters, \"Script\". It does not cut 6 characters off the start.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(\"Hello\".substring(4, 1));\n```",
          options: ["An empty line", "ell", "oll", "lle"],
          answer: 1,
          level: 'medium',
          why: "substring() swaps the arguments when the first is bigger, so substring(4, 1) is the same as substring(1, 4), which is \"ell\". slice(4, 1) would give an empty string instead.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(\"banana\".indexOf(\"na\"));\n```",
          options: ["1", "4", "-1", "2"],
          answer: 3,
          level: 'medium',
          why: "indexOf() returns the position where the first match starts. \"na\" first appears at index 2 (b=0, a=1, n=2). It also appears at 4, but only the first match is reported.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(\"Mumbai\".includes(\"mum\"));\n```",
          options: ["true", "false", "0", "-1"],
          answer: 1,
          level: 'medium',
          why: "includes() is case-sensitive: \"mum\" with a small m is not in \"Mumbai\", so the result is false. includes() always returns true or false, never a position.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(\"a,b,,c\".split(\",\").length);\n```",
          options: ["3", "5", "4", "1"],
          answer: 2,
          level: 'medium',
          why: "Splitting on every comma gives [\"a\", \"b\", \"\", \"c\"]: the two commas together leave an empty string between them. So there are 4 parts, not 3.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(\"2-3-4\".replace(\"-\", \"/\"));\n```",
          options: ["2/3/4", "2-3/4", "2-3-4", "2/3-4"],
          answer: 3,
          level: 'medium',
          why: "replace() with a string pattern changes only the first match, giving \"2/3-4\". To change every dash you need replaceAll(\"-\", \"/\").",
        },
        {
          q: "What is printed?\n```javascript\nconst msg = \"  Hi  \";\nconsole.log(msg.trim().length + \"Hi\".padEnd(4, \"-\"));\n```",
          options: ["2Hi--", "6Hi--", "4Hi--", "2--Hi"],
          answer: 0,
          level: 'hard',
          why: "trim() removes the spaces at both ends, leaving \"Hi\" of length 2. padEnd(4, \"-\") adds dashes at the end until the length is 4, giving \"Hi--\". The number 2 is then joined to the text: \"2Hi--\".",
        },
        {
          q: "This code is meant to print RAVI but prints ravi. What is the problem?\n```javascript\nlet name = \"ravi\";\nname.toUpperCase();\nconsole.log(name);\n```",
          options: ["toUpperCase() only works on strings declared with const", "toUpperCase() returns a new string and the result is thrown away; it should be name = name.toUpperCase()", "console.log() always prints strings in lowercase", "toUpperCase() needs the number of letters to change as an argument"],
          answer: 1,
          level: 'hard',
          why: "String methods never change the original string because strings are immutable. They return a new string, which must be stored or used. Here the returned \"RAVI\" is never saved.",
        },
        {
          q: "What is printed?\n```javascript\nconst s = \"Pune\";\nconsole.log(s.charAt(10) === \"\", s[10]);\n```",
          options: ["false undefined", "undefined undefined", "true undefined", "true \"\""],
          answer: 2,
          level: 'hard',
          why: "For an index past the end, charAt() returns an empty string, so the comparison is true. Square brackets return undefined for a missing index. The two give different results for the same mistake.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'javascript',
      title: 'Train Ticket Name Formatter',
      difficulty: 'easy',
      points: 100,
      description:
        "A railway booking counter types passenger names in any style: all small letters, all capitals, or with extra spaces. Write a program that cleans up the name and prints the ticket details neatly.\n\n" +
        "Input (2 lines):\nLine 1: the passenger's full name. It can be in any case and can have extra spaces at the start, at the end or between words.\nLine 2: the ticket number, from 1 to 5 digits.\n\n" +
        "Output (4 lines):\nName: the name with each word starting with a capital letter and the rest small, one space between words\nInitials: the first letter of each word in capitals, each followed by a dot\nTicket: CB- followed by the ticket number padded with zeros on the left to 5 digits\nLetters: the number of letters in the name, not counting spaces\n\n" +
        "Example input:\n  ravi KUMAR   sharma\n47\n\n" +
        "Example output:\nName: Ravi Kumar Sharma\nInitials: R.K.S.\nTicket: CB-00047\nLetters: 15",
      starter:
        "const fullName = prompt();\nconst ticket = prompt();\n\n// TODO: clean up the name (trim, split into words, fix the case of each word)\n// TODO: build the initials and count the letters\n// TODO: pad the ticket number to 5 digits with padStart\n// TODO: print the four lines\n",
      solution:
        "const fullName = prompt();\nconst ticket = prompt().trim();\n\nlet name = \"\";\nlet initials = \"\";\nlet letters = 0;\nfor (const word of fullName.trim().split(\" \")) {\n  if (word === \"\") continue;\n  const fixed = word[0].toUpperCase() + word.slice(1).toLowerCase();\n  name = name === \"\" ? fixed : name + \" \" + fixed;\n  initials += word[0].toUpperCase() + \".\";\n  letters += word.length;\n}\n\nconsole.log(`Name: ${name}`);\nconsole.log(`Initials: ${initials}`);\nconsole.log(`Ticket: CB-${ticket.padStart(5, \"0\")}`);\nconsole.log(`Letters: ${letters}`);\n",
      tests: [
        { input: "  ravi KUMAR   sharma\n47", output: "Name: Ravi Kumar Sharma\nInitials: R.K.S.\nTicket: CB-00047\nLetters: 15" },
        { input: "priya nair\n12345", output: "Name: Priya Nair\nInitials: P.N.\nTicket: CB-12345\nLetters: 9" },
        { input: "ANJALI\n7", output: "Name: Anjali\nInitials: A.\nTicket: CB-00007\nLetters: 6" },
        { input: "mohammed   irfan khan\n980", output: "Name: Mohammed Irfan Khan\nInitials: M.I.K.\nTicket: CB-00980\nLetters: 17" },
        { input: "   s   v   lakshmi   \n1", output: "Name: S V Lakshmi\nInitials: S.V.L.\nTicket: CB-00001\nLetters: 9", hidden: true },
        { input: "kARTHIK rAJ\n4021", output: "Name: Karthik Raj\nInitials: K.R.\nTicket: CB-04021\nLetters: 10", hidden: true },
      ],
      hints: [
        "trim() the name first, then split(\" \") it. Extra spaces between words give empty strings: skip them.",
        "For each word: word[0].toUpperCase() + word.slice(1).toLowerCase().",
        "ticket.padStart(5, \"0\") turns \"47\" into \"00047\".",
      ],
    },
  },

  // ───────────────────────────── LOOPS ─────────────────────────────
  {
    code: 'LOOPS',
    title: 'Loops: while, do-while & for',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "How many times is Hi printed?\n```javascript\nfor (let i = 0; i < 5; i++) {\n  console.log(\"Hi\");\n}\n```",
          options: ["4", "6", "5", "It never stops"],
          answer: 2,
          level: 'easy',
          why: "i takes the values 0, 1, 2, 3 and 4, which is 5 times. When i becomes 5 the condition i < 5 is false and the loop stops.",
        },
        {
          q: "Which loop always runs its body at least once, even if the condition is false at the start?",
          options: ["while", "for", "for...of", "do-while"],
          answer: 3,
          level: 'easy',
          why: "do-while runs the body first and checks the condition afterwards, so the body always runs once. while and for check the condition before the first run.",
        },
        {
          q: "What does break do inside a loop?",
          options: ["Ends the loop immediately and continues with the code after the loop", "Skips the rest of this round and starts the next round", "Stops the whole program", "Starts the loop again from the first round"],
          answer: 0,
          level: 'easy',
          why: "break leaves the loop at once and the program carries on after it. Skipping only the current round is what continue does.",
        },
        {
          q: "What does continue do inside a loop?",
          options: ["Ends the loop completely", "Skips the rest of the current round and moves to the next round", "Pauses the loop for one second", "Runs the current round again"],
          answer: 1,
          level: 'easy',
          why: "continue jumps to the next round of the loop (in a for loop the update i++ still runs). It does not end the loop; that is break.",
        },
        {
          q: "What is printed?\n```javascript\nlet i = 10;\nwhile (i < 5) {\n  console.log(i);\n  i++;\n}\nconsole.log(\"done\");\n```",
          options: ["10 and then done", "Nothing at all", "done", "It loops forever"],
          answer: 2,
          level: 'easy',
          why: "The condition 10 < 5 is false at the very start, so the while body never runs. Only the line after the loop prints done.",
        },
        {
          q: "What is printed?\n```javascript\nlet i = 10;\ndo {\n  console.log(i);\n  i++;\n} while (i < 5);\n```",
          options: ["Nothing", "10", "10 11 12 13 14", "5"],
          answer: 1,
          level: 'medium',
          why: "The do-while body runs once before the condition is checked, so 10 is printed. Then 11 < 5 is false and the loop ends.",
        },
        {
          q: "What is the value of sum after the loop?\n```javascript\nlet sum = 0;\nfor (let i = 1; i <= 4; i++) {\n  sum += i;\n}\n```",
          options: ["6", "4", "15", "10"],
          answer: 3,
          level: 'medium',
          why: "The loop adds 1 + 2 + 3 + 4 = 10. Because the condition is i <= 4, the value 4 is included; with i < 4 the answer would be 6.",
        },
        {
          q: "What is printed?\n```javascript\nlet out = \"\";\nfor (let i = 1; i <= 5; i++) {\n  if (i % 2 === 0) continue;\n  out += i;\n}\nconsole.log(out);\n```",
          options: ["135", "24", "12345", "1"],
          answer: 0,
          level: 'medium',
          why: "For even numbers continue skips the line that adds to out, so only 1, 3 and 5 are added, giving \"135\". The loop does not stop at the first even number, so the answer is not \"1\".",
        },
        {
          q: "What is printed?\n```javascript\nlet out = \"\";\nfor (let i = 1; i <= 10; i++) {\n  if (i === 4) break;\n  out += i;\n}\nconsole.log(out);\n```",
          options: ["1234", "123", "4", "12345678910"],
          answer: 1,
          level: 'medium',
          why: "When i reaches 4, break ends the loop before 4 is added. So only 1, 2 and 3 are added, giving \"123\".",
        },
        {
          q: "This loop should print the numbers 1 to 5 but prints only 1 to 4. Which change fixes it?\n```javascript\nfor (let i = 1; i < 5; i++) {\n  console.log(i);\n}\n```",
          options: ["Change let i = 1 to let i = 0", "Change i++ to i--", "Change i < 5 to i <= 5", "Change i < 5 to i < 4"],
          answer: 2,
          level: 'medium',
          why: "This is an off-by-one bug: i < 5 stops before 5. Using i <= 5 includes 5. Starting at 0 would print 0 to 4, which is still wrong.",
        },
        {
          q: "What is printed?\n```javascript\nlet count = 0;\nfor (const ch of \"banana\") {\n  if (ch === \"a\") count++;\n}\nconsole.log(count);\n```",
          options: ["2", "1", "6", "3"],
          answer: 3,
          level: 'medium',
          why: "for...of over a string gives one character at a time. \"banana\" has three a's (positions 1, 3 and 5), so count becomes 3.",
        },
        {
          q: "What is the value of c after these nested loops?\n```javascript\nlet c = 0;\nfor (let i = 0; i < 3; i++) {\n  for (let j = 0; j < 4; j++) {\n    c++;\n  }\n}\n```",
          options: ["12", "7", "16", "9"],
          answer: 0,
          level: 'medium',
          why: "The inner loop runs 4 times for each of the 3 rounds of the outer loop, so c++ runs 3 × 4 = 12 times. Adding the counts (3 + 4 = 7) is a common mistake.",
        },
        {
          q: "Why does this loop never finish?\n```javascript\nlet i = 0;\nwhile (i < 5) {\n  if (i === 2) continue;\n  console.log(i);\n  i++;\n}\n```",
          options: ["continue cannot be used inside a while loop", "When i is 2, continue jumps back to the condition and skips i++, so i stays 2 forever", "i should start at 1 for a while loop", "console.log() inside a loop slows it down until it hangs"],
          answer: 1,
          level: 'hard',
          why: "In a while loop, continue goes straight back to the condition. The i++ below it is skipped, so i never moves past 2 and i < 5 is always true. In a for loop the update would still run.",
        },
        {
          q: "What is printed?\n```javascript\nlet i = 0;\nfor (; i < 3; i++) {}\nconsole.log(i);\n```",
          options: ["2", "0", "3", "An error, because the for loop has no first part"],
          answer: 2,
          level: 'hard',
          why: "The first part of a for loop may be left empty. The loop increases i until i < 3 is false, which happens when i is 3. Because i was declared outside the loop, it can still be printed.",
        },
        {
          q: "What is printed?\n```javascript\nlet out = \"\";\nfor (let i = 1; i <= 3; i++) {\n  for (let j = 1; j <= 3; j++) {\n    if (j === 2) break;\n    out += i + \"\" + j + \" \";\n  }\n}\nconsole.log(out.trim());\n```",
          options: ["11", "11 12 13", "11 12 21 22 31 32", "11 21 31"],
          answer: 3,
          level: 'hard',
          why: "break only ends the inner loop. For every i, the inner loop adds the pair with j = 1 and then breaks at j = 2. The outer loop keeps going, so the result is \"11 21 31\".",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'javascript',
      title: 'Multiplication Table and Star Steps',
      difficulty: 'easy',
      points: 100,
      description:
        "A primary-school teacher wants a small program that prints a multiplication table for the class and then a star pattern for the drawing period.\n\n" +
        "Input (2 lines):\nLine 1: a whole number N (0 or more), the number whose table to print.\nLine 2: a whole number R (0 or more), the number of rows in the star pattern.\n\n" +
        "Output:\nFirst, 10 lines of the table of N, from N x 1 to N x 10, in the form N x i = answer.\nThen one line: Sum = the total of the 10 answers.\nThen R lines of stars: row 1 has 1 star, row 2 has 2 stars, and so on, with no spaces between stars. If R is 0, print no star lines.\n\n" +
        "Example input:\n7\n3\n\n" +
        "Example output:\n7 x 1 = 7\n7 x 2 = 14\n7 x 3 = 21\n7 x 4 = 28\n7 x 5 = 35\n7 x 6 = 42\n7 x 7 = 49\n7 x 8 = 56\n7 x 9 = 63\n7 x 10 = 70\nSum = 385\n*\n**\n***",
      starter:
        "const n = Number(prompt());\nconst rows = Number(prompt());\n\n// TODO: a for loop from 1 to 10 that prints each line of the table and adds to a sum\n// TODO: print the sum\n// TODO: nested loops that print the star rows\n",
      solution:
        "const n = Number(prompt());\nconst rows = Number(prompt());\n\nlet sum = 0;\nfor (let i = 1; i <= 10; i++) {\n  const product = n * i;\n  console.log(`${n} x ${i} = ${product}`);\n  sum += product;\n}\nconsole.log(`Sum = ${sum}`);\n\nfor (let r = 1; r <= rows; r++) {\n  let line = \"\";\n  for (let s = 1; s <= r; s++) {\n    line += \"*\";\n  }\n  console.log(line);\n}\n",
      tests: [
        { input: "7\n3", output: "7 x 1 = 7\n7 x 2 = 14\n7 x 3 = 21\n7 x 4 = 28\n7 x 5 = 35\n7 x 6 = 42\n7 x 7 = 49\n7 x 8 = 56\n7 x 9 = 63\n7 x 10 = 70\nSum = 385\n*\n**\n***" },
        { input: "1\n1", output: "1 x 1 = 1\n1 x 2 = 2\n1 x 3 = 3\n1 x 4 = 4\n1 x 5 = 5\n1 x 6 = 6\n1 x 7 = 7\n1 x 8 = 8\n1 x 9 = 9\n1 x 10 = 10\nSum = 55\n*" },
        { input: "12\n5", output: "12 x 1 = 12\n12 x 2 = 24\n12 x 3 = 36\n12 x 4 = 48\n12 x 5 = 60\n12 x 6 = 72\n12 x 7 = 84\n12 x 8 = 96\n12 x 9 = 108\n12 x 10 = 120\nSum = 660\n*\n**\n***\n****\n*****" },
        { input: "9\n0", output: "9 x 1 = 9\n9 x 2 = 18\n9 x 3 = 27\n9 x 4 = 36\n9 x 5 = 45\n9 x 6 = 54\n9 x 7 = 63\n9 x 8 = 72\n9 x 9 = 81\n9 x 10 = 90\nSum = 495" },
        { input: "0\n2", output: "0 x 1 = 0\n0 x 2 = 0\n0 x 3 = 0\n0 x 4 = 0\n0 x 5 = 0\n0 x 6 = 0\n0 x 7 = 0\n0 x 8 = 0\n0 x 9 = 0\n0 x 10 = 0\nSum = 0\n*\n**", hidden: true },
        { input: "25\n6", output: "25 x 1 = 25\n25 x 2 = 50\n25 x 3 = 75\n25 x 4 = 100\n25 x 5 = 125\n25 x 6 = 150\n25 x 7 = 175\n25 x 8 = 200\n25 x 9 = 225\n25 x 10 = 250\nSum = 1375\n*\n**\n***\n****\n*****\n******", hidden: true },
      ],
      hints: [
        "Keep a variable sum = 0 before the table loop and add each answer to it.",
        "For the stars, the outer loop goes over the rows and the inner loop runs as many times as the row number, adding one * each time.",
        "Use <= in the loop conditions so that 10 and the last row are included.",
      ],
    },
  },

  // ───────────────────────────── FUNCTIONS ─────────────────────────────
  {
    code: 'FUNCTIONS',
    title: 'Functions, Parameters & Return',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "What is printed?\n```javascript\nfunction add(a, b) {\n  return a + b;\n}\nconsole.log(add(2, 3));\n```",
          options: ["23", "5", "undefined", "a + b"],
          answer: 1,
          level: 'easy',
          why: "add receives the numbers 2 and 3 and returns their sum, 5. They are numbers, not strings, so they are added, not joined into 23.",
        },
        {
          q: "In this code, what are name and \"Asha\" called?\n```javascript\nfunction greet(name) {\n  console.log(\"Hello \" + name);\n}\ngreet(\"Asha\");\n```",
          options: ["name is a parameter and \"Asha\" is an argument", "name is an argument and \"Asha\" is a parameter", "Both are parameters", "Both are arguments"],
          answer: 0,
          level: 'easy',
          why: "A parameter is the name written in the function definition. An argument is the actual value passed when the function is called.",
        },
        {
          q: "What is the value of result?\n```javascript\nfunction sayHi() {\n  console.log(\"hi\");\n}\nconst result = sayHi();\n```",
          options: ["\"hi\"", "null", "0", "undefined"],
          answer: 3,
          level: 'easy',
          why: "sayHi prints hi but has no return statement, and a function without return gives back undefined. Printing a value is not the same as returning it.",
        },
        {
          q: "What is printed?\n```javascript\nfunction greet(name = \"Guest\") {\n  return \"Hello \" + name;\n}\nconsole.log(greet());\n```",
          options: ["Hello undefined", "Hello ", "Hello Guest", "An error, because no argument was passed"],
          answer: 2,
          level: 'easy',
          why: "No argument was passed, so name takes its default value \"Guest\". Without the default it would be undefined and print Hello undefined.",
        },
        {
          q: "Which keyword sends a value back from a function to the place where it was called?",
          options: ["return", "break", "output", "send"],
          answer: 0,
          level: 'easy',
          why: "return ends the function and hands the value back to the caller. break is for leaving loops and switch, and output and send are not JavaScript keywords.",
        },
        {
          q: "What is printed?\n```javascript\nfunction test() {\n  return 1;\n  console.log(\"after\");\n}\nconsole.log(test());\n```",
          options: ["after and then 1", "1", "after", "undefined"],
          answer: 1,
          level: 'medium',
          why: "return ends the function at once, so the console.log after it never runs. Only the returned 1 is printed by the outer console.log.",
        },
        {
          q: "What is printed?\n```javascript\nfunction sum(a, b) {\n  return a + b;\n}\nconsole.log(sum(5));\n```",
          options: ["5", "An error, because an argument is missing", "NaN", "undefined"],
          answer: 2,
          level: 'medium',
          why: "JavaScript does not complain about a missing argument; b is simply undefined. 5 + undefined is NaN (Not a Number).",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(square(4));\n\nfunction square(n) {\n  return n * n;\n}\n```",
          options: ["undefined", "An error, because square is used before it is written", "NaN", "16"],
          answer: 3,
          level: 'medium',
          why: "Function declarations are hoisted: the whole function is available from the top of its scope. So calling square before the line where it is written works and gives 16.",
        },
        {
          q: "What happens when this runs?\n```javascript\nconsole.log(cube(2));\n\nconst cube = function (n) {\n  return n * n * n;\n};\n```",
          options: ["It prints 8", "It prints undefined", "ReferenceError: Cannot access 'cube' before initialization", "It prints NaN"],
          answer: 2,
          level: 'medium',
          why: "A function expression stored in const is not ready until that line runs. Using cube before it is a ReferenceError. Only function declarations can be called before they are written.",
        },
        {
          q: "What is printed?\n```javascript\nfunction apply(x, action) {\n  return action(x);\n}\nfunction double(n) {\n  return n * 2;\n}\nconsole.log(apply(7, double));\n```",
          options: ["14", "7", "NaN", "An error, because a function cannot be passed as an argument"],
          answer: 0,
          level: 'medium',
          why: "double is passed as a callback without being called. apply then calls action(7), which is double(7) = 14. Functions are values in JavaScript and can be passed like any other value.",
        },
        {
          q: "The last line throws TypeError: action is not a function. Why?\n```javascript\nfunction apply(x, action) {\n  return action(x);\n}\nfunction double(n) {\n  return n * 2;\n}\nconsole.log(apply(7, double()));\n```",
          options: ["double must be declared with const to be passed", "apply can take only one argument", "double() calls double right away and passes its result (NaN), not the function; it should be apply(7, double)", "Callbacks must always be arrow functions"],
          answer: 2,
          level: 'medium',
          why: "Writing double() runs the function immediately with no argument and passes its return value, NaN. apply then tries to call NaN as a function. Pass the function itself by writing double without brackets.",
        },
        {
          q: "What is printed?\n```javascript\nfunction pick(x = 10) {\n  return x;\n}\nconsole.log(pick(undefined), pick(null));\n```",
          options: ["10 10", "10 null", "undefined null", "null null"],
          answer: 1,
          level: 'medium',
          why: "A default value is used only when the argument is undefined (or missing). null is a real value that was passed on purpose, so pick(null) returns null.",
        },
        {
          q: "What is printed?\n```javascript\nconst fact = function inner(n) {\n  return n <= 1 ? 1 : n * inner(n - 1);\n};\nconsole.log(fact(4));\nconsole.log(typeof inner);\n```",
          options: ["24 and then function", "24 and then undefined", "An error on the first console.log", "10 and then undefined"],
          answer: 1,
          level: 'hard',
          why: "In a named function expression the name inner can be used only inside the function itself, which lets it call itself: 4 × 3 × 2 × 1 = 24. Outside, inner does not exist, and typeof of a missing name gives \"undefined\" without an error.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(typeof greet);\nvar greet = function () {\n  return \"hi\";\n};\n```",
          options: ["function", "ReferenceError", "object", "undefined"],
          answer: 3,
          level: 'hard',
          why: "Only the var declaration is hoisted, not the function stored in it. At the first line greet exists but holds undefined. A function declaration (function greet() {}) would have printed function.",
        },
        {
          q: "What is printed?\n```javascript\nfunction addItem(item, list = []) {\n  list.push(item);\n  return list.length;\n}\nconsole.log(addItem(\"a\"), addItem(\"b\"));\n```",
          options: ["1 2", "2 2", "1 1", "0 1"],
          answer: 2,
          level: 'hard',
          why: "In JavaScript a default value is created fresh on every call, so each call gets its own new empty array and returns 1. (In some other languages the same default object is shared, which would give 1 2.)",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'javascript',
      title: 'Electricity Bill Calculator',
      difficulty: 'medium',
      points: 100,
      description:
        "The electricity board charges each home by slabs. Write a function named calculateBill(units) that returns the bill amount in rupees for the given units, and use it to print bills for several homes.\n\n" +
        "Slab rates:\nThe first 100 units cost Rs 3 per unit.\nUnits 101 to 200 cost Rs 5 per unit.\nEvery unit above 200 costs Rs 8 per unit.\nEvery bill also has a fixed charge of Rs 50, even when the units are 0.\n\n" +
        "Input:\nLine 1: a whole number N, the number of homes (1 or more).\nThe next N lines: the owner's name (one word) and the units used, separated by one space.\n\n" +
        "Output:\nOne line per home: Name: units units = Rs amount\nThen a last line: Total = Rs the sum of all the bills\n\n" +
        "You must write the function calculateBill(units) and call it for each home.\n\n" +
        "Example input:\n2\nAsha 150\nRahul 250\n\n" +
        "Example output:\nAsha: 150 units = Rs 600\nRahul: 250 units = Rs 1250\nTotal = Rs 1850\n\n" +
        "(Asha: 100 × 3 + 50 × 5 + 50 = 600. Rahul: 100 × 3 + 100 × 5 + 50 × 8 + 50 = 1250.)",
      starter:
        "function calculateBill(units) {\n  // TODO: apply the three slabs and the fixed charge, then return the amount\n}\n\nconst n = Number(prompt());\nfor (let i = 0; i < n; i++) {\n  const parts = prompt().split(\" \");\n  const name = parts[0];\n  const units = Number(parts[1]);\n  // TODO: call calculateBill, print the line and add to the total\n}\n// TODO: print the total\n",
      solution:
        "function calculateBill(units) {\n  let amount = 50;\n  if (units <= 100) {\n    amount += units * 3;\n  } else if (units <= 200) {\n    amount += 100 * 3 + (units - 100) * 5;\n  } else {\n    amount += 100 * 3 + 100 * 5 + (units - 200) * 8;\n  }\n  return amount;\n}\n\nconst n = Number(prompt());\nlet total = 0;\nfor (let i = 0; i < n; i++) {\n  const parts = prompt().split(\" \");\n  const name = parts[0];\n  const units = Number(parts[1]);\n  const bill = calculateBill(units);\n  console.log(`${name}: ${units} units = Rs ${bill}`);\n  total += bill;\n}\nconsole.log(`Total = Rs ${total}`);\n",
      tests: [
        { input: "2\nAsha 150\nRahul 250", output: "Asha: 150 units = Rs 600\nRahul: 250 units = Rs 1250\nTotal = Rs 1850" },
        { input: "1\nMeena 0", output: "Meena: 0 units = Rs 50\nTotal = Rs 50" },
        { input: "3\nRavi 100\nSita 200\nKiran 201", output: "Ravi: 100 units = Rs 350\nSita: 200 units = Rs 850\nKiran: 201 units = Rs 858\nTotal = Rs 2058" },
        { input: "2\nArjun 45\nDivya 101", output: "Arjun: 45 units = Rs 185\nDivya: 101 units = Rs 355\nTotal = Rs 540" },
        { input: "1\nFactory 1000", output: "Factory: 1000 units = Rs 7250\nTotal = Rs 7250", hidden: true },
        { input: "4\nA 1\nB 99\nC 199\nD 300", output: "A: 1 units = Rs 53\nB: 99 units = Rs 347\nC: 199 units = Rs 845\nD: 300 units = Rs 1650\nTotal = Rs 2895", hidden: true },
      ],
      hints: [
        "Start the amount at 50 (the fixed charge), then add the slab charges.",
        "Use if / else if / else: up to 100, up to 200, and above 200. For 250 units the parts are 100, 100 and 50.",
        "Keep a total variable outside the loop and add each returned bill to it.",
      ],
    },
  },

  // ───────────────────────────── ARROW FUNCTIONS, SCOPE & HOISTING ─────────────────────────────
  {
    code: 'ARROW_SCOPE',
    title: 'Arrow Functions, Scope & Hoisting',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "What is printed?\n```javascript\nconst square = (n) => n * n;\nconsole.log(square(6));\n```",
          options: ["12", "36", "undefined", "66"],
          answer: 1,
          level: 'easy',
          why: "An arrow function with no curly braces returns its expression automatically, so square(6) returns 6 * 6 = 36.",
        },
        {
          q: "Which line is a correct arrow function that adds two numbers?",
          options: ["const add = a, b => a + b;", "const add = (a, b) -> a + b;", "const add => (a, b) a + b;", "const add = (a, b) => a + b;"],
          answer: 3,
          level: 'easy',
          why: "With two or more parameters the brackets are required, and the arrow is => (not ->). Brackets may be dropped only when there is exactly one parameter.",
        },
        {
          q: "What happens when this runs?\n```javascript\n{\n  let x = 5;\n}\nconsole.log(x);\n```",
          options: ["It prints 5", "It prints undefined", "ReferenceError: x is not defined", "It prints null"],
          answer: 2,
          level: 'easy',
          why: "let is block-scoped: x exists only inside the curly braces. Outside the block there is no x, so JavaScript throws a ReferenceError.",
        },
        {
          q: "Which keyword declares a block-scoped variable that can be given a new value later?",
          options: ["let", "var", "const", "function"],
          answer: 0,
          level: 'easy',
          why: "let is block-scoped and can be reassigned. const is also block-scoped but cannot be reassigned, and var is function-scoped.",
        },
        {
          q: "What is printed?\n```javascript\nif (true) {\n  var y = 3;\n}\nconsole.log(y);\n```",
          options: ["ReferenceError", "undefined", "3", "true"],
          answer: 2,
          level: 'easy',
          why: "var ignores blocks such as if and for; it is scoped to the whole function (or the script). So y is still visible after the if block and holds 3. With let this would be a ReferenceError.",
        },
        {
          q: "What is printed?\n```javascript\nconst add = (a, b) => { a + b; };\nconsole.log(add(2, 3));\n```",
          options: ["5", "undefined", "NaN", "An error"],
          answer: 1,
          level: 'medium',
          why: "Once you use curly braces, the arrow function no longer returns automatically; you must write return a + b. Without it the function returns undefined.",
        },
        {
          q: "Which arrow function correctly returns an object with a name property?",
          options: ["(n) => { name: n }", "(n) => return { name: n }", "(n) => [name: n]", "(n) => ({ name: n })"],
          answer: 3,
          level: 'medium',
          why: "Wrapping the object in round brackets tells JavaScript it is a value to return. Without them, { name: n } is read as a function body with a label, so the function returns undefined.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log(a);\nvar a = 5;\n```",
          options: ["undefined", "5", "ReferenceError", "null"],
          answer: 0,
          level: 'medium',
          why: "var declarations are hoisted to the top and set to undefined; only the assignment = 5 stays on its own line. So at the first line a exists but is still undefined.",
        },
        {
          q: "What happens when this runs?\n```javascript\nconsole.log(b);\nlet b = 5;\n```",
          options: ["It prints undefined", "It prints 5", "It prints null", "ReferenceError: Cannot access 'b' before initialization"],
          answer: 3,
          level: 'medium',
          why: "let is hoisted but not initialised. From the start of the block until the let line, b is in the temporal dead zone and any use of it throws a ReferenceError. This is different from var, which would give undefined.",
        },
        {
          q: "What is printed?\n```javascript\nlet x = 1;\nfunction show() {\n  let x = 2;\n  return x;\n}\nconsole.log(show(), x);\n```",
          options: ["2 2", "1 1", "2 1", "1 2"],
          answer: 2,
          level: 'medium',
          why: "The x inside show is a new variable that only lives in the function; it hides (shadows) the outer x. The function returns 2, and the outer x is still 1.",
        },
        {
          q: "What is printed?\n```javascript\nfunction makeCounter() {\n  let count = 0;\n  return () => ++count;\n}\nconst next = makeCounter();\nnext();\nnext();\nconsole.log(next());\n```",
          options: ["1", "3", "0", "2"],
          answer: 1,
          level: 'medium',
          why: "The arrow function is a closure: it keeps access to count even after makeCounter has finished. Each call increases the same count, so the third call returns 3.",
        },
        {
          q: "What is printed?\n```javascript\nconst user = { age: 20 };\nuser.age = 21;\nconsole.log(user.age);\n```",
          options: ["20", "TypeError: Assignment to constant variable", "undefined", "21"],
          answer: 3,
          level: 'medium',
          why: "const stops the variable user from pointing to a different object, but the object itself can still be changed. So changing user.age is allowed and 21 is printed. user = {} would be the error.",
        },
        {
          q: "What is printed (each value on its own line)?\n```javascript\nfor (var i = 0; i < 3; i++) {\n  setTimeout(() => console.log(i), 0);\n}\n```",
          options: ["0 1 2", "3 3 3", "0 0 0", "2 2 2"],
          answer: 1,
          level: 'hard',
          why: "var creates one i for the whole loop. The timers run only after the loop has finished, when i is 3, so all three print 3. With let, each round gets its own i and the output would be 0 1 2.",
        },
        {
          q: "What is printed?\n```javascript\nvar x = 1;\nfunction f() {\n  console.log(x);\n  var x = 2;\n}\nf();\n```",
          options: ["undefined", "1", "2", "ReferenceError"],
          answer: 0,
          level: 'hard',
          why: "Inside f, the declaration var x is hoisted to the top of the function, so it hides the outer x from the first line. At that moment the inner x is still undefined. The outer 1 is never seen.",
        },
        {
          q: "What is printed?\n```javascript\nconst add = (x) => (y) => x + y;\nconst add5 = add(5);\nconsole.log(add5(3), add(1)(2));\n```",
          options: ["8 12", "5 3", "8 3", "An error, because add5 is not a function"],
          answer: 2,
          level: 'hard',
          why: "add returns another arrow function that remembers x (a closure). add5 remembers x = 5, so add5(3) is 8. add(1)(2) first makes a function with x = 1 and then calls it with 2, giving 3.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'javascript',
      title: 'Festival Sale Prices with Arrow Functions',
      difficulty: 'medium',
      points: 100,
      description:
        "A clothes shop is running a festival sale with the same discount on every item. Write the program using arrow functions.\n\n" +
        "You must write these two named arrow functions and use them:\nmakeDiscounter = (percent) => ... which returns another arrow function that takes a price and returns the price after the discount (a closure that remembers percent).\nformatRs = (amount) => ... which returns the amount as text with exactly 2 decimal places, for example 89.1 becomes \"89.10\".\n\n" +
        "Input (2 lines):\nLine 1: the discount percent, a whole number from 0 to 90.\nLine 2: the item prices in rupees, whole numbers separated by single spaces (at least one item).\n\n" +
        "Output:\nOne line per item: Item k: Rs price -> Rs sale price (2 decimals), where k starts at 1.\nThen: You save: Rs amount saved on all items (2 decimals)\nThen: Total: Rs total of all sale prices (2 decimals)\n\n" +
        "Example input:\n10\n500 250 99\n\n" +
        "Example output:\nItem 1: Rs 500 -> Rs 450.00\nItem 2: Rs 250 -> Rs 225.00\nItem 3: Rs 99 -> Rs 89.10\nYou save: Rs 84.90\nTotal: Rs 764.10",
      starter:
        "const percent = Number(prompt());\nconst prices = prompt().split(\" \");\n\nconst makeDiscounter = (percent) => {\n  // TODO: return an arrow function that takes a price and returns the discounted price\n};\n\nconst formatRs = (amount) => {\n  // TODO: return the amount with 2 decimal places\n};\n\n// TODO: create the discounter, loop over the prices, print each line,\n// then print You save and Total\n",
      solution:
        "const percent = Number(prompt());\nconst prices = prompt().split(\" \");\n\nconst makeDiscounter = (percent) => (price) => (price * (100 - percent)) / 100;\nconst formatRs = (amount) => amount.toFixed(2);\n\nconst discount = makeDiscounter(percent);\nlet originalTotal = 0;\nlet saleTotal = 0;\nfor (let k = 0; k < prices.length; k++) {\n  const price = Number(prices[k]);\n  const sale = discount(price);\n  originalTotal += price;\n  saleTotal += sale;\n  console.log(`Item ${k + 1}: Rs ${price} -> Rs ${formatRs(sale)}`);\n}\nconsole.log(`You save: Rs ${formatRs(originalTotal - saleTotal)}`);\nconsole.log(`Total: Rs ${formatRs(saleTotal)}`);\n",
      tests: [
        { input: "10\n500 250 99", output: "Item 1: Rs 500 -> Rs 450.00\nItem 2: Rs 250 -> Rs 225.00\nItem 3: Rs 99 -> Rs 89.10\nYou save: Rs 84.90\nTotal: Rs 764.10" },
        { input: "0\n1200", output: "Item 1: Rs 1200 -> Rs 1200.00\nYou save: Rs 0.00\nTotal: Rs 1200.00" },
        { input: "25\n100 40 799", output: "Item 1: Rs 100 -> Rs 75.00\nItem 2: Rs 40 -> Rs 30.00\nItem 3: Rs 799 -> Rs 599.25\nYou save: Rs 234.75\nTotal: Rs 704.25" },
        { input: "50\n1 3 5 7", output: "Item 1: Rs 1 -> Rs 0.50\nItem 2: Rs 3 -> Rs 1.50\nItem 3: Rs 5 -> Rs 2.50\nItem 4: Rs 7 -> Rs 3.50\nYou save: Rs 8.00\nTotal: Rs 8.00" },
        { input: "90\n999", output: "Item 1: Rs 999 -> Rs 99.90\nYou save: Rs 899.10\nTotal: Rs 99.90", hidden: true },
        { input: "15\n2000 350 120 60", output: "Item 1: Rs 2000 -> Rs 1700.00\nItem 2: Rs 350 -> Rs 297.50\nItem 3: Rs 120 -> Rs 102.00\nItem 4: Rs 60 -> Rs 51.00\nYou save: Rs 379.50\nTotal: Rs 2150.50", hidden: true },
      ],
      hints: [
        "A function can return a function: const makeDiscounter = (percent) => (price) => price * (100 - percent) / 100;",
        "toFixed(2) turns a number into text with exactly 2 decimal places.",
        "Keep two totals while looping: the original prices and the sale prices. The saving is their difference.",
      ],
    },
  },

  // ───────────────────────────── ARRAYS ─────────────────────────────
  {
    code: 'ARRAYS',
    title: 'Arrays & Array Methods',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "What is printed?\n```javascript\nconst nums = [10, 20, 30];\nconsole.log(nums.length, nums[1]);\n```",
          options: ["3 10", "2 20", "3 20", "3 30"],
          answer: 2,
          level: 'easy',
          why: "The array has 3 items, so length is 3. Indexes start at 0, so nums[1] is the second item, 20.",
        },
        {
          q: "Which array method removes the last element and returns it?",
          options: ["pop()", "shift()", "unshift()", "push()"],
          answer: 0,
          level: 'easy',
          why: "pop() removes from the end. shift() removes from the start, while push() and unshift() add elements instead of removing them.",
        },
        {
          q: "What does the array contain after this code?\n```javascript\nconst a = [1, 2, 3];\na.unshift(0);\n```",
          options: ["[1, 2, 3, 0]", "[0, 1, 2, 3]", "[0, 2, 3]", "[1, 2, 3]"],
          answer: 1,
          level: 'easy',
          why: "unshift() adds the value at the start of the array and moves the others along. push() would have added it at the end instead.",
        },
        {
          q: "What is printed?\n```javascript\nconst colours = [\"red\", \"green\", \"blue\"];\nconsole.log(colours.indexOf(\"pink\"));\n```",
          options: ["0", "undefined", "null", "-1"],
          answer: 3,
          level: 'easy',
          why: "indexOf() returns -1 when the value is not in the array. It does not return undefined; 0 would mean the value was found at the first position.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log([\"a\", \"b\", \"c\"].join(\"-\"));\n```",
          options: ["abc", "a-b-c", "a,b,c", "-a-b-c-"],
          answer: 1,
          level: 'easy',
          why: "join(\"-\") puts the separator between the items, not before or after them. With no argument join() uses a comma, which would give a,b,c.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log([5, 25, 100, 1].sort());\n```",
          options: ["[ 1, 5, 25, 100 ]", "[ 100, 25, 5, 1 ]", "[ 1, 100, 25, 5 ]", "[ 5, 25, 100, 1 ]"],
          answer: 2,
          level: 'medium',
          why: "With no compare function, sort() converts the items to strings and sorts them like words in a dictionary: \"1\" < \"100\" < \"25\" < \"5\". That is why numbers need a compare function.",
        },
        {
          q: "Which call sorts an array of numbers from smallest to largest?",
          options: ["nums.sort((a, b) => b - a)", "nums.sort((a, b) => a > b)", "nums.sort()", "nums.sort((a, b) => a - b)"],
          answer: 3,
          level: 'medium',
          why: "The compare function must return a negative number when a should come first; a - b does exactly that for ascending order. b - a sorts descending, and a > b returns true or false, which sort() does not handle correctly.",
        },
        {
          q: "What is printed?\n```javascript\nconst a = [1, 2, 3, 4, 5];\nconst b = a.slice(1, 3);\nconsole.log(b, a.length);\n```",
          options: ["[ 2, 3 ] 5", "[ 2, 3, 4 ] 5", "[ 2, 3 ] 3", "[ 1, 2, 3 ] 5"],
          answer: 0,
          level: 'medium',
          why: "slice(1, 3) copies the items from index 1 up to, but not including, index 3: [2, 3]. slice() does not change the original array, so a still has 5 items.",
        },
        {
          q: "What is printed?\n```javascript\nconst a = [1, 2, 3, 4, 5];\na.splice(1, 2);\nconsole.log(a);\n```",
          options: ["[ 1, 2, 3, 4, 5 ]", "[ 1, 4, 5 ]", "[ 2, 3 ]", "[ 1, 3, 4, 5 ]"],
          answer: 1,
          level: 'medium',
          why: "splice(1, 2) changes the array itself: starting at index 1 it removes 2 items (2 and 3), leaving [1, 4, 5]. The removed items [2, 3] are what splice returns, not what stays in a.",
        },
        {
          q: "What is printed?\n```javascript\nconst result = [1, 2, 3, 4]\n  .map((n) => n * n)\n  .filter((n) => n % 2 === 0);\nconsole.log(result);\n```",
          options: ["[ 2, 4 ]", "[ 1, 9 ]", "[ 4, 16 ]", "[ 1, 4, 9, 16 ]"],
          answer: 2,
          level: 'medium',
          why: "map() squares each number to give [1, 4, 9, 16]. filter() then keeps only the even ones, [4, 16]. The filter works on the squared values, not the original ones.",
        },
        {
          q: "What is printed?\n```javascript\nconst total = [1, 2, 3, 4].reduce((acc, n) => acc + n, 10);\nconsole.log(total);\n```",
          options: ["10", "20", "24", "14"],
          answer: 1,
          level: 'medium',
          why: "reduce() starts acc at the second argument, 10, and adds each item: 10 + 1 + 2 + 3 + 4 = 20. Forgetting the starting value would give 10.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log([4, 9, 16, 25].find((n) => n > 5));\n```",
          options: ["[ 9, 16, 25 ]", "16", "true", "9"],
          answer: 3,
          level: 'medium',
          why: "find() returns the first item that passes the test, which is 9, and stops there. filter() would return all matching items in an array.",
        },
        {
          q: "What is printed?\n```javascript\nconst r = [1, 2, 3].forEach((n) => n * 2);\nconsole.log(r);\n```",
          options: ["undefined", "[ 2, 4, 6 ]", "[ 1, 2, 3 ]", "6"],
          answer: 0,
          level: 'hard',
          why: "forEach() only runs the function for each item; it always returns undefined. To build a new array of doubled values you need map().",
        },
        {
          q: "What is printed?\n```javascript\nconst a = [1, 2];\nconst b = a;\nconst c = [...a];\na.push(3);\nconsole.log(b.length, c.length);\n```",
          options: ["2 2", "3 3", "2 3", "3 2"],
          answer: 3,
          level: 'hard',
          why: "b = a does not copy the array; b points to the same array, so it sees the push and has length 3. [...a] creates a new array with the items at that moment, so c still has 2.",
        },
        {
          q: "What is printed?\n```javascript\nconsole.log([].some((n) => n > 0), [].every((n) => n > 0));\n```",
          options: ["false false", "true true", "false true", "true false"],
          answer: 2,
          level: 'hard',
          why: "some() needs at least one item to pass, and an empty array has none, so it is false. every() is true when no item fails, and an empty array has no failing item, so it is true.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'javascript',
      title: 'Class Marks Report',
      difficulty: 'medium',
      points: 100,
      description:
        "A class teacher enters the marks of a test as one line. Write a program that turns this line into an array and prints a short report. Try to use array methods such as map, filter, reduce, sort and join.\n\n" +
        "Input (1 line):\nThe marks out of 100, whole numbers separated by commas with no spaces (at least one mark).\n\n" +
        "Output (7 lines):\nCount: the number of marks\nHighest: the highest mark\nLowest: the lowest mark\nAverage: the average, with exactly 1 decimal place\nPassed: how many marks are 35 or more\nSorted: the marks from lowest to highest, separated by single spaces\nAbove average: the marks greater than the average, in the order they were entered, separated by single spaces; if there are none, print Above average: none\n\n" +
        "Example input:\n45,78,32,90,66\n\n" +
        "Example output:\nCount: 5\nHighest: 90\nLowest: 32\nAverage: 62.2\nPassed: 4\nSorted: 32 45 66 78 90\nAbove average: 78 90 66",
      starter:
        "const marks = prompt().split(\",\");\n\n// TODO: turn the strings into numbers (map with Number)\n// TODO: find count, highest, lowest and the average (reduce)\n// TODO: count the passes (filter), sort a copy with a compare function\n// TODO: print the seven lines\n",
      solution:
        "const marks = prompt().split(\",\").map(Number);\n\nconst count = marks.length;\nconst total = marks.reduce((sum, m) => sum + m, 0);\nconst average = total / count;\nconst highest = Math.max(...marks);\nconst lowest = Math.min(...marks);\nconst passed = marks.filter((m) => m >= 35).length;\nconst sorted = [...marks].sort((a, b) => a - b);\nconst above = marks.filter((m) => m > average);\n\nconsole.log(`Count: ${count}`);\nconsole.log(`Highest: ${highest}`);\nconsole.log(`Lowest: ${lowest}`);\nconsole.log(`Average: ${average.toFixed(1)}`);\nconsole.log(`Passed: ${passed}`);\nconsole.log(`Sorted: ${sorted.join(\" \")}`);\nconsole.log(`Above average: ${above.length ? above.join(\" \") : \"none\"}`);\n",
      tests: [
        { input: "45,78,32,90,66", output: "Count: 5\nHighest: 90\nLowest: 32\nAverage: 62.2\nPassed: 4\nSorted: 32 45 66 78 90\nAbove average: 78 90 66" },
        { input: "72", output: "Count: 1\nHighest: 72\nLowest: 72\nAverage: 72.0\nPassed: 1\nSorted: 72\nAbove average: none" },
        { input: "100,9,35,34,80,61", output: "Count: 6\nHighest: 100\nLowest: 9\nAverage: 53.2\nPassed: 4\nSorted: 9 34 35 61 80 100\nAbove average: 100 80 61" },
        { input: "50,50,50", output: "Count: 3\nHighest: 50\nLowest: 50\nAverage: 50.0\nPassed: 3\nSorted: 50 50 50\nAbove average: none" },
        { input: "0,0,10", output: "Count: 3\nHighest: 10\nLowest: 0\nAverage: 3.3\nPassed: 0\nSorted: 0 0 10\nAbove average: 10", hidden: true },
        { input: "5,100,20,3,88,47,61,12,35,9", output: "Count: 10\nHighest: 100\nLowest: 3\nAverage: 38.0\nPassed: 5\nSorted: 3 5 9 12 20 35 47 61 88 100\nAbove average: 100 88 47 61", hidden: true },
      ],
      hints: [
        "prompt().split(\",\").map(Number) gives an array of numbers.",
        "sort() without a compare function sorts numbers as text (100 before 9). Use sort((a, b) => a - b) on a copy made with [...marks].",
        "reduce((sum, m) => sum + m, 0) adds all the marks; divide by length for the average and use toFixed(1).",
      ],
    },
  },
];
