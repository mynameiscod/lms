import { LibTopic } from '../types';

export const htmlCssB: LibTopic[] = [
  // ───────────────────────────── BOX MODEL ─────────────────────────────
  {
    code: 'BOX_MODEL',
    title: 'CSS Box Model: Margin, Padding & Border',
    tech: 'html_css',
    quiz: {
      questions: [
        {
          q: "In the CSS box model, what is the correct order of the layers from the inside to the outside?",
          options: ["Content, padding, border, margin", "Content, margin, border, padding", "Padding, content, border, margin", "Margin, border, padding, content"],
          answer: 0,
          level: 'easy',
          why: "The content sits in the middle, padding surrounds it, the border wraps the padding and margin is the outer space. Margin is always the outermost layer, never next to the content.",
        },
        {
          q: "Which property adds space inside an element, between its content and its border?",
          options: ["margin", "padding", "border-spacing", "outline"],
          answer: 1,
          level: 'easy',
          why: "Padding is the space between the content and the border. Margin is outside the border, so it creates space between this element and its neighbours.",
        },
        {
          q: "What does this rule do?\n```css\n.box { margin: 10px 20px; }\n```",
          options: ["10px on the left and right, 20px on the top and bottom", "10px on all four sides and 20px extra on the right", "10px on the top and bottom, 20px on the left and right", "10px on the top only and 20px on the bottom only"],
          answer: 2,
          level: 'easy',
          why: "With two values the first is for top and bottom and the second is for left and right. People often swap them, but vertical always comes first.",
        },
        {
          q: "Which property gives an element rounded corners?",
          options: ["corner-radius", "border-curve", "round-corner", "border-radius"],
          answer: 3,
          level: 'easy',
          why: "border-radius rounds the corners of the box. The other names look reasonable but are not CSS properties, so the browser ignores them.",
        },
        {
          q: "Which border-style value draws the border as a line of small round dots?",
          options: ["dashed", "dotted", "groove", "double"],
          answer: 1,
          level: 'easy',
          why: "dotted draws dots; dashed draws short line segments. groove gives a carved 3D look and double draws two solid lines.",
        },
        {
          q: "With the default box-sizing (content-box), how wide is this box from its left border edge to its right border edge?\n```css\n.box {\n  width: 200px;\n  padding: 10px;\n  border: 5px solid black;\n  margin: 20px;\n}\n```",
          options: ["200px", "230px", "270px", "215px"],
          answer: 1,
          level: 'medium',
          why: "With content-box, width is only the content: 200 + 10 + 10 (padding) + 5 + 5 (border) = 230px. Margin is outside the border, so it is not part of this measurement (adding it would give 270px).",
        },
        {
          q: "What is the left padding of this element?\n```css\n.card { padding: 5px 10px 15px 20px; }\n```",
          options: ["5px", "10px", "15px", "20px"],
          answer: 3,
          level: 'medium',
          why: "Four values go clockwise starting from the top: top 5px, right 10px, bottom 15px, left 20px. Remember it as TRouBLe: Top, Right, Bottom, Left.",
        },
        {
          q: "What is the left margin of this element?\n```css\n.card { margin: 10px 20px 30px; }\n```",
          options: ["10px", "30px", "20px", "0"],
          answer: 2,
          level: 'medium',
          why: "With three values the first is top, the second is left and right together, and the third is bottom. So left is 20px, the same as right.",
        },
        {
          q: "Two paragraphs are stacked one below the other in normal flow. How much space is there between them?\n```css\n.first  { margin-bottom: 30px; }\n.second { margin-top: 20px; }\n```",
          options: ["50px", "20px", "30px", "10px"],
          answer: 2,
          level: 'medium',
          why: "Vertical margins between block elements collapse: only the larger margin is used, so the gap is 30px, not 30 + 20 = 50px.",
        },
        {
          q: "Which statement about margin collapsing is true?",
          options: ["Vertical margins of block elements in normal flow can collapse; horizontal margins do not collapse", "Horizontal margins between inline-block elements collapse into one", "Padding collapses in the same way as margin", "Margins collapse only between items inside a flex container"],
          answer: 0,
          level: 'medium',
          why: "Only vertical (top and bottom) margins of blocks in normal flow collapse. Padding never collapses, and flex items' margins do not collapse at all.",
        },
        {
          q: "Spot the mistake. Why does no border appear on this card?\n```css\n.card { border: 2px #333333; }\n```",
          options: ["The colour must be written before the width", "border-style is missing, so it stays at the default none and no border is drawn", "2px is too thin for a browser to show", "The border shorthand cannot take a hex colour"],
          answer: 1,
          level: 'medium',
          why: "A border is only drawn when it has a style such as solid; the default style is none. Adding solid (border: 2px solid #333333) fixes it. The order of the values does not matter.",
        },
        {
          q: "An image is exactly 100px wide and 100px tall. What does this rule turn it into?\n```css\nimg { border-radius: 50%; }\n```",
          options: ["A circle", "An oval with two sharp corners", "A square with only the top corners rounded", "Nothing changes, because percentages are not allowed for border-radius"],
          answer: 0,
          level: 'medium',
          why: "50% rounds each corner by half the width and half the height, so a square becomes a circle. Percentages are valid for border-radius; on a rectangle the same rule gives an oval.",
        },
        {
          q: "With the default box-sizing (content-box), how much horizontal space does this box take in total, including its margins?\n```css\n.box {\n  width: 250px;\n  padding: 10px 20px;\n  border: 3px solid gray;\n  margin: 0 15px;\n}\n```",
          options: ["296px", "286px", "316px", "326px"],
          answer: 3,
          level: 'hard',
          why: "Left/right padding is 20px each (the second value), border 3px each and margin 15px each: 250 + 40 + 6 + 30 = 326px. Using 10px padding by mistake gives 306px or less.",
        },
        {
          q: "The outer div has no padding, no border and default overflow. Where does the 40px space appear?\n```html\n<div class=\"outer\">\n  <p class=\"inner\">Hello</p>\n</div>\n```\n```css\n.outer { background: #eeeeee; }\n.inner { margin-top: 40px; }\n```",
          options: ["Inside the grey background, above the text", "Above the grey div, outside its background", "Nowhere, the margin is ignored inside a div", "Below the paragraph, inside the grey background"],
          answer: 1,
          level: 'hard',
          why: "The child's top margin collapses through the parent because nothing (padding, border, new formatting context) separates them, so the 40px appears above the parent, outside its grey background.",
        },
        {
          q: "A child's margin-top is collapsing through its parent. Which change does NOT stop this collapse?",
          options: ["Adding padding-top: 1px to the parent", "Adding border-top: 1px solid to the parent", "Setting display: flow-root on the parent", "Writing the child's margin-top in em instead of px"],
          answer: 3,
          level: 'hard',
          why: "Padding, a border or a new block formatting context (flow-root) separate the two margins and stop the collapse. The unit of the margin makes no difference; em margins collapse the same way.",
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'html_css',
      title: 'Trainer Profile Card',
      difficulty: 'beginner',
      points: 100,
      autoWeight: 60,
      description: `Build a trainer profile card for the CodeBegun website. The HTML for the card is mostly ready; your job is to give it a proper box: space inside, space outside, a coloured border and rounded corners.

1. Give the card space inside its border (padding) so the text does not touch the edges.

2. Give the card space outside it (margin) and centre it on the page.

3. Round the corners of the card and make the photo a circle using border-radius.

4. Give the card a 2px solid border in blue #0b5ed7.

5. Draw a dashed line under the trainer's name (use a border on the bottom of the name).

6. Inside the empty div with class "stats", add three div elements with class "stat" (for example: Batches 12, Students 450, Rating 4.8) and give each one its own padding and border.

7. The trainer photo has an empty src: paste the "Trainer photo" link into it.

Image to use: "Trainer photo". Copy its link from the Design tab → Images to use.

Open the page and check that the card looks neat with even spacing on all sides.`,
      hints: [
        "Use the shorthand padding: 24px; for equal space on all four sides.",
        "margin: 40px auto; centres a block that has a fixed width.",
        "A circle photo needs equal width and height plus border-radius: 50%.",
      ],
      starter: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Trainer Profile</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <div class="card">
    <!-- Paste the "Trainer photo" link from the Design tab → Images to use -->
    <img class="photo" src="" alt="Trainer photo">
    <h2 class="name">Ravi Kumar</h2>
    <p class="role">Java Full Stack Trainer</p>
    <p class="about">Ten years of teaching Java, Spring Boot and React to freshers.</p>
    <div class="stats">
      <!-- TODO: add three stat boxes here, each a div with class "stat" -->
    </div>
    <a class="follow" href="#">Follow</a>
  </div>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  font-family: Arial, sans-serif;
  background: #f4f6f9;
}

.card {
  width: 320px;
  background: #ffffff;
  text-align: center;
  /* TODO: space inside the card, space outside it, a blue border, rounded corners */
}

.photo {
  width: 120px;
  height: 120px;
  /* TODO: make the photo a circle */
}

.name {
  /* TODO: a line under the name */
}

.stats {
  display: flex;
  justify-content: space-around;
}

/* TODO: style each stat box */

.follow {
  display: inline-block;
  background: #222222;
  color: #ffffff;
  text-decoration: none;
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
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Trainer Profile</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <div class="card">
    <img class="photo" src="{{img:avatar}}" alt="Photo of trainer Ravi Kumar">
    <h2 class="name">Ravi Kumar</h2>
    <p class="role">Java Full Stack Trainer</p>
    <p class="about">Ten years of teaching Java, Spring Boot and React to freshers.</p>
    <div class="stats">
      <div class="stat"><strong>12</strong><br>Batches</div>
      <div class="stat"><strong>450</strong><br>Students</div>
      <div class="stat"><strong>4.8</strong><br>Rating</div>
    </div>
    <a class="follow" href="#">Follow</a>
  </div>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  font-family: Arial, sans-serif;
  background: #f4f6f9;
}

.card {
  width: 320px;
  background: #ffffff;
  text-align: center;
  padding: 24px;
  margin: 40px auto;
  border: 2px solid #0b5ed7;
  border-radius: 12px;
}

.photo {
  width: 120px;
  height: 120px;
  border-radius: 50%;
  border: 3px solid #0b5ed7;
}

.name {
  margin: 12px 0 4px;
  padding-bottom: 8px;
  border-bottom: 1px dashed #999999;
}

.stats {
  display: flex;
  justify-content: space-around;
  margin: 16px 0;
}

.stat {
  padding: 8px 10px;
  border: 1px solid #dddddd;
  border-radius: 6px;
}

.follow {
  display: inline-block;
  background: #222222;
  color: #ffffff;
  text-decoration: none;
  padding: 10px 28px;
  border-radius: 20px;
}
`,
        },
      ],
      checks: [
        { text: 'The card has space inside its border (padding)', kind: 'source', value: 'padding', points: 1 },
        { text: 'The card has space outside it (margin)', kind: 'source', value: 'margin', points: 1 },
        { text: 'Rounded corners are made with border-radius', kind: 'source', value: 'border-radius', points: 2 },
        { text: 'The card border is blue #0b5ed7', kind: 'color', value: '#0b5ed7', points: 2 },
        { text: 'The line under the name is dashed', kind: 'source', value: 'dashed', points: 2 },
        { text: 'There are three stat boxes inside .stats', kind: 'element', selector: '.stats .stat', min: 3, points: 2 },
        { text: 'Uses the trainer photo from the Design tab', kind: 'image', value: '{{img:avatar}}', points: 2 },
      ],
      images: [
        { key: 'avatar', file: 'box-model-trainer-avatar.svg', name: 'Trainer photo', note: 'Top of the card; make it a circle' },
      ],
      rubric: [
        { criterion: 'Even spacing', description: 'Padding and margins look balanced; text never touches the card edges.', points: 15 },
        { criterion: 'Borders and corners', description: 'Card border, circular photo, dashed name line and stat boxes look clean and consistent.', points: 15 },
        { criterion: 'Clean CSS', description: 'Uses shorthand properties sensibly, no repeated or unused rules.', points: 10 },
      ],
    },
  },

  // ───────────────────────────── SELECTORS ─────────────────────────────
  {
    code: 'SELECTORS',
    title: 'Selectors, Specificity, Inheritance & Cascade',
    tech: 'html_css',
    quiz: {
      questions: [
        {
          q: "Which of these elements is block-level by default?",
          options: ["span", "a", "div", "strong"],
          answer: 2,
          level: 'easy',
          why: "A div starts on a new line and takes the full width available, which is block behaviour. span, a and strong are inline elements that sit inside a line of text.",
        },
        {
          q: "How do you select every element that has class=\"price\"?",
          options: ["#price", ".price", "price", "*price"],
          answer: 1,
          level: 'easy',
          why: "A dot selects by class. A hash (#price) selects by id, and a plain word (price) would look for a <price> tag.",
        },
        {
          q: "Which of these properties is inherited by child elements by default?",
          options: ["color", "margin", "border", "background-color"],
          answer: 0,
          level: 'easy',
          why: "Text properties such as color, font-family and line-height are inherited. Box properties like margin, border and background-color are not inherited.",
        },
        {
          q: "What does the comma do in this rule?\n```css\nh1, h2, p { color: navy; }\n```",
          options: ["Selects p elements inside h2 inside h1", "Applies the same rule to all h1, h2 and p elements", "Selects only elements that are h1, h2 and p at the same time", "Applies the rule only to the first of these elements on the page"],
          answer: 1,
          level: 'easy',
          why: "A comma groups selectors so one rule applies to each of them. Nesting (descendant) is written with a space, not a comma.",
        },
        {
          q: "Which statement about a span (an inline element) is true?",
          options: ["It always starts on a new line", "It takes the full width of its parent", "It cannot contain text", "Setting width and height on it has no effect"],
          answer: 3,
          level: 'easy',
          why: "Inline elements take only the width of their content, so width and height are ignored. Starting on a new line and taking full width describe block elements.",
        },
        {
          q: "What colour is the text \"Hello\"?\n```html\n<p id=\"intro\" class=\"lead\">Hello</p>\n```\n```css\n#intro { color: red; }\n.lead  { color: blue; }\np      { color: green; }\n```",
          options: ["green", "blue", "red", "black (the default)"],
          answer: 2,
          level: 'medium',
          why: "An id selector is more specific than a class selector, which is more specific than a type selector. So #intro wins and the text is red, whatever the order of the rules.",
        },
        {
          q: "Will the link be red?\n```html\n<div class=\"menu\">\n  <ul>\n    <li><a href=\"#\">Home</a></li>\n  </ul>\n</div>\n```\n```css\n.menu > a { color: red; }\n```",
          options: ["Yes, > selects every a anywhere inside .menu", "No, because the a is not a direct child of .menu", "Yes, but only when the mouse is over the link", "No, because the a needs its own class first"],
          answer: 1,
          level: 'medium',
          why: "The > combinator matches only direct children. Here the a is inside li inside ul, so it is a descendant but not a child; .menu a (with a space) would match it.",
        },
        {
          q: "What is the specificity of this selector, written as (ids, classes, types)?\n```css\n#nav .item a { }\n```",
          options: ["(1,1,1)", "(0,1,1)", "(1,0,2)", "(1,2,0)"],
          answer: 0,
          level: 'medium',
          why: "There is one id (#nav), one class (.item) and one type (a), so it is (1,1,1). The space between parts adds nothing to specificity.",
        },
        {
          q: "Both rules are in the same stylesheet in this order. What colour is the button text?\n```css\n.btn { color: red; }\n.btn { color: blue; }\n```",
          options: ["red", "the browser's default colour", "purple, because the two colours mix", "blue"],
          answer: 3,
          level: 'medium',
          why: "When specificity is equal, the rule that comes later in the cascade wins, so blue is used. Colours never mix; one declaration replaces the other.",
        },
        {
          q: "What happens with these three spans?\n```html\n<span class=\"tag\">Java</span>\n<span class=\"tag\">SQL</span>\n<span class=\"tag\">React</span>\n```\n```css\n.tag { display: inline-block; width: 100px; }\n```",
          options: ["Each starts on a new line and the width is ignored", "They sit on the same line and each one is 100px wide", "They sit on the same line but the width is ignored", "Each starts on a new line and is 100px wide"],
          answer: 1,
          level: 'medium',
          why: "inline-block elements flow side by side like inline elements but accept width, height and vertical padding like blocks. Plain inline would ignore the width.",
        },
        {
          q: "What colour is the paragraph text?\n```html\n<p style=\"color: red;\">Offer ends today</p>\n```\n```css\np { color: green !important; }\n```",
          options: ["red, because an inline style always wins", "black", "green", "It depends on the order of the rules"],
          answer: 2,
          level: 'medium',
          why: "A normal inline style beats normal stylesheet rules, but a declaration marked !important beats a normal inline style. So the text is green.",
        },
        {
          q: "Spot the mistake. Why is the yellow background not applied?\n```html\n<div id=\"box\">Notice</div>\n```\n```css\n.box { background: yellow; }\n```",
          options: ["background must be written as background-color", "div elements cannot have a background", "id values must start with a number", "The selector must be #box, because box is an id, not a class"],
          answer: 3,
          level: 'medium',
          why: "The element has id=\"box\", but .box looks for class=\"box\", so nothing matches. The background shorthand is valid, so it is the selector that is wrong.",
        },
        {
          q: "What colour is the letter A?\n```html\n<ul id=\"list\">\n  <li class=\"item special\">A</li>\n</ul>\n```\n```css\n#list li       { color: red; }\n.item.special  { color: blue; }\nli.special     { color: green; }\n```",
          options: ["blue", "green", "red", "black"],
          answer: 2,
          level: 'hard',
          why: "Specificities are (1,0,1), (0,2,0) and (0,1,1). Any id beats any number of classes, so #list li wins and A is red, even though .item.special has two classes.",
        },
        {
          q: "What colour is the word \"there\"?\n```html\n<div class=\"card\">\n  <p>Hi <span>there</span></p>\n</div>\n```\n```css\n.card { color: blue; }\np     { color: green; }\n```",
          options: ["green", "blue, because a class selector beats a type selector", "black, because no rule selects the span", "It depends on which rule comes last"],
          answer: 0,
          level: 'hard',
          why: "No rule targets the span, so it inherits color from its nearest parent, the p, which is green. Specificity only compares rules that match the same element; .card does not match the p or the span.",
        },
        {
          q: "What colour is \"Hi\"?\n```html\n<div><p><span class=\"text\">Hi</span></p></div>\n```\n```css\n.text        { color: blue; }\ndiv p span   { color: red; }\n```",
          options: ["red, because it comes later", "red, because it uses three selectors", "blue", "black, because the two rules cancel out"],
          answer: 2,
          level: 'hard',
          why: "div p span is (0,0,3) and .text is (0,1,0). One class beats any number of type selectors, so blue wins; order only matters when specificity is equal.",
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'html_css',
      title: 'Tech Blog Post with Smart Selectors',
      difficulty: 'easy',
      points: 100,
      autoWeight: 60,
      description: `Style a blog post page for the CodeBegun tech blog. The HTML is ready; you will write the CSS using the right selectors and let inheritance do some of the work for you.

1. Style the navigation bar using its id selector #main-nav (dark background, white links in a row).

2. Show the topic tags (elements with class "tag") as small pills using display: inline-block, so they sit in one row and keep their padding.

3. Use one grouped rule (with commas) to give h1 and h2 the colour #1d3557.

4. In the HTML, add class="highlight" to the paragraph that starts with "Tip:". Style .highlight with the text colour #e63946 and a light background.

5. Set font-family: Georgia on the article only once and let all the paragraphs inside it inherit it. Do not repeat the font on each p.

6. Use a child selector (>) for the links that are direct children of the nav, and a descendant selector for the links inside the article.

7. The cover image under the title has an empty src: paste the "Blog cover" link into it and style .cover so it fills the article width with rounded corners.

Image to use: "Blog cover". Copy its link from the Design tab → Images to use.

Keep your selectors simple: prefer classes, and do not use !important.`,
      hints: [
        "Grouping: h1, h2 { ... } applies one rule to both headings.",
        "Inherited properties such as font-family and color only need to be set on the parent.",
        "inline-block lets an element sit in a line but still take padding and width.",
      ],
      starter: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tech Blog</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <nav id="main-nav">
    <a href="#">Home</a>
    <a href="#">Articles</a>
    <a href="#">Courses</a>
  </nav>

  <article class="post">
    <h1>Why Every Java Developer Should Learn SQL</h1>
    <!-- Paste the "Blog cover" link from the Design tab → Images to use -->
    <img class="cover" src="" alt="A coffee cup and a database: Java talking to SQL">
    <div class="tags">
      <span class="tag">Java</span>
      <span class="tag">SQL</span>
      <span class="tag">Career</span>
    </div>
    <h2>Data is everywhere</h2>
    <p>Almost every application you build in a company stores data in a database.</p>
    <p>Tip: practise one SQL query every day on a sample table.</p>
    <h2>Where to start</h2>
    <p>Begin with SELECT, WHERE and ORDER BY, then move to joins. Read our <a href="#">SQL roadmap</a>.</p>
  </article>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  margin: 0;
  font-family: Arial, sans-serif;
  background: #ffffff;
}

/* TODO 1: the navigation bar, selected by its id */

/* TODO 2: the topic tags as small pills in one row */

/* TODO 3: one grouped rule for both heading levels */

/* TODO 4: the tip paragraph (add its class in the HTML first) */

/* TODO 5: the article font, set once on the article */

/* TODO 6: nav links (child selector) and article links (descendant selector) */

/* TODO 7: the cover image, full width with rounded corners */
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
  <title>Tech Blog</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <nav id="main-nav">
    <a href="#">Home</a>
    <a href="#">Articles</a>
    <a href="#">Courses</a>
  </nav>

  <article class="post">
    <h1>Why Every Java Developer Should Learn SQL</h1>
    <img class="cover" src="{{img:cover}}" alt="A coffee cup and a database: Java talking to SQL">
    <div class="tags">
      <span class="tag">Java</span>
      <span class="tag">SQL</span>
      <span class="tag">Career</span>
    </div>
    <h2>Data is everywhere</h2>
    <p>Almost every application you build in a company stores data in a database.</p>
    <p class="highlight">Tip: practise one SQL query every day on a sample table.</p>
    <h2>Where to start</h2>
    <p>Begin with SELECT, WHERE and ORDER BY, then move to joins. Read our <a href="#">SQL roadmap</a>.</p>
  </article>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  margin: 0;
  font-family: Arial, sans-serif;
  background: #ffffff;
}

#main-nav {
  background: #1d3557;
  padding: 14px 24px;
}

#main-nav > a {
  color: #ffffff;
  text-decoration: none;
  margin-right: 20px;
}

