import { LibTopic } from '../types';

export const dynamicJsB: LibTopic[] = [
  // ───────────────────────────── FETCH & JSON ─────────────────────────────
  {
    code: 'FETCH_JSON',
    title: 'HTTP Requests with fetch & JSON',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "What does calling fetch(url) return straight away?",
          options: ["The parsed JSON data from the server", "A Promise that resolves to a Response object", "A string with the response body", "The HTTP status code as a number"],
          answer: 1,
          level: 'easy',
          why: "fetch() returns a Promise at once; when the server answers, it resolves to a Response object. You still have to read the body, for example with response.json(), to get the data.",
        },
        {
          q: "Which method turns a JavaScript object into a JSON string that you can send to a server?",
          options: ["JSON.parse()", "JSON.toString()", "JSON.stringify()", "Object.toJSON()"],
          answer: 2,
          level: 'easy',
          why: "JSON.stringify() converts an object into a JSON string. JSON.parse() does the opposite: it turns a JSON string back into an object.",
        },
        {
          q: "If you call fetch(url) with no options object, which HTTP method does it use?",
          options: ["GET", "POST", "PUT", "HEAD"],
          answer: 0,
          level: 'easy',
          why: "fetch uses GET by default. To send data with POST, PUT or DELETE you must set the method option yourself.",
        },
        {
          q: "What does response.json() return?",
          options: ["The body as plain text", "A JavaScript object immediately, with no waiting", "The response headers as an object", "A Promise that resolves to the body parsed as JSON"],
          answer: 3,
          level: 'easy',
          why: "Reading the body takes time, so response.json() returns a Promise; you await it to get the parsed data. response.text() is the method that gives the body as plain text.",
        },
        {
          q: "In a REST API, which HTTP method is normally used to create a new record, such as a new student?",
          options: ["GET", "POST", "DELETE", "HEAD"],
          answer: 1,
          level: 'easy',
          why: "POST sends new data to the server to create a record. GET only reads data and DELETE removes a record.",
        },
        {
          q: "The server answers a fetch request with status 404 Not Found. What happens to the Promise returned by fetch?",
          options: ["It rejects, so the catch block runs", "It never settles and waits forever", "It resolves, and response.ok is false", "It resolves, and response.ok is true"],
          answer: 2,
          level: 'medium',
          why: "fetch only rejects when the request cannot complete at all. A 404 or 500 is still a valid answer from the server, so the Promise resolves and you must check response.ok (false for 404) yourself.",
        },
        {
          q: "What is logged?\n```javascript\nconst obj = { name: \"Asha\", age: 21 };\nconst s = JSON.stringify(obj);\nconsole.log(typeof s, s);\n```",
          options: ["string {\"name\":\"Asha\",\"age\":21}", "object {\"name\":\"Asha\",\"age\":21}", "string {name: 'Asha', age: 21}", "object { name: 'Asha', age: 21 }"],
          answer: 0,
          level: 'medium',
          why: "JSON.stringify returns a string, so typeof gives \"string\". In JSON every key is wrapped in double quotes and there are no spaces added by default.",
        },
        {
          q: "This request is meant to create a user, but the server receives \"[object Object]\" as the body. Which line has the bug?\n```javascript\nconst user = { name: \"Ravi\", city: \"Hyderabad\" };   // line 1\nfetch(\"https://jsonplaceholder.typicode.com/users\", { // line 2\n  method: \"POST\",                                       // line 3\n  headers: { \"Content-Type\": \"application/json\" },     // line 4\n  body: user                                            // line 5\n});\n```",
          options: ["Line 2, because POST requests cannot use fetch", "Line 3, because the method must be written in lower case", "Line 4, because the header name is wrong", "Line 5, because the object must be converted with JSON.stringify(user)"],
          answer: 3,
          level: 'medium',
          why: "body must be a string (or similar), so a plain object is turned into the text \"[object Object]\". Writing body: JSON.stringify(user) sends real JSON. Method names are not case-sensitive in this way and the header is correct.",
        },
        {
          q: "What is logged?\n```javascript\nconst data = JSON.parse('{\"a\":1,\"b\":[2,3]}');\nconsole.log(data.b[1]);\n```",
          options: ["2", "3", "[2,3]", "undefined"],
          answer: 1,
          level: 'medium',
          why: "JSON.parse turns the string into an object whose b property is the array [2, 3]. Index 1 is the second item, 3; index 0 would give 2.",
        },
        {
          q: "You send a JSON body with fetch using method POST. Which header tells the server that the body is JSON?",
          options: ["\"Content-Type\": \"application/json\"", "\"Accept-Body\": \"json\"", "\"Data-Format\": \"application/json\"", "\"Body-Type\": \"text/json\""],
          answer: 0,
          level: 'medium',
          why: "Content-Type describes the format of the body you are sending, and application/json is the correct value for JSON. The other header names do not exist in HTTP.",
        },
        {
          q: "What is logged? (Assume the request succeeds.)\n```javascript\nasync function load() {\n  const res = await fetch(\"https://jsonplaceholder.typicode.com/users/1\");\n  const data = res.json();\n  console.log(data instanceof Promise);\n}\nload();\n```",
          options: ["false", "undefined", "true", "An error, because json() needs a callback"],
          answer: 2,
          level: 'medium',
          why: "res.json() returns a Promise, and the code forgot to await it, so data is a Promise and the check logs true. Writing await res.json() would give the real user object.",
        },
        {
          q: "For which status codes is response.ok true?",
          options: ["Only for exactly 200", "For any status below 400", "For any status the server sends back", "For any status from 200 to 299"],
          answer: 3,
          level: 'medium',
          why: "response.ok is true for the whole 2xx range, such as 200 OK and 201 Created. A 3xx, 4xx or 5xx status makes it false, so \"any status below 400\" is too wide.",
        },
        {
          q: "What is logged?\n```javascript\nconsole.log(JSON.stringify({ a: undefined, b: () => 1, c: null, d: NaN }));\n```",
          options: ["{\"a\":undefined,\"b\":null,\"c\":null,\"d\":NaN}", "{\"c\":null,\"d\":null}", "{\"a\":null,\"b\":null,\"c\":null,\"d\":null}", "{\"c\":null}"],
          answer: 1,
          level: 'hard',
          why: "JSON has no undefined or functions, so keys with those values are left out completely. NaN is not valid JSON either, so it is written as null; c is already null and stays.",
        },
        {
          q: "Assume the server answers this request with status 404. What is logged?\n```javascript\nasync function check() {\n  try {\n    const res = await fetch(\"https://example.com/api/missing\");\n    console.log(\"status\", res.status);\n  } catch (err) {\n    console.log(\"error\");\n  }\n}\ncheck();\n```",
          options: ["status 404", "error", "status 404, then error", "Nothing is logged"],
          answer: 0,
          level: 'hard',
          why: "A 404 does not make fetch reject, so the catch block never runs and \"status 404\" is printed. To treat it as an error you must check res.ok and throw an error yourself.",
        },
        {
          q: "When does the Promise returned by fetch reject?",
          options: ["Whenever the status code is 400 or higher", "Whenever the response body is not valid JSON", "Only when the request cannot complete, such as a network failure or a request blocked by CORS", "Only when the server takes longer than 30 seconds"],
          answer: 2,
          level: 'hard',
          why: "fetch rejects only when no proper response arrives, for example when the network is down or CORS blocks it. Error status codes still resolve, and invalid JSON makes response.json() reject, not fetch itself.",
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'html_css_js',
      title: 'Users Directory from an API',
      difficulty: 'medium',
      points: 100,
      autoWeight: 60,
      images: [
        { key: 'avatar', file: 'fetch-json-user-avatar.svg', name: 'Default user avatar', note: 'Show it at the top of every user card (the API has no photos).' },
      ],
      description: `Build a "Users Directory" page that loads people from a real API and shows each one as a card. The data comes from https://jsonplaceholder.typicode.com/users, a free test API that returns a JSON array of 10 users.

1. In index.html, add a paragraph with id "status" under the heading. Its starting text must be "Loading users..." so the student sees something while the data is on its way.

2. Keep the empty div with id "users"; your script fills it with cards.

3. In script.js, use fetch( to request the users, and store the answer in a variable called response.

4. Check response.ok. If it is false, throw an Error so the error path runs (remember that fetch does not reject on a 404).

5. Read the body with .json() and, for every user, create a card showing the name, email, city (address.city) and company name.

6. Wrap the work in try/catch. In the catch block, show a friendly error message in the status paragraph. When the users load, change the status text to say how many users are shown.

7. Style each card with a 2px border in blue #0b5ed7, padding and rounded corners.

8. The API has no photos, so put the "Default user avatar" image at the top of every card (a round img with an alt text). Copy its link from the Design tab → Images to use and paste it into AVATAR_URL in script.js.

Test the error path too: change the URL to a wrong one and check that your error message appears.`,
      hints: [
        "Write an async function loadUsers() and use await fetch(...) and await response.json() inside it.",
        "Build each card with document.createElement and set textContent, then append it to the users div.",
        "if (!response.ok) { throw new Error('Status ' + response.status); } sends a 404 into your catch block.",
      ],
      starter: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Users Directory</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <h1>Users Directory</h1>
  <!-- TODO: add the status paragraph here -->
  <div id="users"></div>
  <script src="script.js"></script>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  font-family: Arial, sans-serif;
  background: #f4f6f9;
  margin: 0;
  padding: 24px;
}

#users {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 16px;
}

