import { LibTopic } from '../types';

export const htmlCssC: LibTopic[] = [
  // ───────────────────────────── MEDIA QUERIES ─────────────────────────────
  {
    code: 'MEDIA_QUERIES',
    title: 'Media Queries & Responsive Design',
    description: 'Make one page work on phones, tablets and laptops: the viewport meta tag, media types and features, min-width and max-width, orientation, combining conditions, mobile-first versus desktop-first, and choosing breakpoints.',
    tech: 'html_css',
    quiz: {
      minutes: 20,
      questions: [
        {
          q: "What does this tag do on a mobile phone?\n```html\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n```",
          options: [
            'It sets the title shown in the browser tab',
            'It loads a separate stylesheet only on phones',
            'It stops the user from scrolling the page',
            "It makes the browser use the phone's real screen width as the layout width",
          ],
          answer: 3,
          level: 'easy',
          why: 'Without this tag, mobile browsers lay the page out on a wide virtual screen (about 980px) and zoom out. width=device-width makes the layout width match the device, so media queries see the real width.',
        },
        {
          q: 'Which of these is a correctly written media query for screens 600px wide or narrower?',
          options: [
            '@media (max-width: 600px) { ... }',
            '@media max-width = 600px { ... }',
            '@screen (max-width: 600px) { ... }',
            'media(max-width: 600px) { ... }',
          ],
          answer: 0,
          level: 'easy',
          why: 'A media query starts with @media and puts each feature in brackets as name: value. The other forms are not valid CSS and the browser ignores them.',
        },
        {
          q: 'When does a rule inside `@media (min-width: 768px)` apply?',
          options: [
            'Only when the viewport is exactly 768px wide',
            'When the viewport is 768px wide or narrower',
            'When the viewport is 768px wide or wider',
            'When the element itself is at least 768px wide',
          ],
          answer: 2,
          level: 'easy',
          why: 'min-width sets the smallest width at which the rules apply, so 768px and anything wider matches. It looks at the viewport, not at the size of an element.',
        },
        {
          q: 'Which media type do you use for styles that should apply only when the page is printed?',
          options: ['screen', 'print', 'paper', 'all'],
          answer: 1,
          level: 'easy',
          why: '@media print applies only when printing or saving as PDF. "all" matches every device including print, so it is not print-only; "paper" is not a media type.',
        },
        {
          q: 'What does the "mobile-first" approach mean when writing CSS?',
          options: [
            'Write the base styles for large screens and shrink them with max-width queries',
            'Build only a phone version of the site and no desktop version',
            'Detect phones with JavaScript and load a different page',
            'Write the base styles for small screens and add min-width queries for bigger screens',
          ],
          answer: 3,
          level: 'easy',
          why: 'Mobile-first starts with the simple phone layout as the default and adds min-width media queries as the screen grows. Starting from desktop and using max-width is the desktop-first approach.',
        },
        {
          q: "On a screen 700px wide, what background colour does the body get?\n```css\nbody { background: white; }\n@media (min-width: 600px) { body { background: yellow; } }\n@media (min-width: 900px) { body { background: green; } }\n```",
          options: ['white', 'yellow', 'green', 'No background, because the two queries clash'],
          answer: 1,
          level: 'medium',
          why: 'At 700px the 600px query matches but the 900px query does not, so yellow overrides the base white. Green would apply only from 900px up.',
        },
        {
          q: "On a screen 1000px wide, what font-size does p get?\n```css\np { font-size: 14px; }\n@media (min-width: 900px) { p { font-size: 18px; } }\n@media (min-width: 600px) { p { font-size: 16px; } }\n```",
          options: ['14px', '18px', '15px', '16px'],
          answer: 3,
          level: 'medium',
          why: 'At 1000px both queries match and both selectors have the same specificity, so the rule that comes later in the file wins: 16px. This is why min-width queries are usually written from small to large.',
        },
        {
          q: 'When does `@media (orientation: landscape)` apply?',
          options: [
            'When the viewport is wider than it is tall',
            'Only on tablets, never on phones or laptops',
            'When the viewport is taller than it is wide',
            'Only when the page is printed in landscape mode',
          ],
          answer: 0,
          level: 'medium',
          why: 'orientation compares the viewport width and height: landscape means wider than tall, portrait means taller than (or as tall as) wide. It works on any device, not only tablets.',
        },
        {
          q: "What does the comma mean in this media query?\n```css\n@media (max-width: 500px), print { .ads { display: none; } }\n```",
          options: [
            'Both conditions must be true at the same time',
            'The rule applies if either condition is true',
            'It is a syntax error; conditions must be joined with "and"',
            'Only the first condition is checked; the second is ignored',
          ],
          answer: 1,
          level: 'medium',
          why: 'A comma separates a list of media queries and works like OR: the ads are hidden on narrow screens and also when printing. "and" is the keyword that needs both to be true.',
        },
        {
          q: "At which viewport width does this rule apply?\n```css\n@media screen and (min-width: 600px) and (max-width: 900px) { .menu { color: red; } }\n```",
          options: ['550px', '950px', '750px', '1200px'],
          answer: 2,
          level: 'medium',
          why: 'With "and", every condition must be true, so the width must be between 600px and 900px. Only 750px is inside that range.',
        },
        {
          q: 'In a desktop-first stylesheet the base CSS is written for large screens. Which kind of media query do you then mostly add?',
          options: [
            'max-width queries that adjust the layout for smaller screens',
            'min-width queries that adjust the layout for bigger screens',
            'Only orientation queries',
            'Only print queries',
          ],
          answer: 0,
          level: 'medium',
          why: 'Desktop-first starts with the large layout and then uses max-width queries to change it as the screen becomes smaller. min-width queries going upward are the mobile-first pattern.',
        },
        {
          q: 'A student\'s `@media (max-width: 600px)` rules work when the desktop browser window is made narrow, but not on a real phone. What is the most likely cause?',
          options: [
            'Media queries must be written in a separate CSS file',
            'Phones read only min-width queries, never max-width',
            'Media queries work only in Chrome',
            'The viewport meta tag is missing, so the phone lays the page out about 980px wide',
          ],
          answer: 3,
          level: 'medium',
          why: 'Without the viewport meta tag the phone pretends to be about 980px wide, so a max-width: 600px query never matches. Media queries work in every modern browser and in any CSS file.',
        },
        {
          q: "What does the `not` keyword negate in this query?\n```css\n@media not screen and (max-width: 600px) { body { font-size: 20px; } }\n```",
          options: [
            'Only `screen`; the width condition must still be true',
            'Only the width condition',
            'The whole query: the styles apply unless the device is a screen 600px wide or less',
            'Nothing; it is invalid because `not` cannot be used with a media type',
          ],
          answer: 2,
          level: 'hard',
          why: '`not` at the start negates the entire media query after it, not just the media type. So the rule applies everywhere except on screens that are 600px wide or narrower.',
        },
        {
          q: "On a screen exactly 768px wide, what display value does .menu get?\n```css\n@media (max-width: 768px) { .menu { display: none; } }\n@media (min-width: 768px) { .menu { display: flex; } }\n```",
          options: [
            'none, because max-width queries are always checked first',
            'flex, because both queries match at 768px and the later rule wins',
            'Neither value; no rule applies at exactly 768px',
            'The menu keeps switching between the two values',
          ],
          answer: 1,
          level: 'hard',
          why: 'Both min-width and max-width include the boundary value, so at 768px both queries match and the later rule (flex) wins. To avoid this overlap, use 767px in the max-width query.',
        },
        {
          q: 'You already have a `(min-width: 900px)` query. Which query targets 600px up to 899px only, without overlapping it?',
          options: [
            '@media (min-width: 600px) and (max-width: 899px)',
            '@media (min-width: 600px), (max-width: 899px)',
            '@media (max-width: 600px) and (min-width: 899px)',
            '@media (width: 600px to 899px)',
          ],
          answer: 0,
          level: 'hard',
          why: 'Joining min-width: 600px and max-width: 899px with "and" gives exactly that range. The comma version means OR and would match almost every width; the third can never be true.',
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'html_css',
      title: 'Responsive Course Listing Page',
      difficulty: 'medium',
      points: 100,
      autoWeight: 60,
      description: [
        'CodeBegun wants a course listing page that looks good on a phone, a tablet and a laptop. Build it mobile-first: the phone layout is the default, and media queries add columns as the screen grows.',
        'Requirements:',
        '1. Add the viewport meta tag and at least one media query so the page is responsive.',
        '2. The page heading (h1) says "CodeBegun Courses".',
        '3. A nav with at least 3 links (for example Home, Courses, Contact).',
        '4. At least 6 course cards, each a div or article with the class course-card (course name, duration and fee).',
        '5. Write mobile-first: one card per row by default, then use min-width media queries to show 2 cards per row from 600px and 3 cards per row from 900px.',
        '6. Add a print style (a print media query) that hides the nav when the page is printed.',
        '7. Use the CodeBegun navy #051D64 for the header background.',
        '8. Use the "Poppins" font family for the page (with a sans-serif fallback).',
        '9. Show the course thumbnail image at the top of every course card, at the full width of the card.',
        'Image to use: "Course thumbnail". Copy its link from the Design tab → Images to use and paste it into the src of each card\'s img.',
        'Resize the browser to check all three layouts before you submit.',
      ].join('\n\n'),
      hints: [
        'Write the card rules without any media query first; that is your phone layout.',
        'Inside each min-width query change only what needs to change, such as the card width or grid columns.',
        'Open the browser print preview (Ctrl+P) to test your print style.',
      ],
      starter: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <!-- TODO: add the tag that makes phones use their real screen width -->
  <title>Courses</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header>
    <h1>CodeBegun Courses</h1>
    <!-- TODO: add a nav with at least 3 links -->
  </header>

  <main class="courses">
    <div class="card">
      <!-- Paste the "Course thumbnail" link from the Design tab → Images to use -->
      <img src="" alt="">
      <h2>Java Full Stack</h2>
      <p>6 months</p>
      <p>Fee: Rs. 45,000</p>
    </div>
    <!-- TODO: give each card the right class and add more cards (6 or more) -->
  </main>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `/* Base styles: these are your phone layout */
body {
  margin: 0;
}

header {
  padding: 16px;
  color: white;
  /* TODO: brand navy background, page font */
}

.courses {
  padding: 16px;
}

/* TODO: card styles */

/* TODO: tablet layout (2 per row) and laptop layout (3 per row) */

/* TODO: hide the nav on paper */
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
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Courses</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header>
    <h1>CodeBegun Courses</h1>
    <nav>
      <a href="#">Home</a>
      <a href="#">Courses</a>
      <a href="#">Contact</a>
    </nav>
  </header>

  <main class="courses">
    <article class="course-card">
      <img src="{{img:thumb}}" alt="Java Full Stack course">
      <h2>Java Full Stack</h2>
      <p>6 months</p>
      <p>Fee: Rs. 45,000</p>
    </article>
    <article class="course-card">
      <img src="{{img:thumb}}" alt="Python Full Stack course">
      <h2>Python Full Stack</h2>
      <p>6 months</p>
      <p>Fee: Rs. 42,000</p>
    </article>
    <article class="course-card">
      <img src="{{img:thumb}}" alt="Data Analytics course">
      <h2>Data Analytics</h2>
      <p>4 months</p>
      <p>Fee: Rs. 35,000</p>
    </article>
    <article class="course-card">
      <img src="{{img:thumb}}" alt="React JS course">
      <h2>React JS</h2>
      <p>2 months</p>
      <p>Fee: Rs. 18,000</p>
    </article>
    <article class="course-card">
      <img src="{{img:thumb}}" alt="SQL Basics course">
      <h2>SQL Basics</h2>
      <p>1 month</p>
      <p>Fee: Rs. 8,000</p>
    </article>
    <article class="course-card">
      <img src="{{img:thumb}}" alt="Aptitude and Soft Skills course">
      <h2>Aptitude and Soft Skills</h2>
      <p>2 months</p>
      <p>Fee: Rs. 10,000</p>
    </article>
  </main>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  margin: 0;
  font-family: "Poppins", sans-serif;
  background: #f4f6fb;
}

header {
  padding: 16px;
  color: white;
  background: #051D64;
}

header h1 {
  margin: 0 0 8px;
  font-size: 24px;
}

nav a {
  color: white;
  margin-right: 16px;
  text-decoration: none;
}

.courses {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
  padding: 16px;
}

.course-card {
  background: white;
  border-radius: 8px;
  padding: 16px;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.1);
}

.course-card img {
  display: block;
  width: 100%;
  border-radius: 6px;
  margin-bottom: 12px;
}

.course-card h2 {
  margin-top: 0;
  font-size: 18px;
}

/* Tablet: 2 per row */
@media (min-width: 600px) {
  .courses {
    grid-template-columns: repeat(2, 1fr);
  }
}

/* Laptop: 3 per row */
@media (min-width: 900px) {
  .courses {
    grid-template-columns: repeat(3, 1fr);
    max-width: 1100px;
    margin: 0 auto;
  }
  header h1 {
    font-size: 32px;
  }
}

/* Printing: no nav */
@media print {
  nav {
    display: none;
  }
}
`,
        },
      ],
      images: [
        { key: 'thumb', file: 'media-queries-course-thumbnail.svg', name: 'Course thumbnail', note: 'Use it at the top of every course card.' },
      ],
      checks: [
        { text: 'The page has a viewport meta tag and a media query', kind: 'responsive', points: 3 },
        { text: 'The heading says "CodeBegun Courses"', kind: 'text', value: 'CodeBegun Courses', selector: 'h1', points: 1 },
        { text: 'A nav with at least 3 links', kind: 'element', selector: 'nav a', min: 3, points: 1 },
        { text: 'At least 6 course cards with the class course-card', kind: 'element', selector: '.course-card', min: 6, points: 2 },
        { text: 'Mobile-first: min-width media queries add columns', kind: 'source', value: 'min-width', points: 2 },
        { text: 'A print style that hides the nav', kind: 'source', value: 'print', points: 2 },
        { text: 'The CodeBegun navy #051D64 is used', kind: 'color', value: '#051D64', points: 1 },
        { text: 'The page uses the Poppins font', kind: 'font', value: 'Poppins', points: 1 },
        { text: 'Uses the Course thumbnail image from the Design tab', kind: 'image', value: '{{img:thumb}}', points: 1 },
      ],
      rubric: [
        { criterion: 'Three layouts', description: 'One card per row on a phone, two from 600px and three from 900px, with no horizontal scrolling at any width.', points: 15 },
        { criterion: 'Clean, readable design', description: 'Consistent spacing, readable text sizes on a phone, and cards that look alike.', points: 10 },
        { criterion: 'Mobile-first code', description: 'Base styles are the phone layout; media queries only change what is needed and go from small to large.', points: 8 },
        { criterion: 'Print style', description: 'Print preview hides the nav and the course details stay readable on paper.', points: 7 },
      ],
    },
  },

  // ───────────────────────────── GRID ─────────────────────────────
  {
    code: 'GRID',
    title: 'CSS Grid',
    description: 'Lay out pages in rows and columns with CSS Grid: grid-template-columns and rows, the fr unit, repeat() and minmax(), gap, the implicit grid, spanning with grid-column and grid-row, named areas, and aligning items.',
    tech: 'html_css',
    quiz: {
      minutes: 20,
      questions: [
        {
          q: 'Which declaration turns an element into a grid container?',
          options: ['display: flex', 'display: grid', 'position: grid', 'grid: on'],
          answer: 1,
          level: 'easy',
          why: 'display: grid makes the element a grid container and its direct children grid items. display: flex creates a flex container instead, and the other two are not valid CSS.',
        },
        {
          q: 'In CSS Grid, what does the `fr` unit stand for?',
          options: [
            'One share of the free space left in the grid container',
            'One fixed unit equal to 16px',
            'One frame of an animation',
            'One per cent of the screen width',
          ],
          answer: 0,
          level: 'easy',
          why: 'fr means a fraction of the free space. After fixed sizes and gaps are taken out, the leftover space is divided among the fr tracks in proportion to their numbers.',
        },
        {
          q: "This container has 9 children. How many columns does the grid have?\n```css\n.g { display: grid; grid-template-columns: repeat(3, 1fr); }\n```",
          options: ['1', '9', '3', 'It depends on the width of the screen'],
          answer: 2,
          level: 'easy',
          why: 'repeat(3, 1fr) is short for 1fr 1fr 1fr, so there are 3 equal columns. The 9 items fill 3 rows; the number of columns does not change with the number of items.',
        },
        {
          q: 'What does the `gap` property do on a grid container?',
          options: [
            'Adds a margin around the outside of the grid container',
            'Adds padding inside each grid item',
            'Draws visible lines between the cells',
            'Adds space between the rows and between the columns',
          ],
          answer: 3,
          level: 'easy',
          why: 'gap (short for row-gap and column-gap) sets the space between tracks. It does not add space on the outer edges of the grid and does not draw any lines.',
        },
        {
          q: 'A container has `display: grid` and 4 children, but no grid-template-columns. How are the children laid out?',
          options: [
            'In one column, with each item in its own row',
            'In four columns on one row',
            'In two columns and two rows',
            'All four overlapping in one cell',
          ],
          answer: 0,
          level: 'easy',
          why: 'With no columns defined the grid has a single column, so each item is placed in a new implicit row. This is unlike flexbox, which puts items in a row by default.',
        },
        {
          q: "The container is 600px wide with no gap. How wide is the second column?\n```css\n.g { display: grid; grid-template-columns: 200px 1fr 1fr; }\n```",
          options: ['200px', '300px', '400px', '150px'],
          answer: 0,
          level: 'medium',
          why: 'The first column takes its fixed 200px, leaving 400px. The two 1fr columns share that equally, so each is 200px.',
        },
        {
          q: "The container is 300px wide with no gap. How wide is the second column?\n```css\n.g { display: grid; grid-template-columns: 1fr 2fr; }\n```",
          options: ['100px', '150px', '200px', '300px'],
          answer: 2,
          level: 'medium',
          why: 'There are 3 shares in total (1 + 2). Each share is 100px, so the 2fr column is 200px and the 1fr column is 100px.',
        },
        {
          q: "How many columns does this item cover?\n```css\n.banner { grid-column: 1 / 3; }\n```",
          options: ['Three columns', 'Two columns', 'One column, column 3', 'Columns 1 and 3, skipping column 2'],
          answer: 1,
          level: 'medium',
          why: 'The numbers are grid lines, not columns. From line 1 to line 3 covers the two columns between them; three columns would need 1 / 4.',
        },
        {
          q: 'Which property, set on the grid container, centres every item horizontally inside its own cell?',
          options: ['align-items: center', 'align-content: center', 'text-align: center', 'justify-items: center'],
          answer: 3,
          level: 'medium',
          why: 'justify-items aligns items along the row (inline) axis inside their cells; align-items does the same vertically. text-align centres only the text, not the item box.',
        },
        {
          q: "There are 7 items. How many rows does the grid end up with?\n```css\n.g { display: grid; grid-template-columns: repeat(3, 1fr); }\n```",
          options: ['2', '7', '3', '1'],
          answer: 2,
          level: 'medium',
          why: 'Three items fit per row, so 7 items need 3 rows (3 + 3 + 1). No rows were declared, so the browser creates them automatically: this is the implicit grid.',
        },
        {
          q: 'What does `minmax(200px, 1fr)` mean for a column size?',
          options: [
            'Always exactly 200px',
            'At least 200px, and it can grow to take a share of the free space',
            'At most 200px, and it can shrink to zero',
            'Any width between 1px and 200px',
          ],
          answer: 1,
          level: 'medium',
          why: 'minmax(min, max) keeps the track between the two values. Here it never goes below 200px, and when there is room it grows like a 1fr track.',
        },
        {
          q: "The page uses the areas below. Which declaration puts the aside in the sidebar area?\n```css\n.page {\n  display: grid;\n  grid-template-areas: \"header header\" \"sidebar main\";\n}\n```",
          options: ['aside { grid-template-areas: sidebar; }', 'aside { area: sidebar; }', 'aside { grid-place: sidebar; }', 'aside { grid-area: sidebar; }'],
          answer: 3,
          level: 'medium',
          why: 'grid-area on the item names the area it goes into. grid-template-areas is set on the container to draw the layout, and the other two properties do not exist.',
        },
        {
          q: "The container is 700px wide and has 7 items. How many columns are on the first row?\n```css\n.g {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));\n  gap: 20px;\n}\n```",
          options: ['2', '3', '4', '7, one for each item'],
          answer: 1,
          level: 'hard',
          why: 'Each column needs at least 200px. Three columns need 3 x 200 + 2 x 20 = 640px, which fits in 700px; four would need 860px, which does not. So there are 3 columns, which then stretch to fill the row.',
        },
        {
          q: "Why is this grid-template-areas value invalid?\n```css\n.page {\n  display: grid;\n  grid-template-areas:\n    \"head head\"\n    \"side main\"\n    \"head foot\";\n}\n```",
          options: [
            'An area name may not appear in more than one row',
            'Every row must contain three names',
            "The area 'head' does not form one single rectangle",
            'Area names must be written in capital letters',
          ],
          answer: 2,
          level: 'hard',
          why: "Each named area must be one connected rectangle. 'head' is in rows 1 and 3 but not row 2, so it is split into two pieces. A name can span several rows when those rows are next to each other.",
        },
        {
          q: "The grid declares exactly 3 rows. Which rows does .side cover?\n```css\n.page { display: grid; grid-template-rows: 80px 1fr 60px; }\n.side { grid-row: 2 / -1; }\n```",
          options: ['Rows 2 and 3', 'Only row 2', 'Rows 1 and 2', 'Every row, including any new implicit rows'],
          answer: 0,
          level: 'hard',
          why: '-1 means the last line of the explicit grid, which is line 4 here. From line 2 to line 4 covers rows 2 and 3; implicit rows added later are not counted by -1.',
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'html_css',
      title: 'Admin Dashboard Layout with Grid Areas',
      difficulty: 'medium',
      points: 100,
      autoWeight: 60,
      description: [
        'Build the layout of a simple admin dashboard for a training institute using CSS Grid. The page has a header on top, a sidebar menu on the left, the main area on the right and a footer at the bottom.',
        'Requirements:',
        '1. Use the HTML tags header, aside, main and footer for the four parts of the page.',
        '2. Lay out the page with grid-template-areas on the body (or a wrapper), naming the areas header, sidebar, main and footer.',
        '3. Place each part into its area with the grid-area property.',
        '4. Inside main, show at least 4 stat cards with the class stat-card (for example Students, Batches, Trainers, Placements).',
        '5. Arrange the stat cards with their own grid using repeat() and minmax() so they wrap on their own as the screen gets narrower.',
        '6. Add the viewport meta tag and a media query: below 700px the sidebar goes under the header and everything is in one column.',
        '7. Use the accent colour #359AAD somewhere on the page (for example the stat numbers or the sidebar links).',
        '8. Show the admin\'s photo in the header next to the title, and the admissions chart in the main area under the stat cards.',
        'Images to use: "Admin photo" and "Admissions chart". Copy their links from the Design tab → Images to use.',
      ].join('\n\n'),
      hints: [
        'Each string in grid-template-areas is one row; every row must have the same number of names.',
        'For the stat cards try repeat(auto-fit, minmax(180px, 1fr)).',
        'In the media query you only need to redefine grid-template-areas and grid-template-columns.',
      ],
      starter: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Admin Dashboard</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header>
    <h1>CodeBegun Admin</h1>
    <!-- Paste the "Admin photo" link from the Design tab → Images to use -->
    <img src="" alt="">
  </header>

  <!-- TODO: add the sidebar menu (aside) -->

  <!-- TODO: add the main area with 4 or more stat cards -->
  <!-- Under the stat cards, add an img and paste the "Admissions chart" link from the Design tab → Images to use -->

  <!-- TODO: add the footer -->
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  margin: 0;
  font-family: Arial, sans-serif;
  min-height: 100vh;
  /* TODO: make the body a grid and draw the four named areas */
}

header {
  background: #222;
  color: white;
  padding: 16px;
}

/* TODO: put each part into its area */

/* TODO: a grid for the stat cards that wraps by itself */

/* TODO: one column on small screens */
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
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Admin Dashboard</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header>
    <h1>CodeBegun Admin</h1>
    <img class="avatar" src="{{img:avatar}}" alt="Admin photo">
  </header>

  <aside>
    <a href="#">Dashboard</a>
    <a href="#">Students</a>
    <a href="#">Batches</a>
    <a href="#">Reports</a>
  </aside>

  <main>
    <h2>Today</h2>
    <div class="stats">
      <div class="stat-card"><span class="num">420</span><p>Students</p></div>
      <div class="stat-card"><span class="num">12</span><p>Batches</p></div>
      <div class="stat-card"><span class="num">18</span><p>Trainers</p></div>
      <div class="stat-card"><span class="num">96</span><p>Placements</p></div>
    </div>
    <img class="chart" src="{{img:chart}}" alt="Monthly admissions chart">
  </main>

  <footer>
    <p>CodeBegun Training Institute</p>
  </footer>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  margin: 0;
  font-family: Arial, sans-serif;
  min-height: 100vh;
  display: grid;
  grid-template-columns: 220px 1fr;
  grid-template-rows: auto 1fr auto;
  grid-template-areas:
    "header header"
    "sidebar main"
    "footer footer";
}

header {
  grid-area: header;
  background: #222;
  color: white;
  padding: 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

header h1 {
  margin: 0;
  font-size: 22px;
}

.avatar {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 2px solid #359AAD;
}

aside {
  grid-area: sidebar;
  background: #f0f3f7;
  padding: 16px;
  display: grid;
  align-content: start;
  gap: 12px;
}

aside a {
  color: #359AAD;
  text-decoration: none;
  font-weight: bold;
}

main {
  grid-area: main;
  padding: 16px;
}

footer {
  grid-area: footer;
  background: #222;
  color: #ccc;
  text-align: center;
}

.stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 16px;
}

.stat-card {
  background: white;
  border: 1px solid #dde3ea;
  border-radius: 8px;
  padding: 16px;
}

.stat-card .num {
  font-size: 32px;
  font-weight: bold;
  color: #359AAD;
}

.chart {
  display: block;
  width: 100%;
  max-width: 600px;
  margin-top: 24px;
  border-radius: 8px;
}

@media (max-width: 700px) {
  body {
    grid-template-columns: 1fr;
    grid-template-areas:
      "header"
      "sidebar"
      "main"
      "footer";
  }
}
`,
        },
      ],
      images: [
        { key: 'avatar', file: 'grid-admin-avatar.svg', name: 'Admin photo', note: 'A small round photo in the header, next to the title.' },
        { key: 'chart', file: 'grid-enrolment-chart.svg', name: 'Admissions chart', note: 'In the main area, under the stat cards.' },
      ],
      checks: [
        { text: 'The page uses header, aside, main and footer', kind: 'element', selector: 'header, aside, main, footer', min: 4, points: 2 },
        { text: 'The layout is drawn with grid-template-areas', kind: 'source', value: 'grid-template-areas', points: 2 },
        { text: 'Each part is placed with grid-area', kind: 'source', value: 'grid-area', points: 2 },
        { text: 'At least 4 stat cards with the class stat-card', kind: 'element', selector: '.stat-card', min: 4, points: 2 },
        { text: 'The stat cards use minmax() so they wrap by themselves', kind: 'source', value: 'minmax(', points: 2 },
        { text: 'The page has a viewport meta tag and a media query', kind: 'responsive', points: 2 },
        { text: 'The accent colour #359AAD is used', kind: 'color', value: '#359AAD', points: 1 },
        { text: 'Uses the Admin photo image from the Design tab', kind: 'image', value: '{{img:avatar}}', points: 1 },
        { text: 'Uses the Admissions chart image from the Design tab', kind: 'image', value: '{{img:chart}}', points: 1 },
      ],
      rubric: [
        { criterion: 'Correct dashboard layout', description: 'Header across the top, sidebar on the left, main on the right, footer across the bottom, with no overlap.', points: 15 },
        { criterion: 'Mobile layout', description: 'Below 700px everything stacks in one column in a sensible order and nothing overflows the screen.', points: 10 },
        { criterion: 'Stat cards', description: 'Cards are evenly sized, wrap naturally as the width changes and look consistent.', points: 8 },
        { criterion: 'Clean CSS', description: 'Area names are clear, no repeated rules, and the grid does the layout work (no floats or fixed heights for layout).', points: 7 },
      ],
    },
  },

  // ───────────────────────────── POSITIONING ─────────────────────────────
  {
    code: 'POSITIONING',
    title: 'CSS Positioning',
    description: 'Place elements exactly where you want with the position property: static, relative, absolute, fixed and sticky; the top, right, bottom and left offsets; the positioned ancestor; and z-index for stacking.',
    tech: 'html_css',
    quiz: {
      minutes: 20,
      questions: [
        {
          q: 'What is the default value of the `position` property for every element?',
          options: ['static', 'relative', 'absolute', 'fixed'],
          answer: 0,
          level: 'easy',
          why: 'Every element starts as position: static, which means it sits in the normal flow of the page. relative, absolute, fixed and sticky must be set by you.',
        },
        {
          q: 'An element with `position: fixed` is placed relative to what?',
          options: [
            'Its parent element',
            'The padding of the body tag',
            'The browser viewport (the visible window)',
            'The element that comes just before it',
          ],
          answer: 2,
          level: 'easy',
          why: 'A fixed element is placed against the viewport, so it stays in the same spot on the screen when the page scrolls. Placing against the nearest positioned ancestor is what absolute does.',
        },
        {
          q: 'What does `top: 30px` do on an element that has `position: static`?',
          options: [
            'Moves it 30px down',
            'Nothing; offsets are ignored on static elements',
            'Moves it 30px up',
            'Adds 30px of margin above it',
          ],
          answer: 1,
          level: 'easy',
          why: 'top, right, bottom and left only work on positioned elements (relative, absolute, fixed or sticky). On a static element they have no effect at all.',
        },
        {
          q: 'What does the `z-index` property control?',
          options: [
            'How transparent an element is',
            'The zoom level of an element',
            'How far the element is from the left edge',
            'Which positioned element is drawn on top when elements overlap',
          ],
          answer: 3,
          level: 'easy',
          why: 'z-index sets the stacking order: a higher value is drawn in front of a lower one. Transparency is set with opacity, and the left offset with left.',
        },
        {
          q: 'How does an element with `position: sticky; top: 0;` behave while the page scrolls?',
          options: [
            'It is always fixed to the viewport, even before you scroll',
            'It is taken out of the flow, like absolute',
            'It acts like relative until it reaches the top of the screen, then it stays stuck there',
            "It always sticks to its parent's top-left corner",
          ],
          answer: 2,
          level: 'easy',
          why: 'A sticky element scrolls normally until it reaches its offset (here top: 0), then it stays stuck while its parent is still on screen. It keeps its space in the flow, unlike absolute.',
        },
        {
          q: "Where does the .tag box end up?\n```html\n<div class=\"outer\">\n  <div class=\"card\" style=\"position: relative;\">\n    <span class=\"tag\" style=\"position: absolute; top: 0; left: 0;\">New</span>\n  </div>\n</div>\n```",
          options: [
            'At the top-left corner of the page',
            'At the top-left corner of .card',
            'At the top-left corner of .outer',
            'Where it would normally be, because offsets are ignored',
          ],
          answer: 1,
          level: 'medium',
          why: 'An absolute element is placed against its nearest positioned ancestor. .card has position: relative, so .tag goes to the top-left of .card; .outer is static and is skipped.',
        },
        {
          q: 'An element has `position: absolute; top: 0; right: 0;` but none of its ancestors is positioned. Where is it placed?',
          options: [
            'It stays in the normal flow',
            'At the top-right of its parent element',
            'At the top-right of the viewport, and it stays there while scrolling',
            'At the top-right of the page (the initial containing block), and it scrolls away with the page',
          ],
          answer: 3,
          level: 'medium',
          why: 'With no positioned ancestor, an absolute element uses the initial containing block, which sits at the top of the page. Unlike fixed, it moves off screen when you scroll down.',
        },
        {
          q: "What happens to this box?\n```css\n.box { position: relative; top: 20px; left: 10px; }\n```",
          options: [
            'It moves 20px down and 10px right, and its original space stays empty',
            'It moves 20px up and 10px left',
            'It moves 20px down and 10px right, and the elements below move up into its space',
            'It moves to 20px from the top of the page',
          ],
          answer: 0,
          level: 'medium',
          why: 'top: 20px pushes the box down from its normal spot and left: 10px pushes it right. A relative element still keeps its original space in the flow, so nothing else moves.',
        },
        {
          q: 'A "Back to top" button has `bottom: 20px; right: 20px;`. It must stay in the corner of the screen while the user scrolls a long page. Which position value should it have?',
          options: ['absolute', 'relative', 'fixed', 'static'],
          answer: 2,
          level: 'medium',
          why: 'fixed places the button against the viewport, so it stays in the corner during scrolling. An absolute button with no positioned ancestor would scroll away with the page.',
        },
        {
          q: 'A header has `position: sticky;` but it does not stick when the page scrolls. What is it most likely missing?',
          options: ['display: block;', 'top: 0;', 'z-index: 0;', 'width: 100%;'],
          answer: 1,
          level: 'medium',
          why: 'sticky needs an offset such as top: 0 to know where to stick. Without one it behaves just like relative.',
        },
        {
          q: "Inside a normal block container, box A and box B overlap. Which one is drawn on top?\n```css\n.a { position: static; z-index: 10; }\n.b { position: absolute; z-index: 1; }\n```",
          options: [
            'Box A, because 10 is greater than 1',
            'Neither; they are placed side by side',
            'Box A, because it comes first in the HTML',
            'Box B, because z-index does nothing on a static box and positioned boxes are drawn above it',
          ],
          answer: 3,
          level: 'medium',
          why: 'In a normal block container z-index only works on positioned elements, so A\'s z-index: 10 is ignored. B is positioned, and positioned elements are painted above non-positioned ones.',
        },
        {
          q: 'What happens to the space an element took up when you give it `position: absolute`?',
          options: [
            'The element leaves the normal flow, so the elements after it move up into that space',
            'The space stays empty, as with relative',
            'The element becomes hidden',
            'The element becomes full width',
          ],
          answer: 0,
          level: 'medium',
          why: 'An absolute element is removed from the normal flow, so the page behaves as if it were not there. With relative, the original space is kept.',
        },
        {
          q: "Where does the .badge box end up?\n```css\n.card { position: relative; width: 300px; height: 200px; }\n.badge { position: absolute; right: 0; bottom: 0; }\n```\n```html\n<div class=\"card\"><span class=\"badge\">50% off</span></div>\n```",
          options: [
            'At the bottom-right corner of the viewport',
            'At the top-left corner of .card',
            'In its normal place inside .card',
            'At the bottom-right corner of .card',
          ],
          answer: 3,
          level: 'hard',
          why: '.card is the nearest positioned ancestor, so right: 0 and bottom: 0 put the badge against the right and bottom edges of .card. It would use the page only if no ancestor were positioned.',
        },
        {
          q: "If .child overlaps .b on the screen, which one is drawn on top?\n```html\n<div class=\"a\" style=\"position: relative; z-index: 1;\">\n  <div class=\"child\" style=\"position: absolute; z-index: 999;\">Menu</div>\n</div>\n<div class=\"b\" style=\"position: relative; z-index: 2;\">Banner</div>\n```",
          options: [
            '.child, because 999 is the largest z-index',
            '.b, because .child is inside the stacking context of .a, and .a (1) is below .b (2)',
            'They are drawn at the same level and blend together',
            '.child, because absolute elements are always drawn above relative ones',
          ],
          answer: 1,
          level: 'hard',
          why: '.a has a position and a z-index, so it creates a stacking context; .child can only be stacked inside .a. Since .a (1) is below .b (2), everything in .a, even z-index 999, is below .b.',
        },
        {
          q: 'A heading inside a sidebar section has `position: sticky; top: 0;`. It sticks while you scroll, but halfway down the page it scrolls away. Why?',
          options: [
            'Sticky only works for the first 500px of scrolling',
            'Browsers switch sticky off on long pages',
            'A sticky element cannot leave its parent; when the parent\'s bottom edge reaches it, it scrolls away with the parent',
            'top: 0 must be changed to bottom: 0 for long pages',
          ],
          answer: 2,
          level: 'hard',
          why: 'A sticky element stays stuck only inside its parent box. When the sidebar section ends, the heading is pushed up and leaves with it; to stick longer, the parent must be taller.',
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'html_css',
      title: 'Sticky Header and Floating Chat Button',
      difficulty: 'medium',
      points: 100,
      autoWeight: 60,
      description: [
        'Build a long single page for a coaching centre. As the visitor scrolls, the header must stay at the top of the screen, and a round chat button (like WhatsApp help buttons) must stay in the bottom-right corner.',
        'Requirements:',
        '1. A header with a nav of at least 3 links.',
        '2. Make the header sticky so it stays at the top while the page scrolls (position sticky with top 0).',
        '3. At least 3 section elements with enough text so the page scrolls.',
        '4. A chat button: an a or button element with the class chat-btn that shows the words "Chat with us".',
        '5. Fix the chat button to the bottom-right corner of the screen (position fixed with bottom and right offsets).',
        '6. In the first section (the hero), put a small "New batch" badge in its top-right corner using position absolute, with the section itself set to position relative.',
        '7. Use z-index so the header and the chat button stay above the page content when they overlap it.',
        '8. Put the Bright Future logo in the header, before the centre\'s name.',
        'Image to use: "Bright Future logo". Copy its link from the Design tab → Images to use.',
      ].join('\n\n'),
      hints: [
        'Sticky needs an offset: top 0 for a header.',
        'The badge goes to the corner of the nearest positioned ancestor, so give the hero section a position first.',
        'Give the chat button a higher z-index than the header so it is never hidden.',
      ],
      starter: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Bright Future Coaching</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header>
    <div class="brand">
      <!-- Paste the "Bright Future logo" link from the Design tab → Images to use -->
      <img src="" alt="">
      <strong>Bright Future Coaching</strong>
    </div>
    <nav>
      <a href="#about">About</a>
      <a href="#courses">Courses</a>
      <a href="#contact">Contact</a>
    </nav>
  </header>

  <section class="hero" id="about">
    <!-- TODO: add the badge here -->
    <h1>Crack your first IT job</h1>
    <p>Classroom and online training with placement support.</p>
  </section>

  <section id="courses">
    <h2>Courses</h2>
    <p>Java Full Stack, Python Full Stack, Data Analytics and more.</p>
  </section>

  <section id="contact">
    <h2>Contact</h2>
    <p>Visit us any day between 9 AM and 7 PM.</p>
  </section>

  <!-- TODO: add the chat button -->
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  margin: 0;
  font-family: Arial, sans-serif;
}

header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 20px;
  background: #051D64;
  color: white;
  /* TODO: keep the header at the top while scrolling */
}

header a {
  color: white;
  margin-left: 16px;
}

section {
  min-height: 80vh;
  padding: 40px 20px;
}

/* TODO: hero section and its badge */

/* TODO: the chat button in the bottom-right corner */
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
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Bright Future Coaching</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header>
    <div class="brand">
      <img class="logo" src="{{img:logo}}" alt="Bright Future Coaching logo">
      <strong>Bright Future Coaching</strong>
    </div>
    <nav>
      <a href="#about">About</a>
      <a href="#courses">Courses</a>
      <a href="#contact">Contact</a>
    </nav>
  </header>

  <section class="hero" id="about">
    <span class="badge">New batch</span>
    <h1>Crack your first IT job</h1>
    <p>Classroom and online training with placement support.</p>
  </section>

  <section id="courses">
    <h2>Courses</h2>
    <p>Java Full Stack, Python Full Stack, Data Analytics and more.</p>
  </section>

  <section id="contact">
    <h2>Contact</h2>
    <p>Visit us any day between 9 AM and 7 PM.</p>
  </section>

  <a class="chat-btn" href="#contact"><span>Chat with us</span></a>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  margin: 0;
  font-family: Arial, sans-serif;
}