.tag {
  display: inline-block;
  padding: 4px 12px;
  margin-right: 6px;
  border-radius: 14px;
  background: #e9ecef;
  font-size: 13px;
}

h1, h2 {
  color: #1d3557;
}

.post {
  max-width: 720px;
  margin: 30px auto;
  padding: 0 16px;
  font-family: Georgia, serif;
  line-height: 1.6;
}

.post a {
  color: #e63946;
}

.cover {
  display: block;
  width: 100%;
  height: auto;
  margin: 8px 0 16px;
  border-radius: 10px;
}

.highlight {
  color: #e63946;
  background: #fff1f2;
  padding: 8px 12px;
}
`,
        },
      ],
      checks: [
        { text: 'The navigation bar is styled with the id selector #main-nav', kind: 'source', value: '#main-nav', points: 2 },
        { text: 'Tags are shown with display: inline-block', kind: 'source', value: 'inline-block', points: 2 },
        { text: 'Headings use the colour #1d3557', kind: 'color', value: '#1d3557', points: 1 },
        { text: 'The tip paragraph has the class highlight', kind: 'element', selector: 'p.highlight', points: 2 },
        { text: 'The highlight uses the colour #e63946', kind: 'color', value: '#e63946', points: 1 },
        { text: 'The article text uses the Georgia font', kind: 'font', value: 'Georgia', points: 1 },
        { text: 'The highlight class is styled in the CSS', kind: 'source', value: '.highlight', points: 1 },
        { text: 'Uses the blog cover image from the Design tab', kind: 'image', value: '{{img:cover}}', points: 1 },
      ],
      images: [
        { key: 'cover', file: 'selectors-blog-cover.svg', name: 'Blog cover', note: 'Under the post title, full width of the article' },
      ],
      rubric: [
        { criterion: 'Right selector for the job', description: 'Uses the id for the nav, classes for repeated items, grouping for headings, child and descendant selectors correctly.', points: 15 },
        { criterion: 'Uses inheritance', description: 'Font and colours are set once on parents instead of repeated on every element; no !important.', points: 10 },
        { criterion: 'Readable page', description: 'The post is easy to read: good line height, tag pills in one row, clear tip box.', points: 15 },
      ],
    },
  },

  // ───────────────────────────── FLEXBOX ─────────────────────────────
  {
    code: 'FLEXBOX',
    title: 'CSS Flexbox',
    tech: 'html_css',
    quiz: {
      questions: [
        {
          q: "Which declaration turns an element into a flex container?",
          options: ["flex: 1;", "display: flex;", "position: flex;", "float: flex;"],
          answer: 1,
          level: 'easy',
          why: "display: flex makes the element a flex container and its direct children flex items. flex: 1 is set on items, not on the container.",
        },
        {
          q: "What is the default value of flex-direction?",
          options: ["column", "column-reverse", "row", "none"],
          answer: 2,
          level: 'easy',
          why: "Flex items are laid out in a row (left to right in English) unless you change flex-direction. none is not a valid value.",
        },
        {
          q: "In a flex container with the default direction, which property aligns items along the main (horizontal) axis?",
          options: ["align-items", "justify-content", "align-content", "text-align"],
          answer: 1,
          level: 'easy',
          why: "justify-content works on the main axis, which is horizontal for flex-direction: row. align-items works on the cross axis (vertical here).",
        },
        {
          q: "What does this do?\n```css\n.row { display: flex; gap: 16px; }\n```",
          options: ["Adds 16px of space between the items, but not at the outer edges", "Adds 16px of padding inside the container", "Adds a 16px margin on every side of every item", "Makes every item 16px wide"],
          answer: 0,
          level: 'easy',
          why: "gap puts space only between neighbouring items. Margins on items would also add space at the outer edges, and padding would add space inside the container border.",
        },
        {
          q: "By default, what happens when flex items are too wide to fit on one line?",
          options: ["They wrap onto a new line automatically", "The extra items are hidden", "The container switches to a column", "They stay on one line and shrink if they can"],
          answer: 3,
          level: 'easy',
          why: "The default flex-wrap is nowrap and the default flex-shrink is 1, so items squeeze onto one line. You must set flex-wrap: wrap to let them move to a new line.",
        },
        {
          q: "A flex container is 300px tall and has one child. Which pair of declarations on the container centres the child both horizontally and vertically?",
          options: ["justify-content: center; align-items: center;", "align-items: center; align-content: center;", "text-align: center; vertical-align: middle;", "justify-content: center; flex-wrap: wrap;"],
          answer: 0,
          level: 'medium',
          why: "In a row, justify-content centres along the horizontal main axis and align-items centres along the vertical cross axis. The second pair only works vertically, and vertical-align does not apply to flex items.",
        },
        {
          q: "Three items are in a flex row with `justify-content: space-between;`. Where do they go?",
          options: ["Equal space on both sides of every item, so the edge spaces are half the inner spaces", "All three are packed together in the centre", "The first item at the start, the last at the end, and equal space between the items", "Exactly equal space everywhere, including before the first and after the last item"],
          answer: 2,
          level: 'medium',
          why: "space-between puts no space at the edges and shares the free space between items. The first option describes space-around and the last describes space-evenly.",
        },
        {
          q: "All items use the container's align-items: center, but one item must sit at the top. Which property do you set on that one item?",
          options: ["justify-self", "order", "flex-basis", "align-self"],
          answer: 3,
          level: 'medium',
          why: "align-self overrides align-items for a single item, for example align-self: flex-start. justify-self is ignored by flex items, and order only changes the position in the sequence.",
        },
        {
          q: "In what order are the items shown?\n```html\n<div class=\"row\">\n  <div class=\"a\">A</div>\n  <div class=\"b\">B</div>\n  <div class=\"c\">C</div>\n</div>\n```\n```css\n.row { display: flex; }\n.c   { order: -1; }\n```",
          options: ["A B C", "C A B", "A C B", "B C A"],
          answer: 1,
          level: 'medium',
          why: "Every item has order 0 by default. C has -1, which is lower, so it moves to the front: C A B. Items with the same order keep their HTML order.",
        },
        {
          q: "When does align-content have no visible effect on a flex container?",
          options: ["When the items wrap onto several lines", "When the container has flex-wrap: nowrap, so there is only one line", "When the container has a fixed height", "When the container also uses gap"],
          answer: 1,
          level: 'medium',
          why: "align-content spaces out the lines of a multi-line flex container. With nowrap there is only one line and it stretches to fill the container, so there is nothing for align-content to move.",
        },
        {
          q: "Spot the mistake. The menu items are still stacked one below another. Which change fixes it?\n```html\n<ul class=\"nav\">\n  <li>Home</li>\n  <li>Courses</li>\n  <li>Contact</li>\n</ul>\n```\n```css\n.nav li { display: flex; }\n```",
          options: ["Move display: flex to the parent: .nav { display: flex; }", "Add flex-direction: column to the li", "Add float: left to .nav", "Change the ul to a div, because flex does not work on lists"],
          answer: 0,
          level: 'medium',
          why: "display: flex lays out the children of the element it is set on. Setting it on each li only affects the text inside the li; it must go on the ul so the li elements become flex items.",
        },
        {
          q: "What does the shorthand `flex: 1;` set on an item?",
          options: ["flex-grow: 1; flex-shrink: 0; flex-basis: auto;", "width: 1px;", "flex-grow: 1; flex-shrink: 1; flex-basis: 0%;", "order: 1;"],
          answer: 2,
          level: 'medium',
          why: "flex: 1 means grow 1, shrink 1, basis 0%, so items share the space equally. A basis of auto would start from each item's content size instead.",
        },
        {
          q: "The container is exactly 500px wide with no padding, border or gap. What is the final width of item B?\n```css\n.row { display: flex; width: 500px; }\n.a { flex-basis: 100px; flex-grow: 1; }\n.b { flex-basis: 100px; flex-grow: 3; }\n```",
          options: ["325px", "300px", "400px", "250px"],
          answer: 0,
          level: 'hard',
          why: "Free space is 500 - 200 = 300px, shared in the ratio 1:3, so A gets 75px and B gets 225px. B = 100 + 225 = 325px; flex-grow shares free space, it does not multiply the width.",
        },
        {
          q: "The container is exactly 400px wide (no gap) and each item holds only one short word. What is the final width of item B?\n```css\n.row { display: flex; width: 400px; }\n.a { flex-basis: 300px; flex-shrink: 1; }\n.b { flex-basis: 300px; flex-shrink: 3; }\n```",
          options: ["200px", "150px", "250px", "100px"],
          answer: 1,
          level: 'hard',
          why: "The items overflow by 600 - 400 = 200px. With equal bases the shrinking is shared 1:3, so A loses 50px (250px) and B loses 150px (150px). Equal shrinking (200px each) would ignore the shrink values.",
        },
        {
          q: "How wide is the item?\n```css\n.row  { display: flex; }\n.item { width: 200px; flex-basis: 100px; flex-grow: 0; flex-shrink: 0; }\n```",
          options: ["200px", "300px", "100px", "150px"],
          answer: 2,
          level: 'hard',
          why: "In a row, flex-basis decides the item's starting main size and takes priority over width when it is not auto. With no growing or shrinking the item stays at 100px.",
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'html_css',
      title: 'Course Navbar and Card Row with Flexbox',
      difficulty: 'easy',
      points: 100,
      autoWeight: 60,
      description: `Build the top of a course listing page: a navbar and a row of course cards, laid out entirely with Flexbox (no floats, no tables). The HTML is given; write the CSS.

1. Navbar: make .navbar a flex container with the logo on the left and the links on the right (use justify-content), and the items vertically centred (use align-items).

2. Card row: make .cards a flex container that wraps onto new lines when the screen is narrow (use flex-wrap), with 20px of space between the cards (use gap).

3. Each .card should grow to share the row equally but never be narrower than about 220px (use flex with a basis).

4. Inside each card, put the price and the "Enrol" button on one line at the bottom, pushed apart.

5. Give the Enrol buttons the background colour #ff6b35.

6. On screens narrower than 600px, stack the navbar items in a column (use flex-direction inside a media query). Keep the viewport meta tag.

7. Each card starts with a course icon that has an empty src: paste the right icon link into each one and keep the icons small (about 56px).

Images to use: "Java course icon", "Python course icon" and "Data Analytics course icon". Copy each link from the Design tab → Images to use.

Resize the browser to check the cards wrap neatly and nothing overflows.`,
      hints: [
        "justify-content: space-between pushes the first and last items to the two ends.",
        "flex: 1 1 220px; lets a card grow and shrink, starting from 220px.",
        "Use @media (max-width: 600px) { ... } for the small-screen rules.",
      ],
      starter: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Courses</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header class="navbar">
    <div class="logo">CodeBegun</div>
    <nav class="links">
      <a href="#">Courses</a>
      <a href="#">Placements</a>
      <a href="#">Contact</a>
    </nav>
  </header>

  <section class="cards">
    <div class="card">
      <!-- Paste the "Java course icon" link from the Design tab → Images to use -->
      <img class="icon" src="" alt="Java Full Stack course icon">
      <h3>Java Full Stack</h3>
      <p>Core Java, Spring Boot, React and SQL in six months.</p>
      <div class="card-footer">
        <span class="price">Rs 45,000</span>
        <a class="enrol" href="#">Enrol</a>
      </div>
    </div>
    <div class="card">
      <!-- Paste the "Python course icon" link from the Design tab → Images to use -->
      <img class="icon" src="" alt="Python Full Stack course icon">
      <h3>Python Full Stack</h3>
      <p>Python, Django, React and SQL with live projects.</p>
      <div class="card-footer">
        <span class="price">Rs 42,000</span>
        <a class="enrol" href="#">Enrol</a>
      </div>
    </div>
    <div class="card">
      <!-- Paste the "Data Analytics course icon" link from the Design tab → Images to use -->
      <img class="icon" src="" alt="Data Analytics course icon">
      <h3>Data Analytics</h3>
      <p>Excel, SQL, Power BI and Python for analysis.</p>
      <div class="card-footer">
        <span class="price">Rs 35,000</span>
        <a class="enrol" href="#">Enrol</a>
      </div>
    </div>
  </section>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  margin: 0;
  font-family: Arial, sans-serif;
  background: #f5f5f5;
}