/* TODO: style each user card */
`,
        },
        {
          name: 'script.js',
          code: `const API_URL = 'https://jsonplaceholder.typicode.com/users';
// Paste the "Default user avatar" link from the Design tab → Images to use
const AVATAR_URL = '';

// TODO: write an async function that asks the API for the users
// TODO: stop with an error if the server did not answer with success
// TODO: read the body as data and build one card per user (with the avatar image at the top)
// TODO: show a friendly message on the page if anything goes wrong
// TODO: call your function when the page loads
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
  <title>Users Directory</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <h1>Users Directory</h1>
  <p id="status">Loading users...</p>
  <div id="users"></div>
  <script src="script.js"></script>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  font-family: Arial, sans-serif;
  background: #f4f6f9;
  margin: 0;
  padding: 24px;
}

#users {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 16px;
}

.user-card {
  background: #ffffff;
  border: 2px solid #0b5ed7;
  border-radius: 10px;
  padding: 16px;
}

.user-card .avatar {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  display: block;
  margin-bottom: 10px;
}

.user-card h3 {
  margin: 0 0 8px;
  color: #0b5ed7;
}

.user-card p {
  margin: 4px 0;
}

.error {
  color: #b02a37;
  font-weight: bold;
}
`,
        },
        {
          name: 'script.js',
          code: `const API_URL = 'https://jsonplaceholder.typicode.com/users';
const AVATAR_URL = '{{img:avatar}}';
const statusEl = document.getElementById('status');
const usersEl = document.getElementById('users');

function makeLine(label, value) {
  const p = document.createElement('p');
  p.textContent = label + ': ' + value;
  return p;
}

async function loadUsers() {
  statusEl.textContent = 'Loading users...';
  statusEl.classList.remove('error');
  usersEl.innerHTML = '';
  try {
    const response = await fetch(API_URL);
    if (!response.ok) {
      throw new Error('the server answered with status ' + response.status);
    }
    const users = await response.json();
    users.forEach(function (user) {
      const card = document.createElement('div');
      card.className = 'user-card';
      const avatar = document.createElement('img');
      avatar.className = 'avatar';
      avatar.src = AVATAR_URL;
      avatar.alt = 'Avatar of ' + user.name;
      card.appendChild(avatar);
      const name = document.createElement('h3');
      name.textContent = user.name;
      card.appendChild(name);
      card.appendChild(makeLine('Email', user.email));
      card.appendChild(makeLine('City', user.address.city));
      card.appendChild(makeLine('Company', user.company.name));
      usersEl.appendChild(card);
    });
    statusEl.textContent = 'Showing ' + users.length + ' users';
  } catch (error) {
    statusEl.textContent = 'Sorry, we could not load the users: ' + error.message;
    statusEl.classList.add('error');
  }
}

