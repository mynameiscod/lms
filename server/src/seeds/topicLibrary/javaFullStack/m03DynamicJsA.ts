import { LibTopic } from '../types';

export const dynamicJsA: LibTopic[] = [
  // ───────────────────────────── DOM MANIPULATION & EVENTS ─────────────────────────────
  {
    code: 'DOM_EVENTS',
    title: 'DOM Manipulation & Event Handling',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "Which line returns the one element that has id=\"title\"?",
          options: ["document.getElementById(\"title\")", "document.getElementsByClassName(\"title\")", "document.querySelectorAll(\"#title\")", "document.getElement(\"title\")"],
          answer: 0,
          level: 'easy',
          why: "getElementById takes the id without a # and returns that single element (or null). querySelectorAll(\"#title\") returns a NodeList, not the element itself, and getElement does not exist.",
        },
        {
          q: "What string do you pass to document.querySelector to get the first element with class=\"card\"?",
          options: ["\"card\"", "\".card\"", "\"#card\"", "\"<card>\""],
          answer: 1,
          level: 'easy',
          why: "querySelector takes a CSS selector, and a class selector starts with a dot. \"card\" would look for a <card> tag and \"#card\" for an id.",
        },
        {
          q: "Which property sets only the plain text of an element, so that < and > are shown as ordinary characters?",
          options: ["innerHTML", "outerHTML", "textContent", "value"],
          answer: 2,
          level: 'easy',
          why: "textContent treats everything as text and never turns it into tags. innerHTML parses the string as HTML, and value is for form fields such as inputs.",
        },
        {
          q: "How do you add the class \"active\" to an element el without removing the classes it already has?",
          options: ["el.className = \"active\"", "el.class.add(\"active\")", "el.style.add(\"active\")", "el.classList.add(\"active\")"],
          answer: 3,
          level: 'easy',
          why: "classList.add adds one class and keeps the others. Assigning className replaces the whole class list with just \"active\".",
        },
        {
          q: "What does document.createElement(\"li\") do?",
          options: ["Creates a new li element in memory; it is not on the page until you append it somewhere", "Adds a new li at the end of the body straight away", "Finds the first li that is already on the page", "Creates an li and replaces every list on the page with it"],
          answer: 0,
          level: 'easy',
          why: "createElement only builds the element. You must place it with appendChild (or append, prepend) before it appears on the page.",
        },
        {
          q: "What does the page show after this code runs?\n```html\n<p id=\"msg\"></p>\n```\n```javascript\ndocument.getElementById(\"msg\").textContent = \"<b>Hi</b>\";\n```",
          options: ["The word Hi in bold", "The text <b>Hi</b> exactly as typed, with the tags visible", "Nothing, because textContent removes tags", "An error, because textContent cannot hold < or >"],
          answer: 1,
          level: 'medium',
          why: "textContent puts the string in as plain text, so the tags are shown as characters. Only innerHTML would turn <b> into real bold text.",
        },
        {
          q: "A student types their name into a box and you show it in a div. Which line is the safe way to do it?",
          options: ["div.innerHTML = name;", "div.outerHTML = name;", "div.textContent = name;", "document.write(name);"],
          answer: 2,
          level: 'medium',
          why: "textContent never runs what the user typed as HTML. With innerHTML a user could type tags such as <img onerror=...> and run their own script on the page.",
        },
        {
          q: "The page has three <li> items. What is logged?\n```javascript\nconst items = document.querySelectorAll(\"li\");\nconsole.log(items.length, typeof items.forEach);\n```",
          options: ["1 function", "3 undefined", "undefined undefined", "3 function"],
          answer: 3,
          level: 'medium',
          why: "querySelectorAll returns a NodeList of all matches, so length is 3, and a NodeList has its own forEach method. querySelector (no All) is the one that returns just the first element.",
        },
        {
          q: "The button is clicked once. What is logged?\n```javascript\nconst btn = document.getElementById(\"btn\");\nbtn.onclick = () => console.log(\"A\");\nbtn.onclick = () => console.log(\"B\");\nbtn.addEventListener(\"click\", () => console.log(\"C\"));\nbtn.addEventListener(\"click\", () => console.log(\"D\"));\n```",
          options: ["A B C D", "B C D", "C D", "B D"],
          answer: 1,
          level: 'medium',
          why: "onclick holds only one function, so the second assignment replaces A with B. addEventListener adds listeners, so both C and D run, in the order they were added.",
        },
        {
          q: "script.js is loaded in the <head> without defer. Why does the line in script.js throw \"Cannot read properties of null\"?\n```html\n<head>\n  <script src=\"script.js\"></script>\n</head>\n<body>\n  <button id=\"go\">Go</button>\n</body>\n```\n```javascript\ndocument.getElementById(\"go\").addEventListener(\"click\", start);\n```",
          options: ["The script runs before the button exists, so getElementById returns null", "getElementById needs a # before the id", "addEventListener only works on links, not buttons", "Ids must be written in capital letters"],
          answer: 0,
          level: 'medium',
          why: "The browser runs the script as soon as it reaches it, before the body is read, so no element with id go exists yet. Moving the script to the end of the body or adding defer fixes it.",
        },
        {
          q: "The div starts as <div class=\"box\">. What is logged?\n```javascript\nconst box = document.querySelector(\".box\");\nbox.classList.toggle(\"open\");\nbox.classList.toggle(\"open\");\nbox.classList.toggle(\"dark\");\nconsole.log(box.className);\n```",
          options: ["box open dark", "dark", "box dark", "box"],
          answer: 2,
          level: 'medium',
          why: "toggle adds a class if it is missing and removes it if it is there. open is added then removed again, dark is added once, so the classes are \"box dark\".",
        },
        {
          q: "Which line correctly makes a div's background yellow from JavaScript?",
          options: ["div.style.background-color = \"yellow\";", "div.css.backgroundColor = \"yellow\";", "div.style = backgroundColor(\"yellow\");", "div.style.backgroundColor = \"yellow\";"],
          answer: 3,
          level: 'medium',
          why: "In the style object, CSS names with a hyphen are written in camelCase, so background-color becomes backgroundColor. With a hyphen, JavaScript reads it as a minus sign and the line is a syntax error.",
        },
        {
          q: "What is logged?\n```html\n<ul id=\"a\"><li id=\"x\">X</li></ul>\n<ul id=\"b\"></ul>\n```\n```javascript\nconst x = document.getElementById(\"x\");\ndocument.getElementById(\"b\").appendChild(x);\nconsole.log(document.querySelectorAll(\"li\").length);\n```",
          options: ["2", "1", "0", "Nothing, an error is thrown because x already has a parent"],
          answer: 1,
          level: 'hard',
          why: "appendChild moves an element that is already on the page; it does not copy it. The li leaves list a and goes into list b, so there is still only 1 li.",
        },
        {
          q: "The page starts with one <ul> holding two <li> items. What is logged?\n```javascript\nconst live = document.getElementsByTagName(\"li\");\nconst fixed = document.querySelectorAll(\"li\");\ndocument.querySelector(\"ul\").appendChild(document.createElement(\"li\"));\nconsole.log(live.length, fixed.length);\n```",
          options: ["3 2", "3 3", "2 2", "2 3"],
          answer: 0,
          level: 'hard',
          why: "getElementsByTagName returns a live HTMLCollection that updates when the page changes, so it now has 3. querySelectorAll returns a static NodeList taken at the moment it ran, so it still has 2.",
        },
        {
          q: "After this code runs, the user clicks the item \"One\". What happens?\n```javascript\nconst list = document.getElementById(\"list\");\nconst first = document.createElement(\"li\");\nfirst.textContent = \"One\";\nfirst.addEventListener(\"click\", () => alert(\"clicked\"));\nlist.appendChild(first);\nlist.innerHTML += \"<li>Two</li>\";\n```",
          options: ["The alert shows once", "The alert shows twice, once for each item", "An error appears in the console", "Nothing, because innerHTML += rebuilt the list and the new One item has no listener"],
          answer: 3,
          level: 'hard',
          why: "list.innerHTML += ... reads the list as HTML text, adds to it and builds brand new elements from that text. The original li with the listener is thrown away; use appendChild or insertAdjacentHTML to keep it.",
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'html_css_js',
      title: 'Daily Study To-Do List',
      difficulty: 'easy',
      points: 100,
      autoWeight: 60,
      description: `Build a small to-do list a CodeBegun student can use to plan the day's study. The page (index.html) and a little CSS are ready. Your job is to make it work with JavaScript in script.js.

1. When the Add button is clicked (use addEventListener), read the text in the input box. If it is empty, do nothing.

2. Make a new li with document.createElement, put the task text inside it with textContent (not innerHTML), and add it to the empty list with id "task-list" using appendChild. Then clear the input box.

3. Clicking the task text marks it as done: toggle a class called "done" with classList. Style .done in style.css with a line through the text and the colour #6c757d.

4. Each task has its own Delete button. Clicking it removes that li from the page with remove().

5. Keep the line with id "count" up to date, for example "2 task(s) left" (done tasks do not count).

6. Show the study banner image at the top of the card, above the heading, at the full width of the card.

Image to use: "Study banner". Copy its link from the Design tab → Images to use.

Keep the heading "My Study Tasks" as it is.`,
      starter: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Study To-Do</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <main class="app">
    <!-- Paste the "Study banner" link from the Design tab → Images to use -->
    <img src="" alt="">
    <h1>My Study Tasks</h1>
    <div class="add-row">
      <input type="text" id="task-input" placeholder="e.g. Revise arrays">
      <button id="add-btn">Add</button>
    </div>
    <ul id="task-list"></ul>
    <p id="count">0 task(s) left</p>
  </main>
  <script src="script.js"></script>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  font-family: Arial, sans-serif;
  background: #f4f6fb;
  margin: 0;
}

.app {
  max-width: 420px;
  margin: 40px auto;
  background: #ffffff;
  padding: 24px;
  border-radius: 10px;
}

/* TODO: style the list items, the Delete buttons and the finished tasks */
`,
        },
        {
          name: 'script.js',
          code: `const input = document.getElementById("task-input");
const addBtn = document.getElementById("add-btn");
const list = document.getElementById("task-list");
const count = document.getElementById("count");

// TODO 1: when the Add button is clicked, read the input and skip empty text
// TODO 2: build a new list item holding the task text and put it in the list
// TODO 3: clicking the task text marks it finished (and clicking again un-marks it)
// TODO 4: give every task its own Delete button that takes the task off the page
// TODO 5: keep the "task(s) left" line correct after every change
`,
        },
      ],
      solution: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Study To-Do</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <main class="app">
    <img class="banner" src="{{img:banner}}" alt="Study checklist with books and a cup of tea">
    <h1>My Study Tasks</h1>
    <div class="add-row">
      <input type="text" id="task-input" placeholder="e.g. Revise arrays">
      <button id="add-btn">Add</button>
    </div>
    <ul id="task-list"></ul>
    <p id="count">0 task(s) left</p>
  </main>
  <script src="script.js"></script>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  font-family: Arial, sans-serif;
  background: #f4f6fb;
  margin: 0;
}

.app {
  max-width: 420px;
  margin: 40px auto;
  background: #ffffff;
  padding: 24px;
  border-radius: 10px;
}

.banner {
  display: block;
  width: 100%;
  border-radius: 8px;
  margin-bottom: 12px;
}

.add-row {
  display: flex;
  gap: 8px;
}

.add-row input {
  flex: 1;
  padding: 8px;
}

#task-list {
  list-style: none;
  padding: 0;
}

#task-list li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 0;
  border-bottom: 1px solid #e5e7eb;
}

#task-list li span {
  cursor: pointer;
}

.done span {
  text-decoration: line-through;
  color: #6c757d;
}

.delete-btn {
  background: #dc3545;
  color: #ffffff;
  border: none;
  border-radius: 4px;
  padding: 4px 10px;
  cursor: pointer;
}
`,
        },
        {
          name: 'script.js',
          code: `const input = document.getElementById("task-input");
const addBtn = document.getElementById("add-btn");
const list = document.getElementById("task-list");
const count = document.getElementById("count");

function updateCount() {
  const left = list.querySelectorAll("li:not(.done)").length;
  count.textContent = left + " task(s) left";
}

function addTask() {
  const text = input.value.trim();
  if (text === "") return;

  const li = document.createElement("li");

  const span = document.createElement("span");
  span.textContent = text;
  span.addEventListener("click", function () {
    li.classList.toggle("done");
    updateCount();
  });

  const del = document.createElement("button");
  del.textContent = "Delete";
  del.className = "delete-btn";
  del.addEventListener("click", function () {
    li.remove();
    updateCount();
  });

  li.appendChild(span);
  li.appendChild(del);
  list.appendChild(li);

  input.value = "";
  input.focus();
  updateCount();
}

addBtn.addEventListener("click", addTask);
updateCount();
`,
        },
      ],
      images: [
        { key: 'banner', file: 'dom-events-study-header.svg', name: 'Study banner', note: 'Full width at the top of the card, above the heading.' },
      ],
      checks: [
        { text: 'The Add button is wired up with addEventListener', kind: 'source', value: 'addEventListener', points: 2 },
        { text: 'New tasks are built with document.createElement', kind: 'source', value: 'createElement', points: 2 },
        { text: 'Tasks are added to the list with appendChild', kind: 'source', value: 'appendChild', points: 2 },
        { text: 'Task text is set with textContent', kind: 'source', value: 'textContent', points: 2 },
        { text: 'Done is toggled with classList', kind: 'source', value: 'classList', points: 2 },
        { text: 'Deleting a task uses remove()', kind: 'source', value: 'remove()', points: 2 },
        { text: 'Finished tasks are grey #6c757d', kind: 'color', value: '#6c757d', points: 1 },
        { text: 'The page has the empty task list with id task-list', kind: 'element', selector: 'ul#task-list', points: 1 },
        { text: 'Uses the Study banner image from the Design tab', kind: 'image', value: '{{img:banner}}', points: 1 },
      ],
      rubric: [
        { criterion: 'It really works', description: 'Adding, marking done, un-marking and deleting all work in the browser; empty text is ignored; the count is always right.', points: 20 },
        { criterion: 'Safe DOM code', description: 'Uses createElement and textContent instead of building HTML strings; elements are looked up once and reused.', points: 10 },
        { criterion: 'Clean, usable UI', description: 'Tasks line up neatly, Delete buttons are clear, done tasks are easy to tell apart.', points: 10 },
      ],
      hints: [
        'Create the Delete button inside the same function that creates the li, so its click listener can simply call li.remove().',
        'list.querySelectorAll("li:not(.done)").length gives the number of tasks that are not finished.',
        'Use input.value.trim() so a task made only of spaces is treated as empty.',
      ],
    },
  },

  // ───────────────────────────── CALLBACKS & TIMERS ─────────────────────────────
  {
    code: 'CALLBACKS_TIMERS',
    title: 'Callbacks & Schedulers',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "In JavaScript, what is a callback?",
          options: ["A function passed to another function, to be called by it later", "A function that always calls itself", "A variable that stores the last returned value", "A function that can only run once a page has fully loaded"],
          answer: 0,
          level: 'easy',
          why: "A callback is just a function handed to another function, which decides when to call it, as in setTimeout(fn, 1000) or button.addEventListener(\"click\", fn). A function calling itself is recursion, not a callback.",
        },
        {
          q: "In setTimeout(showMessage, 1500), what unit is 1500 measured in?",
          options: ["Seconds", "Milliseconds", "Minutes", "Clock ticks of the processor"],
          answer: 1,
          level: 'easy',
          why: "Timer delays are in milliseconds, so 1500 means about 1.5 seconds. Writing 3 for three seconds is a common mistake; it means 3 milliseconds.",
        },
        {
          q: "Which function is meant to stop a repeating timer started with setInterval?",
          options: ["stopInterval(id)", "setInterval(null)", "clearInterval(id)", "id.stop()"],
          answer: 2,
          level: 'easy',
          why: "clearInterval takes the ID that setInterval returned and stops it. stopInterval and id.stop() do not exist, and setInterval(null) just tries to start a new timer.",
        },
        {
          q: "In a browser, what does setTimeout return?",
          options: ["The value that the callback returns", "A Promise", "undefined", "A number: the timer ID"],
          answer: 3,
          level: 'easy',
          why: "setTimeout returns a timer ID number straight away, before the callback has run. You keep it so you can cancel the timer later with clearTimeout(id).",
        },
        {
          q: "What does setTimeout(sayHi, 2000) do?",
          options: ["Runs sayHi once, after about 2 seconds", "Runs sayHi every 2 seconds", "Freezes the page for 2 seconds and then runs sayHi", "Runs sayHi 2000 times"],
          answer: 0,
          level: 'easy',
          why: "setTimeout runs its callback once after the delay, and the page keeps working while it waits. Repeating every 2 seconds is what setInterval does.",
        },
        {
          q: "The message is logged immediately instead of after one second. Why?\n```javascript\nfunction greet() {\n  console.log(\"Welcome to CodeBegun\");\n}\nsetTimeout(greet(), 1000);\n```",
          options: ["1000 is too small a delay for setTimeout", "greet() calls the function right now and passes its result (undefined) to setTimeout; it should be setTimeout(greet, 1000)", "Functions declared with the function keyword cannot be callbacks", "setTimeout only accepts arrow functions"],
          answer: 1,
          level: 'medium',
          why: "The brackets call greet at once. To hand over the function itself, pass its name without brackets, or wrap it: setTimeout(() => greet(), 1000).",
        },
        {
          q: "What is the order of the output?\n```javascript\nconsole.log(\"A\");\nsetTimeout(() => console.log(\"B\"), 0);\nconsole.log(\"C\");\n```",
          options: ["A B C", "B A C", "A C B", "A C, and B is never logged"],
          answer: 2,
          level: 'medium',
          why: "Even with 0 ms, the callback is queued and only runs after the current code has finished, so C comes before B. It does still run, just later.",
        },
        {
          q: "What is logged in total?\n```javascript\nlet n = 0;\nconst id = setInterval(() => {\n  n++;\n  console.log(n);\n  if (n === 3) clearInterval(id);\n}, 1000);\n```",
          options: ["0 1 2", "1 2 3 4", "1, then nothing more", "1 2 3, one number per second, then it stops"],
          answer: 3,
          level: 'medium',
          why: "Each tick adds 1 and logs it; on the third tick n is 3 and clearInterval stops the timer. The interval uses id when the callback runs a second later, so id is already set.",
        },
        {
          q: "What is logged?\n```javascript\nconst t = setTimeout(() => console.log(\"Hello\"), 3000);\nclearTimeout(t);\nconsole.log(\"Bye\");\n```",
          options: ["Only Bye", "Bye, then Hello after 3 seconds", "Hello, then Bye", "Nothing, clearTimeout stops the whole script"],
          answer: 0,
          level: 'medium',
          why: "clearTimeout cancels the timer before its 3 seconds are up, so Hello never runs. It cancels only that timer; the next line still runs and logs Bye.",
        },
        {
          q: "What is logged?\n```javascript\nfunction calc(a, b, op) {\n  return op(a, b);\n}\nconsole.log(calc(6, 3, (x, y) => x - y));\n```",
          options: ["9", "3", "undefined", "An error, because op is not a function"],
          answer: 1,
          level: 'medium',
          why: "The arrow function is passed in as op, and calc calls it with 6 and 3, giving 6 - 3 = 3. Passing functions as arguments like this is exactly what a callback is.",
        },
        {
          q: "Why does a callback passed to setTimeout(fn, 0) still not run immediately?",
          options: ["Browsers always add at least one full second to every timer", "A delay of 0 is not allowed, so the browser changes it to 1000", "The callback is put in a queue and only runs after the code that is running now has finished", "The callback runs at once, but its console output is delayed"],
          answer: 2,
          level: 'medium',
          why: "JavaScript runs one piece of code at a time. Timer callbacks wait in a queue until the current code finishes and the engine is free, so a 0 ms delay means \"as soon as possible after this\", not \"now\".",
        },
        {
          q: "What is the order of the output?\n```javascript\nsetTimeout(() => console.log(\"1\"), 200);\nsetTimeout(() => console.log(\"2\"), 100);\nsetTimeout(() => console.log(\"3\"), 0);\n```",
          options: ["1 2 3", "3 1 2", "2 3 1", "3 2 1"],
          answer: 3,
          level: 'medium',
          why: "Timers fire in order of when they are due, not the order they were written. The 0 ms one is due first, then 100 ms, then 200 ms.",
        },
        {
          q: "What is logged?\n```javascript\nfor (var i = 1; i <= 3; i++) {\n  setTimeout(() => console.log(i), 100);\n}\n```",
          options: ["4 4 4", "1 2 3", "3 3 3", "0 1 2"],
          answer: 0,
          level: 'hard',
          why: "var gives one shared i for the whole loop. The callbacks run after the loop has ended, when i has become 4. With let, each loop round gets its own i and you would see 1 2 3.",
        },
        {
          q: "What happens?\n```javascript\nconst start = Date.now();\nsetTimeout(() => console.log(\"timer\"), 100);\nwhile (Date.now() - start < 1000) {}\nconsole.log(\"loop done\");\n```",
          options: ["timer after 100 ms, then loop done after 1 second", "loop done, then timer about 1 second after the start, not after 100 ms", "loop done only; the timer is skipped because it was late", "timer and loop done at exactly the same moment"],
          answer: 1,
          level: 'hard',
          why: "The busy while loop keeps the engine occupied for a full second, and a timer callback cannot interrupt running code. The delay is only a minimum, so timer runs late, right after loop done.",
        },
        {
          q: "A student clicks Start twice and then Stop once. What happens?\n```javascript\nlet id;\nstartBtn.addEventListener(\"click\", () => {\n  id = setInterval(tick, 1000);\n});\nstopBtn.addEventListener(\"click\", () => {\n  clearInterval(id);\n});\n```",
          options: ["tick stops completely", "tick runs twice per second for ever, even after Stop", "tick keeps running once per second, because the first interval's ID was overwritten and never cleared", "The second Start click is ignored automatically"],
          answer: 2,
          level: 'hard',
          why: "Each click starts a new interval; the second one replaces the stored ID, so Stop clears only the second timer. The fix is to ignore Start while a timer is running, for example if (id) return;.",
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'html_css_js',
      title: 'Exam Countdown Timer',
      difficulty: 'medium',
      points: 100,
      autoWeight: 60,
      description: `CodeBegun runs timed weekly tests. Build the countdown clock the trainer shows on the projector. The page and basic styles are ready; you write the timer logic in script.js.

1. The trainer types the number of minutes in the box and clicks Start (use addEventListener). The time is shown in the display as MM:SS, for example 04:05. Use padStart to add the leading zero.

2. Count down one second at a time with setInterval. Clicking Start again while the timer is running must not start a second timer.

3. Stop pauses the countdown with clearInterval. Start then continues from where it stopped. Reset stops the timer and shows 00:00 again.

4. In the last 10 seconds the display turns red: add a class called "warning" with classList and give it the colour #dc3545 in style.css.

5. When the time reaches 00:00, stop the timer and show "Time's up!" in the status line. Then use setTimeout to change the status back to "Ready" after 3 seconds.

6. Show the exam banner image above the heading, and the small alarm clock icon just before the status line.

Images to use: "Exam banner" and "Alarm clock icon". Copy their links from the Design tab → Images to use.`,
      starter: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Exam Countdown</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <main class="clock">
    <!-- Paste the "Exam banner" link from the Design tab → Images to use -->
    <img src="" alt="">
    <h1>Exam Countdown</h1>
    <label for="minutes">Minutes</label>
    <input type="number" id="minutes" value="1" min="1">
    <p id="display">00:00</p>
    <div class="buttons">
      <button id="start">Start</button>
      <button id="stop">Stop</button>
      <button id="reset">Reset</button>
    </div>
    <div class="status-row">
      <!-- Paste the "Alarm clock icon" link from the Design tab → Images to use -->
      <img src="" alt="">
      <p id="status">Ready</p>
    </div>
  </main>
  <script src="script.js"></script>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  font-family: Arial, sans-serif;
  background: #0f172a;
  color: #ffffff;
  margin: 0;
}