.navbar {
  background: #051d64;
  color: #ffffff;
  padding: 16px 32px;
  /* TODO 1: flex container, logo left, links right, vertically centred */
}

.links a {
  color: #ffffff;
  text-decoration: none;
  margin-left: 20px;
}

.cards {
  padding: 32px;
  /* TODO 2: flex container that wraps, 20px space between cards */
}

.card {
  background: #ffffff;
  padding: 20px;
  border-radius: 8px;
  /* TODO 3: grow equally, starting from about 220px */
}

.icon {
  width: 56px;
  height: 56px;
}

.card-footer {
  /* TODO 4: price and button on one line, pushed apart */
}

.enrol {
  color: #ffffff;
  padding: 8px 16px;
  text-decoration: none;
  border-radius: 4px;
  /* TODO 5: orange background */
}

/* TODO 6: small screens, navbar items in a column */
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
  <title>Courses</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header class="navbar">
    <div class="logo">CodeBegun</div>
    <nav class="links">
      <a href="#">Courses</a>
      <a href="#">Placements</a>
      <a href="#">Contact</a>
    </nav>
  </header>

  <section class="cards">
    <div class="card">
      <img class="icon" src="{{img:java}}" alt="Java Full Stack course icon">
      <h3>Java Full Stack</h3>
      <p>Core Java, Spring Boot, React and SQL in six months.</p>
      <div class="card-footer">
        <span class="price">Rs 45,000</span>
        <a class="enrol" href="#">Enrol</a>
      </div>
    </div>
    <div class="card">
      <img class="icon" src="{{img:python}}" alt="Python Full Stack course icon">
      <h3>Python Full Stack</h3>
      <p>Python, Django, React and SQL with live projects.</p>
      <div class="card-footer">
        <span class="price">Rs 42,000</span>
        <a class="enrol" href="#">Enrol</a>
      </div>
    </div>
    <div class="card">
      <img class="icon" src="{{img:analytics}}" alt="Data Analytics course icon">
      <h3>Data Analytics</h3>
      <p>Excel, SQL, Power BI and Python for analysis.</p>
      <div class="card-footer">
        <span class="price">Rs 35,000</span>
        <a class="enrol" href="#">Enrol</a>
      </div>
    </div>
  </section>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `body {
  margin: 0;
  font-family: Arial, sans-serif;
  background: #f5f5f5;
}

.navbar {
  background: #051d64;
  color: #ffffff;
  padding: 16px 32px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.logo {
  font-size: 22px;
  font-weight: bold;
}

.links a {
  color: #ffffff;
  text-decoration: none;
  margin-left: 20px;
}

.cards {
  padding: 32px;
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
}

.card {
  background: #ffffff;
  padding: 20px;
  border-radius: 8px;
  flex: 1 1 220px;
  display: flex;
  flex-direction: column;
}

.icon {
  width: 56px;
  height: 56px;
}

.card p {
  flex-grow: 1;
}

.card-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.enrol {
  color: #ffffff;
  padding: 8px 16px;
  text-decoration: none;
  border-radius: 4px;
  background: #ff6b35;
}

@media (max-width: 600px) {
  .navbar {
    flex-direction: column;
    gap: 10px;
  }
  .links a {
    margin: 0 10px;
  }
}
`,
        },
      ],
      checks: [
        { text: 'Items are spread along the main axis with justify-content', kind: 'source', value: 'justify-content', points: 2 },
        { text: 'Items are vertically centred with align-items', kind: 'source', value: 'align-items', points: 2 },
        { text: 'The card row wraps onto new lines with flex-wrap', kind: 'source', value: 'flex-wrap', points: 2 },
        { text: 'Space between the cards is made with gap', kind: 'source', value: 'gap', points: 1 },
        { text: 'The navbar changes direction with flex-direction', kind: 'source', value: 'flex-direction', points: 1 },
        { text: 'Enrol buttons use the colour #ff6b35', kind: 'color', value: '#ff6b35', points: 1 },
        { text: 'The page has a viewport meta tag and a media query', kind: 'responsive', points: 2 },
        { text: 'Uses the Java course icon from the Design tab', kind: 'image', value: '{{img:java}}', points: 1 },
        { text: 'Uses the Python course icon from the Design tab', kind: 'image', value: '{{img:python}}', points: 1 },
        { text: 'Uses the Data Analytics course icon from the Design tab', kind: 'image', value: '{{img:analytics}}', points: 1 },
      ],
      images: [
        { key: 'java', file: 'flexbox-java-icon.svg', name: 'Java course icon', note: 'Top of the Java Full Stack card' },
        { key: 'python', file: 'flexbox-python-icon.svg', name: 'Python course icon', note: 'Top of the Python Full Stack card' },
        { key: 'analytics', file: 'flexbox-analytics-icon.svg', name: 'Data Analytics course icon', note: 'Top of the Data Analytics card' },
      ],
      rubric: [
        { criterion: 'Navbar layout', description: 'Logo and links sit on one line, pushed apart and vertically centred; stacks neatly on small screens.', points: 15 },
        { criterion: 'Card row', description: 'Cards share the row equally, wrap cleanly with even gaps and keep price and button aligned at the bottom.', points: 15 },
        { criterion: 'Flexbox only', description: 'Layout uses Flexbox properties correctly, with no floats, tables or fixed hacks.', points: 10 },
      ],
    },
  },

  // ───────────────────────────── SIZING ─────────────────────────────
  {
    code: 'SIZING',
    title: 'Sizing Elements: Overflow & Box-Sizing',
    tech: 'html_css',
    quiz: {
      questions: [
        {
          q: "What is the default value of box-sizing for most elements?",
          options: ["border-box", "content-box", "padding-box", "margin-box"],
          answer: 1,
          level: 'easy',
          why: "By default width and height size only the content box (content-box). border-box must be set by you, and padding-box and margin-box are not valid values.",
        },
        {
          q: "What does `overflow: hidden;` do when the content is bigger than the box?",
          options: ["Makes the box grow to fit the content", "Hides the whole box", "Clips the extra content so it cannot be seen", "Always shows scrollbars"],
          answer: 2,
          level: 'easy',
          why: "hidden cuts off whatever goes outside the box and shows no scrollbars. The box keeps its size; it does not grow.",
        },
        {
          q: "An image has this rule. What does it do?\n```css\nimg { max-width: 100%; }\n```",
          options: ["The image never becomes wider than its container", "The image is always stretched to the container's full width", "The image becomes 100px wide", "The image's height is fixed to the container's height"],
          answer: 0,
          level: 'easy',
          why: "max-width only sets an upper limit, so a small image keeps its natural size and a large one shrinks to fit. width: 100% would always stretch it.",
        },
        {
          q: "Which overflow value shows scrollbars only when the content is too big for the box?",
          options: ["scroll", "visible", "hidden", "auto"],
          answer: 3,
          level: 'easy',
          why: "auto adds scrollbars only when needed. scroll shows scrollbars all the time, even when the content fits.",
        },
        {
          q: "What is the default value of the overflow property?",
          options: ["hidden", "auto", "visible", "scroll"],
          answer: 2,
          level: 'easy',
          why: "By default overflow is visible, so extra content spills outside the box and is still drawn.",
        },
        {
          q: "How wide is the card from its left border edge to its right border edge?\n```css\n* { box-sizing: border-box; }\n.card {\n  width: 300px;\n  padding: 20px;\n  border: 5px solid gray;\n}\n```",
          options: ["350px", "300px", "340px", "310px"],
          answer: 1,
          level: 'medium',
          why: "With border-box, width already includes the padding and border, so the card is exactly 300px. 350px would be the result with content-box.",
        },
        {
          q: "With the default box-sizing (content-box), how wide is this box from border edge to border edge?\n```css\n.box {\n  width: 250px;\n  padding: 15px;\n  border: 2px solid black;\n}\n```",
          options: ["250px", "280px", "284px", "265px"],
          answer: 2,
          level: 'medium',
          why: "content-box adds padding and border outside the width: 250 + 15 + 15 + 2 + 2 = 284px. Forgetting the border gives 280px.",
        },
        {
          q: "How wide is the content area (where the text goes) of this box?\n```css\n.box {\n  box-sizing: border-box;\n  width: 200px;\n  padding: 10px;\n  border: 5px solid black;\n}\n```",
          options: ["170px", "200px", "180px", "185px"],
          answer: 0,
          level: 'medium',
          why: "With border-box the 200px includes padding and border, so the content gets 200 - 20 - 10 = 170px. 180px forgets to remove the border.",
        },
        {
          q: "How wide is this box?\n```css\n.box { width: 100px; min-width: 150px; }\n```",
          options: ["100px", "125px", "250px", "150px"],
          answer: 3,
          level: 'medium',
          why: "min-width wins over width: the box can never be narrower than 150px, so it becomes 150px.",
        },
        {
          q: "The parent is 1000px wide. How wide is the box?\n```css\n.box { width: 800px; max-width: 500px; }\n```",
          options: ["800px", "500px", "1000px", "650px"],
          answer: 1,
          level: 'medium',
          why: "max-width caps the width, so the 800px is limited to 500px. max-width beats width when they conflict.",
        },
        {
          q: "Spot the mistake. Two columns are meant to sit side by side, but the second one drops below the first. Which change fixes it?\n```css\n.col {\n  float: left;\n  width: 50%;\n  padding: 20px;\n}\n```",
          options: ["Add box-sizing: border-box; to .col", "Change padding to margin", "Add overflow: hidden; to .col", "Change the width to 50px"],
          answer: 0,
          level: 'medium',
          why: "With content-box each column is 50% + 40px, so two of them are wider than 100% and the second wraps. border-box keeps the padding inside the 50%. Using margin would still add 40px each.",
        },
        {
          q: "A box has a fixed height and much more text than fits. Overflow is not set. What happens?\n```css\n.note { height: 60px; }\n```",
          options: ["The box grows taller to fit all the text", "The text spills outside the box and can overlap what comes below it", "The extra text is cut off and hidden", "A scrollbar appears inside the box"],
          answer: 1,
          level: 'medium',
          why: "A fixed height stops the box from growing, and the default overflow: visible still draws the extra text outside it, often over the next element. It is only clipped with hidden, or scrollable with auto or scroll.",
        },
        {
          q: "With the default box-sizing, the parent's content area is 1000px wide. How wide is the wrapper from border edge to border edge?\n```css\n.wrapper {\n  width: 100%;\n  padding: 0 24px;\n  border: 1px solid #cccccc;\n}\n```",
          options: ["1000px", "1048px", "976px", "1050px"],
          answer: 3,
          level: 'hard',
          why: "100% is 1000px for the content alone; content-box then adds 48px of padding and 2px of border, giving 1050px, which causes a horizontal scrollbar. border-box would keep it at 1000px.",
        },
        {
          q: "The parent has no height set (height: auto). What happens to the child?\n```css\n.child { height: 50%; }\n```",
          options: ["It becomes half of the screen height", "It is treated as auto, so the child is only as tall as its content", "It becomes 50px tall", "It becomes half of the parent's width"],
          answer: 1,
          level: 'hard',
          why: "A percentage height needs a parent with a definite height. When the parent's height depends on its content, the percentage cannot be worked out and behaves like auto.",
        },
        {
          q: "How tall is this box?\n```css\n.box {\n  height: 300px;\n  max-height: 200px;\n  min-height: 250px;\n}\n```",
          options: ["300px", "200px", "250px", "225px"],
          answer: 2,
          level: 'hard',
          why: "max-height first limits 300px to 200px, then min-height raises it to 250px. When min and max conflict, min-height wins.",
        },
      ],
    },
    assignment: {
      type: 'web',
      stack: 'html_css',
      title: 'Pricing Plans with Border-Box and Scrolling Lists',
      difficulty: 'medium',
      points: 100,
      autoWeight: 60,
      description: `Build a pricing section with three plan cards for CodeBegun's practice platform. The cards must have predictable sizes, so you will use box-sizing, min and max sizes, and overflow.

1. Apply box-sizing: border-box to every element so padding and borders stay inside the widths you set.

2. Limit the pricing section with max-width: 960px and centre it, so it does not stretch too wide on big screens.

3. Give every .plan the same min-height so the cards line up even when their text is different.

4. The feature list in each card has a fixed height. Use overflow so a long list scrolls inside the card instead of spilling out.

5. Two plans are given (Basic and Standard). Add a third card with class "plan" for a "Pro" plan with at least six features.

6. Give the "Choose plan" buttons the background colour #198754.

7. Each plan card starts with a small plan icon (about 64px): paste the Basic and Standard icon links into the empty src, and use the Pro icon in your new card.

Images to use: "Basic plan icon", "Standard plan icon" and "Pro plan icon". Copy each link from the Design tab → Images to use.

Check that all three cards are the same width, that long lists scroll, and that nothing spills outside its card.`,
      hints: [
        "*, *::before, *::after { box-sizing: border-box; } is a common first rule.",
        "overflow-y: auto; shows a vertical scrollbar only when the list is too long.",
        "margin: 0 auto; together with max-width centres the section.",
      ],
      starter: [
        {
          name: 'index.html',
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Plans</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <section class="pricing">
    <h1>Choose your practice plan</h1>
    <div class="plans">
      <div class="plan">
        <!-- Paste the "Basic plan icon" link from the Design tab → Images to use -->
        <img class="plan-icon" src="" alt="Basic plan icon">
        <h2>Basic</h2>
        <p class="amount">Rs 499 / month</p>
        <ul class="features">
          <li>100 coding problems</li>
          <li>Weekly quiz</li>
          <li>Email support</li>
        </ul>
        <a class="choose" href="#">Choose plan</a>
      </div>
      <div class="plan">
        <!-- Paste the "Standard plan icon" link from the Design tab → Images to use -->
        <img class="plan-icon" src="" alt="Standard plan icon">
        <h2>Standard</h2>
        <p class="amount">Rs 999 / month</p>
        <ul class="features">
          <li>500 coding problems</li>
          <li>Daily quiz</li>
          <li>Two mock interviews</li>
          <li>Resume review</li>
          <li>Doubt sessions every weekend</li>
          <li>Chat support</li>
        </ul>
        <a class="choose" href="#">Choose plan</a>
      </div>
      <!-- TODO: add the third plan card here, starting with the "Pro plan icon" from the Design tab -->
    </div>
  </section>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `/* TODO 1: one rule for every element so widths include padding and borders */

body {
  margin: 0;
  font-family: Arial, sans-serif;
  background: #f1f3f5;
}

.pricing {
  padding: 40px 20px;
  /* TODO 2: limit the width to 960px and centre the section */
}

.plans {
  display: flex;
  gap: 20px;
}

.plan {
  width: 33.33%;
  background: #ffffff;
  padding: 24px;
  border: 2px solid #dee2e6;
  border-radius: 10px;
  /* TODO 3: the same smallest height for every card */
}

.plan-icon {
  display: block;
  width: 64px;
  height: 64px;
  margin: 0 auto 8px;
}

.features {
  height: 120px;
  padding-left: 20px;
  /* TODO 4: long lists should scroll inside the card */
}

.choose {
  display: block;
  text-align: center;
  color: #ffffff;
  padding: 10px;
  text-decoration: none;
  border-radius: 6px;
  /* TODO 6: green background */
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
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Plans</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <section class="pricing">
    <h1>Choose your practice plan</h1>
    <div class="plans">
      <div class="plan">
        <img class="plan-icon" src="{{img:basic}}" alt="Basic plan icon">
        <h2>Basic</h2>
        <p class="amount">Rs 499 / month</p>
        <ul class="features">
          <li>100 coding problems</li>
          <li>Weekly quiz</li>
          <li>Email support</li>
        </ul>
        <a class="choose" href="#">Choose plan</a>
      </div>
      <div class="plan">
        <img class="plan-icon" src="{{img:standard}}" alt="Standard plan icon">
        <h2>Standard</h2>
        <p class="amount">Rs 999 / month</p>
        <ul class="features">
          <li>500 coding problems</li>
          <li>Daily quiz</li>
          <li>Two mock interviews</li>
          <li>Resume review</li>
          <li>Doubt sessions every weekend</li>
          <li>Chat support</li>
        </ul>
        <a class="choose" href="#">Choose plan</a>
      </div>
      <div class="plan">
        <img class="plan-icon" src="{{img:pro}}" alt="Pro plan icon">
        <h2>Pro</h2>
        <p class="amount">Rs 1,999 / month</p>
        <ul class="features">
          <li>All coding problems</li>
          <li>Daily quiz and weekly test</li>
          <li>Unlimited mock interviews</li>
          <li>Resume and LinkedIn review</li>
          <li>One-to-one mentor calls</li>
          <li>Placement drive alerts</li>
          <li>Phone support</li>
        </ul>
        <a class="choose" href="#">Choose plan</a>
      </div>
    </div>
  </section>
</body>
</html>
`,
        },
        {
          name: 'style.css',
          code: `*, *::before, *::after {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: Arial, sans-serif;
  background: #f1f3f5;
}

.pricing {
  padding: 40px 20px;
  max-width: 960px;
  margin: 0 auto;
}

.plans {
  display: flex;
  gap: 20px;
}

.plan {
  width: 33.33%;
  background: #ffffff;
  padding: 24px;
  border: 2px solid #dee2e6;
  border-radius: 10px;
  min-height: 340px;
}

.plan-icon {
  display: block;
  width: 64px;
  height: 64px;
  margin: 0 auto 8px;
}

.features {
  height: 120px;
  padding-left: 20px;
  overflow-y: auto;
}

.choose {
  display: block;
  text-align: center;
  color: #ffffff;
  padding: 10px;
  text-decoration: none;
  border-radius: 6px;
  background: #198754;
}
`,
        },
      ],
      checks: [
        { text: 'Every element uses box-sizing', kind: 'source', value: 'box-sizing', points: 2 },
        { text: 'The box-sizing value is border-box', kind: 'source', value: 'border-box', points: 1 },
        { text: 'The pricing section is limited with max-width', kind: 'source', value: 'max-width', points: 2 },
        { text: 'The cards share a min-height', kind: 'source', value: 'min-height', points: 1 },
        { text: 'Long feature lists scroll using overflow', kind: 'source', value: 'overflow', points: 2 },
        { text: 'There are three plan cards', kind: 'element', selector: '.plan', min: 3, points: 2 },
        { text: 'Buttons use the colour #198754', kind: 'color', value: '#198754', points: 1 },
        { text: 'Uses the Basic plan icon from the Design tab', kind: 'image', value: '{{img:basic}}', points: 1 },
        { text: 'Uses the Standard plan icon from the Design tab', kind: 'image', value: '{{img:standard}}', points: 1 },
        { text: 'Uses the Pro plan icon from the Design tab', kind: 'image', value: '{{img:pro}}', points: 1 },
      ],
      images: [
        { key: 'basic', file: 'sizing-basic-plan-icon.svg', name: 'Basic plan icon', note: 'Top of the Basic card' },
        { key: 'standard', file: 'sizing-standard-plan-icon.svg', name: 'Standard plan icon', note: 'Top of the Standard card' },
        { key: 'pro', file: 'sizing-pro-plan-icon.svg', name: 'Pro plan icon', note: 'Top of the Pro card you add' },
      ],
      rubric: [
        { criterion: 'Predictable sizes', description: 'All three cards are the same width and height; padding and borders do not push anything out of line.', points: 15 },
        { criterion: 'Overflow handled', description: 'Long feature lists scroll neatly inside the card and nothing spills outside.', points: 15 },
        { criterion: 'Content and polish', description: 'The Pro plan is complete and realistic; spacing and colours look consistent.', points: 10 },
      ],
    },
  },
];