loadUsers();
`,
        },
      ],
      checks: [
        { text: 'The page has a status paragraph with id "status"', kind: 'element', selector: '#status', points: 2 },
        { text: 'The status paragraph starts with the text "Loading users"', kind: 'text', selector: '#status', value: 'Loading users', points: 2 },
        { text: 'The page keeps the empty container with id "users"', kind: 'element', selector: '#users', points: 1 },
        { text: 'The script requests the data with fetch', kind: 'source', value: 'fetch(', points: 2 },
        { text: 'The script checks response.ok before using the data', kind: 'source', value: 'response.ok', points: 2 },
        { text: 'The body is read with .json()', kind: 'source', value: '.json()', points: 2 },
        { text: 'Errors are handled with a catch block', kind: 'source', value: 'catch', points: 2 },
        { text: 'The cards use the blue #0b5ed7', kind: 'color', value: '#0b5ed7', points: 1 },
        { text: 'Uses the "Default user avatar" image from the Design tab', kind: 'image', value: '{{img:avatar}}', points: 1 },
      ],
      rubric: [
        { criterion: 'Data loads and shows correctly', description: 'All 10 users appear as cards with name, email, city and company read from the JSON.', points: 15 },
        { criterion: 'Loading and error states', description: 'The loading text shows first, a wrong URL or a 404 shows a friendly error, and the count appears on success.', points: 12 },
        { criterion: 'Clean async code', description: 'Uses async/await with try/catch, checks response.ok, and builds elements with createElement and textContent.', points: 8 },
        { criterion: 'Card design', description: 'Cards are neat, evenly spaced and readable on a laptop and a phone.', points: 5 },
      ],
    },
  },

  // ───────────────────────────── FORMS ─────────────────────────────
  {
    code: 'FORMS',
    title: 'Forms: Elements & Events',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "Which attribute links a label to its input, so that clicking the label puts the cursor in the input?",
          options: ["The label's for attribute, set to the input's id", "The label's name attribute, set to the input's name", "The label's id attribute, set to the input's id", "The input's label attribute, set to the label's text"],
          answer: 0,
          level: 'easy',
          why: "<label for=\"email\"> connects to the element with id=\"email\". The name attribute is what the form sends to the server; it does not link a label.",
        },
        {
          q: "Which event fires on the form element when the user submits it?",
          options: ["click", "send", "submit", "change"],
          answer: 2,
          level: 'easy',
          why: "The form fires a submit event, whether the user clicks the submit button or presses Enter in a field. Listening for click on the button misses the Enter key.",
        },
        {
          q: "Inside a submit handler, what does event.preventDefault() do?",
          options: ["It clears all the fields in the form", "It stops the browser's normal submit, so the page does not reload", "It stops the browser's built-in validation from running", "It removes the submit listener from the form"],
          answer: 1,
          level: 'easy',
          why: "By default a submitted form sends the data and loads a new page. preventDefault() cancels that, so your JavaScript can handle the data. It does not clear the fields or remove the listener.",
        },
        {
          q: "You want the user to choose exactly one gender from three choices. Which input type fits best?",
          options: ["checkbox", "text", "range", "radio"],
          answer: 3,
          level: 'easy',
          why: "Radio buttons that share the same name allow only one choice in the group. Checkboxes allow any number of choices to be ticked.",
        },
        {
          q: "nameInput holds a reference to a text input. How do you read what the user has typed?",
          options: ["nameInput.text", "nameInput.innerHTML", "nameInput.value", "nameInput.content"],
          answer: 2,
          level: 'easy',
          why: "The value property holds the current text of an input. An input element has no inner HTML, so innerHTML gives an empty string.",
        },
        {
          q: "What is the difference between the input and change events on a text box?",
          options: ["input fires on every edit; change fires when the user finishes and leaves the field", "input fires only when the form is submitted; change fires on every key press", "They are the same event with two names", "input fires only for numbers; change fires only for text"],
          answer: 0,
          level: 'medium',
          why: "input fires each time the value changes, so it is good for live feedback. For a text box, change fires once the user commits the value, usually when the field loses focus.",
        },
        {
          q: "agree is a checkbox. Which expression is true only when the box is ticked?",
          options: ["agree.value === 'on'", "agree.checked", "agree.selected", "agree.value === true"],
          answer: 1,
          level: 'medium',
          why: "The checked property is true or false depending on the tick. value stays the same (\"on\" by default) whether the box is ticked or not, so it cannot tell you the state.",
        },
        {
          q: "The form still reloads the page when submitted. Which line has the bug?\n```javascript\nconst form = document.querySelector('#signup');      // line 1\nform.addEventListener('submit', function (event) {   // line 2\n  const name = document.querySelector('#name').value; // line 3\n  if (name === '') { alert('Name is required'); }    // line 4\n  event.preventDefault;                              // line 5\n});\n```",
          options: ["Line 1", "Line 2", "Line 3", "Line 5"],
          answer: 3,
          level: 'medium',
          why: "event.preventDefault without () only reads the function and never calls it, so the default submit still happens. It must be event.preventDefault().",
        },
        {
          q: "Three radio buttons should act as one group where only one can be chosen. What must they share?",
          options: ["The same id", "The same class", "The same name", "The same value"],
          answer: 2,
          level: 'medium',
          why: "The browser groups radio buttons by their name attribute. ids must be unique on a page, and each radio normally has a different value.",
        },
        {
          q: "The user types 5 into this field. What is logged?\n```html\n<input type=\"number\" id=\"age\">\n```\n```javascript\nconst age = document.getElementById('age');\nconsole.log(age.value + 1);\n```",
          options: ["51", "6", "NaN", "5"],
          answer: 0,
          level: 'medium',
          why: "value is always a string, even for type=\"number\", so \"5\" + 1 joins them into \"51\". Use Number(age.value) or age.valueAsNumber to do maths.",
        },
        {
          q: "What does the browser do with this field when the user submits the form?\n```html\n<input type=\"email\" name=\"email\" required minlength=\"6\">\n```",
          options: ["Nothing; these attributes only change how the field looks", "It blocks the submit only if the field is empty", "It accepts any text, because type=\"email\" is checked only by the server", "It blocks the submit if the field is empty, not a valid email address, or shorter than 6 characters"],
          answer: 3,
          level: 'medium',
          why: "required, type=\"email\" and minlength all take part in built-in validation, so any one of them can stop the submit and show a message. It is still good practice to check again on the server.",
        },
        {
          q: "How do you read the chosen course from this dropdown?\n```html\n<select id=\"course\">\n  <option value=\"jfs\">Java Full Stack</option>\n  <option value=\"py\">Python Full Stack</option>\n</select>\n```",
          options: ["document.querySelector('#course').text", "document.querySelector('#course').value", "document.querySelector('#course').selected", "document.querySelector('#course option').value"],
          answer: 1,
          level: 'medium',
          why: "The select's value is the value of the option that is chosen, such as \"jfs\". Selecting '#course option' always finds the first option, whatever the user picked.",
        },
        {
          q: "A form contains `<button>Save</button>` with no type attribute. What happens when the user clicks it?",
          options: ["Nothing, because a button needs a click listener to do anything", "The form is submitted, because a button inside a form defaults to type=\"submit\"", "The form fields are reset to their starting values", "The browser shows an error that the type attribute is missing"],
          answer: 1,
          level: 'hard',
          why: "Inside a form, a button with no type is a submit button. Add type=\"button\" for buttons that should only run JavaScript; type=\"reset\" is the one that clears the fields.",
        },
        {
          q: "What is logged?\n```html\n<form id=\"f\">\n  <input name=\"city\" value=\"Pune\">\n  <input name=\"pin\" value=\"411001\" disabled>\n</form>\n```\n```javascript\nconst data = new FormData(document.getElementById('f'));\nconsole.log(data.get('city'), data.get('pin'));\n```",
          options: ["Pune null", "Pune 411001", "null null", "Pune undefined"],
          answer: 0,
          level: 'hard',
          why: "Disabled fields are never included in the form's data, so get('pin') finds nothing and returns null (not undefined). Use readonly instead of disabled if the value must be sent.",
        },
        {
          q: "Your code calls form.submit() directly. What is different from the user clicking the submit button?",
          options: ["Nothing; both run the submit listeners and validation", "The page cannot reload after form.submit()", "The submit event does not fire and the built-in validation is skipped", "Only the first field of the form is sent"],
          answer: 2,
          level: 'hard',
          why: "form.submit() sends the form straight away without firing submit or checking required and similar rules. form.requestSubmit() behaves like a real click on the submit button.",
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'html_css_js',
      title: 'Course Enquiry Form with Validation',
      difficulty: 'easy',
      points: 100,
      autoWeight: 60,
      images: [
        { key: 'logo', file: 'forms-institute-logo.svg', name: 'Institute logo', note: 'Show it above the "Course Enquiry" heading, about 64px wide.' },
      ],
      description: `Build the course enquiry form for the CodeBegun website. A visitor fills in their details, chooses a course and sends a question. Your JavaScript checks the data and shows a thank-you message without reloading the page.

1. The form (id "enquiry") must have these fields, each with a label whose for attribute matches the field's id: full name (text), email (type="email"), phone (type="tel"), course (a select named "course" with at least three options) and message (a textarea named "message").

2. Add a checkbox "I agree to be contacted".

3. Mark at least four fields as required, and give the full name a minlength of 3.

4. Keep the empty paragraph with id "formMessage" for errors and the success message.

5. In script.js, use addEventListener to listen for the form's submit event and call preventDefault so the page does not reload.

6. Check the data in JavaScript: the phone must be exactly 10 digits, a course must be chosen and the checkbox must be ticked. Show a clear error in formMessage if something is wrong.

7. When everything is fine, show "Thank you, <name>! We will call you about <course>." and clear the form.

8. Show the "Institute logo" image above the heading, with an alt text. Copy its link from the Design tab → Images to use and paste it into the img src.

Try submitting with a 9-digit phone and with the checkbox unticked to see your errors.`,
      hints: [
        "Read values with .value.trim(); for the checkbox use .checked.",
        "/^[0-9]{10}$/.test(phone) is true only for exactly 10 digits.",
        "form.reset() clears every field after a successful enquiry.",
      ],
      starter: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Course Enquiry</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <main class="wrap">
    <!-- Paste the "Institute logo" link from the Design tab → Images to use into src -->
    <img class="logo" src="" alt="CodeBegun institute logo">
    <h1>Course Enquiry</h1>
    <form id="enquiry">
      <div class="field">
        <label for="fullName">Full name</label>
        <input type="text" id="fullName" name="fullName">
      </div>

      <!-- TODO: email, phone, course dropdown, message box and the agree checkbox -->

      <button type="submit">Send enquiry</button>
    </form>
    <p id="formMessage"></p>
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
  background: #f4f6f9;
  margin: 0;
}

