import { LibTopic } from '../types';

/** index.html for every React web assignment: React 18 + Babel are added by the workspace. */
const reactIndex = (title: string) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <div id="root"></div>
  <!-- App.jsx runs here: React 18 is loaded for you. -->
</body>
</html>
`;

export const reactTopics: LibTopic[] = [
  // ───────────────────────────── INTRO, JSX & PROPS ─────────────────────────────
  {
    code: 'INTRO_JSX_PROPS',
    title: 'Introduction to React: JSX, Components & Props',
    tech: 'react',
    quiz: {
      questions: [
        {
          q: "What is the virtual DOM in React?",
          options: ["A lightweight copy of the UI kept in memory, which React compares with the previous copy to find what really changed", "A second hidden browser window where React runs your code", "A database that stores the HTML of every page", "A special CSS file that React creates for each component"],
          answer: 0,
          level: 'easy',
          why: "React builds a cheap in-memory description of the UI, compares it with the last one and updates only the real DOM nodes that changed. It is not a window, database or stylesheet.",
        },
        {
          q: "In JSX, which attribute gives an element a CSS class?",
          options: ["class", "className", "cssClass", "styleClass"],
          answer: 1,
          level: 'easy',
          why: "JSX is JavaScript, where class is a reserved word, so React uses className. Writing class works in plain HTML but React warns about it in JSX.",
        },
        {
          q: "How do you show the value of the JavaScript variable name inside JSX?",
          options: ["{{name}}", "${name}", "{name}", "(name)"],
          answer: 2,
          level: 'easy',
          why: "Single curly braces put any JavaScript expression into JSX. ${name} only works inside a JavaScript template string, and {{ }} is the syntax of other template languages.",
        },
        {
          q: "What is a function component in React?",
          options: ["A CSS rule that styles a button", "An HTML file that React loads for each page", "A class that must extend HTMLElement", "A JavaScript function that returns JSX describing part of the UI"],
          answer: 3,
          level: 'easy',
          why: "A function component is a plain function that takes props and returns JSX. Classes extending HTMLElement are Web Components, which is a different technology.",
        },
        {
          q: "Why must a component name like Header start with a capital letter?",
          options: ["React treats lowercase tags like <header> as HTML elements, so a capital letter tells it this is your component", "Capital letters make the component load faster", "JavaScript functions cannot start with a lowercase letter", "Babel deletes any component written in lowercase"],
          answer: 0,
          level: 'easy',
          why: "In JSX, <header> means the HTML tag and <Header> means your function. Functions can be lowercase in JavaScript; the rule is only about how JSX reads tag names.",
        },
        {
          q: "Which line has the problem in this component?\n```jsx\nfunction Card() {\n  return (\n    <h2>Title</h2>\n    <p>Body text</p>\n  );\n}\n```",
          options: ["The p tag must be written as <p />", "It returns two elements side by side; JSX must return one parent, so wrap them in a div or a fragment <>...</>", "return cannot be followed by a bracket", "h2 is not allowed inside a component"],
          answer: 1,
          level: 'medium',
          why: "A component returns one JSX expression, so two siblings need a single parent such as <div> or a fragment <></>. The brackets after return are fine and are used to write JSX on many lines.",
        },
        {
          q: "What does this render?\n```jsx\nfunction Greeting(props) {\n  return <h1>Hello, {props.name}!</h1>;\n}\n\n<Greeting name=\"Asha\" />\n```",
          options: ["Hello, props.name!", "Hello, {props.name}!", "Hello, Asha!", "Hello, !"],
          answer: 2,
          level: 'medium',
          why: "Attributes written on a component arrive as the props object, so props.name is \"Asha\" and the braces put its value in the heading. The text props.name would only appear if the braces were missing.",
        },
        {
          q: "React prints \"Each child in a list should have a unique key prop\" for this code. What is the key used for?\n```jsx\n<ul>\n  {courses.map((c) => <li>{c.title}</li>)}\n</ul>\n```",
          options: ["It sets the tab order of the list items", "It is sent to the server to save the list", "It styles each list item differently", "It lets React match each item between renders, so it can update, add or remove the right item"],
          answer: 3,
          level: 'medium',
          why: "Keys give list items a stable identity, so React knows which item changed, moved or was removed. It has nothing to do with styling, focus order or the server; use a unique value such as c.id.",
        },
        {
          q: "Which of these is valid JSX for an image whose address is in the variable url?",
          options: ["<img src={url}>", "<img src={url} />", "<img src=url />", "<img src=\"{url}\">"],
          answer: 1,
          level: 'medium',
          why: "In JSX every tag must be closed, so empty elements like img need />, and a JavaScript value goes in braces. \"{url}\" in quotes would be the literal text {url}, not the variable.",
        },
        {
          q: "What is shown when isLoggedIn is false?\n```jsx\nfunction Banner({ isLoggedIn }) {\n  return (\n    <div>\n      {isLoggedIn ? <p>Welcome back</p> : <p>Please log in</p>}\n    </div>\n  );\n}\n```",
          options: ["Welcome back", "Nothing at all", "Please log in", "false"],
          answer: 2,
          level: 'medium',
          why: "The ternary shows the part after : when the condition is false, so the second paragraph renders. React never prints the boolean false itself.",
        },
        {
          q: "A child component receives a prop called title. Should the child change it, for example with props.title = \"New\"?",
          options: ["No. Props are read-only inside the child; the parent passes a new value when it needs to change", "Yes, changing props is the normal way to update the screen", "Yes, but only inside a loop", "No, because props can only hold strings"],
          answer: 0,
          level: 'medium',
          why: "Props flow one way, from parent to child, and a component must treat them as read-only. Props can hold any value, including numbers, arrays, objects and functions.",
        },
        {
          q: "How many <li> elements does this render?\n```jsx\nconst skills = [\"Java\", \"SQL\", \"React\"];\n\nfunction SkillList() {\n  return (\n    <ul>\n      {skills.map((s) => <li key={s}>{s}</li>)}\n    </ul>\n  );\n}\n```",
          options: ["1", "3", "0", "4"],
          answer: 1,
          level: 'medium',
          why: "map turns each of the three strings into one <li>, and React renders an array of elements one after another. The ul itself is not an li, so the count stays 3.",
        },
        {
          q: "count is 0. What appears on the screen?\n```jsx\n<div>\n  {count && <p>You have new messages</p>}\n</div>\n```",
          options: ["Nothing at all", "0", "You have new messages", "false"],
          answer: 1,
          level: 'hard',
          why: "0 && ... gives 0, and React renders the number 0 as text (it skips only false, null and undefined). Write count > 0 && ... to show nothing when the count is zero.",
        },
        {
          q: "Why does this list show nothing on the screen?\n```jsx\n<ul>\n  {skills.map((s) => {\n    <li key={s}>{s}</li>\n  })}\n</ul>\n```",
          options: ["key must be written as Key", "map cannot be used inside JSX", "Only the first item is shown because of the braces", "The arrow function uses { } without return, so it returns undefined for every item"],
          answer: 3,
          level: 'hard',
          why: "With curly braces an arrow function needs an explicit return; without one, map builds an array of undefined, which React draws as nothing. Use (s) => <li ...> or add return.",
        },
        {
          q: "Why is key={index} (the array position) a poor key for a list where users can delete or reorder items?",
          options: ["Numbers are not allowed as keys", "The index makes React render the list twice", "When items move, the same index points to a different item, so React can keep the wrong state or DOM for an item", "Using index is slower because React must sort the list"],
          answer: 2,
          level: 'hard',
          why: "React matches items by key; after a delete, item B takes item A's index, so React thinks A is still there and can reuse its input text or state. Numbers are allowed as keys; a stable id is simply better.",
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'react',
      title: 'CodeBegun Course Cards',
      difficulty: 'easy',
      points: 100,
      autoWeight: 50,
      images: [
        { key: 'fullstack', file: 'react-intro-course-fullstack.svg', name: 'Full stack course image', note: 'For the Java Full Stack and Python Full Stack cards.' },
        { key: 'dataai', file: 'react-intro-course-data-ai.svg', name: 'Data and AI course image', note: 'For the Data Analytics and AI Engineering cards.' },
      ],
      description: `Build the course section of the CodeBegun home page with React. The list of courses is already in App.jsx as an array; your job is to turn it into reusable card components.

1. Create a function component named CourseCard (write it as function CourseCard(props)) that shows one course: its title, duration and fee.

2. Inside CourseCard, read the values from props, for example props.title and props.duration.

3. In App, render one CourseCard for every course using courses.map(...).

4. Give each CourseCard a key, using the course id (key={course.id}).

5. Use className (not class) to style the cards, and show a small "New" badge only on courses where isNew is true (use && or a ternary).

6. Give the page heading or the card titles the CodeBegun navy colour #051D64 in style.css.

7. Make the page responsive: the cards sit side by side on a laptop and one per row on a phone (add an @media rule).

8. Every card shows its course image at the top: the "Full stack course image" for the two Full Stack courses and the "Data and AI course image" for Data Analytics and AI Engineering. Copy the links from the Design tab → Images to use, paste them into the image field of each course, and render <img src={props.image} alt={props.title} /> in CourseCard.

Open the preview and check that four cards appear and only the new courses carry the badge.`,
      hints: [
        "Pass every field as an attribute: <CourseCard key={course.id} title={course.title} duration={course.duration} fee={course.fee} isNew={course.isNew} />.",
        "{props.isNew && <span className=\"badge\">New</span>} shows the badge only when isNew is true.",
        "display: grid with grid-template-columns: repeat(2, 1fr) gives two columns; switch to 1fr inside @media (max-width: 600px).",
      ],
      starter: [
        { name: 'index.html', code: reactIndex('CodeBegun Courses') },
        {
          name: 'App.jsx',
          code: `// Paste the "Full stack course image" link from the Design tab → Images to use
const FULL_STACK_IMAGE = "";
// Paste the "Data and AI course image" link from the Design tab → Images to use
const DATA_AI_IMAGE = "";

const courses = [
  { id: 1, title: "Java Full Stack", duration: "6 months", fee: 45000, isNew: false, image: FULL_STACK_IMAGE },
  { id: 2, title: "Python Full Stack", duration: "5 months", fee: 40000, isNew: false, image: FULL_STACK_IMAGE },
  { id: 3, title: "Data Analytics", duration: "4 months", fee: 35000, isNew: true, image: DATA_AI_IMAGE },
  { id: 4, title: "AI Engineering", duration: "6 months", fee: 55000, isNew: true, image: DATA_AI_IMAGE },
];

// TODO: write a CourseCard component that shows one course (image, title, duration, fee)

function App() {
  return (
    <main>
      <h1>Our Courses</h1>
      {/* TODO: show one card for every course in the array */}
    </main>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
`,
        },
        {
          name: 'style.css',
          code: `body {
  margin: 0;
  font-family: Arial, sans-serif;
  background: #f4f6f9;
}

main {
  max-width: 900px;
  margin: 0 auto;
  padding: 24px 16px;
}

/* TODO: heading colour, the card grid, one card, the New badge, and a phone layout */
`,
        },
      ],
      solution: [
        { name: 'index.html', code: reactIndex('CodeBegun Courses') },
        {
          name: 'App.jsx',
          code: `const FULL_STACK_IMAGE = "{{img:fullstack}}";
const DATA_AI_IMAGE = "{{img:dataai}}";

const courses = [
  { id: 1, title: "Java Full Stack", duration: "6 months", fee: 45000, isNew: false, image: FULL_STACK_IMAGE },
  { id: 2, title: "Python Full Stack", duration: "5 months", fee: 40000, isNew: false, image: FULL_STACK_IMAGE },
  { id: 3, title: "Data Analytics", duration: "4 months", fee: 35000, isNew: true, image: DATA_AI_IMAGE },
  { id: 4, title: "AI Engineering", duration: "6 months", fee: 55000, isNew: true, image: DATA_AI_IMAGE },
];

function CourseCard(props) {
  return (
    <div className="card">
      <img className="card-img" src={props.image} alt={props.title} />
      <div className="card-top">
        <h2>{props.title}</h2>
        {props.isNew && <span className="badge">New</span>}
      </div>
      <p>Duration: {props.duration}</p>
      <p className="fee">Fee: Rs. {props.fee.toLocaleString("en-IN")}</p>
    </div>
  );
}

function App() {
  return (
    <main>
      <h1>Our Courses</h1>
      <div className="grid">
        {courses.map((course) => (
          <CourseCard
            key={course.id}
            title={course.title}
            duration={course.duration}
            fee={course.fee}
            isNew={course.isNew}
            image={course.image}
          />
        ))}
      </div>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
`,
        },
        {
          name: 'style.css',
          code: `body {
  margin: 0;
  font-family: Arial, sans-serif;
  background: #f4f6f9;
}

main {
  max-width: 900px;
  margin: 0 auto;
  padding: 24px 16px;
}

h1 {
  color: #051D64;
}

.grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 16px;
}

.card {
  background: #ffffff;
  border-radius: 10px;
  padding: 18px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.card-img {
  display: block;
  width: 100%;
  aspect-ratio: 3 / 2;
  object-fit: cover;
  border-radius: 8px;
  margin-bottom: 12px;
}

.card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.card h2 {
  margin: 0;
  font-size: 20px;
  color: #051D64;
}

.badge {
  background: #359AAD;
  color: #ffffff;
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 12px;
}

.fee {
  font-weight: bold;
}

@media (max-width: 600px) {
  .grid {
    grid-template-columns: 1fr;
  }
}
`,
        },
      ],
      checks: [
        { text: 'A CourseCard function component is written', kind: 'source', value: 'function CourseCard', points: 2 },
        { text: 'CourseCard reads its data from props', kind: 'source', value: 'props.', points: 2 },
        { text: 'The cards are made from the array with map', kind: 'source', value: '.map(', points: 2 },
        { text: 'Every card in the list has a key', kind: 'source', value: 'key=', points: 2 },
        { text: 'Elements are styled with className', kind: 'source', value: 'className=', points: 1 },
        { text: 'The CodeBegun navy #051D64 is used', kind: 'color', value: '#051D64', points: 2 },
        { text: 'The page is responsive (viewport meta and an @media rule)', kind: 'responsive', points: 2 },
        { text: 'Uses the "Full stack course image" from the Design tab', kind: 'image', value: '{{img:fullstack}}', points: 1 },
        { text: 'Uses the "Data and AI course image" from the Design tab', kind: 'image', value: '{{img:dataai}}', points: 1 },
      ],
      rubric: [
        { criterion: 'The app really works', description: 'Four cards appear with the right title, duration and fee, and the New badge shows only on Data Analytics and AI Engineering. No errors in the console.', points: 20 },
        { criterion: 'Component and props', description: 'CourseCard is a separate, reusable component that gets everything through props; App only loops and passes data. Keys are the course ids, not the index.', points: 15 },
        { criterion: 'Layout and look', description: 'Clean cards with even spacing, the navy heading colour, two columns on a laptop and one column on a phone.', points: 15 },
      ],
    },
  },

  // ───────────────────────────── STATE & EVENTS ─────────────────────────────
  {
    code: 'STATE_EVENTS',
    title: 'State & Event Handling with useState',
    tech: 'react',
    quiz: {
      questions: [
        {
          q: "What does useState(0) return?",
          options: ["An array with two items: the current value and a function to update it", "Only the number 0", "An object with get and set methods", "A promise that resolves to 0"],
          answer: 0,
          level: 'easy',
          why: "useState returns a pair, usually unpacked as const [count, setCount] = useState(0). It is a plain array, not an object or a promise.",
        },
        {
          q: "Which prop runs a function when a button is clicked in React?",
          options: ["onPress", "onClick", "onTap", "click"],
          answer: 1,
          level: 'easy',
          why: "React event props are camelCase names starting with on, so a click is onClick (not the lowercase HTML onclick). onPress belongs to React Native and onTap does not exist in React DOM.",
        },
        {
          q: "What is the main difference between state and props?",
          options: ["Props can change but state never changes", "State is only for strings and props are only for numbers", "State belongs to the component and can change over time; props are passed in by the parent and are read-only", "There is no difference; they are two names for the same thing"],
          answer: 2,
          level: 'easy',
          why: "A component owns its state and updates it with the setter; props come from the parent and the child must not change them. Both can hold any type of value.",
        },
        {
          q: "What happens after you call setCount(5) in an event handler?",
          options: ["Nothing until the page is refreshed", "The whole browser page reloads", "count changes immediately on the very next line", "React schedules a re-render, and the component runs again with count equal to 5"],
          answer: 3,
          level: 'easy',
          why: "Calling the setter asks React to re-render the component with the new value. The variable in the current run does not change, and the page is never reloaded.",
        },
        {
          q: "Which hook adds a value that a function component remembers between renders and that redraws the screen when it changes?",
          options: ["useState", "useEffect", "useContext", "useId"],
          answer: 0,
          level: 'easy',
          why: "useState stores a value across renders and re-renders when you set it. useEffect runs side effects, useContext reads shared values and useId makes unique ids.",
        },
        {
          q: "count starts at 0. What is count after one click?\n```jsx\nconst [count, setCount] = useState(0);\n\nfunction handleClick() {\n  setCount(count + 1);\n  setCount(count + 1);\n  setCount(count + 1);\n}\n```",
          options: ["3", "1", "0", "2"],
          answer: 1,
          level: 'medium',
          why: "In this render count is 0, so all three calls ask for 0 + 1 = 1. The updates do not stack because each one uses the same old value.",
        },
        {
          q: "count starts at 0. What is count after one click?\n```jsx\nconst [count, setCount] = useState(0);\n\nfunction handleClick() {\n  setCount((c) => c + 1);\n  setCount((c) => c + 1);\n  setCount((c) => c + 1);\n}\n```",
          options: ["1", "2", "3", "0"],
          answer: 2,
          level: 'medium',
          why: "A functional update receives the latest pending value, so the three calls go 0 → 1 → 2 → 3. Use this form when the new value depends on the old one.",
        },
        {
          q: "What is wrong with this button?\n```jsx\n<button onClick={handleClick()}>Save</button>\n```",
          options: ["onClick must be written in lowercase", "Buttons cannot have an onClick in React", "The function name must start with on", "handleClick() is called during every render instead of on click; pass the function itself: onClick={handleClick}"],
          answer: 3,
          level: 'medium',
          why: "The brackets call the function straight away and give onClick its return value. Pass a reference (onClick={handleClick}) or wrap it: onClick={() => handleClick()}.",
        },
        {
          q: "items is a state array. Which line correctly adds newItem so that React re-renders?",
          options: ["setItems([...items, newItem]);", "items.push(newItem);", "items.push(newItem); setItems(items);", "items[items.length] = newItem;"],
          answer: 0,
          level: 'medium',
          why: "State must be replaced, not changed in place: the spread builds a new array. push changes the same array, and setting the same array back looks like no change to React, so it may skip the re-render.",
        },
        {
          q: "What makes this input a controlled input?\n```jsx\n<input value={name} onChange={(e) => setName(e.target.value)} />\n```",
          options: ["The input has a name variable nearby", "Its value comes from state and every keystroke updates that state through onChange", "It is placed inside a form tag", "The browser stores what the user types"],
          answer: 1,
          level: 'medium',
          why: "A controlled input shows exactly what state holds (value={name}) and changes only through onChange. Being inside a form has nothing to do with it.",
        },
        {
          q: "user is { name: \"Ravi\", city: \"Hyderabad\" }. Which update changes only the city and keeps the name?",
          options: ["user.city = \"Pune\";", "setUser({ city: \"Pune\" });", "setUser({ ...user, city: \"Pune\" });", "setUser(user.city = \"Pune\");"],
          answer: 2,
          level: 'medium',
          why: "Spread copies the old fields into a new object, then city is overwritten. setUser({ city }) replaces the whole object, so name would be lost; useState does not merge objects.",
        },
        {
          q: "Inside onChange of a text input, what does e.target.value give you?",
          options: ["The value the input had when the page first loaded", "The key code of the last key pressed", "The name of the input", "The current text in the input, including the latest keystroke"],
          answer: 3,
          level: 'medium',
          why: "e.target is the input element and its value is the full current text. To get only the key pressed you would look at e.key in a key event.",
        },
        {
          q: "count is 0. What is logged when the button is clicked once?\n```jsx\nfunction handleClick() {\n  setCount(count + 1);\n  console.log(count);\n}\n```",
          options: ["1", "0", "undefined", "NaN"],
          answer: 1,
          level: 'hard',
          why: "setCount does not change the count variable of the current render; it schedules the next render. So this run still logs 0, and the screen shows 1 after the re-render.",
        },
        {
          q: "What happens when the user types in this input?\n```jsx\nconst [name, setName] = useState(\"\");\n\nreturn <input value={name} />;\n```",
          options: ["The text does not change, because value is fixed to state and nothing updates it; React warns about a value without onChange", "The text changes normally and name updates too", "The input is removed from the page", "The text changes but name stays empty"],
          answer: 0,
          level: 'hard',
          why: "A controlled value always shows state, and with no onChange the state never changes, so typing has no effect. Add onChange, or use defaultValue for an uncontrolled input.",
        },
        {
          q: "Without StrictMode, the page loads and the button is clicked once. How many times is \"render\" logged in total, and what does the button show?\n```jsx\nfunction Counter() {\n  const [n, setN] = useState(0);\n  console.log(\"render\");\n  return (\n    <button onClick={() => { setN(n + 1); setN(n + 2); }}>\n      {n}\n    </button>\n  );\n}\n```",
          options: ["3 times, shows 3", "3 times, shows 2", "2 times, shows 2", "2 times, shows 1"],
          answer: 2,
          level: 'hard',
          why: "One render on load, then React batches both updates from the click into a single re-render: 2 logs. The last update wins, n + 2 with n = 0, so the button shows 2.",
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'react',
      title: 'Study Planner To-Do List',
      difficulty: 'easy',
      points: 100,
      autoWeight: 50,
      images: [
        { key: 'header', file: 'react-state-planner-header.svg', name: 'Study planner header', note: 'A wide banner above the "Study Planner" heading.' },
        { key: 'empty', file: 'react-state-empty-list.svg', name: 'Empty list picture', note: 'Show it only while the list has no tasks.' },
      ],
      description: `Build a small study planner where a student types topics to revise, adds them to a list, ticks them off and deletes them. Everything lives in React state; nothing is saved to a server.

1. Keep the text box and the list in state with useState (for example text and tasks).

2. Make the input a controlled input: value={text} and an onChange that updates text.

3. Add an "Add" button whose onClick adds the typed topic to the list and clears the box. Ignore empty text.

4. Add the new task without changing the old array: build a new one, for example [...tasks, newTask].

5. Give each task a "Delete" button that removes it using tasks.filter(...).

6. Clicking a task's text marks it done (line-through), and a line above the list shows how many tasks are still left.

7. Use the teal #359AAD for the Add button and make the layout fit a phone screen (add an @media rule).

8. Show the "Study planner header" image as a banner above the heading, and the "Empty list picture" only while there are no tasks (tasks.length === 0 &&). Copy both links from the Design tab → Images to use and paste them into HEADER_IMAGE and EMPTY_IMAGE in App.jsx.

Test it: add three topics, mark one done, delete one, and check that the count is right every time.`,
      hints: [
        "Give each task an id when you create it, for example { id: Date.now(), title: text, done: false }, and use it as the key.",
        "To flip done on one task: setTasks(tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t))).",
        "Tasks left = tasks.filter((t) => !t.done).length.",
      ],
      starter: [
        { name: 'index.html', code: reactIndex('Study Planner') },
        {
          name: 'App.jsx',
          code: `// TODO: take the hooks you need from React here (no import statements in this workspace)

// Paste the "Study planner header" link from the Design tab → Images to use
const HEADER_IMAGE = "";
// Paste the "Empty list picture" link from the Design tab → Images to use
const EMPTY_IMAGE = "";

function App() {
  // TODO: state for the text box and for the list of tasks

  return (
    <div className="app">
      {/* TODO: the header image as a banner here */}
      <h1>Study Planner</h1>
      <div className="add-row">
        <input placeholder="Topic to revise, e.g. Java loops" />
        <button>Add</button>
      </div>
      {/* TODO: how many tasks are left */}
      {/* TODO: the empty list picture, only when there are no tasks */}
      <ul className="tasks">
        {/* TODO: one li per task, with a Delete button */}
      </ul>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
`,
        },
        {
          name: 'style.css',
          code: `body {
  margin: 0;
  font-family: Arial, sans-serif;
  background: #f4f6f9;
}

.app {
  max-width: 520px;
  margin: 40px auto;
  background: #ffffff;
  padding: 24px;
  border-radius: 10px;
}

/* TODO: the add row, the Add button, list items, done tasks, and a phone layout */
`,
        },
      ],
      solution: [
        { name: 'index.html', code: reactIndex('Study Planner') },
        {
          name: 'App.jsx',
          code: `const { useState } = React;

const HEADER_IMAGE = "{{img:header}}";
const EMPTY_IMAGE = "{{img:empty}}";

function App() {
  const [text, setText] = useState("");
  const [tasks, setTasks] = useState([]);

  function addTask() {
    const title = text.trim();
    if (!title) return;
    setTasks([...tasks, { id: Date.now(), title: title, done: false }]);
    setText("");
  }

  function toggleTask(id) {
    setTasks(tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  }

  function deleteTask(id) {
    setTasks(tasks.filter((t) => t.id !== id));
  }

  const left = tasks.filter((t) => !t.done).length;

  return (
    <div className="app">
      <img className="banner" src={HEADER_IMAGE} alt="Study planner with a calendar and checklist" />
      <h1>Study Planner</h1>
      <div className="add-row">
        <input
          placeholder="Topic to revise, e.g. Java loops"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="add" onClick={addTask}>Add</button>
      </div>
      <p className="left">{left} of {tasks.length} tasks left</p>
      {tasks.length === 0 && (
        <img className="empty" src={EMPTY_IMAGE} alt="Empty list: add your first topic" />
      )}
      <ul className="tasks">
        {tasks.map((t) => (
          <li key={t.id}>
            <span className={t.done ? "done" : ""} onClick={() => toggleTask(t.id)}>
              {t.title}
            </span>
            <button className="delete" onClick={() => deleteTask(t.id)}>Delete</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
`,
        },
        {
          name: 'style.css',
          code: `body {
  margin: 0;
  font-family: Arial, sans-serif;
  background: #f4f6f9;
}

.app {
  max-width: 520px;
  margin: 40px auto;
  background: #ffffff;
  padding: 24px;
  border-radius: 10px;
}

h1 {
  margin-top: 0;
  color: #051d64;
}

.banner {
  display: block;
  width: 100%;
  border-radius: 8px;
  margin-bottom: 16px;
}

.empty {
  display: block;
  width: 60%;
  max-width: 240px;
  margin: 8px auto;
}

.add-row {
  display: flex;
  gap: 8px;
}

.add-row input {
  flex: 1;
  padding: 10px;
  border: 1px solid #cccccc;
  border-radius: 6px;
}

.add {
  background: #359AAD;
  color: #ffffff;
  border: none;
  padding: 10px 18px;
  border-radius: 6px;
  cursor: pointer;
}

.left {
  color: #555555;
}

.tasks {
  list-style: none;
  padding: 0;
}

.tasks li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid #eeeeee;
}

.tasks span {
  cursor: pointer;
}

.done {
  text-decoration: line-through;
  color: #999999;
}

.delete {
  background: none;
  border: 1px solid #d9534f;
  color: #d9534f;
  border-radius: 6px;
  padding: 4px 10px;
  cursor: pointer;
}

@media (max-width: 600px) {
  .app {
    margin: 0;
    border-radius: 0;
  }
  .add-row {
    flex-direction: column;
  }
}
`,
        },
      ],
      checks: [
        { text: 'State is kept with useState', kind: 'source', value: 'useState', points: 2 },
        { text: 'The input is controlled with an onChange handler', kind: 'source', value: 'onChange', points: 2 },
        { text: "The input's value comes from state", kind: 'source', value: 'value={', points: 1 },
        { text: 'Buttons react to clicks with onClick', kind: 'source', value: 'onClick', points: 2 },
        { text: 'Tasks are removed with filter (a new array)', kind: 'source', value: '.filter(', points: 2 },
        { text: 'The teal #359AAD is used', kind: 'color', value: '#359AAD', points: 1 },
        { text: 'The page is responsive (viewport meta and an @media rule)', kind: 'responsive', points: 2 },
        { text: 'Uses the "Study planner header" image from the Design tab', kind: 'image', value: '{{img:header}}', points: 1 },
        { text: 'Uses the "Empty list picture" from the Design tab', kind: 'image', value: '{{img:empty}}', points: 1 },
      ],
      rubric: [
        { criterion: 'The app really works', description: 'Adding, ticking off and deleting all work; empty text is ignored; the box clears after Add; the tasks-left count is always right. No console errors.', points: 20 },
        { criterion: 'Correct state updates', description: 'State is never changed in place: new arrays and objects are built with spread, map and filter. Keys are task ids.', points: 15 },
        { criterion: 'Layout and look', description: 'Tidy list, clear done style, teal Add button, and a usable layout on a phone.', points: 15 },
      ],
    },
  },

  // ───────────────────────────── EFFECTS & LIFECYCLE ─────────────────────────────
  {
    code: 'EFFECTS_LIFECYCLE',
    title: 'useEffect & the Component Lifecycle',
    tech: 'react',
    quiz: {
      questions: [
        {
          q: "When does useEffect(() => { ... }, []) run?",
          options: ["Once, after the component is first shown on the screen (mount)", "Before every render", "After every render", "Only when the component is removed"],
          answer: 0,
          level: 'easy',
          why: "An empty dependency array means nothing can trigger it again, so it runs once after the first render. With no array at all it would run after every render.",
        },
        {
          q: "How often does an effect with no dependency array run?\n```jsx\nuseEffect(() => {\n  console.log(\"effect\");\n});\n```",
          options: ["Only once", "After every render", "Never", "Only when the user clicks"],
          answer: 1,
          level: 'easy',
          why: "Leaving out the array tells React to run the effect after the first render and after every re-render. Passing [] is what limits it to once.",
        },
        {
          q: "What is the cleanup function of an effect?",
          options: ["A function React calls to delete the component's state", "A CSS rule that hides old content", "The function you return from the effect; React runs it before the effect runs again and when the component is removed", "A built-in hook called useCleanup"],
          answer: 2,
          level: 'easy',
          why: "Whatever function the effect returns is the cleanup. It is used to clear timers, cancel subscriptions and ignore late responses; there is no useCleanup hook.",
        },
        {
          q: "Which of these is a typical job for useEffect?",
          options: ["Styling a button", "Declaring the props a component accepts", "Rendering a list with map", "Fetching data from a server or starting a timer after the component appears"],
          answer: 3,
          level: 'easy',
          why: "Effects connect a component to things outside React, like the network, timers or document.title. Rendering lists and styling happen in the JSX and CSS.",
        },
        {
          q: "When does this effect run?\n```jsx\nuseEffect(() => {\n  loadProfile(userId);\n}, [userId]);\n```",
          options: ["After the first render, and again whenever userId changes", "Only once, and never again", "Before the component renders", "Every second"],
          answer: 0,
          level: 'easy',
          why: "React runs the effect after mount, then compares userId with its last value after each render and re-runs the effect only if it changed.",
        },
        {
          q: "Why does this component keep sending requests forever?\n```jsx\nconst [items, setItems] = useState([]);\n\nuseEffect(() => {\n  fetch(\"/api/items\")\n    .then((r) => r.json())\n    .then((data) => setItems(data));\n});\n```",
          options: ["fetch always loops by itself", "The effect has no dependency array, so it runs after every render, and setItems causes another render", "items must be declared with let", "r.json() must be called twice"],
          answer: 1,
          level: 'medium',
          why: "Render → effect → setItems → new render → effect again, without end. Adding [] makes the request run once after mount.",
        },
        {
          q: "Without StrictMode, in what order are the letters logged on the first render?\n```jsx\nfunction App() {\n  console.log(\"A\");\n  useEffect(() => {\n    console.log(\"B\");\n  }, []);\n  console.log(\"C\");\n  return <p>Hi</p>;\n}\n```",
          options: ["A B C", "B A C", "A C B", "C A B"],
          answer: 2,
          level: 'medium',
          why: "The function body runs top to bottom during rendering, logging A and C; the effect callback runs only after React has put the result on the screen, so B comes last.",
        },
        {
          q: "Why should you not write useEffect(async () => { ... }, [])?",
          options: ["async functions cannot call fetch", "React only allows async effects inside class components", "It makes the effect run twice as fast", "An async function returns a promise, but React expects an effect to return nothing or a cleanup function"],
          answer: 3,
          level: 'medium',
          why: "React would treat the promise as the cleanup, which breaks it. Define an async function inside the effect and call it, or use .then() chains.",
        },
        {
          q: "This stopwatch keeps ticking faster each time the component is shown again. What is missing?\n```jsx\nuseEffect(() => {\n  const id = setInterval(() => {\n    setSeconds((s) => s + 1);\n  }, 1000);\n}, []);\n```",
          options: ["return () => clearInterval(id); inside the effect", "seconds in the dependency array", "Changing 1000 to 100", "Calling setInterval outside the component"],
          answer: 0,
          level: 'medium',
          why: "Without a cleanup the old interval keeps running after the component goes away, and a new one starts each time it mounts. Returning a function that calls clearInterval stops it.",
        },
        {
          q: "A component has state a and b. The effect below has [a] as its dependency. The user changes only b. Does the effect run again?\n```jsx\nuseEffect(() => {\n  console.log(\"a is\", a);\n}, [a]);\n```",
          options: ["Yes, effects run after every render", "No. The component re-renders, but a did not change, so React skips the effect", "Yes, but only the cleanup runs", "No, and the component does not re-render either"],
          answer: 1,
          level: 'medium',
          why: "Changing b re-renders the component, but React compares the dependency list and a is the same, so the effect is skipped. Only effects without an array run on every render.",
        },
        {
          q: "This effect returns a cleanup. id changes from 1 to 2. What happens?\n```jsx\nuseEffect(() => {\n  const room = connect(id);\n  return () => room.disconnect();\n}, [id]);\n```",
          options: ["Only the new effect runs; the cleanup runs only when the page closes", "Nothing runs, because effects ignore changes after mount", "The cleanup for id 1 runs first, then the effect runs again with id 2", "The effect for id 2 runs first, then the cleanup for id 1"],
          answer: 2,
          level: 'medium',
          why: "Before re-running an effect React cleans up the previous one, so it disconnects from room 1 and then connects to room 2. The cleanup also runs once more when the component is removed.",
        },
        {
          q: "The browser tab should show the cart count, like \"Cart (3)\". What should the dependency array be?\n```jsx\nuseEffect(() => {\n  document.title = \"Cart (\" + count + \")\";\n}, ???);\n```",
          options: ["[] so it runs only once", "No array at all", "[document]", "[count]"],
          answer: 3,
          level: 'medium',
          why: "The effect reads count, so it must re-run whenever count changes. With [] the title would be stuck at the first value; with no array it works but runs after every render for nothing.",
        },
        {
          q: "count starts at 0. What does the screen show after 5 seconds?\n```jsx\nuseEffect(() => {\n  const id = setInterval(() => {\n    setCount(count + 1);\n  }, 1000);\n  return () => clearInterval(id);\n}, []);\n```",
          options: ["5", "1", "0", "It keeps going up without stopping"],
          answer: 1,
          level: 'hard',
          why: "The effect ran once, so its callback always sees count as 0 and keeps setting 0 + 1 = 1. Use the functional form setCount((c) => c + 1) to read the latest value.",
        },
        {
          q: "Why does this effect run after every render, even though it has a dependency array?\n```jsx\nfunction Report() {\n  const filters = { page: 1, size: 10 };\n  useEffect(() => {\n    loadRows(filters);\n  }, [filters]);\n  // ...\n}\n```",
          options: ["A new filters object is created on every render, and React compares objects by reference, so it always looks changed", "Objects are not allowed in dependency arrays", "loadRows is not in the array", "The array must contain strings only"],
          answer: 0,
          level: 'hard',
          why: "React compares dependencies with Object.is, and two separate objects are never equal even with the same contents. Move the object outside the component, or depend on filters.page and filters.size instead.",
        },
        {
          q: "What is the ignore flag doing in this effect?\n```jsx\nuseEffect(() => {\n  let ignore = false;\n  fetch(\"/api/courses/\" + id)\n    .then((r) => r.json())\n    .then((data) => {\n      if (!ignore) setCourse(data);\n    });\n  return () => {\n    ignore = true;\n  };\n}, [id]);\n```",
          options: ["It stops the browser from sending the request", "It makes the request run only once in the whole app", "It hides errors from the console", "If id changes before an older response arrives, the old response is ignored, so it cannot overwrite the newer course"],
          answer: 3,
          level: 'hard',
          why: "When id changes, the cleanup marks the previous run as stale; a slow old response then skips setCourse. The request is still sent; only its result is ignored.",
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'react',
      title: 'Latest Posts from an API',
      difficulty: 'medium',
      points: 100,
      autoWeight: 50,
      images: [
        { key: 'banner', file: 'react-effects-posts-header.svg', name: 'Latest posts banner', note: 'A wide banner at the top of the page, above "Latest posts".' },
      ],
      description: `Build a "Latest posts" page that loads five posts from a free test API when the page opens, shows a loading message while it waits and a clear error message if the request fails.

The address is: https://jsonplaceholder.typicode.com/posts?_limit=5

1. Keep three pieces of state with useState: posts (an array), loading (true at the start) and error (empty at the start).

2. Load the posts inside useEffect with an empty dependency array, so the request runs once when the page appears.

3. Use fetch( ... ) to call the address and turn the response into JSON.

4. When the request finishes, call setLoading(false), whether it worked or not.

5. If something goes wrong, show the error message on the page (handle it with .catch or try/catch).

6. Show each post's title and body in its own card, rendered with map and a key (use the post id).

7. Use the navy #051D64 for the post titles, and add an @media rule so the cards fit a phone.

8. Show the "Latest posts banner" image across the top of the page, above the heading, with an alt text. Copy its link from the Design tab → Images to use and paste it into BANNER_IMAGE in App.jsx.

Test the error message by changing the address to a wrong one for a moment, then change it back.`,
      hints: [
        "fetch(url).then((res) => res.json()).then((data) => setPosts(data)).catch((err) => setError(err.message)).finally(() => setLoading(false));",
        "fetch does not fail on a 404 by itself: check res.ok and throw new Error(...) when it is false.",
        "Return early from App: if (loading) return <p>Loading...</p>; and the same for error.",
      ],
      starter: [
        { name: 'index.html', code: reactIndex('Latest Posts') },
        {
          name: 'App.jsx',
          code: `// TODO: take the hooks you need from React here (no import statements in this workspace)

const API_URL = "https://jsonplaceholder.typicode.com/posts?_limit=5";
// Paste the "Latest posts banner" link from the Design tab → Images to use
const BANNER_IMAGE = "";

function App() {
  // TODO: state for the posts, the loading flag and the error message

  // TODO: load the posts once, when the page appears

  return (
    <main>
      {/* TODO: the banner image here */}
      <h1>Latest posts</h1>
      {/* TODO: loading message, error message, or one card per post */}
    </main>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
`,
        },
        {
          name: 'style.css',
          code: `body {
  margin: 0;
  font-family: Arial, sans-serif;
  background: #f4f6f9;
}

main {
  max-width: 760px;
  margin: 0 auto;
  padding: 24px 16px;
}

/* TODO: post cards, titles, the loading and error messages, and a phone layout */
`,
        },
      ],
      solution: [
        { name: 'index.html', code: reactIndex('Latest Posts') },
        {
          name: 'App.jsx',
          code: `const { useState, useEffect } = React;

const API_URL = "https://jsonplaceholder.typicode.com/posts?_limit=5";
const BANNER_IMAGE = "{{img:banner}}";

function PostCard(props) {
  return (
    <article className="post">
      <h2>{props.title}</h2>
      <p>{props.body}</p>
    </article>
  );
}

function App() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let ignore = false;
    fetch(API_URL)
      .then((res) => {
        if (!res.ok) throw new Error("The server answered " + res.status);
        return res.json();
      })
      .then((data) => {
        if (!ignore) setPosts(data);
      })
      .catch((err) => {
        if (!ignore) setError(err.message);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, []);

  return (
    <main>
      <img className="banner" src={BANNER_IMAGE} alt="Posts loading from an API into cards" />
      <h1>Latest posts</h1>
      {loading && <p className="info">Loading posts...</p>}
      {error && <p className="error">Could not load posts: {error}</p>}
      {!loading && !error && (
        <div className="list">
          {posts.map((post) => (
            <PostCard key={post.id} title={post.title} body={post.body} />
          ))}
        </div>
      )}
    </main>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
`,
        },
        {
          name: 'style.css',
          code: `body {
  margin: 0;
  font-family: Arial, sans-serif;
  background: #f4f6f9;
}

main {
  max-width: 760px;
  margin: 0 auto;
  padding: 24px 16px;
}

.banner {
  display: block;
  width: 100%;
  border-radius: 10px;
}

.list {
  display: grid;
  gap: 14px;
}

.post {
  background: #ffffff;
  border-left: 4px solid #359aad;
  border-radius: 8px;
  padding: 16px 20px;
}

.post h2 {
  margin: 0 0 8px;
  font-size: 18px;
  color: #051D64;
  text-transform: capitalize;
}

.post p {
  margin: 0;
  color: #444444;
  line-height: 1.5;
}

.info {
  color: #555555;
}

.error {
  background: #fdecea;
  color: #b3261e;
  padding: 12px;
  border-radius: 6px;
}

@media (max-width: 600px) {
  main {
    padding: 16px 10px;
  }
  .post {
    padding: 12px 14px;
  }
}
`,
        },
      ],
      checks: [
        { text: 'State is kept with useState', kind: 'source', value: 'useState', points: 1 },
        { text: 'The posts are loaded inside useEffect', kind: 'source', value: 'useEffect', points: 2 },
        { text: 'The data is requested with fetch', kind: 'source', value: 'fetch(', points: 2 },
        { text: 'The loading flag is switched off with setLoading', kind: 'source', value: 'setLoading', points: 2 },
        { text: 'Errors are caught and handled', kind: 'source', value: 'catch', points: 1 },
        { text: 'Each post in the list has a key', kind: 'source', value: 'key=', points: 1 },
        { text: 'The navy #051D64 is used for the titles', kind: 'color', value: '#051D64', points: 1 },
        { text: 'The page is responsive (viewport meta and an @media rule)', kind: 'responsive', points: 2 },
        { text: 'Uses the "Latest posts banner" image from the Design tab', kind: 'image', value: '{{img:banner}}', points: 1 },
      ],
      rubric: [
        { criterion: 'The app really works', description: 'Five posts appear after a short loading message; with a wrong address a readable error is shown instead; the request runs once, not in a loop.', points: 20 },
        { criterion: 'Effect written correctly', description: 'The fetch sits in useEffect with [], loading is turned off in every case, a failed response (res.ok false) is treated as an error, and no async function is passed straight to useEffect.', points: 15 },
        { criterion: 'Components and look', description: 'Posts are drawn by a small card component with props; cards are readable with the navy titles and fit a phone.', points: 15 },
      ],
    },
  },

  // ───────────────────────────── ROUTING ─────────────────────────────
  {
    code: 'ROUTING',
    title: 'React Router: useParams, useNavigate & Protected Routes',
    tech: 'react',
    quiz: {
      questions: [
        {
          q: "In react-router-dom v6, which component wraps the app so that routing works with normal browser URLs?",
          options: ["BrowserRouter", "RouteProvider", "Routes", "Navigate"],
          answer: 0,
          level: 'easy',
          why: "BrowserRouter connects React Router to the browser's address bar and history. Routes groups the routes inside it, and Navigate redirects.",
        },
        {
          q: "Why do we use <Link to=\"/courses\"> instead of <a href=\"/courses\"> inside a React Router app?",
          options: ["Link makes the text bold", "Link changes the page without a full reload, so the app keeps its state and loads faster", "a tags are not allowed in JSX", "Link sends the URL to the server first"],
          answer: 1,
          level: 'easy',
          why: "Link updates the URL and lets React Router swap the component in place. A plain a tag reloads the whole page from the server, losing all state.",
        },
        {
          q: "In react-router-dom v6, which component holds a group of Route elements and picks the one that matches the URL?",
          options: ["Switch", "Router", "Routes", "RouteGroup"],
          answer: 2,
          level: 'easy',
          why: "v6 uses <Routes>. <Switch> did this job in v5 and was removed in v6.",
        },
        {
          q: "Which route shows CourseDetail for URLs like /courses/42 and /courses/7?",
          options: ["<Route path=\"/courses/42\" element={<CourseDetail />} />", "<Route path=\"/courses/{id}\" element={<CourseDetail />} />", "<Route path=\"/courses\" component={CourseDetail} />", "<Route path=\"/courses/:id\" element={<CourseDetail />} />"],
          answer: 3,
          level: 'easy',
          why: "A colon marks a URL parameter, so :id matches any value in that place. {id} is not router syntax, and component= is the old v5 prop.",
        },
        {
          q: "What does the useNavigate hook give you?",
          options: ["A function you call to move to another page from code, for example after a form is submitted", "The current URL as a string", "A list of all routes in the app", "A Link component with extra styles"],
          answer: 0,
          level: 'easy',
          why: "const navigate = useNavigate(); then navigate(\"/dashboard\") changes the page from an event handler. To read the current URL you would use useLocation.",
        },
        {
          q: "The route is /courses/:id and the URL is /courses/42. What is id here?\n```jsx\nfunction CourseDetail() {\n  const { id } = useParams();\n  // ...\n}\n```",
          options: ["The number 42", "The string \"42\"", "undefined", "The string \"/courses/42\""],
          answer: 1,
          level: 'medium',
          why: "URL parameters are always strings, so id is \"42\". Convert it with Number(id) before comparing it with a numeric id, or the === check will fail.",
        },
        {
          q: "What does { replace: true } change in this call?\n```jsx\nnavigate(\"/login\", { replace: true });\n```",
          options: ["It reloads the whole page", "It replaces the login page's content with the current page", "It replaces the current entry in the browser history, so the Back button does not return to the page you left", "It clears localStorage"],
          answer: 2,
          level: 'medium',
          why: "Normally navigate adds a new history entry; replace swaps the current one. That is useful after login or logout so Back does not return to a page the user should not see.",
        },
        {
          q: "In a layout component used for nested routes, what is <Outlet /> for?",
          options: ["It opens a link in a new tab", "It logs the user out", "It shows a 404 message", "It marks where the matching child route's component is drawn inside the parent"],
          answer: 3,
          level: 'medium',
          why: "The parent route renders its layout, and <Outlet /> is the slot where the child route appears. Without it the child route matches but nothing is shown.",
        },
        {
          q: "This line is in a react-router-dom v6 app, but the About page never appears. Why?\n```jsx\n<Route path=\"/about\" component={About} />\n```",
          options: ["v6 does not use the component prop; it should be element={<About />}", "The path must not start with /", "About must be written in lowercase", "Route must be self-closed with </Route>"],
          answer: 0,
          level: 'medium',
          why: "component= is v5 syntax. In v6 you pass a JSX element: <Route path=\"/about\" element={<About />} />. The self-closing tag and the path are fine.",
        },
        {
          q: "What does navigate(-1) do?",
          options: ["Goes to the route with id -1", "Goes back one page in the history, like the browser's Back button", "Reloads the current page", "Removes the last route from the app"],
          answer: 1,
          level: 'medium',
          why: "A number moves through the history: -1 goes back one step and 1 goes forward. It does not touch the route list or the URL parameters.",
        },
        {
          q: "A user with no token in localStorage opens /dashboard. What happens?\n```jsx\nfunction ProtectedRoute({ children }) {\n  const token = localStorage.getItem(\"token\");\n  if (!token) {\n    return <Navigate to=\"/login\" replace />;\n  }\n  return children;\n}\n\n<Route path=\"/dashboard\" element={\n  <ProtectedRoute><Dashboard /></ProtectedRoute>\n} />\n```",
          options: ["The Dashboard is shown with empty data", "An error is thrown and the page goes blank", "The user is sent to /login, and Back does not return to /dashboard", "The user stays on /dashboard and sees nothing"],
          answer: 2,
          level: 'medium',
          why: "getItem returns null, so the guard renders <Navigate>, which redirects to /login; replace swaps the history entry. Dashboard is never rendered.",
        },
        {
          q: "What is a route with path=\"*\" usually used for?",
          options: ["The home page", "Matching every page so it shows on all of them", "Protecting all routes", "A \"Page not found\" screen for URLs that match no other route"],
          answer: 3,
          level: 'medium',
          why: "* matches anything, but React Router v6 ranks routes by how specific they are, so it is used only when nothing else matches. That makes it the place for a 404 page.",
        },
        {
          q: "The front end hides the Dashboard route when there is no JWT in localStorage. Is the data now safe?",
          options: ["No. Anyone can put a fake token in localStorage; the server must check the token on every API request", "Yes, a user can never see the Dashboard without logging in", "Yes, because localStorage is encrypted by the browser", "Yes, as long as the route uses Navigate with replace"],
          answer: 0,
          level: 'hard',
          why: "A protected route only improves the user experience; the browser is fully under the user's control. Real security is the back end verifying the JWT and refusing requests without a valid one.",
        },
        {
          q: "The Dashboard component renders an <Outlet />. Which URL shows the Profile page inside it?\n```jsx\n<Route path=\"/dashboard\" element={<Dashboard />}>\n  <Route path=\"profile\" element={<Profile />} />\n</Route>\n```",
          options: ["/profile", "/dashboard/profile", "/profile/dashboard", "/dashboard#profile"],
          answer: 1,
          level: 'hard',
          why: "A child path without a leading slash is relative to its parent, so it becomes /dashboard/profile. Dashboard renders first and Profile appears where the Outlet is.",
        },
        {
          q: "The route is /courses/:courseId/lessons/:lessonId and the URL is /courses/7/lessons/3. What does useParams() return?",
          options: ["{ id: \"7\" }", "[\"7\", \"3\"]", "{ courseId: \"7\", lessonId: \"3\" }", "{ courseId: 7, lessonId: 3 }"],
          answer: 2,
          level: 'hard',
          why: "useParams returns an object with one property per :name in the path, and every value is a string. The numbers 7 and 3 would only appear after you convert them.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'CodeBegun Course Portal with React Router',
      difficulty: 'medium',
      points: 100,
      description: `Build a small multi-page course portal on your own laptop with Vite and react-router-dom v6, then push it to GitHub. There is no real back end: the course list is an array in your code and login only saves a fake token.

1. Create the project: npm create vite@latest course-portal -- --template react, then npm install react-router-dom.

2. Wrap the app in BrowserRouter and add a navigation bar with Link elements for Home, Courses, Dashboard and Login.

3. Pages and routes:
   - / → Home: a short welcome.
   - /courses → Courses: a list of at least four courses from an array, each a Link to its detail page.
   - /courses/:id → Course detail: read id with useParams, find the course (remember id is a string) and show its details, or "Course not found".
   - /login → Login: a form with email and password; on submit store a fake token with localStorage.setItem("token", "demo-token") and send the user to /dashboard with useNavigate.
   - /dashboard → Dashboard: protected. A ProtectedRoute component checks localStorage for the token and redirects to /login with <Navigate replace /> when it is missing.
   - * → a "Page not found" page.

4. Add a Logout button on the Dashboard that removes the token and navigates to /login.

5. Push the code to a public GitHub repository with a README that lists the routes and how to run the app (npm install, npm run dev).`,
      hints: [
        "Keep the course array in its own file (src/data/courses.js) and import it into both the list and the detail page.",
        "courses.find((c) => c.id === Number(id)) — the URL parameter is a string.",
        "Test the guard: clear localStorage in DevTools (Application tab), then open /dashboard directly in the address bar.",
      ],
      deliverables: [
        'GitHub repository link with the Vite + React project (no node_modules folder committed)',
        'Routes for Home, Courses, Course detail (/courses/:id with useParams), Login, Dashboard and a * page-not-found route',
        'A ProtectedRoute component that redirects to /login when there is no token, plus working login and logout',
        'README with the list of routes, how to run the app, and 2 screenshots (course detail and dashboard)',
      ],
      rubric: [
        { criterion: 'Routing setup', description: 'BrowserRouter, Routes and Route with element= are used correctly; navigation uses Link with no full page reloads; unknown URLs show the not-found page.', points: 25 },
        { criterion: 'Dynamic detail page', description: 'The detail page reads id with useParams, converts it, finds the right course and handles an id that does not exist.', points: 25 },
        { criterion: 'Protected route and auth flow', description: 'Login stores the fake token and uses useNavigate; /dashboard redirects to /login without a token (with replace); logout clears the token.', points: 30 },
        { criterion: 'Code quality and repository', description: 'One component per page in its own file, clean folder structure, sensible commits, and a clear README with screenshots.', points: 20 },
      ],
    },
  },

  // ───────────────────────────── CONTEXT ─────────────────────────────
  {
    code: 'CONTEXT',
    title: 'React Context: Sharing State with a Provider',
    tech: 'react',
    quiz: {
      questions: [
        {
          q: "What is prop drilling?",
          options: ["Passing a prop through several components that do not use it, only so a deeply nested child can get it", "Changing a prop inside a child component", "Using too many CSS classes on one element", "Fetching props from the server"],
          answer: 0,
          level: 'easy',
          why: "When App → Layout → Header → Avatar all pass user down but only Avatar uses it, the middle components are just carrying it. Context lets Avatar read it directly.",
        },
        {
          q: "Which React function creates a new context?",
          options: ["useContext", "createContext", "makeContext", "React.provide"],
          answer: 1,
          level: 'easy',
          why: "createContext(defaultValue) creates the context object. useContext reads it inside a component; the other two do not exist.",
        },
        {
          q: "In React 18, which hook reads a context value inside a function component?",
          options: ["useState", "useEffect", "useContext", "useProvider"],
          answer: 2,
          level: 'easy',
          why: "useContext(MyContext) returns the value from the nearest Provider above. useState and useEffect are for state and side effects, and useProvider does not exist.",
        },
        {
          q: "What does the value prop on a context Provider do?\n```jsx\n<ThemeContext.Provider value=\"dark\">\n  <Page />\n</ThemeContext.Provider>\n```",
          options: ["It sets the CSS of the Page", "It is passed only to Page and not to Page's children", "It is the default value used when no Provider exists", "It sets the value that every component inside the Provider gets from useContext"],
          answer: 3,
          level: 'easy',
          why: "Every component below the Provider, at any depth, reads \"dark\" with useContext. The default value is the one given to createContext and is used only when there is no Provider above.",
        },
        {
          q: "Which data is a good fit for context?",
          options: ["The colour theme or the logged-in user, which many components across the app need", "The text of one input box used by one form", "A counter used by a single button", "The loop index inside a map"],
          answer: 0,
          level: 'easy',
          why: "Context suits values needed in many places at different depths, like theme, auth or language. Local values used by one component belong in that component's state.",
        },
        {
          q: "There is no Provider anywhere. What does Label show?\n```jsx\nconst ThemeContext = createContext(\"light\");\n\nfunction Label() {\n  const theme = useContext(ThemeContext);\n  return <p>{theme}</p>;\n}\n\nfunction App() {\n  return <Label />;\n}\n```",
          options: ["Nothing, it throws an error", "light", "undefined", "dark"],
          answer: 1,
          level: 'medium',
          why: "Without a Provider above, useContext returns the default value passed to createContext, which is \"light\". It is not an error.",
        },
        {
          q: "What do the two Labels show, top to bottom?\n```jsx\nconst ThemeContext = createContext(\"light\");\n\nfunction Label() {\n  return <p>{useContext(ThemeContext)}</p>;\n}\n\nfunction App() {\n  return (\n    <ThemeContext.Provider value=\"dark\">\n      <Label />\n      <ThemeContext.Provider value=\"blue\">\n        <Label />\n      </ThemeContext.Provider>\n    </ThemeContext.Provider>\n  );\n}\n```",
          options: ["dark, dark", "blue, blue", "dark, blue", "light, blue"],
          answer: 2,
          level: 'medium',
          why: "useContext reads the nearest Provider above the component. The first Label is inside only the dark one; the second is inside the blue one, which is closer.",
        },
        {
          q: "A deep child needs to switch the theme, not just read it. What is the usual way?",
          options: ["Change the default value passed to createContext", "Call createContext again inside the child", "Change the theme variable directly with theme = \"dark\"", "Keep theme in useState in the Provider's component and pass both, like value={{ theme, setTheme }}"],
          answer: 3,
          level: 'medium',
          why: "Context only carries values; state still lives in a component. Passing the setter through context lets any child call setTheme, which re-renders the Provider with the new value.",
        },
        {
          q: "The value given to a Provider changes. Which components re-render because of it?",
          options: ["Every component below that Provider that reads this context with useContext", "Only the direct children of the Provider", "No component; context values are read once", "Every component in the whole app, even outside the Provider"],
          answer: 0,
          level: 'medium',
          why: "React finds every component that uses this context under that Provider and re-renders it with the new value, at any depth. Components outside the Provider are not affected.",
        },
        {
          q: "React 19 added use(ThemeContext). How is it different from useContext(ThemeContext)?",
          options: ["use only works inside class components", "use reads the same value, but it may also be called inside if statements and loops, which useContext may not", "use creates a new context each time", "use reads only the default value and ignores Providers"],
          answer: 1,
          level: 'medium',
          why: "use(Context) returns the nearest Provider's value just like useContext, but React allows calling it conditionally. It is not available in React 18, so our workspace uses useContext.",
        },
        {
          q: "Why does the Button show \"light\" instead of \"dark\"?\n```jsx\nconst ThemeContext = createContext(\"light\");\n\nfunction Button() {\n  const theme = useContext(ThemeContext);\n  return <button>{theme}</button>;\n}\n\nfunction App() {\n  return (\n    <div>\n      <ThemeContext.Provider value=\"dark\">\n        <Header />\n      </ThemeContext.Provider>\n      <Button />\n    </div>\n  );\n}\n```",
          options: ["useContext always returns the default value", "The Provider value must be an object", "Button is outside the Provider, so it gets the default value", "Header must also call useContext"],
          answer: 2,
          level: 'medium',
          why: "Only components inside a Provider see its value. Button is a sibling of the Provider, so it falls back to the createContext default; move it inside the Provider to get \"dark\".",
        },
        {
          q: "When should you NOT reach for context?",
          options: ["When the theme is used by twenty components", "When the logged-in user is needed in the navbar and the profile page", "When the shopping cart count shows in several places", "When a value is needed only by a child one level down; just pass it as a prop"],
          answer: 3,
          level: 'medium',
          why: "Props are simpler and make the data flow easy to follow. Context is worth it when many components at different depths need the same value.",
        },
        {
          q: "CartProvider re-renders often for other reasons, and every component using CartContext re-renders with it, even when count has not changed. Why?\n```jsx\nfunction CartProvider({ children }) {\n  const [count, setCount] = useState(0);\n  return (\n    <CartContext.Provider value={{ count, setCount }}>\n      {children}\n    </CartContext.Provider>\n  );\n}\n```",
          options: ["value={{ count, setCount }} builds a new object on each render, so React sees a changed value; wrap it in useMemo with [count]", "setCount should not be put in context", "children always re-render with their parent", "createContext must be called inside CartProvider"],
          answer: 0,
          level: 'hard',
          why: "React compares the Provider value by reference, and a new object literal is never equal to the last one. useMemo(() => ({ count, setCount }), [count]) keeps the same object until count changes.",
        },
        {
          q: "In React 18, which line correctly provides the value \"dark\" to everything inside it?",
          options: ["<ThemeContext value=\"dark\"> ... </ThemeContext>", "<ThemeContext.Provider value=\"dark\"> ... </ThemeContext.Provider>", "<Provider context={ThemeContext} value=\"dark\"> ... </Provider>", "<ThemeContext.Consumer value=\"dark\"> ... </ThemeContext.Consumer>"],
          answer: 1,
          level: 'hard',
          why: "In React 18 you must render ThemeContext.Provider. Rendering <ThemeContext> directly as a provider only became possible in React 19, and Consumer reads a value rather than providing one.",
        },
        {
          q: "The Add button is clicked twice. What does Badge show?\n```jsx\nconst CartContext = createContext(null);\n\nfunction AddButton() {\n  const { setCount } = useContext(CartContext);\n  return <button onClick={() => setCount((c) => c + 1)}>Add</button>;\n}\n\nfunction Badge() {\n  const { count } = useContext(CartContext);\n  return <span>{count}</span>;\n}\n\nfunction App() {\n  const [count, setCount] = useState(0);\n  return (\n    <CartContext.Provider value={{ count, setCount }}>\n      <Badge />\n      <AddButton />\n    </CartContext.Provider>\n  );\n}\n```",
          options: ["0", "1", "2", "undefined"],
          answer: 2,
          level: 'hard',
          why: "Each click updates App's state, App re-renders with a new value, and Badge, which reads the context, re-renders too. Two functional updates take count from 0 to 2.",
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'react',
      title: 'Light and Dark Theme with Context',
      difficulty: 'medium',
      points: 100,
      autoWeight: 50,
      images: [
        { key: 'logo', file: 'react-context-logo.svg', name: 'Theme app logo', note: 'Next to "CodeBegun" in the header, about 40px high. It has its own white tile, so it works in both themes.' },
      ],
      description: `Add a light/dark theme switch to a small CodeBegun page. The header, the course cards and the footer all need to know the current theme, and the button in the header must change it for everyone, without passing the theme down as props.

1. Create a ThemeContext with createContext.

2. Write a ThemeProvider component that keeps the theme ("light" or "dark") in useState and has a toggleTheme function.

3. In ThemeProvider, wrap its children in ThemeContext.Provider and pass value={{ theme, toggleTheme }}.

4. In the Header, read the context with useContext and add a button that calls toggleTheme. Its label says "Dark mode" or "Light mode" depending on the current theme.

5. The course cards and the footer also read the theme with useContext and change their look (add a "dark" class to them when the theme is dark). The footer shows the current theme name.

6. In style.css, use the navy #051D64 as the dark background and the teal #359AAD for the toggle button.

7. Make the cards stack one per row on a phone (add an @media rule).

8. Show the "Theme app logo" image next to "CodeBegun" in the header, with an alt text. Copy its link from the Design tab → Images to use and paste it into LOGO_URL in App.jsx.

Note: React 19 can also read context with use(), but this workspace runs React 18, so use useContext.`,
      hints: [
        "Wrap the whole page once in App: <ThemeProvider><Page /></ThemeProvider>.",
        "className={\"card \" + theme} gives \"card light\" or \"card dark\".",
        "setTheme((t) => (t === \"light\" ? \"dark\" : \"light\")) flips the theme safely.",
      ],
      starter: [
        { name: 'index.html', code: reactIndex('Theme Switcher') },
        {
          name: 'App.jsx',
          code: `// TODO: take what you need from React here (no import statements in this workspace)

// TODO: create the theme context

// TODO: a ThemeProvider component that holds the theme and shares it

// Paste the "Theme app logo" link from the Design tab → Images to use
const LOGO_URL = "";

function Header() {
  return (
    <header className="header">
      {/* TODO: the logo image next to the title */}
      <h1>CodeBegun</h1>
      {/* TODO: a button that switches the theme */}
    </header>
  );
}

function CourseCard(props) {
  return (
    <div className="card">
      <h2>{props.title}</h2>
      <p>{props.text}</p>
    </div>
  );
}

function App() {
  return (
    <div className="page">
      <Header />
      <main className="grid">
        <CourseCard title="Java Full Stack" text="Core Java, Spring Boot, React and SQL." />
        <CourseCard title="Python Full Stack" text="Python, Django, React and SQL." />
        <CourseCard title="Data Analytics" text="Excel, SQL, Power BI and Python." />
      </main>
      <footer className="footer">Current theme: ?</footer>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
`,
        },
        {
          name: 'style.css',
          code: `body {
  margin: 0;
  font-family: Arial, sans-serif;
}

.page {
  min-height: 100vh;
  background: #f4f6f9;
  color: #222222;
}

.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 24px;
}

/* TODO: the grid of cards, the toggle button, dark styles, and a phone layout */
`,
        },
      ],
      solution: [
        { name: 'index.html', code: reactIndex('Theme Switcher') },
        {
          name: 'App.jsx',
          code: `const { useState, createContext, useContext } = React;

const ThemeContext = createContext(null);

function ThemeProvider(props) {
  const [theme, setTheme] = useState("light");

  function toggleTheme() {
    setTheme((t) => (t === "light" ? "dark" : "light"));
  }

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {props.children}
    </ThemeContext.Provider>
  );
}

const LOGO_URL = "{{img:logo}}";

function Header() {
  const { theme, toggleTheme } = useContext(ThemeContext);
  return (
    <header className="header">
      <div className="brand">
        <img className="logo" src={LOGO_URL} alt="Theme app logo" />
        <h1>CodeBegun</h1>
      </div>
      <button className="toggle" onClick={toggleTheme}>
        {theme === "light" ? "Dark mode" : "Light mode"}
      </button>
    </header>
  );
}

function CourseCard(props) {
  const { theme } = useContext(ThemeContext);
  return (
    <div className={"card " + theme}>
      <h2>{props.title}</h2>
      <p>{props.text}</p>
    </div>
  );
}

function Footer() {
  const { theme } = useContext(ThemeContext);
  return <footer className={"footer " + theme}>Current theme: {theme}</footer>;
}

function Page() {
  const { theme } = useContext(ThemeContext);
  return (
    <div className={"page " + theme}>
      <Header />
      <main className="grid">
        <CourseCard title="Java Full Stack" text="Core Java, Spring Boot, React and SQL." />
        <CourseCard title="Python Full Stack" text="Python, Django, React and SQL." />
        <CourseCard title="Data Analytics" text="Excel, SQL, Power BI and Python." />
      </main>
      <Footer />
    </div>
  );
}

function App() {
  return (
    <ThemeProvider>
      <Page />
    </ThemeProvider>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
`,
        },
        {
          name: 'style.css',
          code: `body {
  margin: 0;
  font-family: Arial, sans-serif;
}

.page {
  min-height: 100vh;
  background: #f4f6f9;
  color: #222222;
  transition: background 0.3s, color 0.3s;
}

.page.dark {
  background: #051D64;
  color: #f1f1f1;
}

.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 24px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
}

.logo {
  width: 40px;
  height: 40px;
}

.toggle {
  background: #359AAD;
  color: #ffffff;
  border: none;
  padding: 8px 16px;
  border-radius: 20px;
  cursor: pointer;
}

.grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
  padding: 0 24px 24px;
}

.card {
  background: #ffffff;
  border-radius: 10px;
  padding: 18px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.card.dark {
  background: #0d2a80;
  color: #f1f1f1;
  box-shadow: none;
}

.card h2 {
  margin-top: 0;
  font-size: 19px;
}

.footer {
  text-align: center;
  padding: 16px;
  border-top: 1px solid #dddddd;
}

.footer.dark {
  border-top-color: #2a4296;
}

@media (max-width: 700px) {
  .grid {
    grid-template-columns: 1fr;
  }
}
`,
        },
      ],
      checks: [
        { text: 'A context is created with createContext', kind: 'source', value: 'createContext', points: 2 },
        { text: 'Components read the theme with useContext', kind: 'source', value: 'useContext', points: 2 },
        { text: 'The page is wrapped in a context Provider', kind: 'source', value: 'Provider', points: 2 },
        { text: 'The theme is kept in state with useState', kind: 'source', value: 'useState', points: 1 },
        { text: 'The toggle button has an onClick', kind: 'source', value: 'onClick', points: 1 },
        { text: 'The navy #051D64 is used for the dark theme', kind: 'color', value: '#051D64', points: 1 },
        { text: 'The teal #359AAD is used for the toggle button', kind: 'color', value: '#359AAD', points: 1 },
        { text: 'The page is responsive (viewport meta and an @media rule)', kind: 'responsive', points: 2 },
        { text: 'Uses the "Theme app logo" image from the Design tab', kind: 'image', value: '{{img:logo}}', points: 1 },
      ],
      rubric: [
        { criterion: 'The app really works', description: 'The button switches the header, cards and footer between light and dark together; the label and the footer text always match the current theme.', points: 20 },
        { criterion: 'Context used properly', description: 'The theme lives in ThemeProvider state and reaches the components only through context: no theme props passed down. Provider wraps the page once.', points: 15 },
        { criterion: 'Look in both themes', description: 'Both themes are readable with good contrast, the toggle stands out, and the cards stack on a phone.', points: 15 },
      ],
    },
  },
];
