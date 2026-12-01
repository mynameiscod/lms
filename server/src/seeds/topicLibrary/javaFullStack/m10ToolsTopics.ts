import { LibTopic } from '../types';

export const toolsTopics: LibTopic[] = [
  // ───────────────────────────── GIT ─────────────────────────────
  {
    code: 'GIT',
    title: 'Git: Version Control',
    tech: 'other',
    quiz: {
      questions: [
        {
          q: "Why do software teams use a version control system like Git?",
          options: ["To keep a full history of changes, go back to older versions and let many people work on the same code safely", "To make the Java program run faster", "To compile code without installing a JDK", "To host the live website for users"],
          answer: 0,
          level: 'easy',
          why: "Git records every change with who made it and why, so you can compare, undo and work in parallel on branches. It does not compile or speed up code, and hosting is done by servers, not by Git itself.",
        },
        {
          q: "What does this command do?\n```bash\ngit init\n```",
          options: ["Downloads a project from GitHub", "Creates a new, empty Git repository (a hidden .git folder) in the current folder", "Saves all your changes as a commit", "Deletes the history of the project"],
          answer: 1,
          level: 'easy',
          why: "git init turns the current folder into a Git repository by creating the .git folder that stores the history. Downloading from GitHub is git clone, and saving changes is git commit.",
        },
        {
          q: "In Git, what is the staging area (also called the index)?",
          options: ["The folder on GitHub where code is stored", "A backup copy Git makes every hour", "The place where you collect the changes that will go into the next commit", "A list of all branches in the project"],
          answer: 2,
          level: 'easy',
          why: "git add moves changes into the staging area, and git commit saves exactly what is staged. It is not a backup or a remote folder; it lets you choose what goes into each commit.",
        },
        {
          q: "Which command shows which files are modified, which are staged and which are untracked?",
          options: ["git log", "git diff --stat", "git show", "git status"],
          answer: 3,
          level: 'easy',
          why: "git status gives a summary of the working tree and the staging area. git log shows past commits, and git show shows one commit.",
        },
        {
          q: "Which of these is the best commit message?",
          options: ["Add email validation to the student signup form", "changes", "fixed stuff", "final final version 2"],
          answer: 0,
          level: 'easy',
          why: "A good message says in a short line what the commit does, so anyone reading git log understands it. Messages like \"changes\" or \"fixed stuff\" tell the reader nothing.",
        },
        {
          q: "You edited Main.java but have NOT run git add yet. What does this command show?\n```bash\ngit diff\n```",
          options: ["Nothing, because git diff only works after a commit", "The lines you changed in Main.java compared with the last staged or committed version", "The list of commits on the current branch", "The differences between your branch and GitHub"],
          answer: 1,
          level: 'medium',
          why: "Plain git diff compares the working tree with the staging area, so it shows unstaged changes line by line. To see what is already staged you use git diff --staged.",
        },
        {
          q: "What happens?\n```bash\ngit switch -c feature/login\n```",
          options: ["It deletes the branch feature/login", "It switches to an existing branch and fails if it does not exist", "It creates a new branch called feature/login from the current commit and switches to it", "It merges feature/login into the current branch"],
          answer: 2,
          level: 'medium',
          why: "The -c option means create: Git makes the branch at the current commit and moves you onto it, like git checkout -b. Without -c, git switch only moves to a branch that already exists.",
        },
        {
          q: "You are on main. Since you created the branch feature, main has NO new commits, but feature has 2 new commits. What happens?\n```bash\ngit merge feature\n```",
          options: ["Git creates a new merge commit with two parents", "Git reports a merge conflict", "Git refuses because feature is ahead of main", "Git does a fast-forward: main simply moves forward to the latest commit of feature"],
          answer: 3,
          level: 'medium',
          why: "When the current branch has nothing new, Git can just move its pointer forward, which is a fast-forward and creates no new commit. A merge commit is only needed when both branches have new commits.",
        },
        {
          q: "You staged a file by mistake with git add, but you want to keep your edits in the file. Which command unstages it?",
          options: ["git restore --staged Notes.txt", "git reset --hard", "git restore Notes.txt", "git rm Notes.txt"],
          answer: 0,
          level: 'medium',
          why: "git restore --staged takes the file out of the staging area and leaves your edits in the working tree. git restore without --staged throws away the edits, and git reset --hard throws away all uncommitted work.",
        },
        {
          q: "A commit that is already pushed and shared with the team introduced a bug. What is the safe way to undo it?",
          options: ["git reset --hard HEAD~1 and then git push --force", "git revert <commit-id>", "Delete the .git folder and start again", "git stash"],
          answer: 1,
          level: 'medium',
          why: "git revert makes a new commit that undoes the changes, so the shared history is not rewritten and teammates are not affected. reset plus force-push rewrites history that others already have.",
        },
        {
          q: "What should normally go in the .gitignore file of a Maven Spring Boot project?",
          options: ["src/main/java/ and pom.xml", "README.md", "target/, .idea/ and a .env file that holds passwords", "The .gitignore file itself"],
          answer: 2,
          level: 'medium',
          why: "Build output (target/), IDE settings (.idea/) and files holding secrets should not be committed. The source code and pom.xml are exactly what the repository must contain.",
        },
        {
          q: "You are halfway through a change on a branch, it is not ready to commit, and you must switch to main to fix an urgent bug. Which command puts your unfinished work aside so you can bring it back later?",
          options: ["git commit --amend", "git reset --hard", "git clean -f", "git stash"],
          answer: 3,
          level: 'medium',
          why: "git stash saves your uncommitted changes and gives you a clean working tree; git stash pop brings them back later. reset --hard and clean -f delete work instead of saving it.",
        },
        {
          q: "After a merge, a file contains this. What must you do to finish the merge?\n```text\n<<<<<<< HEAD\nint fee = 15000;\n=======\nint fee = 18000;\n>>>>>>> feature\n```",
          options: ["Edit the file to keep the correct code and remove the marker lines, then git add the file and git commit", "Run git merge again until Git picks one side", "Delete the file and commit", "Nothing; Git will keep both lines automatically"],
          answer: 0,
          level: 'hard',
          why: "These markers show a merge conflict: HEAD is your branch and the part after ======= comes from feature. You decide the final code, delete the markers, stage the file to mark it resolved and commit.",
        },
        {
          q: "What is the state after these commands?\n```bash\n# on main, with 3 commits: A, B, C (C is the latest)\necho \"x\" >> App.java\ngit commit -am \"D\"\ngit reset --soft HEAD~1\n```",
          options: ["Commit D is gone and the change to App.java is lost", "Commit D is gone from main, and the change to App.java is still there and still staged", "Commit D stays, and a new commit undoing it is added", "main now points at commit B"],
          answer: 1,
          level: 'hard',
          why: "--soft only moves the branch pointer back one commit (to C) and keeps the changes staged, ready to commit again. --hard would lose the change, and revert (not reset) adds an undo commit.",
        },
        {
          q: "You committed config.properties (with a database password) last week. Today you add config.properties to .gitignore and commit. What is true now?",
          options: ["Git deletes the file from all past commits", "Git stops tracking the file immediately and it disappears from GitHub", "The file is still tracked and still in the history; you also need git rm --cached config.properties, and the password should be changed", "Git refuses to commit a .gitignore that names a tracked file"],
          answer: 2,
          level: 'hard',
          why: ".gitignore only affects untracked files, so a file already committed stays tracked until you run git rm --cached. Even then the password remains in old commits, so it must be treated as leaked and changed.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'Version a Small Java Project with Git',
      difficulty: 'easy',
      points: 100,
      description: `In this task you use Git the way you will use it on every real project: small, clear commits, a feature branch, a merge conflict that you resolve yourself and a .gitignore that keeps junk and secrets out.

1. Create a small Java project (for example a StudentGrades console program with a Student class and a Main class). Run git init in its folder and set your name and email with git config.

2. Make at least 5 meaningful commits as you build it (for example: add Student class, add grade calculation, add input from keyboard, add README). Each commit message must say what that commit does.

3. Add a .gitignore that ignores at least: compiled .class files or target/, your IDE folder (.idea/ or .vscode/) and a file called secrets.properties. Create secrets.properties with a fake password and show with git status that Git ignores it.

4. Create a branch called feature/report with git switch -c and make 2 commits there that change one line in Main.java (for example the title printed at the top).

5. Switch back to main and change the SAME line in Main.java differently, and commit. Now run git merge feature/report so that a merge conflict happens.

6. Resolve the conflict: open the file, keep the correct code, remove the conflict markers, git add the file and commit the merge.

7. Run git log --oneline --graph --all and save the output.

Constraints: do not use a GUI to make the commits; use the terminal. Do not commit secrets.properties at any time.

Done looks like: a history with at least 8 commits, one visible merge commit joining feature/report into main, and a clean git status at the end.`,
      deliverables: [
        'The full output of git log --oneline --graph --all as a text file',
        'A screenshot of the merge conflict in your editor (with the <<<<<<< ======= >>>>>>> markers) and a screenshot of the same file after you resolved it',
        'Your .gitignore file and a screenshot of git status showing secrets.properties is not listed',
        'A zip of the project folder including the hidden .git folder',
        'Three to five sentences explaining in your own words why the conflict happened and how you decided which code to keep',
      ],
      rubric: [
        { criterion: 'Meaningful commits', description: 'At least 5 commits on main before the branch, each small and focused, with clear messages that say what changed.', points: 25 },
        { criterion: 'Branch and merge', description: 'feature/report exists with 2 commits; the graph shows a real merge commit joining it into main.', points: 25 },
        { criterion: 'Conflict resolved correctly', description: 'Screenshots show the conflict and the clean result; no conflict markers remain; the explanation is correct and in own words.', points: 25 },
        { criterion: '.gitignore and no secrets', description: 'Build output, IDE folder and secrets.properties are ignored; secrets.properties never appears in any commit.', points: 15 },
        { criterion: 'Clean submission', description: 'All deliverables present, the project compiles and runs, git status is clean at the end.', points: 10 },
      ],
      hints: [
        'Run git status after every step; it tells you exactly what Git thinks is happening and often suggests the next command.',
        'If the merge just says "Fast-forward", main did not have its own commit on the same line. Make the change on main, commit it, and merge again.',
        'Create the .gitignore before your first git add . so the ignored files are never staged by mistake.',
      ],
    },
  },

  // ───────────────────────────── GITHUB ─────────────────────────────
  {
    code: 'GITHUB',
    title: 'GitHub: Hosting & Collaboration',
    tech: 'other',
    quiz: {
      questions: [
        {
          q: "What is the difference between Git and GitHub?",
          options: ["They are two names for the same tool", "GitHub runs only on Linux and Git only on Windows", "Git is the version control tool on your computer; GitHub is a website that hosts Git repositories and adds pull requests, issues and more", "Git is paid and GitHub is free"],
          answer: 2,
          level: 'easy',
          why: "Git works fully offline on your machine. GitHub is one of several services (like GitLab and Bitbucket) that store repositories online and add team features on top.",
        },
        {
          q: "What does this command do?\n```bash\ngit clone https://github.com/codebegun/taskflow.git\n```",
          options: ["Copies the whole repository, with its full history, into a new folder on your computer", "Creates a new empty repository on GitHub", "Uploads your local code to GitHub", "Makes a fork of the repository under your GitHub account"],
          answer: 0,
          level: 'easy',
          why: "git clone downloads the repository with all its commits and sets up a remote called origin pointing back to it. Forking is done on the GitHub website, and uploading is git push.",
        },
        {
          q: "In most projects, what is origin?",
          options: ["The first commit of the repository", "The main branch", "The person who created the repository", "The default name of the remote repository your local copy was cloned from or connected to"],
          answer: 3,
          level: 'easy',
          why: "origin is just a short name for the remote's URL, added automatically by git clone or by git remote add origin. It is not a branch or a commit.",
        },
        {
          q: "Which command sends your local commits on the current branch up to GitHub?",
          options: ["git pull", "git push", "git fetch", "git commit"],
          answer: 1,
          level: 'easy',
          why: "git push uploads commits to the remote. git pull and git fetch bring changes down, and git commit only saves locally.",
        },
        {
          q: "Which of these should NEVER be committed and pushed to GitHub?",
          options: ["The README.md file", "The pom.xml file", "An application.properties file containing your real database password or API key", "The src/test folder"],
          answer: 2,
          level: 'easy',
          why: "Anything pushed can be copied by others, and bots scan public repositories for passwords and keys within minutes. Keep secrets in environment variables or an ignored file instead.",
        },
        {
          q: "What is the difference between these two commands?\n```bash\ngit fetch origin\ngit pull origin main\n```",
          options: ["git fetch downloads new commits but does not change your branch; git pull fetches and then merges them into your current branch", "They do exactly the same thing", "git fetch uploads and git pull downloads", "git fetch deletes local branches that were removed on GitHub"],
          answer: 0,
          level: 'medium',
          why: "fetch only updates your copy of the remote branches (like origin/main) so you can look first. pull is fetch followed by a merge (or rebase) into the branch you are on.",
        },
        {
          q: "You created a new local branch feature/search and want to push it to GitHub AND make future plain git push / git pull use that remote branch. Which command does this?",
          options: ["git push origin", "git push --force", "git push -u origin feature/search", "git branch feature/search origin"],
          answer: 2,
          level: 'medium',
          why: "-u (--set-upstream) pushes the branch and records origin/feature/search as its upstream, so later you can just type git push or git pull. --force overwrites remote history and should be avoided.",
        },
        {
          q: "You want to suggest a change to an open-source project where you do NOT have write access. What is the usual first step?",
          options: ["Clone it and push directly to its main branch", "Fork it on GitHub, which makes your own copy under your account that you can push to", "Open an issue asking for the project's password", "Download the ZIP and email the changed files"],
          answer: 1,
          level: 'medium',
          why: "A fork is your own copy on GitHub; you push your branch there and open a pull request back to the original. You cannot push to a repository without write access.",
        },
        {
          q: "What is a pull request (PR) on GitHub?",
          options: ["A command that downloads changes, same as git pull", "A request to GitHub support for more storage", "A way to report a bug without writing code", "A request to merge the commits of one branch into another, where teammates can review, comment and approve first"],
          answer: 3,
          level: 'medium',
          why: "A PR shows the changes of a branch, lets reviewers comment on lines and approve, and then merges it. Reporting a bug without code is what an issue is for.",
        },
        {
          q: "Since August 2021, what happens when you try to git push over HTTPS using your GitHub account password?",
          options: ["It is rejected; you must use a personal access token (or SSH keys) instead of the account password", "It works normally", "It works only for public repositories", "GitHub asks for your password twice and then accepts it"],
          answer: 0,
          level: 'medium',
          why: "GitHub removed password authentication for Git operations. Over HTTPS you use a personal access token in place of the password, or you set up an SSH key and use the git@github.com URL.",
        },
        {
          q: "Which remote URL uses SSH authentication instead of HTTPS?",
          options: ["https://github.com/ravi/taskflow.git", "http://github.com/ravi/taskflow", "git@github.com:ravi/taskflow.git", "www.github.com/ravi/taskflow"],
          answer: 2,
          level: 'medium',
          why: "The git@github.com:owner/repo.git form uses SSH and authenticates with the SSH key you added to your GitHub account. The https:// form uses a token instead.",
        },
        {
          q: "In a README.md, what does this Markdown produce?\n```markdown\n## How to run\n```",
          options: ["A bold line of text", "A comment that is not shown", "A link called How to run", "A level-2 heading saying How to run"],
          answer: 3,
          level: 'medium',
          why: "In Markdown, one # makes a level-1 heading and ## a level-2 heading. Bold uses **text** and links use [text](url).",
        },
        {
          q: "You run git push and get this. What should you do?\n```text\n ! [rejected]        main -> main (fetch first)\nerror: failed to push some refs\nhint: Updates were rejected because the remote contains work that you do not have locally.\n```",
          options: ["Run git push --force to overwrite the remote", "Run git pull to get your teammate's commits, fix any conflicts, then git push again", "Delete your local repository and clone again", "Make a new commit and push again without pulling"],
          answer: 1,
          level: 'hard',
          why: "Someone pushed commits you do not have, so Git will not let you replace them. Pull first to combine their work with yours, then push. --force would delete your teammate's commits from GitHub.",
        },
        {
          q: "You accidentally pushed a commit containing a real AWS secret key to a public repository. Five minutes later you push another commit that deletes the key. What is the most important thing to do?",
          options: ["Nothing more; the key is deleted", "Make the repository private and the key becomes safe", "Rename the file that held the key", "Revoke the key in AWS and create a new one, because the old key is still in the history and may already be copied"],
          answer: 3,
          level: 'hard',
          why: "Deleting the key in a new commit leaves it visible in the earlier commit, and bots scan GitHub constantly. The only real fix is to revoke (rotate) the secret; cleaning history is extra, not a replacement.",
        },
        {
          q: "You forked codebegun/taskflow to ravi/taskflow and cloned YOUR fork. The original project gets new commits. How do you bring them into your local main?",
          options: ["Add the original as a second remote (git remote add upstream https://github.com/codebegun/taskflow.git), then git fetch upstream and merge upstream/main into main", "Run git pull origin main, because origin already points at codebegun/taskflow", "Delete your fork and fork again every time", "It is not possible to get changes from the original after forking"],
          answer: 0,
          level: 'hard',
          why: "Your clone's origin is your fork, not the original, so pulling origin does not get the new commits. Adding the original as a remote named upstream lets you fetch and merge them (GitHub's Sync fork button does the same on the website).",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'Publish and Collaborate on GitHub',
      difficulty: 'easy',
      points: 100,
      description: `A recruiter often opens your GitHub before your resume. In this task you put your Git project online, make it look professional and go through the full team workflow of issue, branch, pull request, review and merge.

1. Create a new public repository on GitHub (no README yet). Connect your Git project from the previous topic (or any small Java project) with git remote add origin and push main with git push -u origin main. Use a personal access token or an SSH key; your account password will not work.

2. Write a README.md with: a one-paragraph description of the project, the technologies used, how to run it (exact commands), at least one screenshot of it running, and your name with a LinkedIn or email link. Use Markdown headings, a list and a code block.

3. Open an issue in your repository that describes one small improvement (for example "Show the class average at the end"). Add a label to it.

4. Create a branch named after the issue (for example feature/class-average), make the change in 1 to 3 commits and push the branch.

5. Open a pull request from that branch into main. In the description write what changed and add "Closes #<issue number>".

6. Ask a classmate to review the PR and leave at least one comment on a specific line (if no one is free, leave a review comment yourself). Reply to the comment, push a fix commit if needed, then merge the PR. Check that the issue closed automatically.

Constraints: no passwords, tokens or .env files in any commit; the .gitignore must be in the repository.

Done looks like: a public repository with a clear README, one closed issue, and one merged pull request with a review comment and a reply.`,
      deliverables: [
        'The link to your public GitHub repository',
        'The link to the merged pull request (showing the review comment and your reply)',
        'The link to the closed issue',
        'A screenshot of the repository home page showing the README rendered by GitHub',
      ],
      rubric: [
        { criterion: 'Repository pushed correctly', description: 'Code is on main with the earlier commit history kept (not uploaded as files through the website); .gitignore present; no secrets in any commit.', points: 20 },
        { criterion: 'README quality', description: 'Description, technologies, exact run steps, at least one screenshot and contact link; correct Markdown headings, list and code block.', points: 30 },
        { criterion: 'Issue and branch', description: 'Clear, labelled issue; branch named after it; small focused commits.', points: 20 },
        { criterion: 'Pull request and review', description: 'PR has a useful description with "Closes #n", at least one line comment with a reply, merged into main, issue closed automatically.', points: 30 },
      ],
      hints: [
        'When you create the repository on GitHub, leave "Add a README" unticked; then GitHub shows you the exact git remote add and git push commands to copy.',
        'Put screenshots in a docs/ or images/ folder in the repository and link them in the README with ![Alt text](images/run.png).',
        'If git push asks for a password, paste a personal access token (Settings > Developer settings > Personal access tokens), not your GitHub password.',
      ],
    },
  },

  // ───────────────────────────── JUNIT_MOCKITO ─────────────────────────────
  {
    code: 'JUNIT_MOCKITO',
    title: 'Unit Testing with JUnit 5 & Mockito',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What is a unit test?",
          options: ["A test done by the client after the project is delivered", "Automated code that checks one small piece (usually one method or class) works correctly, on its own", "A test that checks the whole application through the browser", "A manual check where a tester clicks every button"],
          answer: 1,
          level: 'easy',
          why: "A unit test runs one small unit in isolation, quickly and automatically. Testing through the browser or by clicking is end-to-end or manual testing.",
        },
        {
          q: "In JUnit 5, which annotation marks a method as a test?",
          options: ["@Test", "@RunTest", "@TestCase", "@Check"],
          answer: 0,
          level: 'easy',
          why: "JUnit 5 runs every method marked with @Test from org.junit.jupiter.api. The other names are not JUnit annotations.",
        },
        {
          q: "Which JUnit 5 annotation makes a method run before EACH test method in the class?",
          options: ["@BeforeAll", "@AfterEach", "@BeforeEach", "@Setup"],
          answer: 2,
          level: 'easy',
          why: "@BeforeEach runs before every single test, which is ideal for creating a fresh object each time. @BeforeAll runs only once for the whole class.",
        },
        {
          q: "What does this assertion check?\n```java\nassertEquals(85, calculator.average(80, 90));\n```",
          options: ["That average returns a number greater than 85", "That 85 is the first argument passed to average", "That average does not throw an exception", "That average(80, 90) returns exactly 85"],
          answer: 3,
          level: 'easy',
          why: "assertEquals(expected, actual) fails the test unless the two values are equal. The expected value comes first and the actual result second.",
        },
        {
          q: "What does this Maven command do in a project that has JUnit 5 tests?\n```bash\nmvn test\n```",
          options: ["Compiles the code and runs all the tests under src/test/java, then shows how many passed and failed", "Deploys the application to the server", "Creates the test classes automatically", "Runs only the main method of the application"],
          answer: 0,
          level: 'easy',
          why: "The test phase compiles main and test code and runs the tests with the Surefire plugin, printing a summary. It does not write tests or deploy anything.",
        },
        {
          q: "Which test checks that the method throws an IllegalArgumentException for negative marks?",
          options: ["```java\nassertTrue(calc.grade(-5) == null);\n```", "```java\nassertThrows(IllegalArgumentException.class, () -> calc.grade(-5));\n```", "```java\ntry { calc.grade(-5); } catch (Exception e) { }\n```", "```java\nassertEquals(IllegalArgumentException.class, calc.grade(-5));\n```"],
          answer: 1,
          level: 'medium',
          why: "assertThrows runs the lambda and passes only if that exception type is thrown. A try/catch with an empty catch passes even when nothing is thrown, so it tests nothing.",
        },
        {
          q: "How many times does this test run?\n```java\n@ParameterizedTest\n@ValueSource(ints = {35, 50, 99})\nvoid passMarksArePass(int marks) {\n    assertTrue(calc.isPass(marks));\n}\n```",
          options: ["Once, with marks = 35", "Once, with all three values together in an array", "Three times, once for each value", "It does not run, because @Test is missing"],
          answer: 2,
          level: 'medium',
          why: "@ParameterizedTest runs the method once for each value given by the source, here 35, 50 and 99. It does not need @Test as well.",
        },
        {
          q: "What does each line in @CsvSource provide here?\n```java\n@ParameterizedTest\n@CsvSource({\"95, A\", \"75, B\", \"40, C\"})\nvoid gradeFor(int marks, String expected) {\n    assertEquals(expected, calc.grade(marks));\n}\n```",
          options: ["One test that checks all three grades at once", "A CSV file that must exist in src/test/resources", "Only the marks; the grade is ignored", "The arguments for one run: the first value goes to marks and the second to expected"],
          answer: 3,
          level: 'medium',
          why: "Each string is one row, split at commas into the method parameters in order, so this runs three times. Reading from a file would need @CsvFileSource instead.",
        },
        {
          q: "What does Arrange-Act-Assert mean for writing a test?",
          options: ["Set up the objects and data, call the method being tested, then check the result", "Write the code, run it, then fix bugs", "Arrange the test methods alphabetically, then run them", "Assert first, then act, then arrange"],
          answer: 0,
          level: 'medium',
          why: "AAA splits a test into three clear parts: arrange (prepare), act (call the one method) and assert (check). It makes tests short and easy to read.",
        },
        {
          q: "In a test for StudentService, what does this line do?\n```java\nwhen(repository.findById(1L)).thenReturn(Optional.of(new Student(1L, \"Asha\", 82)));\n```",
          options: ["It inserts Asha into the real database", "It tells the mock repository: when findById(1L) is called, return this Optional with Asha", "It checks that findById(1L) was called", "It fails the test if Asha is not in the database"],
          answer: 1,
          level: 'medium',
          why: "when(...).thenReturn(...) is stubbing: it sets what the mock returns for that call, with no database involved. Checking that a call happened is done with verify.",
        },
        {
          q: "Why do we mock the repository when unit testing a service class?",
          options: ["Because Mockito makes the database queries faster", "Because services cannot call repositories in real code", "So the test checks only the service's logic, runs fast and does not need a real database", "So the test also checks that the SQL is correct"],
          answer: 2,
          level: 'medium',
          why: "A mock stands in for the repository so the test is isolated, quick and repeatable. Checking real SQL against a database is an integration test, not a unit test.",
        },
        {
          q: "Which name best describes this test for someone reading the test report?\n```java\n@Test\nvoid ___() {\n    assertThrows(IllegalArgumentException.class, () -> calc.grade(101));\n}\n```",
          options: ["test1", "gradeTest", "checkIt", "grade_marksAbove100_throwsIllegalArgumentException"],
          answer: 3,
          level: 'medium',
          why: "A good test name says the method, the situation and the expected result, so a failure tells you what broke without opening the code. Names like test1 tell you nothing.",
        },
        {
          q: "What does this test class rely on to create the service with the mock inside it?\n```java\n@ExtendWith(MockitoExtension.class)\nclass StudentServiceTest {\n    @Mock StudentRepository repository;\n    @InjectMocks StudentService service;\n}\n```",
          options: ["@InjectMocks creates a real StudentService and passes the @Mock repository into it (for example through its constructor)", "@InjectMocks turns StudentService into a mock as well", "Spring Boot starts and injects the beans", "Nothing; service will be null until you call new StudentService()"],
          answer: 0,
          level: 'hard',
          why: "With MockitoExtension, @Mock creates a fake repository and @InjectMocks builds a real service and injects the mocks into it. No Spring context is started, which keeps the test fast.",
        },
        {
          q: "The service method deleteStudent(5L) should call repository.deleteById(5L) exactly once. Which line checks that?",
          options: ["```java\nwhen(repository.deleteById(5L)).thenReturn(true);\n```", "```java\nassertTrue(repository.deleteById(5L));\n```", "```java\nverify(repository, times(1)).deleteById(5L);\n```", "```java\nassertEquals(1, repository.count());\n```"],
          answer: 2,
          level: 'hard',
          why: "verify checks how the mock was used, here that deleteById(5L) was called once (times(1) is also the default). when(...) only sets a return value, and you cannot stub a void method with when(...).thenReturn.",
        },
        {
          q: "What happens when this test runs?\n```java\n@Test\nvoid reportIsFast() {\n    assertTimeout(Duration.ofMillis(500), () -> service.buildReport());\n}\n```",
          options: ["The test is skipped if buildReport takes longer than 500 ms", "buildReport runs to the end, and the test fails if it took more than 500 ms", "buildReport is stopped after 500 ms and the test passes", "JUnit runs buildReport 500 times"],
          answer: 1,
          level: 'hard',
          why: "assertTimeout lets the code finish and then fails if it took too long. To stop the code as soon as the time is up you would use assertTimeoutPreemptively.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'Test a Grade Calculator and Student Service',
      difficulty: 'medium',
      points: 100,
      description: `Companies expect freshers to write tests with their code. In this task you build two small classes and prove they work with JUnit 5 and Mockito.

Create a Maven project (Java 17 or later) with the junit-jupiter and mockito-junit-jupiter test dependencies, and write these classes:

GradeCalculator (no dependencies):
- String grade(int marks): 90 to 100 gives "A", 75 to 89 gives "B", 50 to 74 gives "C", 35 to 49 gives "D", 0 to 34 gives "F". Marks below 0 or above 100 throw IllegalArgumentException.
- double average(List<Integer> marks): the average of the list. An empty list throws IllegalArgumentException.

Student: a simple class with id (Long), name (String) and marks (int).

StudentRepository: an interface with Optional<Student> findById(Long id), List<Student> findAll(), Student save(Student s) and void deleteById(Long id). You do NOT implement it.

StudentService: takes a StudentRepository and a GradeCalculator in its constructor and has:
- String gradeOf(Long id): finds the student and returns its grade; throws a StudentNotFoundException if the repository returns Optional.empty().
- double classAverage(): the average marks of findAll().
- Student register(Student s): throws IllegalArgumentException if the name is blank, otherwise calls save and returns the saved student.

Write the tests:

1. GradeCalculatorTest with at least one @ParameterizedTest using @CsvSource that covers every grade including the boundary values (90, 89, 75, 74, 50, 49, 35, 34).

2. At least two assertThrows tests (for example marks 101 and an empty list).

3. StudentServiceTest using @ExtendWith(MockitoExtension.class), @Mock StudentRepository and @InjectMocks StudentService (use a real GradeCalculator or a mock, your choice). Stub the repository with when(...).thenReturn(...).

4. In the service tests, use verify(...) at least twice: once to check save was called for a valid student, and once with never() to check save was NOT called for a blank name.

5. Follow Arrange-Act-Assert and give every test a name that says the situation and the expected result.

Constraints: no Spring, no real database; every test must pass with mvn test.

Done looks like: at least 12 test runs (parameterized runs count), all green, with clear names.`,
      deliverables: [
        'A link to the GitHub repository (or a zip) with the main classes, the two test classes and the pom.xml',
        'The full console output of mvn test showing Tests run, Failures: 0, Errors: 0 and BUILD SUCCESS',
        'A screenshot of the IDE test runner with every test green',
        'A short note (3 to 5 sentences) on why the repository is mocked in StudentServiceTest',
      ],
      rubric: [
        { criterion: 'GradeCalculator tests', description: 'A @ParameterizedTest with @CsvSource covers all grades and all boundary values; average is tested; tests are correct.', points: 30 },
        { criterion: 'Exception tests', description: 'At least two assertThrows tests with the right exception types, including the not-found case in the service.', points: 15 },
        { criterion: 'Mockito service tests', description: 'Correct use of @Mock, @InjectMocks and when/thenReturn; verify used for save, and verify with never() for the blank-name case.', points: 30 },
        { criterion: 'Test quality', description: 'Arrange-Act-Assert layout, one behaviour per test, clear descriptive names, no logic copied from the class under test.', points: 15 },
        { criterion: 'All green and explained', description: 'mvn test output shows zero failures and BUILD SUCCESS; the note on mocking is correct and in own words.', points: 10 },
      ],
      hints: [
        'Boundary values find most bugs: test the last mark of one grade and the first mark of the next (89 and 90, 74 and 75).',
        'If mvn test says "Tests run: 0", check that your test class names end with Test and that the maven-surefire-plugin version in pom.xml is 3.x.',
        'For the blank-name case write verify(repository, never()).save(any()); with any() imported from org.mockito.ArgumentMatchers.',
      ],
    },
  },

  // ───────────────────────────── POSTMAN ─────────────────────────────
  {
    code: 'POSTMAN',
    title: 'API Testing with Postman',
    tech: 'other',
    quiz: {
      questions: [
        {
          q: "What is Postman mainly used for by a backend developer?",
          options: ["Designing the website's colours and layout", "Writing Java code faster", "Sending HTTP requests to an API and checking the responses without building a frontend", "Sending emails to users"],
          answer: 2,
          level: 'easy',
          why: "Postman lets you call any endpoint with any method, headers and body and see exactly what comes back. It is not a code editor or a design tool.",
        },
        {
          q: "Which HTTP method should you choose in Postman to create a new task in a REST API?",
          options: ["GET", "POST", "DELETE", "HEAD"],
          answer: 1,
          level: 'easy',
          why: "POST is used to create a new resource, usually with a JSON body. GET reads data and DELETE removes it.",
        },
        {
          q: "You send a POST with a JSON body. Which header tells the server the body is JSON?",
          options: ["Accept-Language: en", "Authorization: application/json", "Host: json", "Content-Type: application/json"],
          answer: 3,
          level: 'easy',
          why: "Content-Type describes the format of the body you are sending. Postman sets it for you when you choose Body > raw > JSON; Authorization is for credentials, not format.",
        },
        {
          q: "Postman shows Status: 201 Created after your POST request. What does that mean?",
          options: ["The request worked and a new resource was created", "The server could not find the URL", "You are not logged in", "The server crashed"],
          answer: 0,
          level: 'easy',
          why: "2xx codes mean success, and 201 specifically means something new was created. Not found is 404, not logged in is 401 and a server crash is 500.",
        },
        {
          q: "What does a Postman collection hold?",
          options: ["Only the response of the last request", "A group of saved requests (with folders, scripts and settings) that you can run, share or export", "Your Postman account password", "The database of the API"],
          answer: 1,
          level: 'easy',
          why: "A collection organises saved requests, for example all TaskFlow endpoints, so you can re-run them and share them as one exported JSON file.",
        },
        {
          q: "In this URL, which part is a path parameter and which is a query parameter?\n```text\nGET http://localhost:8080/api/tasks/42?status=DONE\n```",
          options: ["status is the path parameter and 42 is the query parameter", "Both are query parameters", "42 is the path parameter (it identifies one task) and status=DONE is a query parameter (it filters)", "Both are path parameters"],
          answer: 2,
          level: 'medium',
          why: "A path parameter is part of the path and usually picks one resource. Query parameters come after ? as name=value pairs and usually filter, sort or page the results; Postman lists them in the Params tab.",
        },
        {
          q: "Your API needs a JWT. Which header should the request send?",
          options: ["Authorization: Bearer eyJhbGciOiJIUzI1NiJ9...", "Content-Type: Bearer eyJhbGciOiJIUzI1NiJ9...", "Token: eyJhbGciOiJIUzI1NiJ9...", "Cookie: Authorization"],
          answer: 0,
          level: 'medium',
          why: "The standard is the Authorization header with the word Bearer, a space and the token. Postman's Authorization tab with type Bearer Token builds this header for you.",
        },
        {
          q: "You have two environments, Local and Live. In both you defined baseUrl (http://localhost:8080 in Local, https://api.taskflow.in in Live). What do you type in the request URL so the same request works on both?",
          options: ["$baseUrl/api/tasks", "${baseUrl}/api/tasks", "<baseUrl>/api/tasks", "{{baseUrl}}/api/tasks"],
          answer: 3,
          level: 'medium',
          why: "Postman variables are written in double curly braces, and the value comes from the selected environment. Switching the environment dropdown then switches the server with no other change.",
        },
        {
          q: "You send a DELETE to /api/tasks/42 and get Status: 404 Not Found, but GET /api/tasks shows a task with id 24, not 42. What is the most likely cause?",
          options: ["DELETE is not allowed in Postman", "The task with id 42 does not exist, so there is nothing to delete", "The server is down", "You forgot the Content-Type header"],
          answer: 1,
          level: 'medium',
          why: "404 means the server has no resource at that URL, here no task 42. A server that is down gives no response or a 5xx, and DELETE usually needs no body or Content-Type.",
        },
        {
          q: "Where in Postman do you write pm.test(...) checks that run after the response arrives?",
          options: ["In the Headers tab", "In the Body tab", "In the Scripts tab, under Post-response (called Tests in older versions)", "In the Params tab"],
          answer: 2,
          level: 'medium',
          why: "Post-response scripts run after the response comes back, so they can check the status and the body. Pre-request scripts run before the request is sent.",
        },
        {
          q: "What does this Postman test check?\n```javascript\npm.test(\"Status is 200\", function () {\n    pm.response.to.have.status(200);\n});\n```",
          options: ["That the response status code is 200; it shows as passed or failed in the Test Results tab", "That the request was sent 200 times", "That the response time is under 200 ms", "That the body has 200 characters"],
          answer: 0,
          level: 'medium',
          why: "pm.test gives a check a name, and pm.response.to.have.status(200) passes only if the code is 200. A time check would use pm.response.responseTime.",
        },
        {
          q: "You built a collection and want to give it to a teammate or attach it to your assignment. What should you do?",
          options: ["Take a screenshot of each request", "Send them your Postman password", "Copy the URLs into a Word file", "Export the collection as a JSON file (Collection v2.1) and share that file"],
          answer: 3,
          level: 'medium',
          why: "Exporting gives one JSON file with all requests, bodies and scripts that anyone can import into Postman. Environments are exported separately, and secrets should not be put in shared files.",
        },
        {
          q: "The login request returns this body. Which post-response script saves the token so other requests can use {{token}}?\n```json\n{ \"token\": \"eyJhbGciOi...\", \"expiresIn\": 3600 }\n```",
          options: ["```javascript\npm.environment.set(\"token\", pm.response.json().token);\n```", "```javascript\npm.environment.get(\"token\", pm.response.token);\n```", "```javascript\nlet token = pm.request.body.token;\n```", "```javascript\npm.test(\"token\", pm.response.json());\n```"],
          answer: 0,
          level: 'hard',
          why: "pm.response.json() parses the body and .token reads the field; pm.environment.set stores it in the current environment. pm.environment.get only reads, and pm.request is the request you sent, not the response.",
        },
        {
          q: "Your GET /api/tasks/7 response is below. Which test correctly checks the title?\n```json\n{ \"id\": 7, \"title\": \"Write README\", \"done\": false }\n```",
          options: ["```javascript\npm.test(\"title\", () => pm.expect(pm.response.title).to.eql(\"Write README\"));\n```", "```javascript\npm.test(\"title\", () => pm.expect(pm.response.text()).to.eql(\"Write README\"));\n```", "```javascript\npm.test(\"title\", () => pm.expect(pm.response.json().title).to.eql(\"Write README\"));\n```", "```javascript\npm.test(\"title\", () => pm.expect(\"title\").to.eql(\"Write README\"));\n```"],
          answer: 2,
          level: 'hard',
          why: "pm.response.json() turns the body into an object so .title gives \"Write README\". pm.response has no title property, and text() returns the whole body string, which is not equal to just the title.",
        },
        {
          q: "You send a PUT request with this JSON body and get 400 Bad Request. Your Spring controller expects a JSON body with @RequestBody. What is the most likely reason?\n```text\nBody tab: raw, type Text\n{ \"title\": \"Fix login bug\", \"done\": true }\n```",
          options: ["PUT cannot carry a body", "The body is sent as Text, so the Content-Type is text/plain instead of application/json and Spring cannot read it as JSON", "The server needs the body in XML", "The title is too long"],
          answer: 1,
          level: 'hard',
          why: "With raw Text, Postman sends Content-Type: text/plain, which Spring rejects for a JSON @RequestBody (usually 415 Unsupported Media Type or 400). Choosing JSON in the dropdown sends application/json and fixes it; PUT bodies are normal.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'Build and Test an API Collection in Postman',
      difficulty: 'easy',
      points: 100,
      description: `Before a frontend exists, backend developers test every endpoint in Postman. In this task you build a complete, reusable collection with an environment and automatic checks.

Use the free practice API https://jsonplaceholder.typicode.com (it accepts POST, PUT and DELETE and returns realistic responses, but does not really save changes), or your own TaskFlow Spring Boot API if it is running.

1. Create an environment called Practice with a variable baseUrl set to https://jsonplaceholder.typicode.com (or http://localhost:8080 for TaskFlow). Select it.

2. Create a collection called "Posts API - <your name>" with these requests, every URL starting with {{baseUrl}}:
   a. GET {{baseUrl}}/posts (all posts)
   b. GET {{baseUrl}}/posts/1 (one post, path parameter)
   c. GET {{baseUrl}}/posts?userId=1 (filter, query parameter in the Params tab)
   d. POST {{baseUrl}}/posts with a raw JSON body containing title, body and userId
   e. PUT {{baseUrl}}/posts/1 with a full JSON body
   f. DELETE {{baseUrl}}/posts/1

3. Add post-response tests with pm.test and pm.expect, at least 3 in total, for example: status is 200 for GET, status is 201 for POST, the POST response has the same title you sent, the GET by id returns id 1, the response time is under 1000 ms.

4. In the POST request, save the new id from the response into an environment variable with pm.environment.set, and show it in the environment view.

5. Run the whole collection with the Collection Runner and take a screenshot of the results.

6. Export the collection (Collection v2.1) and the environment as JSON files.

Constraints: no hard-coded server address in any request URL; no real passwords or tokens in the exported files.

Done looks like: six requests that all run green in the Runner, at least 3 passing tests, and two exported JSON files that a teammate can import and run.`,
      deliverables: [
        'The exported collection JSON file',
        'The exported environment JSON file',
        'A screenshot of the Collection Runner results showing every test passed',
        'A screenshot of one request with the Body and Test Results tabs visible',
      ],
      rubric: [
        { criterion: 'Requests complete and correct', description: 'All six requests present with the right methods, path vs query parameters used correctly, JSON bodies valid with Content-Type application/json.', points: 30 },
        { criterion: 'Environment and variables', description: 'Every URL uses {{baseUrl}}; the environment is exported; the POST saves the new id into an environment variable.', points: 20 },
        { criterion: 'Tests', description: 'At least 3 meaningful pm.test checks using pm.expect or pm.response.to, checking status codes and body values, all passing.', points: 30 },
        { criterion: 'Runner and export', description: 'Runner screenshot shows all green; exported files import cleanly; no secrets inside.', points: 20 },
      ],
      hints: [
        'Click a request, open Scripts > Post-response and use the snippets list on the right to insert ready-made tests, then edit them.',
        'JSONPlaceholder always returns id 101 for a new post and does not really save it, so a later GET /posts/101 returns 404; that is expected for this practice API.',
        'In the Body tab choose raw and then JSON from the dropdown, otherwise Postman sends the body as plain text.',
      ],
    },
  },
];