header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 20px;
  background: #051D64;
  color: white;
  position: sticky;
  top: 0;
  z-index: 10;
}

header a {
  color: white;
  margin-left: 16px;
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

section {
  min-height: 80vh;
  padding: 40px 20px;
}

.hero {
  position: relative;
  background: #eef4fb;
}

.badge {
  position: absolute;
  top: 16px;
  right: 16px;
  background: #e63946;
  color: white;
  padding: 4px 10px;
  border-radius: 12px;
  font-size: 13px;
}

.chat-btn {
  position: fixed;
  bottom: 20px;
  right: 20px;
  z-index: 20;
  background: #25d366;
  color: white;
  padding: 14px 18px;
  border-radius: 30px;
  text-decoration: none;
  font-weight: bold;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.25);
}
`,
        },
      ],
      images: [
        { key: 'logo', file: 'positioning-bright-future-logo.svg', name: 'Bright Future logo', note: 'About 40px tall, in the header before the name.' },
      ],
      checks: [
        { text: 'The header has a nav with at least 3 links', kind: 'element', selector: 'header nav a', min: 3, points: 1 },
        { text: 'At least 3 sections so the page scrolls', kind: 'element', selector: 'section', min: 3, points: 1 },
        { text: 'The header is sticky', kind: 'source', value: 'sticky', points: 2 },
        { text: 'A chat button with the class chat-btn', kind: 'element', selector: '.chat-btn', points: 2 },
        { text: 'The chat button says "Chat with us"', kind: 'text', value: 'Chat with us', selector: '.chat-btn', points: 1 },
        { text: 'The chat button is fixed to the screen', kind: 'source', value: 'fixed', points: 2 },
        { text: 'The hero badge is placed with position absolute', kind: 'source', value: 'absolute', points: 2 },
        { text: 'z-index keeps the header and button on top', kind: 'source', value: 'z-index', points: 2 },
        { text: 'Uses the Bright Future logo image from the Design tab', kind: 'image', value: '{{img:logo}}', points: 1 },
      ],
      rubric: [
        { criterion: 'Sticky header works', description: 'The header stays at the top through the whole page and content scrolls underneath it, not over it.', points: 12 },
        { criterion: 'Chat button stays put', description: 'The button stays in the bottom-right corner while scrolling and never covers the nav or gets hidden.', points: 12 },
        { criterion: 'Badge in the right place', description: 'The badge sits in the top-right corner of the hero, not of the page, and does not overlap the heading.', points: 8 },
        { criterion: 'Neat, readable page', description: 'Spacing, colours and text sizes are consistent and the page works on a narrow phone screen.', points: 8 },
      ],
    },
  },

  // ───────────────────────────── BOOTSTRAP ─────────────────────────────
  {
    code: 'BOOTSTRAP',
    title: 'Bootstrap',
    description: 'Build responsive pages quickly with Bootstrap 5.3: why teams use it, adding it from a CDN or npm, the container-row-col grid and its breakpoints, spacing, display and flex utilities, and components such as the navbar, card and modal.',
    tech: 'html_css',
    quiz: {
      minutes: 20,
      questions: [
        {
          q: 'What is Bootstrap?',
          options: [
            'A JavaScript library for sending requests to a server',
            'A database for storing web pages',
            'A CSS framework with a ready-made grid, components and utility classes',
            'A tool that converts HTML into Java code',
          ],
          answer: 2,
          level: 'easy',
          why: 'Bootstrap is a front-end framework: a stylesheet of ready-made classes (grid, buttons, cards, utilities) plus a small JavaScript file for interactive parts like modals. It does not handle servers or databases.',
        },
        {
          q: 'How many columns does one row of the Bootstrap grid have?',
          options: ['10', '12', '16', '24'],
          answer: 1,
          level: 'easy',
          why: 'The Bootstrap grid divides each row into 12 columns. That is why col-6 is half the row and col-4 is one third.',
        },
        {
          q: 'Which Bootstrap class gives a centred page wrapper whose maximum width changes at each breakpoint?',
          options: ['.container', '.wrapper', '.box-center', '.page'],
          answer: 0,
          level: 'easy',
          why: '.container is centred and has a different max-width at each breakpoint. .container-fluid is the full-width version; the other class names are not part of Bootstrap.',
        },
        {
          q: 'Which line correctly loads the Bootstrap 5.3 stylesheet from a CDN?',
          options: [
            '<script src="bootstrap.min.css"></script>',
            '<style src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css"></style>',
            '<link href="bootstrap">',
            '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css">',
          ],
          answer: 3,
          level: 'easy',
          why: 'A stylesheet is loaded with a link tag that has rel="stylesheet" and the file URL in href. The script tag is for JavaScript, and the style tag has no src attribute.',
        },
        {
          q: 'Which Bootstrap class adds margin only on the top of an element, using spacing level 3?',
          options: ['m-3', 'mt-3', 'pt-3', 'margin-3'],
          answer: 1,
          level: 'easy',
          why: 'In Bootstrap spacing classes, m is margin, t is top and 3 is the size. m-3 adds margin on all sides, and pt-3 adds padding, not margin.',
        },
        {
          q: "On a phone 500px wide, how are these three boxes shown?\n```html\n<div class=\"row\">\n  <div class=\"col-md-4\">A</div>\n  <div class=\"col-md-4\">B</div>\n  <div class=\"col-md-4\">C</div>\n</div>\n```",
          options: [
            'Side by side, each one third of the row',
            'Two on the first row and one on the second',
            'One below the other, each full width',
            'Hidden, because md columns do not show on phones',
          ],
          answer: 2,
          level: 'medium',
          why: 'col-md-4 takes effect only from the md breakpoint (768px) up. Below that, the columns are full width and stack one under the other.',
        },
        {
          q: "There are 8 cards like this one. On a 1200px wide screen, how many cards are on each row?\n```html\n<div class=\"col-6 col-lg-3\">...</div>\n```",
          options: ['2', '3', '6', '4'],
          answer: 3,
          level: 'medium',
          why: 'From lg (992px) up, col-lg-3 applies: 12 / 3 = 4 cards per row. col-6 (2 per row) is used only below 992px.',
        },
        {
          q: 'In Bootstrap 5, from which screen width does the `md` breakpoint start?',
          options: ['768px and wider', '576px and wider', '992px and wider', '1200px and wider'],
          answer: 0,
          level: 'medium',
          why: 'Bootstrap 5 breakpoints are sm 576px, md 768px, lg 992px, xl 1200px and xxl 1400px. Each one applies from that width upward.',
        },
        {
          q: 'What does this element do?\n```html\n<div class="d-none d-md-block">Offer banner</div>\n```',
          options: [
            'It is shown on phones and hidden from md up',
            'It is hidden on small screens and shown as a block from 768px up',
            'It is always hidden',
            'It is shown only between 768px and 992px',
          ],
          answer: 1,
          level: 'medium',
          why: 'd-none hides it at every size, then d-md-block shows it again from the md breakpoint (768px) upward. Responsive display classes apply from their breakpoint and up, not only inside one range.',
        },
        {
          q: 'Which button opens the Bootstrap 5.3 modal that has `id="enquiry"`, without writing any JavaScript?',
          options: [
            '<button data-toggle="modal" data-target="#enquiry">Enquire</button>',
            '<button onclick="modal(\'#enquiry\')">Enquire</button>',
            '<button data-bs-toggle="modal" data-bs-target="#enquiry">Enquire</button>',
            '<button class="modal" href="#enquiry">Enquire</button>',
          ],
          answer: 2,
          level: 'medium',
          why: 'Bootstrap 5 reads data-bs-toggle and data-bs-target to open a modal. data-toggle and data-target were the Bootstrap 4 names and do nothing in Bootstrap 5.',
        },
        {
          q: 'What is the difference between `bootstrap.min.js` and `bootstrap.bundle.min.js`?',
          options: [
            'The bundle file also contains Popper, which dropdowns, tooltips and popovers need',
            'The bundle file contains the CSS as well as the JavaScript',
            'The bundle file works only when Bootstrap is installed with npm',
            'There is no difference; they are two names for the same file',
          ],
          answer: 0,
          level: 'medium',
          why: 'bootstrap.bundle.min.js includes Popper, the library used to position dropdowns, tooltips and popovers. With bootstrap.min.js you must load Popper yourself; the CSS is always a separate file.',
        },
        {
          q: 'A navbar row has the classes `d-flex align-items-center`. Which extra class pushes the logo to the left end and the button to the right end?',
          options: ['justify-content-center', 'align-items-between', 'text-between', 'justify-content-between'],
          answer: 3,
          level: 'medium',
          why: 'justify-content-between puts the free space between the items, so the first goes to the start and the last to the end. justify-content-center would group them in the middle; the other two classes do not exist.',
        },
        {
          q: 'A team runs `npm install bootstrap` in their project. What else is needed before the Bootstrap classes work on the page?',
          options: [
            'Nothing; npm install adds Bootstrap to every page automatically',
            'Import the Bootstrap CSS and JS from node_modules (for example through a bundler) or link those files in the page',
            'Add the CDN link as well, because npm cannot install CSS files',
            'Run npm start bootstrap to switch it on',
          ],
          answer: 1,
          level: 'hard',
          why: 'npm only downloads the files into node_modules. The page uses them only after you import them in your code (with a bundler like Vite or Webpack) or link the files; a CDN link is not required.',
        },
        {
          q: "On a screen 800px wide, how are the nav links of this navbar shown?\n```html\n<nav class=\"navbar navbar-expand-lg\">\n  <a class=\"navbar-brand\" href=\"#\">Bright Future</a>\n  <button class=\"navbar-toggler\" data-bs-toggle=\"collapse\" data-bs-target=\"#menu\">\n    <span class=\"navbar-toggler-icon\"></span>\n  </button>\n  <div class=\"collapse navbar-collapse\" id=\"menu\">...links...</div>\n</nav>\n```",
          options: [
            'In a row next to the brand, as on a laptop',
            'The whole navbar is hidden',
            'In a vertical list that is always open',
            'Collapsed behind the toggler (hamburger) button, because lg starts at 992px',
          ],
          answer: 3,
          level: 'hard',
          why: 'navbar-expand-lg shows the links in a row only from 992px up. At 800px the links stay collapsed and appear when the toggler button is clicked.',
        },
        {
          q: "How does Bootstrap lay out these two columns on a laptop screen?\n```html\n<div class=\"row\">\n  <div class=\"col-8\">Main</div>\n  <div class=\"col-6\">Side</div>\n</div>\n```",
          options: [
            'The col-6 box wraps onto a new line, because 8 + 6 is more than 12',
            'Both boxes shrink so that they fit on one line',
            'The col-6 box is hidden',
            'Bootstrap shows an error in the browser console',
          ],
          answer: 0,
          level: 'hard',
          why: 'A row holds 12 columns. 8 + 6 = 14, so the second column does not fit and wraps to the next line, keeping its own width of half the row.',
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'bootstrap',
      title: 'Coaching Centre Landing Page with Bootstrap',
      difficulty: 'medium',
      points: 100,
      autoWeight: 60,
      description: [
        'Build a landing page for "Bright Future Coaching" using Bootstrap 5.3 classes only (plus a little of your own CSS). Bootstrap is already loaded from the jsDelivr CDN in the starter.',
        'Requirements:',
        '1. A responsive Bootstrap navbar (nav element with the class navbar) with a brand name and at least 3 links that collapse behind a toggler button on small screens.',
        '2. A courses section with at least 3 Bootstrap cards (class card), each with a title, a short text and a button.',
        '3. Put the cards in a row with col-md-4 columns so they are 3 per row on tablets and laptops and stacked on phones. Keep the viewport meta tag.',
        '4. An "Enroll Now" button that opens a Bootstrap modal (class modal) with a small enquiry form (name and phone).',
        '5. Open the modal with the data-bs-toggle and data-bs-target attributes, not with your own JavaScript.',
        '6. Use Bootstrap spacing utility classes (such as py-5, mb-4) for spacing instead of writing margins in style.css.',
        '7. Show the classroom hero image in the header under the Enroll Now button, responsive with the img-fluid class.',
        'Image to use: "Classroom hero". Copy its link from the Design tab → Images to use.',
      ].join('\n\n'),
      hints: [
        'Copy the navbar structure from the Bootstrap 5.3 docs and change the text and links.',
        'Cards go inside columns: row > col-md-4 > card.',
        'The modal needs an id, and the button points to it with data-bs-target="#thatId".',
      ],
      starter: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Bright Future Coaching</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css">
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <!-- TODO: navbar with brand, toggler button and 3 links -->

  <header class="text-center">
    <h1>Bright Future Coaching</h1>
    <p>Job-ready IT training in Hyderabad</p>
    <!-- TODO: Enroll button that opens the enquiry popup -->
    <!-- Paste the "Classroom hero" link from the Design tab → Images to use -->
    <img src="" alt="">
  </header>

  <section class="container">
    <h2>Our Courses</h2>
    <!-- TODO: a grid row with 3 or more course boxes -->
  </section>

  <!-- TODO: the enquiry popup with a small form -->

  <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>
  <script src="script.js"></script>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `/* Only small touches here; use Bootstrap classes for layout and spacing */
body {
  font-family: Arial, sans-serif;
}
`,
        },
        {
          name: 'script.js',
          code: `// Nothing is needed here: Bootstrap's own JavaScript opens the popup.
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
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Bright Future Coaching</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css">
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <nav class="navbar navbar-expand-lg navbar-dark bg-brand">
    <div class="container">
      <a class="navbar-brand" href="#">Bright Future</a>
      <button class="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#mainMenu" aria-controls="mainMenu" aria-expanded="false" aria-label="Toggle navigation">
        <span class="navbar-toggler-icon"></span>
      </button>
      <div class="collapse navbar-collapse" id="mainMenu">
        <ul class="navbar-nav ms-auto">
          <li class="nav-item"><a class="nav-link" href="#">Home</a></li>
          <li class="nav-item"><a class="nav-link" href="#courses">Courses</a></li>
          <li class="nav-item"><a class="nav-link" href="#contact">Contact</a></li>
        </ul>
      </div>
    </div>
  </nav>

  <header class="text-center py-5 bg-light">
    <h1 class="mb-3">Bright Future Coaching</h1>
    <p class="lead mb-4">Job-ready IT training in Hyderabad</p>
    <button type="button" class="btn btn-primary btn-lg" data-bs-toggle="modal" data-bs-target="#enquiryModal">Enroll Now</button>
    <div class="container mt-5">
      <img src="{{img:hero}}" class="img-fluid rounded" alt="Trainer teaching students in a Bright Future classroom">
    </div>
  </header>

  <section class="container py-5" id="courses">
    <h2 class="mb-4 text-center">Our Courses</h2>
    <div class="row g-4">
      <div class="col-md-4">
        <div class="card h-100">
          <div class="card-body">
            <h5 class="card-title">Java Full Stack</h5>
            <p class="card-text">Core Java, Spring Boot, React and SQL in 6 months.</p>
            <a href="#" class="btn btn-outline-primary">Details</a>
          </div>
        </div>
      </div>
      <div class="col-md-4">
        <div class="card h-100">
          <div class="card-body">
            <h5 class="card-title">Python Full Stack</h5>
            <p class="card-text">Python, Django, React and SQL with live projects.</p>
            <a href="#" class="btn btn-outline-primary">Details</a>
          </div>
        </div>
      </div>
      <div class="col-md-4">
        <div class="card h-100">
          <div class="card-body">
            <h5 class="card-title">Data Analytics</h5>
            <p class="card-text">Excel, SQL, Power BI and Python for analysis.</p>
            <a href="#" class="btn btn-outline-primary">Details</a>
          </div>
        </div>
      </div>
    </div>
  </section>

  <footer class="text-center py-4 bg-light" id="contact">
    <p class="mb-0">Call us: +91 90000 00000</p>
  </footer>

  <div class="modal fade" id="enquiryModal" tabindex="-1" aria-labelledby="enquiryTitle" aria-hidden="true">
    <div class="modal-dialog">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title" id="enquiryTitle">Enquiry</h5>
          <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
        </div>
        <div class="modal-body">
          <form>
            <div class="mb-3">
              <label for="name" class="form-label">Name</label>
              <input type="text" class="form-control" id="name">
            </div>
            <div class="mb-3">
              <label for="phone" class="form-label">Phone</label>
              <input type="tel" class="form-control" id="phone">
            </div>
            <button type="submit" class="btn btn-primary w-100">Send</button>
          </form>
        </div>
      </div>
    </div>
  </div>

  <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>
  <script src="script.js"></script>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  font-family: Arial, sans-serif;
}

.bg-brand {
  background-color: #051D64;
}
`,
        },
        {
          name: 'script.js',
          code: `// Bootstrap's own JavaScript opens the modal and the navbar menu.
`,
        },
      ],
      images: [
        { key: 'hero', file: 'bootstrap-hero-classroom.svg', name: 'Classroom hero', note: 'Wide banner for the header; add img-fluid so it shrinks on phones.' },
      ],
      checks: [
        { text: 'A Bootstrap navbar (nav with the class navbar)', kind: 'element', selector: 'nav.navbar', points: 2 },
        { text: 'At least 3 Bootstrap cards', kind: 'element', selector: '.card', min: 3, points: 2 },
        { text: 'At least 3 col-md columns for the cards', kind: 'element', selector: '[class*=col-md]', min: 3, points: 1 },
        { text: 'The page is responsive: viewport meta tag and Bootstrap grid classes', kind: 'responsive', points: 2 },
        { text: 'An "Enroll Now" button', kind: 'text', value: 'Enroll Now', selector: 'button', points: 1 },
        { text: 'A Bootstrap modal with the class modal', kind: 'element', selector: '.modal', points: 2 },
        { text: 'The modal opens with data-bs-toggle', kind: 'source', value: 'data-bs-toggle', points: 2 },
        { text: 'The modal has a form with an input', kind: 'element', selector: '.modal form input', min: 2, points: 1 },
        { text: 'Uses the Classroom hero image from the Design tab', kind: 'image', value: '{{img:hero}}', points: 1 },
      ],
      rubric: [
        { criterion: 'Works on every screen', description: 'Navbar collapses on a phone, cards stack on a phone and sit 3 per row on a laptop, nothing overflows.', points: 12 },
        { criterion: 'Bootstrap used the right way', description: 'Layout and spacing come from Bootstrap classes (container, row, col, py-, mb-), not from custom CSS.', points: 10 },
        { criterion: 'Modal and form', description: 'Enroll Now opens the modal, it closes properly, and the form fields have labels.', points: 10 },
        { criterion: 'Looks professional', description: 'Consistent colours, clear headings and readable text that a real coaching centre could use.', points: 8 },
      ],
    },
  },
];