.wrap {
  max-width: 480px;
  margin: 40px auto;
  background: #ffffff;
  padding: 24px;
  border-radius: 10px;
}

.field {
  margin-bottom: 14px;
}

/* TODO: style the labels, fields, button and the two kinds of message */
`,
        },
        {
          name: 'script.js',
          code: `const form = document.getElementById('enquiry');
const message = document.getElementById('formMessage');

// TODO: run a function when the form is sent, and stop the page from reloading
// TODO: read the name, phone, course and the agree box
// TODO: show an error if the phone is not 10 digits, no course is chosen, or the box is not ticked
// TODO: otherwise show the thank-you message and clear the form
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
  <title>Course Enquiry</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <main class="wrap">
    <img class="logo" src="{{img:logo}}" alt="CodeBegun institute logo">
    <h1>Course Enquiry</h1>
    <form id="enquiry">
      <div class="field">
        <label for="fullName">Full name</label>
        <input type="text" id="fullName" name="fullName" required minlength="3">
      </div>

      <div class="field">
        <label for="email">Email</label>
        <input type="email" id="email" name="email" required>
      </div>

      <div class="field">
        <label for="phone">Phone</label>
        <input type="tel" id="phone" name="phone" required placeholder="10-digit mobile number">
      </div>

      <div class="field">
        <label for="course">Course</label>
        <select id="course" name="course" required>
          <option value="">Choose a course</option>
          <option value="Java Full Stack">Java Full Stack</option>
          <option value="Python Full Stack">Python Full Stack</option>
          <option value="Data Analytics">Data Analytics</option>
        </select>
      </div>

      <div class="field">
        <label for="message">Your question</label>
        <textarea id="message" name="message" rows="4"></textarea>
      </div>

      <div class="field check">
        <input type="checkbox" id="agree" name="agree">
        <label for="agree">I agree to be contacted</label>
      </div>

      <button type="submit">Send enquiry</button>
    </form>
    <p id="formMessage"></p>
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
  background: #f4f6f9;
  margin: 0;
}

