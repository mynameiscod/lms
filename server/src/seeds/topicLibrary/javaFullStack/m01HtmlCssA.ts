import { LibTopic } from '../types';

export const htmlCssA: LibTopic[] = [
  // ───────────────────────────────────────────── 1. FUNDAMENTALS
  {
    code: 'FUNDAMENTALS',
    title: 'Software Development Fundamentals',
    description: 'Why the front end matters, what HTML, CSS and JavaScript each do, how a browser loads a page, the syntax rules of tags and attributes, and how to find and fix broken markup with DevTools.',
    tech: 'html_css',
    quiz: {
      minutes: 20,
      questions: [
        {
          q: 'Which language gives a web page its structure and content, such as headings, paragraphs and images?',
          options: ['CSS', 'HTML', 'JavaScript', 'SQL'],
          answer: 1,
          level: 'easy',
          why: 'HTML (HyperText Markup Language) marks up the content and structure of a page. CSS only styles that content, and JavaScript adds behaviour.',
        },
        {
          q: 'What is the main job of CSS on a web page?',
          options: [
            'Storing user data in a database',
            'Reacting when the user clicks a button',
            'Controlling the look of the page: colours, fonts, spacing and layout',
            'Defining which headings and paragraphs the page has',
          ],
          answer: 2,
          level: 'easy',
          why: 'CSS (Cascading Style Sheets) describes how HTML elements should look. Deciding which headings and paragraphs exist is the job of HTML, not CSS.',
        },
        {
          q: 'A page should show a message when the user clicks a button. Which technology is normally used for this behaviour?',
          options: ['JavaScript', 'HTML', 'CSS', 'An image file'],
          answer: 0,
          level: 'easy',
          why: 'JavaScript makes a page interactive by running code in response to events such as clicks. HTML can create the button, but it cannot decide what happens on click by itself.',
        },
        {
          q: 'Which key opens the browser Developer Tools (DevTools) in Chrome on Windows?',
          options: ['Ctrl + S', 'F5', 'Ctrl + P', 'F12'],
          answer: 3,
          level: 'easy',
          why: 'F12 (or Ctrl + Shift + I) opens DevTools. F5 only reloads the page, and Ctrl + S saves it.',
        },
        {
          q: 'Which is the correct closing tag for a paragraph that starts with <p>?',
          options: ['</p>', '<p/>', '<\\p>', '<close p>'],
          answer: 0,
          level: 'easy',
          why: 'A closing tag repeats the tag name with a forward slash before it: </p>. A backslash or the word "close" is not valid HTML syntax.',
        },
        {
          q: 'In the code below, what is href?\n```html\n<a href="about.html">About us</a>\n```',
          options: ['An element', 'A closing tag', 'An attribute', 'A CSS property'],
          answer: 2,
          level: 'medium',
          why: 'href is an attribute: extra information written inside the opening tag as name="value". The element is the whole <a>...</a>, and CSS properties live in style sheets, not in tags.',
        },
        {
          q: 'Which order best describes what a browser does when you open a web page?',
          options: [
            'It downloads the HTML, builds the page structure (the DOM), fetches linked files such as CSS, then paints the page',
            'It paints a blank page first and downloads the HTML only after the user scrolls',
            'It runs every JavaScript file on the server before downloading any HTML',
            'It downloads only the CSS file and builds the whole page from it',
          ],
          answer: 0,
          level: 'medium',
          why: 'The browser requests the HTML, parses it into the DOM, discovers and downloads linked resources like style.css, and then lays out and paints the page. CSS alone has no content to build a page from.',
        },
        {
          q: 'Spot the mistake in this code.\n```html\n<p>Welcome to <b>CodeBegun</p></b>\n```',
          options: [
            'The <b> element must always come before <p>',
            'The tags are closed in the wrong order; </b> must come before </p>',
            'A <b> element cannot be used inside a paragraph',
            'The text CodeBegun must be inside quotes',
          ],
          answer: 1,
          level: 'medium',
          why: 'Elements must be properly nested: the last tag opened is the first one closed, so </b> comes before </p>. Using <b> inside a paragraph is perfectly valid.',
        },
        {
          q: 'What does the browser show for this code?\n```html\n<p>Hello      World</p>\n```',
          options: [
            'Hello      World, with all the spaces kept',
            'Hello World, with a single space',
            'HelloWorld, with no space',
            'An error message about extra spaces',
          ],
          answer: 1,
          level: 'medium',
          why: 'HTML collapses a run of spaces, tabs and line breaks in normal text into one space. Extra spaces are not an error; the browser simply ignores them.',
        },
        {
          q: 'Which DevTools panel shows the HTML element tree of the page and lets you change its CSS live?',
          options: ['Console', 'Network', 'Elements', 'Application'],
          answer: 2,
          level: 'medium',
          why: 'The Elements panel shows the DOM tree with a Styles pane for editing CSS. The Console is for JavaScript messages and the Network panel lists downloaded files.',
        },
        {
          q: 'Which line writes the attributes of an image correctly?',
          options: [
            '<img src=photo.jpg alt=My photo>',
            '<img src:"photo.jpg" alt:"My photo">',
            '<img "src"="photo.jpg" "alt"="My photo">',
            '<img src="photo.jpg" alt="My photo">',
          ],
          answer: 3,
          level: 'medium',
          why: 'Attributes are written as name="value" with an equals sign and quotes. Without quotes, "My photo" breaks at the space, and a colon is CSS syntax, not HTML.',
        },
        {
          q: 'Which of these is a void (empty) element that has no closing tag?',
          options: ['<p>', '<div>', '<br>', '<h1>'],
          answer: 2,
          level: 'medium',
          why: '<br> (a line break) has no content, so it has no closing tag. <p>, <div> and <h1> all wrap content and need a closing tag.',
        },
        {
          q: 'The paragraph below shows up in very large bold text, like a heading. What is the cause?\n```html\n<h1>Results\n<p>All students passed.</p>\n```',
          options: [
            'The <p> tag must be written in capital letters',
            'The <h1> is never closed, so the browser keeps the paragraph inside the heading',
            'A <p> can never appear after an <h1>',
            'The word Results must be inside quotes',
          ],
          answer: 1,
          level: 'hard',
          why: 'Because </h1> is missing, the browser treats everything after it as part of the heading, so the paragraph takes the heading style. Closing the h1 after "Results" fixes it.',
        },
        {
          q: 'Which statement about HTML tag names is true?',
          options: [
            'Tag names are not case-sensitive, but writing them in lowercase is the standard convention',
            'Tag names must always be written in capital letters',
            '<P> and <p> create two different elements',
            'Lowercase tag names only work in Google Chrome',
          ],
          answer: 0,
          level: 'hard',
          why: 'Browsers treat <P> and <p> as the same element, because HTML tag names are case-insensitive. Lowercase is simply the agreed style that teams and tools expect.',
        },
        {
          q: 'You change a colour in the DevTools Styles pane and it looks perfect. Then you refresh the page. What happens?',
          options: [
            'The change stays forever, because DevTools saves it into style.css',
            'The browser uploads your change to the server for everyone',
            'The change appears on the screens of all other visitors',
            'The change is lost, because DevTools edits only the copy loaded in your browser, not your file',
          ],
          answer: 3,
          level: 'hard',
          why: 'DevTools edits the live page in your browser only. To keep the fix you must copy the CSS into your own style.css file; nothing is sent to the server or to other users.',
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'html_css',
      title: 'Fix the Broken College Notice Board',
      difficulty: 'beginner',
      points: 100,
      autoWeight: 60,
      description: [
        'A junior developer built a notice board page for Sri Venkateswara Degree College, but it is full of small mistakes. The heading looks like plain text, the notices have no bullets, the style sheet never loads, and the link does not work.',
        'Open index.html and style.css, find every mistake (use DevTools to help you), and fix it. Do not rewrite the page from scratch: fix what is there.',
        'Requirements:\n1. The page title "College Notice Board" must be inside a real <h1> heading.\n2. The notices must be list items (<li>) directly inside the <ul>, at least 3 of them.\n3. The page must link to the file style.css (check the file name carefully).\n4. The college logo image must have an alt attribute describing it.\n5. The "Visit college website" link must have a working href that starts with https.\n6. The heading must be centred with the text-align property (check the spelling).\n7. The heading colour must be the full hex code #0b5ed7.\n8. The logo image has an empty src: paste the "College logo" link into it.',
        'Image to use: "College logo". Copy its link from the Design tab → Images to use.',
      ].join('\n\n'),
      hints: [
        'Open the page with DevTools (F12) and look at the Elements panel: unknown tags and wrong attribute names stand out.',
        'Compare each tag and property name letter by letter with the ones you learnt in class.',
        'A hex colour has exactly 6 characters after the # sign.',
      ],
      starter: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Notice Board</title>
  <!-- Mistake hunt: is this the right file name? -->
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <!-- Paste the "College logo" link from the Design tab → Images to use -->
  <img src="" width="80">

  <heading>College Notice Board</heading>

  <ul>
    <il>Semester exam timetable released</il>
    <il>Sports day on 15th December</il>
    <il>Library closed on Saturday</il>
  </ul>

  <a herf="https://www.example.com">Visit college website</a>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `/* Styles for the notice board - there are mistakes here too */
body {
  font-family: Arial, sans-serif;
  margin: 20px;
}

h1 {
  color: #0b5ed;
  text-allign: center;
}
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
  <title>Notice Board</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <img src="{{img:logo}}" width="80" alt="Sri Venkateswara Degree College logo">

  <h1>College Notice Board</h1>

  <ul>
    <li>Semester exam timetable released</li>
    <li>Sports day on 15th December</li>
    <li>Library closed on Saturday</li>
  </ul>

  <a href="https://www.example.com">Visit college website</a>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `/* Styles for the notice board */
body {
  font-family: Arial, sans-serif;
  margin: 20px;
}

h1 {
  color: #0b5ed7;
  text-align: center;
}
`,
        },
      ],
      checks: [
        { text: 'The title is inside an <h1> heading', kind: 'element', selector: 'h1', points: 2 },
        { text: 'At least 3 <li> items directly inside the <ul>', kind: 'element', selector: 'ul > li', min: 3, points: 2 },
        { text: 'The page links to style.css', kind: 'element', selector: 'link[href="style.css"]', points: 1 },
        { text: 'The logo image has an alt attribute', kind: 'element', selector: 'img[alt]', points: 1 },
        { text: 'The website link has an href starting with https', kind: 'element', selector: 'a[href^="https"]', points: 2 },
        { text: 'The heading uses the text-align property', kind: 'source', value: 'text-align', points: 1 },
        { text: 'The heading colour is #0b5ed7', kind: 'color', value: '#0b5ed7', points: 1 },
        { text: 'Uses the college logo image from the Design tab', kind: 'image', value: '{{img:logo}}', points: 1 },
      ],
      images: [
        { key: 'logo', file: 'fundamentals-college-logo.svg', name: 'College logo', note: 'Top of the page, above the heading' },
      ],
      rubric: [
        { criterion: 'Every mistake fixed in place', description: 'The student fixed the existing code instead of rewriting it, and no new mistakes were introduced.', points: 15 },
        { criterion: 'Correct nesting and closing', description: 'All tags are properly opened, closed and nested; attributes use name="value" with quotes.', points: 15 },
        { criterion: 'Neat, readable code', description: 'Consistent indentation and lowercase tag names; the page looks tidy in the browser.', points: 10 },
      ],
    },
  },

  // ───────────────────────────────────────────── 2. HTML_BASICS
  {
    code: 'HTML_BASICS',
    title: 'HTML Basics: Elements, Headings, Paragraphs & Buttons',
    description: 'The HTML document skeleton, doctype, head and body, elements and nesting, the h1 to h6 heading hierarchy, paragraphs, buttons and attributes.',
    tech: 'html_css',
    quiz: {
      minutes: 20,
      questions: [
        {
          q: 'What does <!DOCTYPE html> at the top of a file do?',
          options: [
            'It tells the browser this is an HTML5 document so it renders in standards mode',
            'It adds a title to the browser tab',
            'It links the CSS file to the page',
            'It creates a comment that the browser ignores',
          ],
          answer: 0,
          level: 'easy',
          why: 'The doctype declares the document as modern HTML (HTML5) so the browser uses standards mode. The tab title comes from <title>, and CSS is linked with <link>.',
        },
        {
          q: 'Which element holds the content that is visible on the page?',
          options: ['<head>', '<title>', '<body>', '<meta>'],
          answer: 2,
          level: 'easy',
          why: 'Everything the user sees goes inside <body>. The <head> holds information about the page, such as the <title> and <meta> tags, which are not shown in the page area.',
        },
        {
          q: 'Which heading is the largest and most important by default?',
          options: ['<h6>', '<h1>', '<heading>', '<head>'],
          answer: 1,
          level: 'easy',
          why: '<h1> is the top-level heading and is the largest by default; <h6> is the smallest. <heading> is not an HTML element, and <head> is the document head, not a heading.',
        },
        {
          q: 'Where does the text inside the <title> element appear?',
          options: [
            'As the biggest heading at the top of the page',
            'At the bottom of the page as a footer',
            'In the browser tab (and in bookmarks and search results)',
            'At the start of every paragraph',
          ],
          answer: 2,
          level: 'easy',
          why: 'The <title> lives in the <head> and is shown on the browser tab, not on the page itself. A visible page heading needs an <h1>.',
        },
        {
          q: 'Which element creates a clickable button?',
          options: ['<input type="text">', '<click>', '<btn>', '<button>'],
          answer: 3,
          level: 'easy',
          why: '<button> is the HTML element for a clickable button. <input type="text"> is a text box, and <click> and <btn> do not exist in HTML.',
        },
        {
          q: 'What does the browser show for this code?\n```html\n<h2>Courses</h2>\n<p>Java</p>\n<p>Python</p>\n```',
          options: [
            'A heading "Courses", then "Java" and "Python" as two separate paragraphs',
            'All three words on a single line',
            'Only the word "Courses"',
            '"Java" and "Python" shown as headings',
          ],
          answer: 0,
          level: 'medium',
          why: 'Headings and paragraphs are block elements, so each starts on its own line. The <p> elements are paragraphs, not headings, so they use normal text size.',
        },
        {
          q: 'Which line is nested correctly?',
          options: [
            '<p><strong>Hi</p></strong>',
            '<strong><p>Hi</strong></p>',
            '<p><strong>Hi</strong></p>',
            '<p><strong>Hi</p>',
          ],
          answer: 2,
          level: 'medium',
          why: 'The element opened last must be closed first, so <strong> closes before <p>. The other options close tags in the wrong order or leave <strong> unclosed.',
        },
        {
          q: 'Which is good practice for headings on a page?',
          options: [
            'Choose a heading level only by the font size you like',
            'Use one main <h1> for the page topic, then <h2>, <h3> in order without skipping levels',
            'Put every line of text in an <h1> so it stands out',
            'Use <h6> for the main title because it is the first heading',
          ],
          answer: 1,
          level: 'medium',
          why: 'Headings describe the outline of the page for readers, screen readers and search engines, so levels should follow a clear order. Size can always be changed with CSS.',
        },
        {
          q: 'What is the default type of a <button> placed inside a <form> when no type attribute is given?',
          options: ['button', 'submit', 'reset', 'text'],
          answer: 1,
          level: 'medium',
          why: 'A <button> without a type acts as type="submit", so clicking it submits the form. Write type="button" when you do not want that.',
        },
        {
          q: 'Spot the mistake in this page skeleton.\n```html\n<!DOCTYPE html>\n<html>\n<body>\n  <head><title>Home</title></head>\n  <h1>Welcome</h1>\n</body>\n</html>\n```',
          options: [
            'The DOCTYPE line must be the last line of the file',
            'The <title> must be inside <body>',
            'The <h1> must be inside <head>',
            'The <head> must come before <body>, directly inside <html>',
          ],
          answer: 3,
          level: 'medium',
          why: 'The correct skeleton is <html> containing <head> first and then <body>. The title belongs in the head, and visible content like <h1> belongs in the body.',
        },
        {
          q: 'Which tag sets the character encoding of the page so that symbols like ₹ display correctly?',
          options: [
            '<meta encoding="UTF-8">',
            '<charset>UTF-8</charset>',
            '<meta charset="UTF-8">',
            '<meta type="utf8">',
          ],
          answer: 2,
          level: 'medium',
          why: '<meta charset="UTF-8"> inside the <head> tells the browser the text encoding. There is no <charset> element, and "encoding" is not a valid meta attribute.',
        },
        {
          q: 'In the code below, what kind of attribute is disabled?\n```html\n<button disabled>Submit</button>\n```',
          options: [
            'A boolean attribute: just being present disables the button',
            'An invalid attribute, because every attribute needs a value',
            'A CSS class name',
            'An attribute that hides the button completely',
          ],
          answer: 0,
          level: 'medium',
          why: 'Boolean attributes like disabled work by their presence alone; no value is needed. A disabled button is still shown, just greyed out and not clickable.',
        },
        {
          q: 'Why should you add lang="en" to the <html> tag?',
          options: [
            'It translates the page into English automatically',
            'The page will not load without it',
            'It sets the font of the page to an English font',
            'It tells screen readers and search engines which language the page is in',
          ],
          answer: 3,
          level: 'hard',
          why: 'The lang attribute declares the language so screen readers pronounce words correctly and search engines understand the page. It does not translate anything, and the page loads without it.',
        },
        {
          q: 'What does the browser actually build from this code?\n```html\n<p>Outer <p>Inner</p></p>\n```',
          options: [
            'One paragraph nested inside another paragraph',
            'Separate paragraphs, because a new <p> automatically closes the open one',
            'Nothing, because the browser refuses to show the page',
            'A single paragraph containing the text "Outer Inner" on one line',
          ],
          answer: 1,
          level: 'hard',
          why: 'A paragraph cannot contain another paragraph, so the HTML parser closes the first <p> when the second one starts. The stray </p> becomes an extra empty paragraph, which is why nesting <p> is a mistake.',
        },
        {
          q: 'Which statement about the id and class attributes is true?',
          options: [
            'A class value must be unique on the page',
            'Both id and class values must be unique on the page',
            'An id value should be used by only one element on the page, while a class can be shared by many',
            'The id attribute is only allowed on <div> elements',
          ],
          answer: 2,
          level: 'hard',
          why: 'An id identifies one single element, so it must be unique; a class groups any number of elements for styling. Any element can have an id, not just <div>.',
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'html_css',
      title: 'College Tech Fest Event Page',
      difficulty: 'beginner',
      points: 100,
      autoWeight: 60,
      description: [
        'Your college is holding a one-day tech fest called "CodeFest 2026". Build a simple event page for it using only the HTML elements from this topic: headings, paragraphs and buttons.',
        'The starter has an incomplete skeleton. Complete the head, then build the page content inside the body.',
        'Requirements:\n1. Add lang="en" to the <html> tag.\n2. Add <meta charset="UTF-8"> inside the <head>.\n3. One <h1> heading with the event name.\n4. At least two <h2> section headings (for example "About the Event" and "Events and Prizes").\n5. At least three paragraphs (<p>) describing the fest, the date and venue, and the prizes.\n6. At least two buttons, and one of them must say "Register Now".\n7. Show the event banner at the top of the page with an <img> that has alt text.',
        'Image to use: "CodeFest banner". Copy its link from the Design tab → Images to use and paste it into the src of the banner image.',
      ].join('\n\n'),
      hints: [
        'The <head> is for information about the page; everything visible goes in the <body>.',
        'Keep your heading levels in order: one h1, then h2 for each section.',
        'Indent nested elements by two spaces so you can see the structure.',
      ],
      starter: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html>
<head>
  <!-- Step 1: add the character encoding meta tag here -->
  <title>CodeFest 2026</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <!-- Paste the "CodeFest banner" link from the Design tab → Images to use, and describe the banner in alt -->
  <img class="banner" src="" alt="">

  <!-- Step 2: main heading with the event name -->

  <!-- Step 3: section "About the Event" with a heading and paragraphs -->

  <!-- Step 4: section "Events and Prizes" with a heading and a paragraph -->

  <!-- Step 5: two buttons -->
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `/* Light styling is already done for you. Focus on the HTML. */
body {
  font-family: Arial, sans-serif;
  margin: 24px;
  line-height: 1.5;
}

button {
  padding: 8px 16px;
  margin-right: 8px;
}

.banner {
  width: 100%;
  max-width: 900px;
  height: auto;
  border-radius: 8px;
}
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
  <title>CodeFest 2026</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <img class="banner" src="{{img:banner}}" alt="CodeFest 2026 banner, 12 January 2026">

  <h1>CodeFest 2026</h1>

  <h2>About the Event</h2>
  <p>CodeFest is a one-day tech fest for all students of our college, with coding contests, quizzes and project demos.</p>
  <p>Date: 12th January 2026, 9:30 AM onwards. Venue: Main Auditorium, Block A.</p>

  <h2>Events and Prizes</h2>
  <p>Take part in Code Sprint, Web Design Battle and Tech Quiz. Winners get cash prizes up to ₹5,000 and certificates.</p>

  <button type="button">Register Now</button>
  <button type="button">Download Schedule</button>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  font-family: Arial, sans-serif;
  margin: 24px;
  line-height: 1.5;
}

button {
  padding: 8px 16px;
  margin-right: 8px;
}

.banner {
  width: 100%;
  max-width: 900px;
  height: auto;
  border-radius: 8px;
}
`,
        },
      ],
      checks: [
        { text: 'The <html> tag has a lang attribute', kind: 'element', selector: 'html[lang]', points: 1 },
        { text: 'A <meta charset> tag in the head', kind: 'element', selector: 'meta[charset]', points: 1 },
        { text: 'One <h1> heading for the event name', kind: 'element', selector: 'h1', points: 2 },
        { text: 'At least two <h2> section headings', kind: 'element', selector: 'h2', min: 2, points: 2 },
        { text: 'At least three paragraphs', kind: 'element', selector: 'p', min: 3, points: 2 },
        { text: 'At least two buttons', kind: 'element', selector: 'button', min: 2, points: 2 },
        { text: 'A button that says "Register Now"', kind: 'text', selector: 'button', value: 'Register Now', points: 2 },
        { text: 'Uses the CodeFest banner image from the Design tab', kind: 'image', value: '{{img:banner}}', points: 2 },
      ],
      images: [
        { key: 'banner', file: 'html-basics-codefest-banner.svg', name: 'CodeFest banner', note: 'Top of the page, above the event name' },
      ],
      rubric: [
        { criterion: 'Correct skeleton', description: 'Doctype, html, head and body are in the right order; the title and meta tags are in the head and all visible content is in the body.', points: 15 },
        { criterion: 'Heading hierarchy and content', description: 'One h1 followed by h2 sections in order; paragraphs carry real, sensible event information.', points: 15 },
        { criterion: 'Code formatting', description: 'Nested elements are indented consistently, tags are lowercase and properly closed.', points: 10 },
      ],
    },
  },

  // ───────────────────────────────────────────── 3. HTML_MEDIA_LINKS
  {
    code: 'HTML_MEDIA_LINKS',
    title: 'HTML Images, Links, Containers & Lists',
    description: 'Images with src, alt and width; links with href and target; relative and absolute paths; div, span and section containers; ordered, unordered and nested lists.',
    tech: 'html_css',
    quiz: {
      minutes: 20,
      questions: [
        {
          q: 'Which attribute of <img> gives the path of the image file?',
          options: ['href', 'src', 'link', 'path'],
          answer: 1,
          level: 'easy',
          why: 'src (source) tells the browser where to find the image file. href is used on links (<a>) and <link> tags, not on images.',
        },
        {
          q: 'Why should every meaningful image have an alt attribute?',
          options: [
            'It describes the image for screen readers and is shown if the image fails to load',
            'It sets the width and height of the image',
            'It adds a border around the image',
            'It turns the image into a clickable link',
          ],
          answer: 0,
          level: 'easy',
          why: 'alt text gives a text alternative for blind users and for broken images, and it also helps search engines. Size is set with width and height or CSS, not alt.',
        },
        {
          q: 'Which element creates a numbered (ordered) list?',
          options: ['<ul>', '<li>', '<ol>', '<dl>'],
          answer: 2,
          level: 'easy',
          why: '<ol> is an ordered list, shown with numbers by default. <ul> gives bullet points, and <li> is a single item inside either list.',
        },
        {
          q: 'Which attribute makes a link open in a new browser tab?',
          options: ['newtab="true"', 'rel="new"', 'href="_blank"', 'target="_blank"'],
          answer: 3,
          level: 'easy',
          why: 'target="_blank" opens the linked page in a new tab or window. href must hold the address of the page, so href="_blank" would just link to a file called _blank.',
        },
        {
          q: 'Which element is an inline container, often used to style a few words inside a sentence?',
          options: ['<div>', '<span>', '<section>', '<ul>'],
          answer: 1,
          level: 'easy',
          why: '<span> is inline, so it stays inside the line of text. <div> and <section> are block containers that start on a new line.',
        },
        {
          q: 'Which of these href values is an absolute URL?',
          options: ['about.html', '../index.html', 'https://www.codebegun.com/courses', 'images/logo.png'],
          answer: 2,
          level: 'medium',
          why: 'An absolute URL includes the protocol and domain (https://...), so it works from any page. The others are relative paths, worked out from the location of the current file.',
        },
        {
          q: 'index.html is in your project folder, and the image is at images/logo.png inside the same project folder. Which src is correct in index.html?',
          options: ['logo.png', 'images/logo.png', '../images/logo.png', 'C:/images/logo.png'],
          answer: 1,
          level: 'medium',
          why: 'A relative path starts from the folder of the current file, so images/logo.png goes into the images folder next to index.html. ../ would go up one folder, and a C:/ drive path will not work once the site is online.',
        },
        {
          q: 'A page at pages/contact.html needs a link back to index.html, which is one folder above it. Which href is correct?',
          options: ['index.html', './index.html', '../index.html', 'pages/index.html'],
          answer: 2,
          level: 'medium',
          why: '../ means "go up one folder", so ../index.html leaves the pages folder and finds index.html. index.html and ./index.html would look inside the pages folder itself.',
        },
        {
          q: 'What does the browser show for this code?\n```html\n<ul>\n  <li>Tea</li>\n  <li>Coffee</li>\n</ul>\n```',
          options: [
            'A numbered list: 1. Tea 2. Coffee',
            'Tea and Coffee on separate lines, each with a bullet point',
            'Tea Coffee on one line with no markers',
            'A table with two cells',
          ],
          answer: 1,
          level: 'medium',
          why: '<ul> is an unordered list, so each <li> appears on its own line with a bullet. Numbers would need <ol> instead.',
        },
        {
          q: 'What is the main default difference between <div> and <span>?',
          options: [
            '<div> is a block element that starts on a new line; <span> is inline and stays within the line',
            '<span> is a block element; <div> is inline',
            '<div> can only contain text, never images',
            '<span> can only contain images',
          ],
          answer: 0,
          level: 'medium',
          why: 'By default <div> takes the full width and starts a new line, while <span> only takes the space its content needs. Both can contain text and other inline content.',
        },
        {
          q: 'Which code creates a correctly nested list, with Mango as a sub-item of Fruits?',
          options: [
            '<ul><li>Fruits</li><ul><li>Mango</li></ul></ul>',
            '<ul><ul><li>Mango</li></ul></ul>',
            '<li><ul>Fruits</ul></li>',
            '<ul><li>Fruits<ul><li>Mango</li></ul></li></ul>',
          ],
          answer: 3,
          level: 'medium',
          why: 'A sub-list must be placed inside the <li> it belongs to, before that </li>. A <ul> can only have <li> elements as direct children, so putting a <ul> directly inside another <ul> is invalid.',
        },
        {
          q: 'When is <section> a better choice than <div>?',
          options: [
            'When the content is a themed group with its own heading, such as "Our Courses"',
            'Whenever the content needs a red background',
            'Only when the content is inside a list',
            'Never, because <section> is deprecated in HTML5',
          ],
          answer: 0,
          level: 'medium',
          why: '<section> is a semantic element for a thematic group of content, usually with a heading. <div> has no meaning and is used purely for grouping or styling; <section> is a normal, current HTML5 element.',
        },
        {
          q: 'A student writes <img src="Photo.JPG"> but the file on the Linux web server is named photo.jpg. What happens?',
          options: [
            'The image shows normally, because file names in URLs ignore case',
            'The image fails to load, because file paths on most web servers are case-sensitive',
            'The browser renames the file automatically',
            'The whole page fails to load',
          ],
          answer: 1,
          level: 'hard',
          why: 'Linux servers treat Photo.JPG and photo.jpg as different files, so the request returns "not found" and a broken image appears. The rest of the page still loads; it often works on Windows, which hides the mistake until deployment.',
        },
        {
          q: 'This link works, but a screen reader cannot announce where it goes. What is missing?\n```html\n<a href="https://www.codebegun.com" target="_blank">\n  <img src="logo.png">\n</a>\n```',
          options: [
            'A closing </img> tag',
            'A width attribute on the image',
            'An alt attribute on the image, which gives the link its readable name',
            'A .html ending in the href',
          ],
          answer: 2,
          level: 'hard',
          why: 'When a link contains only an image, the image alt text becomes the name of the link. <img> is a void element with no closing tag, and the href is already a valid address.',
        },
        {
          q: 'What does this link do when clicked?\n```html\n<a href="#contact">Contact us</a>\n```',
          options: [
            'It opens a file called contact.html',
            'It opens the email app with a new message',
            'It reloads the current page from the top',
            'It scrolls to the element with id="contact" on the same page',
          ],
          answer: 3,
          level: 'hard',
          why: 'An href starting with # points to an element id on the current page, so the browser jumps there. Opening email needs mailto:, and opening a file needs its file name.',
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'html_css',
      title: 'Chai Point Café Menu Page',
      difficulty: 'easy',
      points: 100,
      autoWeight: 60,
      description: [
        'Chai Point Café near your college wants a simple one-page menu. Build it with images, links, containers and lists.',
        'The starter gives you the page skeleton and a header. Add the content in the places marked with comments. Two photos are ready for you.',
        'Images to use: "Masala chai" and "Samosa". Copy each link from the Design tab → Images to use and paste it into the src of an <img>.',
        'Requirements:\n1. At least two <section> elements: one for the menu and one for "How to Order".\n2. At least two images, each with an alt attribute that describes it.\n3. An unordered list (<ul>) with at least 4 menu items.\n4. Inside one of the menu items, a nested list (a <ul> inside an <li>), for example the flavours of a drink.\n5. An ordered list (<ol>) with at least 3 steps to order.\n6. A link to the café on Google Maps whose href starts with https.\n7. That link (or another link) opens in a new tab with target="_blank".\n8. The two images are the "Masala chai" and "Samosa" photos from the Design tab.',
      ].join('\n\n'),
      hints: [
        'A nested list goes inside the <li>, just before its closing </li>.',
        'Use a <span> if you want to style the price inside a list item.',
        'An absolute URL starts with https://, a relative path does not.',
      ],
      starter: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Chai Point Café</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header>
    <h1>Chai Point Café</h1>
    <p>Fresh chai and snacks, right next to campus.</p>
  </header>

  <!-- Menu section: a heading, two images and a list of at least 4 items.
       One item should have its own sub-list of flavours. -->

  <!-- Move these two images into your menu section.
       Paste the "Masala chai" and "Samosa" links from the Design tab → Images to use,
       and add alt text that describes each photo. -->
  <img src="" width="200">
  <img src="" width="200">

  <!-- How to Order section: a numbered list of steps -->

  <!-- Footer: a link to the café location that opens in a new tab -->
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  font-family: Georgia, serif;
  margin: 0 auto;
  max-width: 720px;
  padding: 16px;
}

/* Style your images, lists and prices below */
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
  <title>Chai Point Café</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header>
    <h1>Chai Point Café</h1>
    <p>Fresh chai and snacks, right next to campus.</p>
  </header>

  <section id="menu">
    <h2>Our Menu</h2>
    <div class="photos">
      <img src="{{img:chai}}" alt="A glass of hot masala chai" width="200">
      <img src="{{img:samosa}}" alt="Two crispy samosas with green chutney" width="200">
    </div>
    <ul>
      <li>Masala Chai <span class="price">₹20</span></li>
      <li>Flavoured Chai <span class="price">₹30</span>
        <ul>
          <li>Ginger</li>
          <li>Elaichi</li>
          <li>Lemon</li>
        </ul>
      </li>
      <li>Samosa <span class="price">₹15</span></li>
      <li>Bun Maska <span class="price">₹35</span></li>
    </ul>
  </section>

  <section id="order">
    <h2>How to Order</h2>
    <ol>
      <li>Choose your items from the menu.</li>
      <li>Pay at the counter by cash or UPI.</li>
      <li>Collect your order when your token is called.</li>
    </ol>
  </section>

  <footer>
    <a href="https://maps.google.com/?q=Chai+Point+Cafe" target="_blank">Find us on Google Maps</a>
  </footer>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  font-family: Georgia, serif;
  margin: 0 auto;
  max-width: 720px;
  padding: 16px;
}

.photos img {
  border-radius: 8px;
  margin-right: 8px;
}

.price {
  font-weight: bold;
  color: #8a4b08;
}
`,
        },
      ],
      checks: [
        { text: 'At least two <section> elements', kind: 'element', selector: 'section', min: 2, points: 1 },
        { text: 'At least two images, each with alt text', kind: 'element', selector: 'img[alt]', min: 2, points: 2 },
        { text: 'An unordered list with at least 4 items', kind: 'element', selector: 'ul > li', min: 4, points: 2 },
        { text: 'A nested list inside a list item', kind: 'element', selector: 'li > ul', points: 2 },
        { text: 'An ordered list with at least 3 steps', kind: 'element', selector: 'ol > li', min: 3, points: 2 },
        { text: 'A link whose href starts with https', kind: 'element', selector: 'a[href^="https"]', points: 1 },
        { text: 'A link that opens in a new tab', kind: 'element', selector: 'a[target="_blank"]', points: 1 },
        { text: 'Uses the masala chai image from the Design tab', kind: 'image', value: '{{img:chai}}', points: 1 },
        { text: 'Uses the samosa image from the Design tab', kind: 'image', value: '{{img:samosa}}', points: 1 },
      ],
      images: [
        { key: 'chai', file: 'media-links-masala-chai.svg', name: 'Masala chai', note: 'Menu section, first photo' },
        { key: 'samosa', file: 'media-links-samosa.svg', name: 'Samosa', note: 'Menu section, next to the chai photo' },
      ],
      rubric: [
        { criterion: 'Meaningful alt text and links', description: 'Alt text really describes each image; link text tells the user where it goes.', points: 15 },
        { criterion: 'Sensible use of containers', description: 'Sections group related content with headings; div and span are used for grouping and styling, not instead of lists or headings.', points: 15 },
        { criterion: 'Clean, readable code', description: 'Nested lists are indented so the structure is clear; tags are properly closed.', points: 10 },
      ],
    },
  },

  // ───────────────────────────────────────────── 4. CSS_BASICS
  {
    code: 'CSS_BASICS',
    title: 'CSS Rulesets, Properties, Colors & Units',
    description: 'CSS rulesets, linking style.css, common properties, hex, rgb and named colours, the units px, %, em, rem and vw, and text styling with font-size, font-family and text-align.',
    tech: 'html_css',
    quiz: {
      minutes: 20,
      questions: [
        {
          q: 'In the rule below, what is p?\n```css\np {\n  color: red;\n}\n```',
          options: ['The selector', 'The property', 'The value', 'The declaration block'],
          answer: 0,
          level: 'easy',
          why: 'The selector (p) chooses which elements the rule styles. color is the property, red is the value, and the part inside { } is the declaration block.',
        },
        {
          q: 'Which line correctly links an external style sheet called style.css?',
          options: [
            '<style src="style.css">',
            '<link rel="stylesheet" href="style.css">',
            '<css href="style.css">',
            '<script src="style.css"></script>',
          ],
          answer: 1,
          level: 'easy',
          why: 'An external CSS file is linked in the <head> with <link rel="stylesheet" href="...">. <style> holds CSS written inside the page and has no src attribute, and <script> is for JavaScript.',
        },
        {
          q: 'Which CSS property changes the colour of the text?',
          options: ['background-color', 'font-color', 'color', 'text-color'],
          answer: 2,
          level: 'easy',
          why: 'The color property sets the text colour. background-color colours the area behind the text, and font-color and text-color are not CSS properties.',
        },
        {
          q: 'Which declaration centres the text inside a heading horizontally?',
          options: ['align: center;', 'vertical-align: middle;', 'center-text: yes;', 'text-align: center;'],
          answer: 3,
          level: 'easy',
          why: 'text-align: center centres inline content such as text within its block. vertical-align works on inline and table-cell elements in the vertical direction, and the other two are not CSS properties.',
        },
        {
          q: 'Which colour is the hex code #ffffff?',
          options: ['Black', 'White', 'Red', 'Blue'],
          answer: 1,
          level: 'easy',
          why: 'In hex, ff is the maximum (255) for red, green and blue, and all three at full strength make white. #000000 would be black.',
        },
        {
          q: 'What colour is rgb(255, 0, 0)?',
          options: ['Red', 'Green', 'Blue', 'Black'],
          answer: 0,
          level: 'medium',
          why: 'rgb() takes red, green and blue values from 0 to 255 in that order. Full red with no green or blue gives pure red.',
        },
        {
          q: 'The heading below is not navy and its size has not changed. What is wrong?\n```css\nh1 {\n  color: navy\n  font-size: 32px;\n}\n```',
          options: [
            'navy is not a valid CSS colour name',
            'font-size must be written in em, not px',
            'The semicolon after navy is missing, so the browser cannot read either declaration',
            'The selector needs a dot: .h1',
          ],
          answer: 2,
          level: 'medium',
          why: 'Without the semicolon, the browser reads "navy font-size: 32px" as one invalid value and drops it, so both styles are lost. navy is a valid named colour, and h1 is a correct element selector.',
        },
        {
          q: 'The root font size is the browser default of 16px. What is the size of this heading in pixels?\n```css\nh2 {\n  font-size: 2rem;\n}\n```',
          options: ['2px', '16px', '32px', '18px'],
          answer: 2,
          level: 'medium',
          why: 'rem is relative to the root (html) font size, so 2rem = 2 × 16px = 32px. It does not depend on the parent element.',
        },
        {
          q: 'A parent has font-size: 20px. Its child has font-size: 1.5em. What is the font size of the child?',
          options: ['30px', '24px', '1.5px', '20px'],
          answer: 0,
          level: 'medium',
          why: 'For font-size, em is relative to the parent font size, so 1.5 × 20px = 30px. 24px would be 1.5rem with a 16px root.',
        },
        {
          q: 'What does width: 50vw mean?',
          options: [
            '50% of the width of the parent element',
            'Half the width of the browser viewport (the visible window)',
            '50 pixels',
            'Half the height of the browser viewport',
          ],
          answer: 1,
          level: 'medium',
          why: '1vw is 1% of the viewport width, so 50vw is half the window width whatever the parent size. A percentage (50%) would be relative to the parent, and vh is for height.',
        },
        {
          q: 'What happens if the font Poppins is not installed or loaded on the user computer?\n```css\nbody {\n  font-family: "Poppins", Arial, sans-serif;\n}\n```',
          options: [
            'The page shows no text at all',
            'Times New Roman is always used',
            'The browser downloads Poppins automatically from the internet',
            'Arial is used if it is available; otherwise the default sans-serif font is used',
          ],
          answer: 3,
          level: 'medium',
          why: 'font-family is a fallback list: the browser uses the first font it has. A font is only downloaded if you load it, for example with a Google Fonts link or @font-face.',
        },
        {
          q: 'Which selector styles every element that has class="price"?',
          options: ['#price', 'price', '.price', '*price'],
          answer: 2,
          level: 'medium',
          why: 'A dot selects by class, so .price matches every element with that class. #price selects by id, and plain price would look for a <price> element.',
        },
        {
          q: 'A div is inside a container that is 600px wide. The div has width: 50%. How wide is the div?',
          options: ['300px', '50px', 'Half the width of the screen', '600px'],
          answer: 0,
          level: 'hard',
          why: 'A percentage width is calculated from the width of the containing block, so 50% of 600px = 300px. It is not based on the screen width; that would be vw.',
        },
        {
          q: 'What colour is the paragraph text?\n```css\np {\n  color: blue;\n}\np {\n  color: green;\n}\n```',
          options: [
            'Blue, because the first rule always wins',
            'Green, because when two rules have the same specificity the later one wins',
            'A mix of blue and green',
            'Black, because two rules for the same element cancel out',
          ],
          answer: 1,
          level: 'hard',
          why: 'This is the "cascade": both selectors are equally specific, so the rule that appears later in the CSS overrides the earlier one. Rules never mix colours or cancel each other out.',
        },
        {
          q: 'Which full hex code is the same colour as the short code #0f0?',
          options: ['#0f0f0f', '#000ff0', '#f0f0f0', '#00ff00'],
          answer: 3,
          level: 'hard',
          why: 'In 3-digit hex, each digit is doubled: 0→00, f→ff, 0→00, giving #00ff00 (pure green). #0f0f0f is a very dark grey, not the same colour.',
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'html_css',
      title: 'Style a Student Result Card',
      difficulty: 'easy',
      points: 100,
      autoWeight: 60,
      description: [
        'The HTML for a student result card is ready in index.html, but it has no styling yet. Your job is to style it with CSS in style.css, using rulesets, colours and units from this topic.',
        'Do not change the content of the card. In the HTML you only add the link to the style sheet and paste two image links; all other work goes in style.css.',
        'Images to use: "College crest" (top of the card) and "Student photo" (above the name). Copy each link from the Design tab → Images to use and paste it into the empty src.',
        'Requirements:\n1. Link style.css from the <head> of index.html with a <link> tag.\n2. Use the font family Verdana for the page (with a fallback such as sans-serif).\n3. Give the page a light background colour #f4f6fb.\n4. Make the card heading colour #1e3a8a.\n5. Centre the heading with text-align.\n6. Set sizes with font-size (try rem for the heading and px or em for the rest).\n7. Use the rgb() colour format for at least one colour, for example the PASS label.\n8. Show the college crest and the student photo from the Design tab; make the photo round and centre both.',
      ].join('\n\n'),
      hints: [
        'Every declaration ends with a semicolon; a missing one breaks the next line too.',
        'rem is based on the root font size (usually 16px), so 1.5rem is 24px.',
        'Check in DevTools that your style.css really loaded before hunting for other mistakes.',
      ],
      starter: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Result Card</title>
  <!-- Add the link to your style sheet here -->
</head>
<body>
  <div class="card">
    <!-- Paste the "College crest" link from the Design tab → Images to use -->
    <img class="crest" src="" alt="College crest">
    <h1>Semester Result</h1>
    <!-- Paste the "Student photo" link from the Design tab → Images to use -->
    <img class="photo" src="" alt="Photo of Priya Sharma">
    <p class="name">Student: Priya Sharma</p>
    <p class="roll">Roll No: 22CS045</p>
    <ul class="marks">
      <li>Java Programming: 86</li>
      <li>Web Technologies: 91</li>
      <li>Database Systems: 78</li>
    </ul>
    <p class="status">Result: <span class="pass">PASS</span></p>
  </div>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `/* Write your rulesets below.
   1. body: font and background
   2. .card: width, padding, white background
   3. h1: heading colour, centred, bigger size
   4. .pass: a colour in the rgb format
   5. .crest and .photo: small and centred; the photo round
*/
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
  <title>Result Card</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <div class="card">
    <img class="crest" src="{{img:crest}}" alt="College crest">
    <h1>Semester Result</h1>
    <img class="photo" src="{{img:photo}}" alt="Photo of Priya Sharma">
    <p class="name">Student: Priya Sharma</p>
    <p class="roll">Roll No: 22CS045</p>
    <ul class="marks">
      <li>Java Programming: 86</li>
      <li>Web Technologies: 91</li>
      <li>Database Systems: 78</li>
    </ul>
    <p class="status">Result: <span class="pass">PASS</span></p>
  </div>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  font-family: Verdana, sans-serif;
  background-color: #f4f6fb;
  font-size: 16px;
  margin: 0;
  padding: 40px 16px;
}

.card {
  width: 90%;
  max-width: 420px;
  margin: 0 auto;
  padding: 24px;
  background-color: white;
  border: 1px solid #d0d7e5;
}

h1 {
  color: #1e3a8a;
  text-align: center;
  font-size: 1.75rem;
}

.crest {
  display: block;
  width: 64px;
  margin: 0 auto;
}

.photo {
  display: block;
  width: 96px;
  height: 96px;
  margin: 0 auto 12px;
  border-radius: 50%;
  border: 3px solid #1e3a8a;
}

.marks {
  font-size: 1.1em;
}

.pass {
  color: rgb(22, 163, 74);
  font-weight: bold;
}
`,
        },
      ],
      checks: [
        { text: 'index.html links to style.css', kind: 'element', selector: 'link[href="style.css"]', points: 1 },
        { text: 'The page uses the Verdana font', kind: 'font', value: 'Verdana', points: 2 },
        { text: 'The page background colour #f4f6fb is used', kind: 'color', value: '#f4f6fb', points: 1 },
        { text: 'The heading colour #1e3a8a is used', kind: 'color', value: '#1e3a8a', points: 2 },
        { text: 'The heading is centred with text-align', kind: 'source', value: 'text-align', points: 1 },
        { text: 'Sizes are set with font-size', kind: 'source', value: 'font-size', points: 1 },
        { text: 'At least one colour is written in rgb() format', kind: 'source', value: 'rgb(', points: 1 },
        { text: 'Uses the college crest image from the Design tab', kind: 'image', value: '{{img:crest}}', points: 1 },
        { text: 'Uses the student photo from the Design tab', kind: 'image', value: '{{img:photo}}', points: 1 },
      ],
      images: [
        { key: 'crest', file: 'css-basics-college-crest.svg', name: 'College crest', note: 'Top of the card, above the heading' },
        { key: 'photo', file: 'css-basics-student-photo.svg', name: 'Student photo', note: 'Below the heading, above the student name; make it round' },
      ],
      rubric: [
        { criterion: 'Card looks neat', description: 'The card is centred with comfortable padding; text is easy to read and colours have good contrast.', points: 15 },
        { criterion: 'Sensible choice of units', description: 'rem or em used for text sizes, % or max-width for the card width, px for small fixed values like borders.', points: 15 },
        { criterion: 'Clean CSS formatting', description: 'One declaration per line, consistent indentation, every declaration ends with a semicolon, rules in a logical order.', points: 10 },
      ],
    },
  },
];