.clock {
  max-width: 420px;
  margin: 60px auto;
  text-align: center;
}

#display {
  font-size: 72px;
  font-weight: bold;
  margin: 20px 0;
}

/* TODO: style the buttons and the red last-seconds look */
`,
        },
        {
          name: 'script.js',
          code: `const minutesInput = document.getElementById("minutes");
const display = document.getElementById("display");
const statusLine = document.getElementById("status");
const startBtn = document.getElementById("start");
const stopBtn = document.getElementById("stop");
const resetBtn = document.getElementById("reset");

let secondsLeft = 0;

// TODO 1: write a function that shows secondsLeft as MM:SS in the display
// TODO 2: Start begins counting down once per second (only one timer at a time)
// TODO 3: Stop pauses, Reset goes back to 00:00
// TODO 4: turn the display red in the last 10 seconds
// TODO 5: at zero, stop and show "Time's up!", then go back to "Ready" after 3 seconds
`,
        },
      ],
      solution: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Exam Countdown</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <main class="clock">
    <img class="banner" src="{{img:banner}}" alt="Exam paper and a stopwatch">
    <h1>Exam Countdown</h1>
    <label for="minutes">Minutes</label>
    <input type="number" id="minutes" value="1" min="1">
    <p id="display">00:00</p>
    <div class="buttons">
      <button id="start">Start</button>
      <button id="stop">Stop</button>
      <button id="reset">Reset</button>
    </div>
    <div class="status-row">
      <img class="alarm" src="{{img:alarm}}" alt="Alarm clock">
      <p id="status">Ready</p>
    </div>
  </main>
  <script src="script.js"></script>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  font-family: Arial, sans-serif;
  background: #0f172a;
  color: #ffffff;
  margin: 0;
}

.clock {
  max-width: 420px;
  margin: 60px auto;
  text-align: center;
}

#minutes {
  width: 80px;
  padding: 6px;
  font-size: 16px;
}

#display {
  font-size: 72px;
  font-weight: bold;
  margin: 20px 0;
}

#display.warning {
  color: #dc3545;
}

.buttons button {
  padding: 10px 20px;
  margin: 0 4px;
  font-size: 16px;
  border: none;
  border-radius: 6px;
  background: #359aad;
  color: #ffffff;
  cursor: pointer;
}

.banner {
  display: block;
  width: 100%;
  border-radius: 10px;
}

.status-row {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 10px;
}

.alarm {
  width: 32px;
  height: 32px;
}

#status {
  font-size: 20px;
}
`,
        },
        {
          name: 'script.js',
          code: `const minutesInput = document.getElementById("minutes");
const display = document.getElementById("display");
const statusLine = document.getElementById("status");
const startBtn = document.getElementById("start");
const stopBtn = document.getElementById("stop");
const resetBtn = document.getElementById("reset");

let secondsLeft = 0;
let timerId = null;
let messageId = null;

function show() {
  const m = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const s = String(secondsLeft % 60).padStart(2, "0");
  display.textContent = m + ":" + s;
  display.classList.toggle("warning", secondsLeft > 0 && secondsLeft <= 10);
}

function stopTimer() {
  clearInterval(timerId);
  timerId = null;
}

function tick() {
  secondsLeft--;
  show();
  if (secondsLeft <= 0) {
    stopTimer();
    statusLine.textContent = "Time's up!";
    messageId = setTimeout(function () {
      statusLine.textContent = "Ready";
    }, 3000);
  }
}

startBtn.addEventListener("click", function () {
  if (timerId !== null) return; // already running
  clearTimeout(messageId);
  if (secondsLeft <= 0) {
    const mins = Number(minutesInput.value);
    if (!(mins > 0)) {
      statusLine.textContent = "Enter the minutes first";
      return;
    }
    secondsLeft = Math.round(mins * 60);
  }
  statusLine.textContent = "Running";
  show();
  timerId = setInterval(tick, 1000);
});

stopBtn.addEventListener("click", function () {
  if (timerId === null) return;
  stopTimer();
  statusLine.textContent = "Paused";
});

resetBtn.addEventListener("click", function () {
  stopTimer();
  clearTimeout(messageId);
  secondsLeft = 0;
  show();
  statusLine.textContent = "Ready";
});

show();
`,
        },
      ],
      images: [
        { key: 'banner', file: 'callbacks-timers-exam-banner.svg', name: 'Exam banner', note: 'Full width above the "Exam Countdown" heading.' },
        { key: 'alarm', file: 'callbacks-timers-alarm-icon.svg', name: 'Alarm clock icon', note: 'About 32px, just before the status line.' },
      ],
      checks: [
        { text: 'The countdown uses setInterval', kind: 'source', value: 'setInterval', points: 3 },
        { text: 'Stop and the end of time use clearInterval', kind: 'source', value: 'clearInterval', points: 3 },
        { text: 'The status goes back to Ready with setTimeout', kind: 'source', value: 'setTimeout', points: 2 },
        { text: 'Buttons are wired up with addEventListener', kind: 'source', value: 'addEventListener', points: 2 },
        { text: 'MM:SS has leading zeros made with padStart', kind: 'source', value: 'padStart', points: 1 },
        { text: 'The last seconds are red #dc3545', kind: 'color', value: '#dc3545', points: 1 },
        { text: 'The page has the time display with id display', kind: 'element', selector: '#display', points: 1 },
        { text: 'Uses the Exam banner image from the Design tab', kind: 'image', value: '{{img:banner}}', points: 1 },
        { text: 'Uses the Alarm clock icon from the Design tab', kind: 'image', value: '{{img:alarm}}', points: 1 },
      ],
      rubric: [
        { criterion: 'Timer behaves correctly', description: 'Counts down exactly once per second, Start never creates a second timer, Stop and Start resume, Reset clears, stops cleanly at 00:00.', points: 20 },
        { criterion: 'Timer IDs handled well', description: 'The interval ID is kept and cleared; the "Ready" timeout is cancelled if a new countdown starts.', points: 10 },
        { criterion: 'Readable from the back of a room', description: 'Large clear digits, obvious buttons, red warning in the last 10 seconds.', points: 10 },
      ],
      hints: [
        'Keep the value from setInterval in a variable that starts as null. If it is not null, a timer is already running, so Start should do nothing.',
        'Minutes are Math.floor(secondsLeft / 60) and seconds are secondsLeft % 60; String(n).padStart(2, "0") turns 5 into "05".',
        'classList.toggle("warning", condition) adds the class when the condition is true and removes it when false.',
      ],
    },
  },

  // ───────────────────────────── EVENT LISTENERS & THE EVENT OBJECT ─────────────────────────────
  {
    code: 'EVENT_LISTENERS',
    title: 'Event Listeners & the Event Object',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "Which event fires on a text box every time its value changes while the user is typing?",
          options: ["input", "change", "submit", "load"],
          answer: 0,
          level: 'easy',
          why: "input fires on every change to the value, letter by letter. change on a text box waits until the user leaves the box (or presses Enter).",
        },
        {
          q: "Inside a click handler, what does event.target refer to?",
          options: ["The handler function itself", "The element on which the event actually happened", "Always the window object", "The element that was clicked before this one"],
          answer: 1,
          level: 'easy',
          why: "event.target is the element where the event started, such as the exact button clicked. It is how one listener can tell which element was used.",
        },
        {
          q: "In a keydown handler, what is event.key when the user presses the Enter key?",
          options: ["\"13\"", "\"\\n\"", "\"Enter\"", "\"Return\""],
          answer: 2,
          level: 'easy',
          why: "event.key gives the key's name, and for Enter it is \"Enter\" with a capital E. 13 is the old keyCode number, which is deprecated.",
        },
        {
          q: "What does event.preventDefault() do in a form's submit listener?",
          options: ["Stops other listeners on the form from running", "Deletes the form from the page", "Stops the event from reaching parent elements", "Stops the browser's own action, here sending the form and reloading the page"],
          answer: 3,
          level: 'easy',
          why: "preventDefault cancels the browser's default action, so the page does not reload and your JavaScript can handle the data. Stopping the event from reaching parents is stopPropagation, a different method.",
        },
        {
          q: "Which line correctly runs the function handleClick when btn is clicked?",
          options: ["btn.addEventListener(\"click\", handleClick);", "btn.addEventListener(\"onclick\", handleClick);", "btn.addEventListener(handleClick, \"click\");", "btn.addEventListener(\"click\", handleClick());"],
          answer: 0,
          level: 'easy',
          why: "addEventListener takes the event name without \"on\" first, then the function itself. handleClick() would call the function immediately and pass its result instead.",
        },
        {
          q: "The user clicks the button. What is logged?\n```html\n<div id=\"outer\">\n  <button id=\"inner\">Click</button>\n</div>\n```\n```javascript\ndocument.getElementById(\"outer\").addEventListener(\"click\", () => console.log(\"outer\"));\ndocument.getElementById(\"inner\").addEventListener(\"click\", () => console.log(\"inner\"));\n```",
          options: ["outer, then inner", "inner, then outer", "Only inner", "Only outer"],
          answer: 1,
          level: 'medium',
          why: "The click happens on the button first and then bubbles up to its parents, so inner logs before outer. Both run because nothing stops the bubbling.",
        },
        {
          q: "Same page as before, but the button's listener changes. The user clicks the button. What is logged?\n```javascript\ndocument.getElementById(\"outer\").addEventListener(\"click\", () => console.log(\"outer\"));\ndocument.getElementById(\"inner\").addEventListener(\"click\", (e) => {\n  e.stopPropagation();\n  console.log(\"inner\");\n});\n```",
          options: ["inner, then outer", "Only outer", "Only inner", "Nothing, because the event is stopped"],
          answer: 2,
          level: 'medium',
          why: "stopPropagation stops the event from bubbling to the div, so the outer listener never hears it. The button's own listener still finishes, so inner is logged.",
        },
        {
          q: "Why does the click still log \"hi\" after this code?\n```javascript\nbtn.addEventListener(\"click\", () => console.log(\"hi\"));\nbtn.removeEventListener(\"click\", () => console.log(\"hi\"));\n```",
          options: ["removeEventListener only works on keyboard events", "removeEventListener must be called before addEventListener", "The event name must be \"onclick\" when removing", "The two arrow functions are different function objects, so the one that was added is never removed"],
          answer: 3,
          level: 'medium',
          why: "removeEventListener needs the very same function that was added. Two arrow functions that look the same are still two different functions, so store the handler in a named function or variable and pass it to both calls.",
        },
        {
          q: "The focus is in the box and the user presses and releases the A key once. What is logged?\n```javascript\nfunction show(e) {\n  console.log(e.type);\n}\nbox.addEventListener(\"keydown\", show);\nbox.addEventListener(\"keyup\", show);\n```",
          options: ["keydown, then keyup", "keyup, then keydown", "Only keydown", "a, then a"],
          answer: 0,
          level: 'medium',
          why: "keydown fires when the key goes down and keyup when it is released, and event.type holds the event's name. To get \"a\" you would log e.key instead.",
        },
        {
          q: "A text box has a \"change\" listener. When does it fire?",
          options: ["On every key the user presses", "After the value has been changed and the box loses focus (or Enter is pressed)", "As soon as the box gets focus", "Only once, when the page loads"],
          answer: 1,
          level: 'medium',
          why: "For text boxes, change waits until the user commits the new value by leaving the box. For a live update on every keystroke, use the input event.",
        },
        {
          q: "The user clicks on \"Coffee\". What is logged?\n```html\n<ul id=\"menu\">\n  <li>Tea</li>\n  <li>Coffee</li>\n</ul>\n```\n```javascript\ndocument.getElementById(\"menu\").addEventListener(\"click\", (e) => {\n  console.log(e.target.textContent);\n});\n```",
          options: ["menu", "Tea and Coffee together", "Coffee", "undefined"],
          answer: 2,
          level: 'medium',
          why: "The listener is on the ul, but the click started on the Coffee li, and e.target is that li. e.currentTarget would be the ul, whose text holds both items.",
        },
        {
          q: "What does e.preventDefault() achieve in this shortcut?\n```javascript\ndocument.addEventListener(\"keydown\", (e) => {\n  if (e.ctrlKey && e.key === \"s\") {\n    e.preventDefault();\n    saveNotes();\n  }\n});\n```",
          options: ["It stops saveNotes from running twice", "It stops other keys from working on the page", "It removes the keydown listener after the first use", "It stops the browser's own Save Page dialog, so only saveNotes runs"],
          answer: 3,
          level: 'medium',
          why: "Ctrl+S normally makes the browser save the web page. preventDefault cancels that default action for this one key press; other keys and later presses still work.",
        },
        {
          q: "The user clicks right on the word \"Buy\". What is logged?\n```html\n<button id=\"buy\"><span>Buy</span> now</button>\n```\n```javascript\ndocument.getElementById(\"buy\").addEventListener(\"click\", (e) => {\n  console.log(e.target.tagName, e.currentTarget.tagName);\n});\n```",
          options: ["SPAN BUTTON", "BUTTON BUTTON", "BUTTON SPAN", "SPAN SPAN"],
          answer: 0,
          level: 'hard',
          why: "e.target is the innermost element clicked, the span. e.currentTarget is the element whose listener is running, the button. This is why code inside a button sometimes gets the span instead of the button.",
        },
        {
          q: "The user clicks the link. What happens?\n```html\n<div id=\"box\">\n  <a href=\"https://example.com\" id=\"link\">Go</a>\n</div>\n```\n```javascript\ndocument.getElementById(\"link\").addEventListener(\"click\", (e) => {\n  e.preventDefault();\n  console.log(\"link\");\n});\ndocument.getElementById(\"box\").addEventListener(\"click\", () => console.log(\"box\"));\n```",
          options: ["link is logged, the box listener does not run, and the page does not open", "link and then box are logged, and the browser stays on the page", "link is logged and then the browser opens example.com", "Only box is logged"],
          answer: 1,
          level: 'hard',
          why: "preventDefault only cancels the browser's action (following the link); it does not stop bubbling, so the div still hears the click. Stopping the bubbling would need stopPropagation.",
        },
        {
          q: "The user clicks the button four times. What is logged in total?\n```javascript\nlet count = 0;\nfunction onClick() {\n  count++;\n  console.log(count);\n  if (count === 2) btn.removeEventListener(\"click\", onClick);\n}\nbtn.addEventListener(\"click\", onClick);\n```",
          options: ["1 2 3 4", "1", "1 2", "Nothing, because a listener cannot remove itself"],
          answer: 2,
          level: 'hard',
          why: "On the second click the handler removes itself, and because the same named function is passed, the removal works. Clicks three and four find no listener.",
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'html_css_js',
      title: 'Live Post Box with Character Counter',
      difficulty: 'medium',
      points: 100,
      autoWeight: 60,
      description: `Build the "Share your progress" box for the CodeBegun student wall. The HTML form is ready. You make it react to the keyboard and the mouse in script.js. Name the parameter of your handler functions event.

1. As the student types, update the counter on every input event, for example "37 / 140". Read the text with event.target in that handler.

2. When there are more than 140 characters, the counter turns red: toggle a class called "over" with classList and give it the colour #dc3545 in style.css. A post that is too long must not be added.

3. The form must not reload the page. In its submit listener call event.preventDefault(), then add the text as a new item at the top of the list with id "posts" and clear the box.

4. Listen for keydown on the text box. Show the last key pressed in the line with id "last-key" using event.key. Escape clears the box; Ctrl+Enter posts it.

5. Show the student's photo as a small round picture next to the "Share your progress" heading.

Image to use: "Student photo". Copy its link from the Design tab → Images to use.

Keep the form with id "post-form" as it is.`,
      starter: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Student Wall</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <main class="wall">
    <div class="wall-head">
      <!-- Paste the "Student photo" link from the Design tab → Images to use -->
      <img src="" alt="">
      <h1>Share your progress</h1>
    </div>
    <form id="post-form">
      <textarea id="message" rows="4" placeholder="What did you learn today?"></textarea>
      <div class="row">
        <span id="counter">0 / 140</span>
        <button type="submit">Post</button>
      </div>
    </form>
    <p id="last-key">Last key: none</p>
    <ul id="posts"></ul>
  </main>
  <script src="script.js"></script>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  font-family: Arial, sans-serif;
  background: #f4f6fb;
  margin: 0;
}