.wrap {
  max-width: 480px;
  margin: 40px auto;
  background: #ffffff;
  padding: 24px;
  border-radius: 10px;
}

.logo {
  display: block;
  width: 64px;
  height: 64px;
}

.field {
  margin-bottom: 14px;
}

.field label {
  display: block;
  font-weight: bold;
  margin-bottom: 6px;
}

.field input,
.field select,
.field textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 8px;
  border: 1px solid #c4c9d0;
  border-radius: 6px;
  font: inherit;
}

.check {
  display: flex;
  align-items: center;
  gap: 8px;
}

.check input {
  width: auto;
}

.check label {
  display: inline;
  margin: 0;
}

button {
  background: #0b5ed7;
  color: #ffffff;
  border: none;
  padding: 10px 18px;
  border-radius: 6px;
  cursor: pointer;
}

.error {
  color: #b02a37;
}

.success {
  color: #146c43;
  font-weight: bold;
}
`,
        },
        {
          name: 'script.js',
          code: `const form = document.getElementById('enquiry');
const message = document.getElementById('formMessage');

function showMessage(text, kind) {
  message.textContent = text;
  message.className = kind;
}

form.addEventListener('submit', function (event) {
  event.preventDefault();

  const name = document.getElementById('fullName').value.trim();
  const phone = document.getElementById('phone').value.trim();
  const course = document.getElementById('course').value;
  const agreed = document.getElementById('agree').checked;

  if (name.length < 3) {
    showMessage('Please enter your full name (at least 3 letters).', 'error');
    return;
  }
  if (!/^[0-9]{10}$/.test(phone)) {
    showMessage('Phone number must be exactly 10 digits.', 'error');
    return;
  }
  if (course === '') {
    showMessage('Please choose a course.', 'error');
    return;
  }
  if (!agreed) {
    showMessage('Please tick the box so we can contact you.', 'error');
    return;
  }

  showMessage('Thank you, ' + name + '! We will call you about ' + course + '.', 'success');
  form.reset();
});