.wall {
  max-width: 520px;
  margin: 40px auto;
  background: #ffffff;
  padding: 24px;
  border-radius: 10px;
}

textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 10px;
  font-size: 15px;
}

/* TODO: style the counter row, the too-long counter and the posts */
`,
        },
        {
          name: 'script.js',
          code: `const form = document.getElementById("post-form");
const box = document.getElementById("message");
const counter = document.getElementById("counter");
const lastKey = document.getElementById("last-key");
const posts = document.getElementById("posts");
const LIMIT = 140;

// TODO 1: update the counter while the student types
// TODO 2: show the counter in red when the text is longer than LIMIT
// TODO 3: posting the form must not reload the page; add the post to the top of the list
// TODO 4: show the last key pressed; Escape clears the box, Ctrl+Enter posts
`,
        },
      ],
      solution: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Student Wall</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <main class="wall">
    <div class="wall-head">
      <img class="avatar" src="{{img:avatar}}" alt="Student photo">
      <h1>Share your progress</h1>
    </div>
    <form id="post-form">
      <textarea id="message" rows="4" placeholder="What did you learn today?"></textarea>
      <div class="row">
        <span id="counter">0 / 140</span>
        <button type="submit">Post</button>
      </div>
    </form>
    <p id="last-key">Last key: none</p>
    <ul id="posts"></ul>
  </main>
  <script src="script.js"></script>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  font-family: Arial, sans-serif;
  background: #f4f6fb;
  margin: 0;
}

.wall {
  max-width: 520px;
  margin: 40px auto;
  background: #ffffff;
  padding: 24px;
  border-radius: 10px;
}

textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 10px;
  font-size: 15px;
}

.wall-head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.avatar {
  width: 48px;
  height: 48px;
  border-radius: 50%;
}

.row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 8px;
}

#counter {
  color: #555555;
}

#counter.over {
  color: #dc3545;
  font-weight: bold;
}

.row button {
  background: #051d64;
  color: #ffffff;
  border: none;
  border-radius: 6px;
  padding: 8px 18px;
  cursor: pointer;
}

#last-key {
  color: #6c757d;
  font-size: 14px;
}

#posts {
  list-style: none;
  padding: 0;
}

#posts li {
  background: #eef6f8;
  border-left: 4px solid #359aad;
  padding: 10px;
  margin-bottom: 8px;
  border-radius: 4px;
}
`,
        },
        {
          name: 'script.js',
          code: `const form = document.getElementById("post-form");
const box = document.getElementById("message");
const counter = document.getElementById("counter");
const lastKey = document.getElementById("last-key");
const posts = document.getElementById("posts");
const LIMIT = 140;

function updateCounter(text) {
  counter.textContent = text.length + " / " + LIMIT;
  counter.classList.toggle("over", text.length > LIMIT);
}

function addPost() {
  const text = box.value.trim();
  if (text === "" || text.length > LIMIT) return;
  const li = document.createElement("li");
  li.textContent = text;
  posts.prepend(li);
  box.value = "";
  updateCounter("");
}

box.addEventListener("input", function (event) {
  updateCounter(event.target.value);
});

box.addEventListener("keydown", function (event) {
  lastKey.textContent = "Last key: " + event.key;
  if (event.key === "Escape") {
    box.value = "";
    updateCounter("");
  } else if (event.key === "Enter" && event.ctrlKey) {
    event.preventDefault();
    addPost();
  }
});

form.addEventListener("submit", function (event) {
  event.preventDefault();
  addPost();
});
`,
        },
      ],
      images: [
        { key: 'avatar', file: 'event-listeners-student-avatar.svg', name: 'Student photo', note: 'A small round picture (about 48px) next to the heading.' },
      ],
      checks: [
        { text: 'Listeners are added with addEventListener', kind: 'source', value: 'addEventListener', points: 1 },
        { text: 'The typed text is read with event.target', kind: 'source', value: 'event.target', points: 2 },
        { text: 'The pressed key is read with event.key', kind: 'source', value: 'event.key', points: 2 },
        { text: 'The form stops the page reload with preventDefault', kind: 'source', value: 'preventDefault', points: 2 },
        { text: 'The text box listens for keydown', kind: 'source', value: 'keydown', points: 2 },
        { text: 'The too-long state is toggled with classList', kind: 'source', value: 'classList', points: 1 },
        { text: 'A too-long counter is red #dc3545', kind: 'color', value: '#dc3545', points: 1 },
        { text: 'The page has the form with id post-form', kind: 'element', selector: 'form#post-form', points: 1 },
        { text: 'Uses the Student photo image from the Design tab', kind: 'image', value: '{{img:avatar}}', points: 1 },
      ],
      rubric: [
        { criterion: 'Every event works', description: 'Counter updates on each keystroke, turns red past 140, posting never reloads the page, Escape and Ctrl+Enter behave as asked, last key is shown.', points: 20 },
        { criterion: 'Right event for the job', description: 'Uses input for live counting, submit (not just a button click) for posting, keydown for shortcuts; no repeated code between Post and Ctrl+Enter.', points: 10 },
        { criterion: 'Neat wall', description: 'Posts are readable, newest first, counter and button sit tidily under the box.', points: 10 },
      ],
      hints: [
        'Write one addPost function and call it from both the submit listener and the Ctrl+Enter branch.',
        'event.ctrlKey is true while the Ctrl key is held, so check event.key === "Enter" && event.ctrlKey.',
        'list.prepend(li) puts the new item at the top of the list.',
      ],
    },
  },

  // ───────────────────────────── HTTP BASICS ─────────────────────────────
  {
    code: 'HTTP_BASICS',
    title: 'HTTP Basics: Protocols, Requests & Responses',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "What is the main difference between HTTP and HTTPS?",
          options: ["HTTPS encrypts the data between the browser and the server using TLS; HTTP sends it as readable text", "HTTPS is faster because it skips headers", "HTTP can only send text, while HTTPS can also send images", "HTTPS works only for login pages"],
          answer: 0,
          level: 'easy',
          why: "HTTPS is HTTP sent through an encrypted TLS connection, so people on the network cannot read or change it. Both carry any kind of content, and HTTPS should be used for every page.",
        },
        {
          q: "Which HTTP method is normally used just to fetch a page or data without changing anything on the server?",
          options: ["POST", "GET", "DELETE", "PUT"],
          answer: 1,
          level: 'easy',
          why: "GET asks the server to send something back and should not change data. POST, PUT and DELETE are used to create, replace or remove things.",
        },
        {
          q: "What does the status code 404 mean?",
          options: ["The server crashed", "The request worked", "The server could not find the requested resource", "The user must log in first"],
          answer: 2,
          level: 'easy',
          why: "404 Not Found means the server has nothing at that URL. A server crash is a 5xx code and \"log in first\" is 401.",
        },
        {
          q: "In this URL, which part is the query string?\n```text\nhttps://www.codebegun.com:443/courses?batch=java#fees\n```",
          options: ["/courses", ":443", "#fees", "?batch=java"],
          answer: 3,
          level: 'easy',
          why: "The query string starts with ? and holds name=value pairs sent to the server. /courses is the path, :443 the port and #fees the fragment, which stays in the browser.",
        },
        {
          q: "Which Chrome DevTools tab lists every request the page makes, with its method, status and size?",
          options: ["Network", "Elements", "Console", "Sources"],
          answer: 0,
          level: 'easy',
          why: "The Network tab records each request and response. Elements shows the page's HTML, Console shows logs and errors, and Sources shows the files' code.",
        },
        {
          q: "What does it mean that HTTP is \"stateless\"?",
          options: ["The server never stores anything in a database", "Each request stands alone; the server does not remember earlier requests unless something like a cookie or token is sent again", "A request can only be sent once per page", "HTTP does not use status codes"],
          answer: 1,
          level: 'medium',
          why: "On its own, HTTP treats every request as new. Logins work because the browser sends a cookie or token with each request so the server can recognise the user; servers can still use databases.",
        },
        {
          q: "The server's code crashes with an unexpected error while handling a request. Which status code is it most likely to send?",
          options: ["201 Created", "404 Not Found", "500 Internal Server Error", "301 Moved Permanently"],
          answer: 2,
          level: 'medium',
          why: "5xx codes mean the server failed, and 500 is the general \"something broke on our side\". 4xx codes are for mistakes in the request, such as a wrong URL.",
        },
        {
          q: "What are the three parts of this request line?\n```text\nGET /api/courses?level=1 HTTP/1.1\n```",
          options: ["Host, port and method", "Status code, reason and version", "Header, body and cookie", "Method, request target (path with query) and HTTP version"],
          answer: 3,
          level: 'medium',
          why: "A request starts with the method, then the path being asked for, then the HTTP version. A status code and reason belong to the first line of a response, not a request.",
        },
        {
          q: "An admin sends a full, new record to replace student 42's existing details. Which method fits this best?",
          options: ["PUT", "GET", "DELETE", "HEAD"],
          answer: 0,
          level: 'medium',
          why: "PUT replaces the resource at a URL such as /students/42 with the data sent. GET and HEAD only read, and DELETE removes it.",
        },
        {
          q: "A response has the header Content-Type: application/json. What does that tell the browser?",
          options: ["The request must be sent again as JSON", "The response body is JSON data", "The response has no body", "The page must be shown in a new tab"],
          answer: 1,
          level: 'medium',
          why: "Content-Type describes what the body contains, so the code knows to read it as JSON. A page's HTML would come with text/html instead.",
        },
        {
          q: "In the Network tab, a CSS file shows status 304 Not Modified. What does that mean?",
          options: ["The file was deleted from the server", "The browser is not allowed to load the file", "The browser's cached copy is still current, so the server sent no new body", "The file was moved to a new URL"],
          answer: 2,
          level: 'medium',
          why: "The browser asked \"has this changed since my copy?\" and the server said no, so the browser uses its cached file. A file moved to a new URL would be a 301 or 302 redirect.",
        },
        {
          q: "A response comes back with this status and header. What does the browser do?\n```text\nHTTP/1.1 301 Moved Permanently\nLocation: https://www.example.com/new-page\n```",
          options: ["Shows an error page saying the page is missing", "Asks the user whether to continue", "Retries the same URL after a delay", "Automatically requests the URL in the Location header, and may remember the move"],
          answer: 3,
          level: 'medium',
          why: "3xx responses are redirects: the browser follows the Location header on its own. 301 means permanent, so browsers and search engines may cache the new address.",
        },
        {
          q: "A logged-in student calls an admin-only API. The server knows who the student is but refuses the request. Which status code fits best?",
          options: ["403 Forbidden", "401 Unauthorized", "404 Not Found", "400 Bad Request"],
          answer: 0,
          level: 'hard',
          why: "403 means \"I know who you are, but you may not do this\". 401, despite its name, means the user is not logged in or their credentials are missing or invalid.",
        },
        {
          q: "This form is submitted with the name Ravi. Where does the data travel?\n```html\n<form action=\"/search\" method=\"get\">\n  <input name=\"name\">\n  <button>Search</button>\n</form>\n```",
          options: ["In the request body, hidden from the URL", "In the URL as /search?name=Ravi, with no request body", "In a cookie that the browser creates", "In the response headers"],
          answer: 1,
          level: 'hard',
          why: "With method=\"get\" the browser adds the fields to the URL as a query string, so they show in the address bar and history. Only method=\"post\" puts them in the body.",
        },
        {
          q: "Sending the same request twice should have the same effect on the server as sending it once. Which methods are meant to work like this (idempotent)?",
          options: ["Only POST", "POST and PUT", "GET, PUT and DELETE", "Only GET"],
          answer: 2,
          level: 'hard',
          why: "Reading twice changes nothing, replacing with the same data twice gives the same result, and deleting an item twice still leaves it deleted. Two identical POSTs usually create two records, so POST is not idempotent.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'Read a Real Website\'s Traffic in the Network Tab',
      difficulty: 'easy',
      points: 100,
      description: `Every page you open is a conversation of HTTP requests and responses. In this task you watch that conversation on a real website using Chrome (or Edge) DevTools and write down what you see.

1. Open a public website you use often (for example a news site or www.codebegun.com). Press F12, open the Network tab, tick "Preserve log" and reload the page.

2. Pick 3 different requests: the main HTML document, one CSS or JavaScript file, and one image, font or API call (Fetch/XHR).

3. For each request, click it and record in a table: the method, the full URL, the status code, two request headers (for example User-Agent, Accept) and two response headers (for example Content-Type, Cache-Control), plus the Content-Type value.

4. Reload the page once more. If you see a 304 Not Modified or a redirect (301 or 302), explain in your own words what happened. If you see neither, type http:// in front of the site's address and record the redirect to https.

5. Break one URL on purpose (add /abc-not-here to the address) and record the status code you get.

Submit one document (PDF or Word) with your table, the explanations and screenshots.`,
      deliverables: [
        'A table with method, URL, status code, two request headers, two response headers and Content-Type for each of the 3 requests',
        'A screenshot of the Network tab for each of the 3 requests, with the Headers panel open',
        'A short explanation (3 to 5 sentences) of one 304 or redirect you saw, including the Location header if it was a redirect',
        'The status code of the broken URL and one line saying which class of code (4xx or 5xx) it belongs to and why',
      ],
      rubric: [
        { criterion: 'Accurate request details', description: 'Methods, URLs, status codes and headers match the screenshots; the three requests are of different types.', points: 40 },
        { criterion: 'Understands the codes', description: 'The 304 or redirect is explained correctly in own words; the broken URL code is classed correctly.', points: 25 },
        { criterion: 'Headers understood', description: 'Request and response headers are not mixed up; Content-Type values are correct for each file type.', points: 20 },
        { criterion: 'Clear submission', description: 'Readable table, cropped and labelled screenshots, plain simple writing.', points: 15 },
      ],
      hints: [
        'Use the filter buttons at the top of the Network tab (Doc, CSS, JS, Img, Fetch/XHR) to find each kind of request quickly.',
        'In the Headers panel, the General section shows the URL, method and status; Response Headers and Request Headers are listed below it.',
        'If every file shows "(memory cache)" or "(disk cache)", reload with the normal reload button instead of a hard reload to see 304 responses, or tick "Disable cache" to see full 200 responses.',
      ],
    },
  },
];