form.addEventListener('input', function () {
  if (message.className === 'error') {
    showMessage('', '');
  }
});
`,
        },
      ],
      checks: [
        { text: 'The form has an email field (type="email")', kind: 'element', selector: 'input[type=email]', points: 2 },
        { text: 'The course dropdown (name="course") has at least three options', kind: 'element', selector: 'select[name=course] option', min: 3, points: 2 },
        { text: 'At least five labels are linked to fields with the for attribute', kind: 'element', selector: 'label[for]', min: 5, points: 2 },
        { text: 'At least four fields are marked required', kind: 'element', selector: '[required]', min: 4, points: 2 },
        { text: 'The form has a message box (textarea named "message")', kind: 'element', selector: 'textarea[name=message]', points: 1 },
        { text: 'The page keeps the paragraph with id "formMessage"', kind: 'element', selector: '#formMessage', points: 1 },
        { text: 'The script listens for events with addEventListener', kind: 'source', value: 'addEventListener', points: 1 },
        { text: 'The submit handler calls preventDefault', kind: 'source', value: 'preventDefault', points: 2 },
        { text: 'Uses the "Institute logo" image from the Design tab', kind: 'image', value: '{{img:logo}}', points: 1 },
      ],
      rubric: [
        { criterion: 'Validation works', description: 'A wrong phone, no course or an unticked box each show a clear, specific error and nothing is sent.', points: 15 },
        { criterion: 'Success flow', description: 'A valid enquiry shows the thank-you message with the name and course, and the form is cleared without a page reload.', points: 10 },
        { criterion: 'Accessible, correct HTML', description: 'Every field has a linked label, sensible input types and name attributes.', points: 8 },
        { criterion: 'Clean look', description: 'Fields line up, errors and success look different, and the form is easy to use on a phone.', points: 7 },
      ],
    },
  },

  // ───────────────────────────── MODULES ─────────────────────────────
  {
    code: 'MODULES',
    title: 'JavaScript Modules: CommonJS & ES6',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "In a CommonJS file (Node.js), how do you make a function available to other files?",
          options: ["export add;", "module.exports = add;", "window.add = add;", "require.export(add);"],
          answer: 1,
          level: 'easy',
          why: "CommonJS shares values by assigning them to module.exports. export is ES module syntax, and window does not exist in Node.",
        },
        {
          q: "In CommonJS, how do you load math.js, which sits in the same folder?",
          options: ["const math = require('./math');", "const math = require('math');", "import math from 'math';", "const math = load('./math.js');"],
          answer: 0,
          level: 'easy',
          why: "require('./math') loads a local file; the ./ tells Node to look next to the current file. Without ./, Node searches for a package called math in node_modules.",
        },
        {
          q: "How many default exports can one ES module have?",
          options: ["None, only named exports are allowed", "As many as you like", "Exactly two", "At most one"],
          answer: 3,
          level: 'easy',
          why: "A module may have zero or one default export, plus any number of named exports. Writing export default twice is a syntax error.",
        },
        {
          q: "How do you load app.js in the browser so that it can use import and export?",
          options: ["<script src=\"app.js\" import>", "<script type=\"text/javascript\" src=\"app.js\">", "<script type=\"module\" src=\"app.js\">", "<module src=\"app.js\"></module>"],
          answer: 2,
          level: 'easy',
          why: "type=\"module\" tells the browser to treat the file as an ES module, so import and export work. A normal script tag throws a syntax error on import.",
        },
        {
          q: "What is the main reason to split code into modules?",
          options: ["Modules make JavaScript run faster than plain scripts", "Each file keeps its own scope, so code is easier to organise, reuse and keep free of name clashes", "Modules let JavaScript run without a browser or Node", "Modules automatically remove bugs from the code"],
          answer: 1,
          level: 'easy',
          why: "Modules give every file its own scope and a clear list of what it shares. That keeps big programs organised and stops one file's variables clashing with another's; speed is not the reason.",
        },
        {
          q: "math.js contains `export function add(a, b) { return a + b; }`. Which line imports it correctly?",
          options: ["import add from './math.js';", "const add = import('./math.js').add;", "import { add } from './math.js';", "import * from './math.js';"],
          answer: 2,
          level: 'medium',
          why: "add is a named export, so it is imported inside curly braces with the same name. Without braces you ask for the default export, which math.js does not have.",
        },
        {
          q: "greet.js contains `export default function greet(name) { return 'Hi ' + name; }`. Which import works?",
          options: ["import hello from './greet.js';", "import { hello } from './greet.js';", "import default from './greet.js';", "import { default } from './greet.js';"],
          answer: 0,
          level: 'medium',
          why: "A default export can be imported under any name you choose, so hello works. { hello } asks for a named export called hello, which does not exist.",
        },
        {
          q: "What is logged when you run node app.js?\n```javascript\n// counter.js\nlet count = 0;\nmodule.exports = { next: () => ++count };\n\n// app.js\nconst c1 = require('./counter');\nconst c2 = require('./counter');\nc1.next();\nconsole.log(c2.next());\n```",
          options: ["1", "0", "undefined", "2"],
          answer: 3,
          level: 'medium',
          why: "Node runs a module only once and caches it, so c1 and c2 are the same object sharing the same count. The first call makes it 1 and the second makes it 2.",
        },
        {
          q: "This code fails with a SyntaxError about a missing default export. What is wrong?\n```javascript\n// math.js\nexport const PI = 3.14;\n\n// app.js\nimport PI from './math.js';\nconsole.log(PI);\n```",
          options: ["export const is not allowed; it must be export var", "app.js uses a default import, but math.js only has a named export, so it should be import { PI } from './math.js'", "The file name must not end in .js inside an import", "console.log cannot be used inside a module"],
          answer: 1,
          level: 'medium',
          why: "import PI without braces looks for a default export. math.js has only the named export PI, so the import must use braces. export const is perfectly valid.",
        },
        {
          q: "An ES module loaded with type=\"module\" contains `let total = 0;` at the top. Can a normal script on the same page read total?",
          options: ["Yes, top-level variables always become global", "Yes, but only through window.total", "No, top-level variables in a module stay inside that module unless exported", "No, because modules cannot declare variables with let"],
          answer: 2,
          level: 'medium',
          why: "Each module has its own scope, so top-level variables are not added to the global object. Other modules can use total only if it is exported and imported.",
        },
        {
          q: "You want Node.js to treat the .js files in your project as ES modules so that import works. What do you add?",
          options: ["\"type\": \"module\" in package.json", "\"modules\": true in package.json", "'use module'; at the top of every file", "The --es flag to every require call"],
          answer: 0,
          level: 'medium',
          why: "With \"type\": \"module\" in package.json, Node loads .js files as ES modules. You can also name single files .mjs; the other options do not exist.",
        },
        {
          q: "In the browser, with no bundler, which import line works for a file utils.js in the same folder?",
          options: ["import { slug } from 'utils';", "import { slug } from 'utils.js';", "import { slug } from './utils';", "import { slug } from './utils.js';"],
          answer: 3,
          level: 'medium',
          why: "Browsers need a real path: it must start with ./, ../ or / and include the .js extension. 'utils' and 'utils.js' are bare names the browser cannot find, and './utils' requests a file with no extension.",
        },
        {
          q: "What is logged when you run node main.mjs?\n```javascript\n// counter.mjs\nexport let count = 0;\nexport function inc() { count++; }\n\n// main.mjs\nimport { count, inc } from './counter.mjs';\ninc();\ninc();\nconsole.log(count);\n```",
          options: ["0", "2", "undefined", "A TypeError, because count is read-only"],
          answer: 1,
          level: 'hard',
          why: "ES module imports are live bindings: count in main.mjs always shows the current value inside counter.mjs, so it logs 2. Only assigning to count from main.mjs would throw, and reading it is fine.",
        },
        {
          q: "What is logged when you run node app.js?\n```javascript\n// util.js\nexports = { hello: () => 'hi' };\n\n// app.js\nconst util = require('./util');\nconsole.log(typeof util.hello);\n```",
          options: ["function", "string", "undefined", "object"],
          answer: 2,
          level: 'hard',
          why: "exports is only a shortcut variable pointing to module.exports. Reassigning it breaks that link, so module.exports stays an empty object and util.hello is undefined. Use module.exports = { ... } or exports.hello = ... instead.",
        },
        {
          q: "What is the output of node main.mjs?\n```javascript\n// a.mjs\nconsole.log('a loaded');\n\n// main.mjs\nconsole.log('main start');\nimport './a.mjs';\n```",
          options: ["a loaded, then main start", "main start, then a loaded", "Only main start", "A SyntaxError, because import must be the first line"],
          answer: 0,
          level: 'hard',
          why: "Static imports are hoisted: all imported modules run before any code in the importing module, wherever the import line is written. So a.mjs logs first. Writing the import lower down is allowed, just confusing.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'Student Marks Report in Modules',
      difficulty: 'easy',
      points: 100,
      description: `Build a small Node.js program that prints a marks report for a batch of students. The point of this assignment is splitting the code into modules, so keep each file focused on one job.

Use either ES modules (import/export with "type": "module" in package.json) or CommonJS (require/module.exports). Do not mix the two in one project.

1. students.js: export an array of at least five students, each with a name and marks for four subjects.

2. grades.js: export a function that returns the total and percentage for one student, and a function that turns a percentage into a grade (A: 85 and above, B: 70 to 84, C: 50 to 69, F: below 50). Use one named export and one default export (ES modules) or export both on module.exports (CommonJS).

3. report.js: export a function that takes the students and prints a neat table: name, total, percentage (one decimal place) and grade, then the class topper and the class average.

4. index.js: only imports from the other files and calls the report function. It must contain no grading logic of its own.

5. Run it with node index.js, take a screenshot of the output and push the project to a public GitHub repository with a short README.`,
      hints: [
        "Use toFixed(1) to print a percentage with one decimal place.",
        "In ES modules, local imports need the .js extension: import { students } from './students.js';",
        "Test grades.js on its own first: import it in a scratch file and log a few grades.",
      ],
      deliverables: [
        "Public GitHub repository link with students.js, grades.js, report.js, index.js and package.json",
        "README.md explaining which module system you used and how to run the project (node index.js)",
        "Screenshot of the terminal output showing the report table, topper and class average",
        "A short note (in the README) listing what each file exports and which file imports it",
      ],
      rubric: [
        { criterion: 'Correct module structure', description: 'Four focused files; exports and imports are correct and use one module system consistently; index.js has no logic of its own.', points: 35 },
        { criterion: 'Correct results', description: 'Totals, percentages, grades, topper and average are all correct for the sample data.', points: 30 },
        { criterion: 'Readable output and code', description: 'The table lines up, names are clear and functions are small.', points: 20 },
        { criterion: 'GitHub and README', description: 'Repository is public, README explains how to run it and what each module exports.', points: 15 },
      ],
    },
  },

  // ───────────────────────────── NODE & NPM ─────────────────────────────
  {
    code: 'NODE_NPM',
    title: 'Node.js Core Modules & npm',
    tech: 'javascript',
    quiz: {
      questions: [
        {
          q: "What is Node.js?",
          options: ["A JavaScript framework for building web pages in the browser", "A database for storing JSON documents", "A runtime that runs JavaScript outside the browser, built on Chrome's V8 engine", "A newer version of the JavaScript language"],
          answer: 2,
          level: 'easy',
          why: "Node.js is a runtime: it takes the V8 engine from Chrome and adds things like file and network access so JavaScript can run on a server or your laptop. It is not a language version or a framework.",
        },
        {
          q: "Which command creates a package.json file for a new project?",
          options: ["npm init", "npm start", "npm create-json", "node init"],
          answer: 0,
          level: 'easy',
          why: "npm init asks a few questions and writes package.json; npm init -y accepts all the defaults. npm start runs the start script of a project that already exists.",
        },
        {
          q: "Where does npm install packages for a project?",
          options: ["In package.json", "In the Windows system folder", "In a folder called packages", "In a folder called node_modules"],
          answer: 3,
          level: 'easy',
          why: "Installed packages go into node_modules inside the project. package.json only lists the names and versions you depend on.",
        },
        {
          q: "Which core module helps you build file paths that work on both Windows and Linux?",
          options: ["fs", "path", "os", "http"],
          answer: 1,
          level: 'easy',
          why: "path joins and splits paths with the right separator for the system, for example path.join(__dirname, 'data.json'). fs reads and writes files but does not build paths.",
        },
        {
          q: "Why do we add node_modules to .gitignore?",
          options: ["Because Git cannot store JavaScript files", "Because node_modules contains passwords", "Because it is large and anyone can recreate it from package.json with npm install", "Because npm deletes it after every install"],
          answer: 2,
          level: 'easy',
          why: "node_modules can hold thousands of files, and npm install rebuilds it from package.json and package-lock.json. So committing it only makes the repository huge.",
        },
        {
          q: "What is the difference between dependencies and devDependencies in package.json?",
          options: ["devDependencies are needed only while developing (such as nodemon or jest); dependencies are needed for the app to run", "dependencies are installed globally; devDependencies are installed locally", "devDependencies are packages you wrote yourself", "There is no difference; the two names mean the same"],
          answer: 0,
          level: 'medium',
          why: "Packages the running app uses, such as express, go in dependencies. Tools used only during development, like test runners or nodemon, go in devDependencies and can be skipped in production.",
        },
        {
          q: "Which command installs nodemon as a development-only dependency?",
          options: ["npm install nodemon", "npm install -g nodemon", "npm run nodemon --dev", "npm install --save-dev nodemon"],
          answer: 3,
          level: 'medium',
          why: "--save-dev (or -D) records the package under devDependencies. A plain npm install puts it in dependencies, and -g installs it globally instead of in the project.",
        },
        {
          q: "What is logged?\n```javascript\nconst path = require('path');\nconsole.log(path.extname('report.final.pdf'));\n```",
          options: ["final.pdf", ".pdf", "pdf", ".final.pdf"],
          answer: 1,
          level: 'medium',
          why: "extname returns the part from the last dot to the end, including the dot, so it is .pdf. Only the last dot counts, which is why .final.pdf is wrong.",
        },
        {
          q: "package.json contains this. How do you run the greet script?\n```json\n\"scripts\": {\n  \"start\": \"node index.js\",\n  \"greet\": \"node greet.js\"\n}\n```",
          options: ["npm greet", "node greet", "npm run greet", "npm start greet"],
          answer: 2,
          level: 'medium',
          why: "Custom scripts run with npm run <name>. Only a few special names such as start and test can skip the word run, so npm greet does not work.",
        },
        {
          q: "What is package-lock.json for?",
          options: ["It records the exact version of every installed package, including nested ones, so every install gets the same versions", "It locks the project so nobody else can edit package.json", "It stores your npm password", "It lists the files that npm should ignore"],
          answer: 0,
          level: 'medium',
          why: "package.json allows version ranges like ^1.11.0, but the lock file stores the exact versions that were installed. Committing it means your teammates get the same versions you tested with.",
        },
        {
          q: "This program crashes with \"data.toUpperCase is not a function\". Where is the real mistake?\n```javascript\nconst fs = require('fs');                    // line 1\nconst data = fs.readFileSync('notes.txt');  // line 2\nconsole.log(data.toUpperCase());            // line 3\n```",
          options: ["Line 1: fs must be installed with npm before it can be required", "Line 3: toUpperCase must be written as toUppercase", "Line 1: core modules must be imported with import, not require", "Line 2: without an encoding such as 'utf8', readFileSync returns a Buffer, not a string"],
          answer: 3,
          level: 'medium',
          why: "With no encoding, readFileSync gives a Buffer of raw bytes, and a Buffer has no toUpperCase. fs.readFileSync('notes.txt', 'utf8') returns a string. fs is a core module, so it needs no install.",
        },
        {
          q: "package.json lists `\"dayjs\": \"^1.11.10\"`. Which versions may npm install for it?",
          options: ["Only exactly 1.11.10", "Any version from 1.11.10 up to, but not including, 2.0.0", "Any version from 1.11.10 up to, but not including, 1.12.0", "Any version at all, including 2.x"],
          answer: 1,
          level: 'medium',
          why: "The caret allows newer minor and patch versions but not a new major version, so 1.12.0 is fine but 2.0.0 is not. The tilde (~1.11.10) is the one that stays below 1.12.0.",
        },
        {
          q: "What is logged?\n```javascript\nconst path = require('path');\nconsole.log(path.basename('/home/ravi/notes.txt', '.txt'));\n```",
          options: ["notes", "notes.txt", "/home/ravi/notes", "ravi"],
          answer: 0,
          level: 'hard',
          why: "basename returns the last part of the path, notes.txt, and the second argument removes that ending, leaving notes. Without the second argument you would get notes.txt.",
        },
        {
          q: "How is npm ci different from npm install?",
          options: ["npm ci installs packages globally instead of in the project", "npm ci updates every package to its newest version", "npm ci installs exactly what package-lock.json says, starts from a fresh node_modules, and fails if the lock file and package.json disagree", "npm ci only installs devDependencies"],
          answer: 2,
          level: 'hard',
          why: "npm ci is made for clean, repeatable installs, such as on a build server: it never changes the lock file. npm install may update the lock file within the allowed ranges.",
        },
        {
          q: "What is the output?\n```javascript\nconst fs = require('fs');\nfs.readFile(__filename, 'utf8', () => console.log('B'));\nconsole.log('A');\n```",
          options: ["B, then A", "Only A", "Only B", "A, then B"],
          answer: 3,
          level: 'hard',
          why: "fs.readFile is asynchronous: it starts reading and Node carries on, so A is logged first. The callback runs later, after the file has been read, and logs B.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'Course Countdown CLI with npm',
      difficulty: 'easy',
      points: 100,
      description: `Build a small command-line tool that tells a student how many days are left until each upcoming batch starts. It is your first real npm project: a package.json, a script, a core module and a third-party package.

1. Create a folder course-countdown and run npm init -y. Edit package.json so it has a proper name, description, author and "main": "index.js".

2. Create batches.json with at least four batches, each with a course name and a start date such as "2027-01-15".

3. In index.js, use the core modules path and fs to read batches.json (build the file path with path.join(__dirname, 'batches.json') and read it with fs.readFileSync and 'utf8'), then JSON.parse the text.

4. Install one third-party package and use it. dayjs is a good choice for counting days (dayjs(start).diff(dayjs(), 'day')). If you choose chalk for colours, use version 4 with CommonJS, because chalk 5 works only with ES modules.

5. Print one line per batch: the course, the start date and the days left. Batches that have already started should say "Started".

6. Add "start": "node index.js" to the scripts in package.json, and run the tool with npm start.

7. Add a .gitignore that contains node_modules, write a README with how to install and run (npm install, then npm start), and push to a public GitHub repository.`,
      hints: [
        "npm install dayjs adds it to dependencies and creates package-lock.json; commit the lock file.",
        "Clone your own repository into a new folder and run npm install and npm start to prove the README works.",
        "Wrap the file reading in try/catch so a missing batches.json prints a clear message instead of a stack trace.",
      ],
      deliverables: [
        "Public GitHub repository link containing package.json, package-lock.json, index.js, batches.json, README.md and .gitignore (and no node_modules folder)",
        "package.json with name, description, a start script and the third-party package listed under dependencies",
        "index.js that uses path and fs to read batches.json and the third-party package to work out or format the output",
        "Screenshot of npm start showing the countdown for every batch",
      ],
      rubric: [
        { criterion: 'npm project set up correctly', description: 'package.json is filled in, the package is under dependencies, the start script works, the lock file is committed and node_modules is ignored.', points: 30 },
        { criterion: 'Core modules used properly', description: 'Builds the path with path.join and reads the file with fs and utf8; handles a missing file with a clear message.', points: 25 },
        { criterion: 'Working output', description: 'Days left are correct, started batches show "Started", and the third-party package is genuinely used.', points: 30 },
        { criterion: 'README and repository', description: 'A fresh clone works by following the README (npm install, npm start).', points: 15 },
      ],
    },
  },
];
