import { LibTopic } from '../types';

export const databaseTopics: LibTopic[] = [
  // ───────────────────────────── INTRO_SQL ─────────────────────────────
  {
    code: 'INTRO_SQL',
    title: 'Introduction to SQL & Relational Databases',
    tech: 'sql',
    quiz: {
      questions: [
        {
          q: "What is a primary key in a relational table?",
          options: ["A column (or set of columns) whose value uniquely identifies each row and can never be NULL", "A column that links this table to another table", "Always the first column of the table, whatever it holds", "A column that must hold only numbers"],
          answer: 0,
          level: 'easy',
          why: "A primary key identifies every row uniquely and cannot be NULL. It does not have to be numeric or the first column; the column that links to another table is a foreign key.",
        },
        {
          q: "Which SQL sub-language does the CREATE TABLE statement belong to?",
          options: ["DML (Data Manipulation Language)", "DDL (Data Definition Language)", "DQL (Data Query Language)", "TCL (Transaction Control Language)"],
          answer: 1,
          level: 'easy',
          why: "CREATE, ALTER, DROP and TRUNCATE define the structure of the database, so they are DDL. DML commands such as INSERT change the data inside the tables.",
        },
        {
          q: "In a students table, what does one row represent?",
          options: ["One attribute, such as the name", "The structure of the whole table", "One record, such as one particular student", "A data type, such as VARCHAR"],
          answer: 2,
          level: 'easy',
          why: "A row (also called a record or tuple) holds all the values for one item, here one student. A column is one attribute, like name, shared by every row.",
        },
        {
          q: "Which of these is NOT a relational database management system?",
          options: ["MySQL", "PostgreSQL", "Oracle Database", "MongoDB"],
          answer: 3,
          level: 'easy',
          why: "MongoDB is a NoSQL document database that stores JSON-like documents, not tables with rows and columns. MySQL, PostgreSQL and Oracle are all RDBMS products that use SQL.",
        },
        {
          q: "What is a foreign key?",
          options: ["A column that must hold unique values in its own table", "A column that refers to the primary key of another table, linking the two tables", "A column whose values are stored in encrypted form", "A column the database adds automatically to every table"],
          answer: 1,
          level: 'easy',
          why: "A foreign key points to a primary key (usually in another table), for example orders.customer_id pointing to customers.id. It does not have to be unique: one customer can have many orders.",
        },
        {
          q: "Which group of commands is DML (Data Manipulation Language)?",
          options: ["CREATE, ALTER, DROP", "GRANT, REVOKE", "INSERT, UPDATE, DELETE", "COMMIT, ROLLBACK, SAVEPOINT"],
          answer: 2,
          level: 'medium',
          why: "INSERT, UPDATE and DELETE change the rows stored in tables, so they are DML. CREATE/ALTER/DROP are DDL, GRANT/REVOKE are DCL and COMMIT/ROLLBACK are TCL.",
        },
        {
          q: "A DBA runs GRANT SELECT ON college.* TO 'trainer'@'localhost'; Which sub-language is GRANT part of?",
          options: ["DDL", "TCL", "DML", "DCL"],
          answer: 3,
          level: 'medium',
          why: "GRANT and REVOKE give or take away permissions, which is Data Control Language (DCL). They do not define structure (DDL) or change rows (DML).",
        },
        {
          q: "SQL is called a declarative language. What does that mean?",
          options: ["You describe what data you want, and the database decides how to find it", "You must write the loop that reads each row yourself", "Every query must declare its variables first", "SQL statements run in the order the tables were created"],
          answer: 0,
          level: 'medium',
          why: "In SQL you state the result you want (which rows, which columns) and the database's optimiser chooses the steps. In Java you would write the loops yourself, which is the imperative style.",
        },
        {
          q: "How many rows and how many columns does this students table have?\n```sql\n+----+-------+-----------+\n| id | name  | city      |\n+----+-------+-----------+\n|  1 | Asha  | Pune      |\n|  2 | Ravi  | Hyderabad |\n|  3 | Meena | Chennai   |\n|  4 | Kiran | Pune      |\n+----+-------+-----------+\n```",
          options: ["3 rows, 4 columns", "4 rows, 3 columns", "4 rows, 4 columns", "3 rows, 3 columns"],
          answer: 1,
          level: 'medium',
          why: "There are four records (Asha, Ravi, Meena, Kiran), so 4 rows, and three fields (id, name, city), so 3 columns. The header line is not a row of data.",
        },
        {
          q: "What happens when these statements run in MySQL?\n```sql\nCREATE TABLE students (id INT PRIMARY KEY, name VARCHAR(50));\nINSERT INTO students VALUES (1, 'Asha');\nINSERT INTO students VALUES (1, 'Ravi');\n```",
          options: ["The second INSERT fails with a duplicate entry error, so only Asha is stored", "Both rows are stored, because the names are different", "Ravi silently replaces Asha", "MySQL automatically gives Ravi the id 2"],
          answer: 0,
          level: 'medium',
          why: "A primary key must be unique, so the second row with id 1 is rejected with a 'Duplicate entry' error. MySQL only numbers rows automatically when the column has AUTO_INCREMENT and you leave the value out.",
        },
        {
          q: "orders.customer_id is a foreign key that references customers(id). The customers table has ids 1, 2 and 3. What happens?\n```sql\nINSERT INTO orders (id, customer_id, amount) VALUES (101, 9, 500);\n```",
          options: ["The order is saved with customer_id 9", "MySQL creates customer 9 automatically", "The INSERT fails, because no customer has id 9", "The order is saved with customer_id set to NULL"],
          answer: 2,
          level: 'medium',
          why: "A foreign key enforces referential integrity: the value must exist in the parent table. MySQL (InnoDB) rejects the row with a foreign key constraint error; it never creates the parent row for you.",
        },
        {
          q: "What is the main difference between a DBMS and an RDBMS?",
          options: ["A DBMS cannot store data permanently", "An RDBMS stores data in tables linked through keys and enforces those relationships; a plain DBMS need not use tables at all", "An RDBMS cannot run SQL queries", "There is no difference; the two words mean the same"],
          answer: 1,
          level: 'medium',
          why: "Every RDBMS is a DBMS, but it adds the relational model: tables, primary and foreign keys and integrity rules. A general DBMS might store data as files, documents or key-value pairs.",
        },
        {
          q: "Which statement about keys is true?",
          options: ["A table can have several primary keys, one for each important column", "A foreign key column must always hold unique values", "A primary key column may hold NULL when the value is not known yet", "A table has at most one primary key but can have several foreign keys"],
          answer: 3,
          level: 'hard',
          why: "A table has only one primary key (it may span several columns), but it can point to many other tables through several foreign keys. Foreign key values can repeat, and primary keys can never be NULL.",
        },
        {
          q: "Which INSERT fails?\n```sql\nCREATE TABLE enrollments (\n  student_id INT,\n  course_id  INT,\n  PRIMARY KEY (student_id, course_id)\n);\nINSERT INTO enrollments VALUES (1, 10);  -- first\nINSERT INTO enrollments VALUES (1, 20);  -- second\nINSERT INTO enrollments VALUES (2, 10);  -- third\nINSERT INTO enrollments VALUES (1, 10);  -- fourth\n```",
          options: ["The second, because student 1 appears again", "The third, because course 10 appears again", "The fourth, because the pair (1, 10) already exists", "None of them, because neither column is unique on its own"],
          answer: 2,
          level: 'hard',
          why: "With a composite primary key, it is the combination of both columns that must be unique. Student 1 or course 10 may repeat, but the exact pair (1, 10) can appear only once.",
        },
        {
          q: "A trainer runs these four statements in order: SELECT, COMMIT, TRUNCATE, GRANT. Which list gives their sub-languages in the same order?",
          options: ["DML, DDL, DML, DCL", "DQL, TCL, DDL, DCL", "DQL, DCL, DML, TCL", "DDL, TCL, DQL, DCL"],
          answer: 1,
          level: 'hard',
          why: "SELECT reads data (DQL), COMMIT ends a transaction (TCL), TRUNCATE is DDL because it resets the whole table rather than deleting rows one by one, and GRANT is DCL. TRUNCATE is often mistaken for DML because it empties the table.",
        },
      ],
    },
    assignment: {
      type: 'sql',
      title: 'College Students Directory',
      difficulty: 'easy',
      points: 100,
      description: "A training institute keeps two tables.\n\ncourses(course_id, course_name, fee) lists 4 courses with their fee in rupees.\n\nstudents(student_id, name, city, course_id, marks) lists 10 students. course_id is a foreign key to courses, and marks is the student's latest test score out of 100.\n\nWrite these queries, in this order:\n\n1. The name and city of every student, sorted by name from A to Z.\n\n2. The student_id and name of the students who live in Hyderabad, sorted by student_id.\n\n3. The course_name and fee of the courses whose fee is more than 25000, highest fee first.\n\n4. The name and marks of the students in course 1, highest marks first.\n\nOutput: each query's rows one after another, columns separated by | (for example Asha Reddy|Hyderabad), with no header line.",
      hints: [
        "Pick the columns after SELECT in exactly the order the question asks for them.",
        "Text values go in single quotes: WHERE city = 'Hyderabad'.",
        "ORDER BY column DESC sorts from the highest value to the lowest.",
      ],
      setup: `CREATE TABLE courses (
  course_id INT PRIMARY KEY,
  course_name VARCHAR(50) NOT NULL,
  fee INT NOT NULL
);
INSERT INTO courses VALUES
(1, 'Java Full Stack', 45000),
(2, 'Python Full Stack', 40000),
(3, 'Data Analytics', 30000),
(4, 'Software Testing', 18000);

CREATE TABLE students (
  student_id INT PRIMARY KEY,
  name VARCHAR(50) NOT NULL,
  city VARCHAR(30),
  course_id INT,
  marks INT,
  FOREIGN KEY (course_id) REFERENCES courses(course_id)
);
INSERT INTO students VALUES
(1, 'Asha Reddy', 'Hyderabad', 1, 82),
(2, 'Ravi Kumar', 'Chennai', 2, 74),
(3, 'Meena Iyer', 'Chennai', 1, 91),
(4, 'Kiran Rao', 'Hyderabad', 3, 65),
(5, 'Sneha Patil', 'Pune', 1, 58),
(6, 'Arjun Nair', 'Bengaluru', 2, 88),
(7, 'Divya Sharma', 'Hyderabad', 4, 70),
(8, 'Farhan Ali', 'Pune', 3, 79),
(9, 'Lakshmi Devi', 'Bengaluru', 1, 95),
(10, 'Vikram Singh', 'Hyderabad', 2, 61);`,
      starter: `-- 1. List the name and city of every student, sorted by name A to Z.

-- 2. List the student_id and name of students who live in Hyderabad, sorted by student_id.

-- 3. List the course_name and fee of courses with fee more than 25000, highest fee first.

-- 4. List the name and marks of students in course 1, highest marks first.
`,
      solution: `-- 1
SELECT name, city FROM students ORDER BY name;

-- 2
SELECT student_id, name FROM students WHERE city = 'Hyderabad' ORDER BY student_id;

-- 3
SELECT course_name, fee FROM courses WHERE fee > 25000 ORDER BY fee DESC;

-- 4
SELECT name, marks FROM students WHERE course_id = 1 ORDER BY marks DESC;
`,
      output: `Arjun Nair|Bengaluru
Asha Reddy|Hyderabad
Divya Sharma|Hyderabad
Farhan Ali|Pune
Kiran Rao|Hyderabad
Lakshmi Devi|Bengaluru
Meena Iyer|Chennai
Ravi Kumar|Chennai
Sneha Patil|Pune
Vikram Singh|Hyderabad
1|Asha Reddy
4|Kiran Rao
7|Divya Sharma
10|Vikram Singh
Java Full Stack|45000
Python Full Stack|40000
Data Analytics|30000
Lakshmi Devi|95
Meena Iyer|91
Asha Reddy|82
Sneha Patil|58`,
    },
  },

  // ───────────────────────────── DESIGN_ER ─────────────────────────────
  {
    code: 'DESIGN_ER',
    title: 'Database Design, the ER Model & ACID',
    tech: 'sql',
    quiz: {
      questions: [
        {
          q: "In an ER model for a college, which of these is best modelled as an entity?",
          options: ["Student", "Date of birth", "Phone number", "Marks scored"],
          answer: 0,
          level: 'easy',
          why: "An entity is a thing we store many facts about, and it becomes a table: Student. Date of birth, phone number and marks are attributes that describe a student.",
        },
        {
          q: "One department has many employees, and each employee works in exactly one department. What kind of relationship is this?",
          options: ["One-to-one", "Many-to-many", "One-to-many", "No relationship"],
          answer: 2,
          level: 'easy',
          why: "One department row relates to many employee rows, but each employee points to only one department, so it is one-to-many (1:N). It is stored by putting dept_id as a foreign key in employees.",
        },
        {
          q: "In ACID, what does the letter A stand for?",
          options: ["Accuracy", "Atomicity", "Availability", "Authorisation"],
          answer: 1,
          level: 'easy',
          why: "ACID is Atomicity, Consistency, Isolation and Durability. Atomicity means a transaction happens completely or not at all.",
        },
        {
          q: "A student can join many courses, and a course has many students. How is this stored in a relational database?",
          options: ["Add a course_id column to the students table", "Add a student_id column to the courses table", "Store all course names comma-separated in one column of students", "Create a third table, such as enrollments(student_id, course_id)"],
          answer: 3,
          level: 'easy',
          why: "A many-to-many relationship needs a junction (bridge) table with a foreign key to each side. A single course_id column in students would allow only one course per student.",
        },
        {
          q: "In a classic (Chen notation) ER diagram, how are attributes drawn?",
          options: ["As rectangles", "As ovals (ellipses)", "As diamonds", "As double arrows"],
          answer: 1,
          level: 'easy',
          why: "In Chen notation entities are rectangles, relationships are diamonds and attributes are ovals connected to their entity. A key attribute is shown underlined.",
        },
        {
          q: "Which normal form does this table break?\n```sql\n+----+------+--------------------------+\n| id | name | phones                   |\n+----+------+--------------------------+\n|  1 | Asha | 98480 11111, 90000 22222 |\n|  2 | Ravi | 99887 33333              |\n+----+------+--------------------------+\n```",
          options: ["1NF, because one column holds more than one value", "2NF, because of a partial dependency", "3NF, because of a transitive dependency", "None; the table is fully normalised"],
          answer: 0,
          level: 'medium',
          why: "First normal form needs every cell to hold a single (atomic) value. Two phone numbers in one cell break 1NF; the fix is a separate phones table with one row per number.",
        },
        {
          q: "enrollments(student_id, course_id, student_name, grade) has the primary key (student_id, course_id). student_name depends only on student_id. What is wrong with this design?",
          options: ["It breaks 1NF, because grade values can repeat", "It breaks 2NF, because student_name depends on only part of the composite key", "It breaks 3NF, because grade depends on course_id alone", "Nothing; it is already in 3NF"],
          answer: 1,
          level: 'medium',
          why: "2NF says every non-key column must depend on the whole primary key. student_name depends only on student_id (a partial dependency), so it belongs in a students table.",
        },
        {
          q: "employees(emp_id, name, dept_id, dept_name) has emp_id as its primary key. dept_name depends on dept_id, not directly on emp_id. What is the correct fix?",
          options: ["Split it into employees(emp_id, name, dept_id) and departments(dept_id, dept_name)", "Add dept_name to the primary key", "Remove the emp_id column", "Store dept_name in upper case so it always matches"],
          answer: 0,
          level: 'medium',
          why: "emp_id → dept_id → dept_name is a transitive dependency, which breaks 3NF. Moving dept_name into its own departments table stores each department name once.",
        },
        {
          q: "A flat table repeats a trainer's phone number on every row for every batch the trainer teaches. The number changes, and someone updates only some of the rows. What is this problem called?",
          options: ["An insertion anomaly", "An update anomaly", "A deletion anomaly", "A deadlock"],
          answer: 1,
          level: 'medium',
          why: "When the same fact is stored in many rows, changing it in some rows but not others leaves the data contradicting itself: an update anomaly. Storing the phone once in a trainers table removes it.",
        },
        {
          q: "A single table orders(order_id, customer_name, customer_city, product) is used for everything. Deleting a customer's only order also loses the customer's city. What is this called?",
          options: ["An update anomaly", "An insertion anomaly", "A deletion anomaly", "Referential integrity"],
          answer: 2,
          level: 'medium',
          why: "Losing facts you wanted to keep because they lived only in the deleted row is a deletion anomaly. An insertion anomaly is the opposite: you cannot add a customer until they place an order.",
        },
        {
          q: "₹5,000 moves from Asha's account to Ravi's: first Asha is debited, then Ravi is credited. The server crashes after the debit but before the credit. Which ACID property makes sure Asha does not simply lose the money?",
          options: ["Durability", "Isolation", "Consistency", "Atomicity"],
          answer: 3,
          level: 'medium',
          why: "Atomicity treats both updates as one unit: if the transaction does not finish, the debit is undone on recovery. Durability is about keeping changes that were already committed.",
        },
        {
          q: "A transfer is committed, and a second later the bank's server loses power. After the restart the transfer is still there. Which ACID property is this?",
          options: ["Atomicity", "Isolation", "Durability", "Consistency"],
          answer: 2,
          level: 'medium',
          why: "Durability promises that once a transaction is committed, it survives crashes and power cuts (the database writes it to a log on disk). Atomicity covers transactions that did not finish.",
        },
        {
          q: "Two cashiers read the same balance of ₹10,000 at the same moment. Each withdraws ₹3,000 and writes back ₹7,000, so ₹3,000 goes missing. Which ACID property, when enforced properly, prevents this?",
          options: ["Atomicity", "Isolation", "Durability", "Normalisation"],
          answer: 1,
          level: 'hard',
          why: "Isolation makes concurrent transactions behave as if they ran one after the other, so the second cashier sees ₹7,000 and writes ₹4,000. Each transaction was atomic on its own; the problem was their overlap.",
        },
        {
          q: "Each employee has exactly one locker, and each locker belongs to exactly one employee. Which lockers table enforces this one-to-one relationship?",
          options: ["lockers(locker_id PRIMARY KEY, emp_id) with a foreign key on emp_id only", "A junction table employee_lockers(emp_id, locker_id) with no keys", "lockers(locker_id PRIMARY KEY) and a locker_count column in employees", "lockers(locker_id PRIMARY KEY, emp_id) with emp_id as a foreign key that is also UNIQUE"],
          answer: 3,
          level: 'hard',
          why: "A foreign key alone allows the same employee to appear on many lockers (one-to-many). Adding UNIQUE on emp_id means each employee can appear only once, which makes it one-to-one.",
        },
        {
          q: "An online store: customers place many orders, each order can contain many products, and each product can appear in many orders with a quantity. What is the smallest number of tables for a 3NF design?",
          options: ["2", "3", "4", "5"],
          answer: 2,
          level: 'hard',
          why: "You need customers, orders and products, plus a junction table order_items(order_id, product_id, quantity) for the many-to-many link between orders and products. The quantity belongs to that pair, not to either side.",
        },
      ],
    },
    assignment: {
      type: 'sql',
      title: 'Normalise a Flat Enrollment Sheet',
      difficulty: 'medium',
      points: 100,
      description: "The front office kept enrollments in one flat sheet, enrollment_sheet(student_id, student_name, student_city, course_code, course_title, trainer). Every student's name and city, and every course's title and trainer, are repeated on many rows. The sheet has 8 rows.\n\nSplit it into three tables in 3NF and fill them:\n\nstudents(student_id INT PRIMARY KEY, name, city)\n\ncourses(course_code VARCHAR(10) PRIMARY KEY, title, trainer)\n\nenrollments(student_id, course_code) with PRIMARY KEY (student_id, course_code) and a FOREIGN KEY on each column.\n\nYou may type the INSERT statements by hand or copy the rows with INSERT INTO ... SELECT DISTINCT ... FROM enrollment_sheet.\n\nThen write these queries, in this order:\n\n1. student_id, name, city from students, sorted by student_id.\n\n2. course_code, title, trainer from courses, sorted by course_code.\n\n3. student_id, course_code from enrollments, sorted by student_id and then course_code.\n\n4. The total number of rows in enrollments.\n\nOutput: each query's rows one after another, columns separated by | (for example 1|Asha Reddy|Hyderabad), with no header line.",
      hints: [
        "Create the parent tables (students, courses) before enrollments, because enrollments refers to them.",
        "SELECT DISTINCT student_id, student_name, student_city FROM enrollment_sheet gives each student once.",
        "COUNT(*) counts the rows of a table.",
      ],
      setup: `CREATE TABLE enrollment_sheet (
  student_id INT,
  student_name VARCHAR(50),
  student_city VARCHAR(30),
  course_code VARCHAR(10),
  course_title VARCHAR(50),
  trainer VARCHAR(50)
);
INSERT INTO enrollment_sheet VALUES
(1, 'Asha Reddy', 'Hyderabad', 'JFS', 'Java Full Stack', 'Suresh'),
(1, 'Asha Reddy', 'Hyderabad', 'SQL', 'SQL Mastery', 'Priya'),
(2, 'Ravi Kumar', 'Chennai', 'JFS', 'Java Full Stack', 'Suresh'),
(3, 'Meena Iyer', 'Pune', 'PFS', 'Python Full Stack', 'Anil'),
(3, 'Meena Iyer', 'Pune', 'SQL', 'SQL Mastery', 'Priya'),
(4, 'Kiran Rao', 'Bengaluru', 'JFS', 'Java Full Stack', 'Suresh'),
(4, 'Kiran Rao', 'Bengaluru', 'PFS', 'Python Full Stack', 'Anil'),
(4, 'Kiran Rao', 'Bengaluru', 'SQL', 'SQL Mastery', 'Priya');`,
      starter: `-- Create the students table: student_id (primary key), name, city

-- Create the courses table: course_code (primary key), title, trainer

-- Create the enrollments table: student_id, course_code, composite primary key, two foreign keys

-- Fill the three tables from enrollment_sheet

-- 1. student_id, name, city from students, sorted by student_id

-- 2. course_code, title, trainer from courses, sorted by course_code

-- 3. student_id, course_code from enrollments, sorted by student_id then course_code

-- 4. The total number of rows in enrollments
`,
      solution: `CREATE TABLE students (
  student_id INT PRIMARY KEY,
  name VARCHAR(50) NOT NULL,
  city VARCHAR(30)
);

CREATE TABLE courses (
  course_code VARCHAR(10) PRIMARY KEY,
  title VARCHAR(50) NOT NULL,
  trainer VARCHAR(50)
);

CREATE TABLE enrollments (
  student_id INT,
  course_code VARCHAR(10),
  PRIMARY KEY (student_id, course_code),
  FOREIGN KEY (student_id) REFERENCES students(student_id),
  FOREIGN KEY (course_code) REFERENCES courses(course_code)
);

INSERT INTO students (student_id, name, city)
SELECT DISTINCT student_id, student_name, student_city FROM enrollment_sheet;

INSERT INTO courses (course_code, title, trainer)
SELECT DISTINCT course_code, course_title, trainer FROM enrollment_sheet;

INSERT INTO enrollments (student_id, course_code)
SELECT student_id, course_code FROM enrollment_sheet;

-- 1
SELECT student_id, name, city FROM students ORDER BY student_id;

-- 2
SELECT course_code, title, trainer FROM courses ORDER BY course_code;

-- 3
SELECT student_id, course_code FROM enrollments ORDER BY student_id, course_code;

-- 4
SELECT COUNT(*) FROM enrollments;
`,
      output: `1|Asha Reddy|Hyderabad
2|Ravi Kumar|Chennai
3|Meena Iyer|Pune
4|Kiran Rao|Bengaluru
JFS|Java Full Stack|Suresh
PFS|Python Full Stack|Anil
SQL|SQL Mastery|Priya
1|JFS
1|SQL
2|JFS
3|PFS
3|SQL
4|JFS
4|PFS
4|SQL
8`,
    },
  },

  // ───────────────────────────── CREATE_INSERT ─────────────────────────────
  {
    code: 'CREATE_INSERT',
    title: 'CREATE & INSERT: Tables, Constraints & Data',
    tech: 'sql',
    quiz: {
      questions: [
        {
          q: "Which MySQL data type is best for a course fee like 1499.50 rupees?",
          options: ["INT", "DECIMAL(8,2)", "VARCHAR(8)", "DATE"],
          answer: 1,
          level: 'easy',
          why: "DECIMAL(8,2) stores exact numbers with 2 digits after the decimal point, which is right for money. INT would drop the .50, and VARCHAR would store text you cannot add up properly.",
        },
        {
          q: "What does AUTO_INCREMENT do on an id column in MySQL?",
          options: ["It gives each new row the next number automatically when you do not supply a value", "It adds 1 to every id each time the table is read", "It makes the column accept any data type", "It copies the id into every other table"],
          answer: 0,
          level: 'easy',
          why: "With AUTO_INCREMENT, an INSERT that leaves out id (or passes NULL) gets the next number, such as 1, 2, 3. Existing ids never change on their own.",
        },
        {
          q: "What does a NOT NULL constraint on a column mean?",
          options: ["The column can hold only numbers", "Every value in the column must be different", "Every row must have a value in that column", "The column gets a default value of zero"],
          answer: 2,
          level: 'easy',
          why: "NOT NULL forbids missing values: an INSERT that gives no value (and has no default) fails. Uniqueness is a different constraint, UNIQUE.",
        },
        {
          q: "Which statement adds a new column email to an existing students table?",
          options: ["UPDATE TABLE students ADD email VARCHAR(100);", "ALTER TABLE students ADD COLUMN email VARCHAR(100);", "INSERT COLUMN email INTO students;", "MODIFY students ADD email VARCHAR(100);"],
          answer: 1,
          level: 'easy',
          why: "Changing a table's structure is done with ALTER TABLE, and ADD COLUMN adds a column. UPDATE changes data in rows, not the table's structure.",
        },
        {
          q: "Which data type is the right choice for a date of joining such as 2025-07-15?",
          options: ["VARCHAR(10)", "INT", "DATE", "DECIMAL(10,0)"],
          answer: 2,
          level: 'easy',
          why: "DATE stores real calendar dates, so MySQL can sort them correctly, compare them and do date maths. A VARCHAR would accept nonsense like '2025-13-45'.",
        },
        {
          q: "The table is students(id INT, name VARCHAR(50), city VARCHAR(30)). Which INSERT is correct?",
          options: ["INSERT INTO students VALUES (1, 'Asha');", "INSERT INTO students (id, name) VALUES (1, 'Asha', 'Pune');", "INSERT INTO students VALUES (1, 'Asha', 'Pune');", "INSERT students INTO VALUES (1, 'Asha', 'Pune');"],
          answer: 2,
          level: 'medium',
          why: "Without a column list you must give a value for every column, in table order. The first gives too few values, and the second lists 2 columns but gives 3 values.",
        },
        {
          q: "What is the status of order 1?\n```sql\nCREATE TABLE orders (\n  id INT PRIMARY KEY,\n  amount INT,\n  status VARCHAR(20) DEFAULT 'PLACED'\n);\nINSERT INTO orders (id, amount) VALUES (1, 500);\n```",
          options: ["PLACED", "NULL", "An empty string", "Nothing, because the INSERT fails"],
          answer: 0,
          level: 'medium',
          why: "status was left out of the column list, so MySQL uses its DEFAULT value, 'PLACED'. Without a DEFAULT it would have been NULL.",
        },
        {
          q: "Which statement about UNIQUE and PRIMARY KEY is correct in MySQL?",
          options: ["A UNIQUE column cannot hold NULL, but a primary key can", "A table can have many primary keys but only one UNIQUE column", "UNIQUE and PRIMARY KEY behave exactly the same in every way", "A table can have many UNIQUE columns but only one primary key, and a UNIQUE column may hold NULL"],
          answer: 3,
          level: 'medium',
          why: "Both stop duplicate values, but a table has only one primary key and it can never be NULL. You can have several UNIQUE columns (email, phone), and they allow NULLs.",
        },
        {
          q: "Each statement below runs on its own in MySQL 8 (8.0.16 or later). How many rows does products hold at the end?\n```sql\nCREATE TABLE products (id INT PRIMARY KEY, price INT CHECK (price > 0));\nINSERT INTO products VALUES (1, 100);\nINSERT INTO products VALUES (2, 0);\nINSERT INTO products VALUES (3, 50);\n```",
          options: ["3", "2", "1", "0"],
          answer: 1,
          level: 'medium',
          why: "The CHECK constraint rejects price 0 because 0 > 0 is false, so that INSERT fails while the other two succeed. Before MySQL 8.0.16, CHECK was parsed but ignored, which is why older tutorials say it does nothing.",
        },
        {
          q: "Which statement inserts three rows in one go?",
          options: ["INSERT INTO cities (name) VALUES ('Pune'; 'Delhi'; 'Kochi');", "INSERT INTO cities (name) VALUES ('Pune', 'Delhi', 'Kochi');", "INSERT MANY INTO cities (name) VALUES ('Pune') ('Delhi') ('Kochi');", "INSERT INTO cities (name) VALUES ('Pune'), ('Delhi'), ('Kochi');"],
          answer: 3,
          level: 'medium',
          why: "A multi-row INSERT puts each row in its own brackets, separated by commas. ('Pune', 'Delhi', 'Kochi') is one row with three values, which fails because only one column is listed.",
        },
        {
          q: "What id does the row 'PFS-02' get in MySQL?\n```sql\nCREATE TABLE batches (id INT PRIMARY KEY AUTO_INCREMENT, name VARCHAR(30));\nINSERT INTO batches (name) VALUES ('JFS-01');\nINSERT INTO batches (name) VALUES ('JFS-02');\nINSERT INTO batches (id, name) VALUES (10, 'PFS-01');\nINSERT INTO batches (name) VALUES ('PFS-02');\n```",
          options: ["3", "4", "11", "10"],
          answer: 2,
          level: 'medium',
          why: "The first two rows get 1 and 2. Inserting id 10 by hand moves the counter past 10, so the next automatic id is 11, not 3.",
        },
        {
          q: "employees.dept_id is declared as FOREIGN KEY REFERENCES departments(dept_id). Which order of work succeeds?",
          options: ["Create employees first, then departments", "Create departments and insert its rows first, then create employees and insert the employees", "Insert the employees first, then create departments", "Any order works, because MySQL checks foreign keys only at night"],
          answer: 1,
          level: 'medium',
          why: "The referenced (parent) table must exist before a foreign key can point to it, and the parent rows must exist before child rows refer to them. Otherwise MySQL raises an error.",
        },
        {
          q: "What is the largest value a DECIMAL(5,2) column can store?",
          options: ["99999.99", "99.999", "5.2", "999.99"],
          answer: 3,
          level: 'hard',
          why: "DECIMAL(5,2) means 5 digits in total, 2 of them after the decimal point, so 3 are left before it: 999.99. The first number is the total digits, not the digits before the point.",
        },
        {
          q: "In MySQL 8 with its default strict SQL mode, what happens?\n```sql\nCREATE TABLE t (id INT PRIMARY KEY, city VARCHAR(5));\nINSERT INTO t VALUES (1, 'Hyderabad');\n```",
          options: ["An error: Data too long for column 'city', and the row is not inserted", "The row is stored with city 'Hyder'", "The row is stored with the full name 'Hyderabad'", "The row is stored with city NULL"],
          answer: 0,
          level: 'hard',
          why: "Strict mode (on by default in MySQL 8) rejects values that do not fit. Only with strict mode turned off would MySQL cut the text to 'Hyder' and give a warning.",
        },
        {
          q: "What happens in MySQL 8 (strict mode)?\n```sql\nCREATE TABLE t (\n  id INT PRIMARY KEY,\n  city VARCHAR(20) NOT NULL DEFAULT 'Pune'\n);\nINSERT INTO t (id, city) VALUES (1, NULL);\n```",
          options: ["city is stored as 'Pune'", "city is stored as NULL", "The INSERT fails, because city cannot be NULL", "city is stored as an empty string"],
          answer: 2,
          level: 'hard',
          why: "A DEFAULT is used only when the column is left out of the INSERT. Here NULL is passed on purpose, and NOT NULL rejects it with 'Column city cannot be null'.",
        },
      ],
    },
    assignment: {
      type: 'sql',
      title: 'Build the Library Books Table',
      difficulty: 'easy',
      points: 100,
      description: "The college library already has a categories(category_id, name) table with 3 rows: 1 Non-fiction, 2 Fiction, 3 Programming.\n\nDo the following, in this order:\n\n1. Create a books table with: book_id INT PRIMARY KEY; title VARCHAR(100) NOT NULL; author VARCHAR(60) NOT NULL; category_id INT, a foreign key to categories; price INT with CHECK (price > 0); copies INT NOT NULL DEFAULT 1.\n\n2. In ONE multi-row INSERT with a column list (including copies), add:\n(1, 'Wings of Fire', 'A P J Abdul Kalam', 1, 350, 4)\n(2, 'The White Tiger', 'Aravind Adiga', 2, 299, 2)\n(3, 'Head First Java', 'Kathy Sierra', 3, 650, 3)\n(4, 'Godan', 'Munshi Premchand', 2, 180, 5)\n\n3. In ONE multi-row INSERT whose column list leaves out copies (so the default is used), add:\n(5, 'Clean Code', 'Robert C Martin', 3, 550)\n(6, 'Malgudi Days', 'R K Narayan', 2, 220)\n\n4. With an INSERT that has NO column list, add:\n(7, 'India After Gandhi', 'Ramachandra Guha', 1, 499, 2)\n\n5. Add a column available VARCHAR(3) with DEFAULT 'YES' using ALTER TABLE.\n\n6. Show book_id, title, copies, available for every book, sorted by book_id.\n\n7. Show the number of books and the total number of copies, in one row.\n\nOutput: the rows of the two SELECTs one after another, columns separated by | (for example 5|Clean Code|1|YES), with no header line.",
      hints: [
        "A multi-row INSERT looks like INSERT INTO books (col1, col2) VALUES (...), (...);",
        "When a column is left out of the column list, its DEFAULT value is stored.",
        "ALTER TABLE books ADD COLUMN ... fills the new column with its default for rows that already exist.",
      ],
      setup: `CREATE TABLE categories (
  category_id INT PRIMARY KEY,
  name VARCHAR(30) NOT NULL UNIQUE
);
INSERT INTO categories VALUES
(1, 'Non-fiction'),
(2, 'Fiction'),
(3, 'Programming');`,
      starter: `-- 1. Create the books table with the columns and constraints from the description

-- 2. Insert books 1 to 4 in one multi-row INSERT, with a column list that includes copies

-- 3. Insert books 5 and 6 in one multi-row INSERT, leaving copies out of the column list

-- 4. Insert book 7 with an INSERT that has no column list

-- 5. Add the column available VARCHAR(3) with default YES

-- 6. Show book_id, title, copies, available, sorted by book_id

-- 7. Show the number of books and the total copies in one row
`,
      solution: `CREATE TABLE books (
  book_id INT PRIMARY KEY,
  title VARCHAR(100) NOT NULL,
  author VARCHAR(60) NOT NULL,
  category_id INT,
  price INT CHECK (price > 0),
  copies INT NOT NULL DEFAULT 1,
  FOREIGN KEY (category_id) REFERENCES categories(category_id)
);

INSERT INTO books (book_id, title, author, category_id, price, copies) VALUES
(1, 'Wings of Fire', 'A P J Abdul Kalam', 1, 350, 4),
(2, 'The White Tiger', 'Aravind Adiga', 2, 299, 2),
(3, 'Head First Java', 'Kathy Sierra', 3, 650, 3),
(4, 'Godan', 'Munshi Premchand', 2, 180, 5);

INSERT INTO books (book_id, title, author, category_id, price) VALUES
(5, 'Clean Code', 'Robert C Martin', 3, 550),
(6, 'Malgudi Days', 'R K Narayan', 2, 220);

INSERT INTO books VALUES (7, 'India After Gandhi', 'Ramachandra Guha', 1, 499, 2);

ALTER TABLE books ADD COLUMN available VARCHAR(3) DEFAULT 'YES';

-- 6
SELECT book_id, title, copies, available FROM books ORDER BY book_id;

-- 7
SELECT COUNT(*), SUM(copies) FROM books;
`,
      output: `1|Wings of Fire|4|YES
2|The White Tiger|2|YES
3|Head First Java|3|YES
4|Godan|5|YES
5|Clean Code|1|YES
6|Malgudi Days|1|YES
7|India After Gandhi|2|YES
7|18`,
    },
  },

  // ───────────────────────────── SELECT ─────────────────────────────
  {
    code: 'SELECT',
    title: 'SELECT: Filtering, Sorting & Aggregates',
    tech: 'sql',
    quiz: {
      questions: [
        {
          q: "What does ORDER BY dept ASC, salary DESC do?",
          options: ["Sorts by dept from A to Z, and within the same dept by salary from high to low", "Sorts by salary only, because it is the last column", "Sorts by dept, then reverses the whole list", "Sorts by dept from Z to A and by salary from low to high"],
          answer: 0,
          level: 'easy',
          why: "With several sort columns, the second one is used only to order rows that tie on the first. Each column has its own ASC or DESC.",
        },
        {
          q: "Which query lists products from the cheapest to the costliest?",
          options: ["SELECT * FROM products ORDER BY price DESC;", "SELECT * FROM products SORT BY price;", "SELECT * FROM products ORDER BY price;", "SELECT * FROM products GROUP BY price;"],
          answer: 2,
          level: 'easy',
          why: "ORDER BY sorts in ascending order (ASC) unless you say DESC, so the cheapest comes first. SQL has no SORT BY, and GROUP BY groups rows instead of sorting them.",
        },
        {
          q: "Which WHERE clause means the same as city = 'Pune' OR city = 'Delhi'?",
          options: ["WHERE city IN ('Pune', 'Delhi')", "WHERE city BETWEEN 'Pune' AND 'Delhi'", "WHERE city = ('Pune', 'Delhi')", "WHERE city LIKE 'Pune, Delhi'"],
          answer: 0,
          level: 'easy',
          why: "IN checks whether the value matches any item in the list, which is a short way of writing several ORs. BETWEEN checks a range, which is not the same thing.",
        },
        {
          q: "Which condition correctly finds rows where phone has no value?",
          options: ["WHERE phone = NULL", "WHERE phone IS NULL", "WHERE phone == NULL", "WHERE phone EQUALS NULL"],
          answer: 1,
          level: 'easy',
          why: "NULL means unknown, so phone = NULL is never true and returns no rows. You must use IS NULL (or IS NOT NULL).",
        },
        {
          q: "The marks column holds 35, 40, 55, 60 and 72. How many rows does this return?\n```sql\nSELECT * FROM results WHERE marks BETWEEN 40 AND 60;\n```",
          options: ["1", "2", "3", "4"],
          answer: 2,
          level: 'easy',
          why: "BETWEEN includes both ends, so 40, 55 and 60 all match. It is the same as marks >= 40 AND marks <= 60.",
        },
        {
          q: "What does this return?\n```sql\n-- employees.salary holds: 60000, 45000, NULL, 52000\nSELECT COUNT(*), COUNT(salary) FROM employees;\n```",
          options: ["4 | 4", "3 | 3", "4 | 3", "3 | 4"],
          answer: 2,
          level: 'medium',
          why: "COUNT(*) counts rows, so it is 4. COUNT(salary) counts only the non-NULL values in that column, so it is 3.",
        },
        {
          q: "What does this return?\n```sql\n-- emp(name, dept):\n-- Asha IT, Ravi HR, Meena IT, Kiran Sales, Arjun IT\nSELECT dept, COUNT(*) FROM emp\nGROUP BY dept\nHAVING COUNT(*) > 1;\n```",
          options: ["One row: IT | 3", "Two rows: HR | 1 and Sales | 1", "Three rows: IT | 3, HR | 1 and Sales | 1", "No rows"],
          answer: 0,
          level: 'medium',
          why: "GROUP BY makes one group per department (IT 3, HR 1, Sales 1), and HAVING keeps only the groups whose count is above 1. Only IT is left.",
        },
        {
          q: "Which query correctly lists the departments whose average salary is above 50000?",
          options: ["SELECT dept FROM emp WHERE AVG(salary) > 50000 GROUP BY dept;", "SELECT dept FROM emp GROUP BY dept HAVING AVG(salary) > 50000;", "SELECT dept FROM emp HAVING salary > 50000;", "SELECT dept, AVG(salary) > 50000 FROM emp;"],
          answer: 1,
          level: 'medium',
          why: "A condition on an aggregate such as AVG goes in HAVING, after GROUP BY. WHERE filters single rows before grouping, so it cannot use AVG.",
        },
        {
          q: "How many rows does this return?\n```sql\n-- emp(name, city, salary):\n-- Asha  Pune     60000\n-- Ravi  Delhi    45000\n-- Kiran Pune     40000\n-- Meena Chennai  75000\nSELECT name FROM emp\nWHERE city = 'Pune' OR city = 'Delhi' AND salary > 50000;\n```",
          options: ["0", "1", "2", "3"],
          answer: 2,
          level: 'medium',
          why: "AND is evaluated before OR, so this means city = 'Pune' OR (city = 'Delhi' AND salary > 50000). Both Pune rows match, and no Delhi row earns above 50000. Brackets around the OR would give 1 row.",
        },
        {
          q: "The names are Ravi, Rani, Raju, Ram and Ravindra. How many rows match?\n```sql\nSELECT name FROM people WHERE name LIKE 'Ra_i';\n```",
          options: ["1", "2", "3", "4"],
          answer: 1,
          level: 'medium',
          why: "_ matches exactly one character, so the pattern means 'Ra', any one letter, then 'i', four letters in all. Only Ravi and Rani fit; Ravindra is too long, which % would have allowed.",
        },
        {
          q: "Which query returns the 3 highest-paid employees in MySQL?",
          options: ["SELECT * FROM emp LIMIT 3 ORDER BY salary DESC;", "SELECT TOP 3 * FROM emp ORDER BY salary DESC;", "SELECT * FROM emp ORDER BY salary LIMIT 3;", "SELECT * FROM emp ORDER BY salary DESC LIMIT 3;"],
          answer: 3,
          level: 'medium',
          why: "LIMIT comes after ORDER BY, and DESC puts the highest salaries first. TOP is SQL Server syntax, and without DESC you would get the 3 lowest.",
        },
        {
          q: "The salary column holds 40000, 60000 and NULL. What does MySQL return?\n```sql\nSELECT AVG(salary) FROM emp;\n```",
          options: ["About 33333.33, because NULL counts as 0", "50000.0000, because NULL is ignored", "NULL, because one value is NULL", "An error, because of the NULL"],
          answer: 1,
          level: 'medium',
          why: "Aggregate functions skip NULLs, so AVG works out (40000 + 60000) / 2. If you want NULL treated as 0, write AVG(COALESCE(salary, 0)).",
        },
        {
          q: "In which order does the database logically process the clauses of a SELECT?",
          options: ["SELECT, FROM, WHERE, GROUP BY, HAVING, ORDER BY", "FROM, SELECT, WHERE, GROUP BY, ORDER BY, HAVING", "WHERE, FROM, GROUP BY, SELECT, HAVING, ORDER BY", "FROM, WHERE, GROUP BY, HAVING, SELECT, ORDER BY"],
          answer: 3,
          level: 'hard',
          why: "First the rows come from FROM, WHERE filters them, GROUP BY groups them, HAVING filters the groups, SELECT picks the columns, and ORDER BY sorts the result. That is why WHERE cannot use aggregates.",
        },
        {
          q: "What happens in MySQL?\n```sql\nSELECT name, salary * 12 AS annual\nFROM emp\nWHERE annual > 600000;\n```",
          options: ["It works and keeps rows whose annual salary is above 600000", "It works only if annual is written in quotes", "It returns all rows and ignores the WHERE", "It fails, because WHERE runs before SELECT, so the alias annual does not exist yet"],
          answer: 3,
          level: 'hard',
          why: "MySQL reports 'Unknown column annual in where clause'. Write WHERE salary * 12 > 600000 instead. An alias can be used in ORDER BY, which runs after SELECT.",
        },
        {
          q: "The city column holds Pune, Delhi, NULL, Pune, NULL. What does this return?\n```sql\nSELECT COUNT(DISTINCT city), COUNT(*) FROM students;\n```",
          options: ["2 | 5", "3 | 5", "2 | 3", "4 | 5"],
          answer: 0,
          level: 'hard',
          why: "COUNT(DISTINCT city) counts the different non-NULL values: Pune and Delhi, so 2. COUNT(*) counts all 5 rows, including the ones where city is NULL.",
        },
      ],
    },
    assignment: {
      type: 'sql',
      title: 'Employee Salary Report',
      difficulty: 'medium',
      points: 100,
      description: "A software company keeps employees(emp_id, name, dept, city, salary) with 12 employees in the IT, HR, Sales and Finance departments. One new joiner's salary is not set yet (NULL).\n\nWrite these queries, in this order:\n\n1. The name and salary of IT employees earning more than 50000, highest salary first.\n\n2. The name and city of employees whose name starts with S or who live in Pune, sorted by name.\n\n3. The name of every employee whose salary is not set yet, sorted by name.\n\n4. For each department with at least 3 employees: dept, the number of employees, the average salary rounded to 2 decimals with ROUND(AVG(salary), 2), and the highest salary. Sort by dept.\n\n5. The first 3 different cities in alphabetical order.\n\nOutput: each query's rows one after another, columns separated by | (for example IT|4|65000.0|78000), with no header line. The runner prints a rounded whole average as 65000.0.",
      hints: [
        "Put brackets around an OR when it is mixed with AND, and use LIKE 'S%' for names starting with S.",
        "COUNT(*) counts every employee, while AVG and MAX skip the NULL salary.",
        "SELECT DISTINCT city ... ORDER BY city LIMIT 3 gives the first three different cities.",
      ],
      setup: `CREATE TABLE employees (
  emp_id INT PRIMARY KEY,
  name VARCHAR(50) NOT NULL,
  dept VARCHAR(20) NOT NULL,
  city VARCHAR(30),
  salary INT
);
INSERT INTO employees VALUES
(1, 'Asha Reddy', 'IT', 'Hyderabad', 62000),
(2, 'Ravi Kumar', 'HR', 'Chennai', 45000),
(3, 'Meena Iyer', 'IT', 'Bengaluru', 78000),
(4, 'Kiran Rao', 'Sales', 'Hyderabad', 38000),
(5, 'Sneha Patil', 'Sales', 'Pune', 41000),
(6, 'Arjun Nair', 'IT', 'Hyderabad', 55000),
(7, 'Divya Sharma', 'HR', 'Pune', 47000),
(8, 'Farhan Ali', 'Finance', 'Mumbai', 66000),
(9, 'Lakshmi Devi', 'Finance', 'Chennai', 71000),
(10, 'Vikram Singh', 'Sales', 'Bengaluru', 39500),
(11, 'Suresh Babu', 'IT', 'Chennai', NULL),
(12, 'Pooja Gupta', 'HR', 'Mumbai', 52000);`,
      starter: `-- 1. name and salary of IT employees earning more than 50000, highest salary first

-- 2. name and city of employees whose name starts with S or who live in Pune, sorted by name

-- 3. name of every employee whose salary is not set yet, sorted by name

-- 4. dept, number of employees, ROUND(AVG(salary), 2), MAX(salary) for departments with at least 3 employees, sorted by dept

-- 5. the first 3 different cities in alphabetical order
`,
      solution: `-- 1
SELECT name, salary FROM employees
WHERE dept = 'IT' AND salary > 50000
ORDER BY salary DESC;

-- 2
SELECT name, city FROM employees
WHERE name LIKE 'S%' OR city = 'Pune'
ORDER BY name;

-- 3
SELECT name FROM employees WHERE salary IS NULL ORDER BY name;

-- 4
SELECT dept, COUNT(*) AS headcount, ROUND(AVG(salary), 2) AS avg_salary, MAX(salary) AS top_salary
FROM employees
GROUP BY dept
HAVING COUNT(*) >= 3
ORDER BY dept;

-- 5
SELECT DISTINCT city FROM employees ORDER BY city LIMIT 3;
`,
      output: `Meena Iyer|78000
Asha Reddy|62000
Arjun Nair|55000
Divya Sharma|Pune
Sneha Patil|Pune
Suresh Babu|Chennai
Suresh Babu
HR|3|48000.0|52000
IT|4|65000.0|78000
Sales|3|39500.0|41000
Bengaluru
Chennai
Hyderabad`,
    },
  },

  // ───────────────────────────── UPDATE_DELETE ─────────────────────────────
  {
    code: 'UPDATE_DELETE',
    title: 'UPDATE, DELETE & Transactions',
    tech: 'sql',
    quiz: {
      questions: [
        {
          q: "With MySQL's safe-updates mode turned off, what happens when you run this?\n```sql\nUPDATE employees SET salary = 50000;\n```",
          options: ["Only the first row is changed", "Every row in the table gets salary 50000", "MySQL refuses to run it, because WHERE is mandatory", "No row changes until you add ORDER BY"],
          answer: 1,
          level: 'easy',
          why: "Without a WHERE clause, UPDATE changes every row. This is one of the most common and costly mistakes, which is why MySQL Workbench turns on safe-updates mode by default.",
        },
        {
          q: "Which command removes the whole table, both its structure and its data?",
          options: ["DELETE FROM t;", "TRUNCATE TABLE t;", "DROP TABLE t;", "REMOVE TABLE t;"],
          answer: 2,
          level: 'easy',
          why: "DROP TABLE deletes the table itself, so it no longer exists. DELETE and TRUNCATE remove the rows but keep the empty table.",
        },
        {
          q: "Which statement undoes the changes made in the current transaction?",
          options: ["COMMIT", "UNDO", "REVERT", "ROLLBACK"],
          answer: 3,
          level: 'easy',
          why: "ROLLBACK cancels every change since the transaction started. COMMIT does the opposite and makes the changes permanent; UNDO and REVERT are not SQL statements.",
        },
        {
          q: "Which UPDATE statement is written correctly?",
          options: ["UPDATE products SET price = 499 WHERE id = 3;", "UPDATE products price = 499 WHERE id = 3;", "SET products price = 499 WHERE id = 3;", "UPDATE SET price = 499 IN products WHERE id = 3;"],
          answer: 0,
          level: 'easy',
          why: "The form is UPDATE table SET column = value WHERE condition. The keyword SET is required, and the table name comes right after UPDATE.",
        },
        {
          q: "In MySQL, autocommit is ON by default. What does that mean?",
          options: ["Changes are saved only when the server shuts down", "You must type COMMIT after every SELECT", "Every table is backed up automatically each night", "Every statement is saved permanently as soon as it runs, unless you start a transaction"],
          answer: 3,
          level: 'easy',
          why: "With autocommit on, each INSERT, UPDATE or DELETE is its own transaction and is committed at once. START TRANSACTION switches this off until you COMMIT or ROLLBACK.",
        },
        {
          q: "products(id, price INT) holds 1 → 100, 2 → 250 and 3 → 400. What are the prices after this?\n```sql\nUPDATE products SET price = price * 1.1 WHERE price < 300;\n```",
          options: ["110, 275, 440", "110, 275, 400", "100, 250, 440", "110, 250, 400"],
          answer: 1,
          level: 'medium',
          why: "Only rows with price below 300 change, and each new price is worked out from its own old price: 100 → 110 and 250 → 275. The 400 row does not match the WHERE.",
        },
        {
          q: "Which statement about TRUNCATE TABLE, compared with DELETE FROM (without WHERE), is true in MySQL?",
          options: ["TRUNCATE can remove only some rows by using a WHERE clause", "TRUNCATE also drops the table structure", "DELETE resets AUTO_INCREMENT, but TRUNCATE does not", "TRUNCATE removes all rows quickly and resets AUTO_INCREMENT, and it cannot take a WHERE clause"],
          answer: 3,
          level: 'medium',
          why: "TRUNCATE empties the table in one go (it is DDL), resets the AUTO_INCREMENT counter and cannot filter rows. DELETE removes rows one by one, can use WHERE, and keeps the counter where it was.",
        },
        {
          q: "The marks column holds 35, 48, 52, NULL, 40 and 90 (six rows). How many rows remain after this?\n```sql\nDELETE FROM results WHERE marks < 45;\n```",
          options: ["2", "3", "4", "5"],
          answer: 2,
          level: 'medium',
          why: "35 and 40 are deleted. NULL < 45 is unknown, not true, so the NULL row is kept, along with 48, 52 and 90. That leaves 4 rows.",
        },
        {
          q: "Account 1 has balance 5000 and account 2 has 2000. What are the balances after this?\n```sql\nSTART TRANSACTION;\nUPDATE accounts SET balance = balance - 1000 WHERE id = 1;\nUPDATE accounts SET balance = balance + 1000 WHERE id = 2;\nROLLBACK;\n```",
          options: ["4000 and 3000", "4000 and 2000", "5000 and 2000", "0 and 0"],
          answer: 2,
          level: 'medium',
          why: "ROLLBACK cancels both updates made since START TRANSACTION, so the balances go back to 5000 and 2000. Had it been COMMIT, they would be 4000 and 3000.",
        },
        {
          q: "orders.customer_id references customers(id) with ON DELETE CASCADE. Customer 1 has 3 orders. What happens?\n```sql\nDELETE FROM customers WHERE id = 1;\n```",
          options: ["Only the customer is deleted; the 3 orders keep customer_id 1", "The DELETE fails, because orders still refer to the customer", "The orders are kept with customer_id set to NULL", "The customer and all 3 of their orders are deleted"],
          answer: 3,
          level: 'medium',
          why: "ON DELETE CASCADE deletes the child rows automatically when the parent row is deleted. Setting them to NULL would need ON DELETE SET NULL instead.",
        },
        {
          q: "The same foreign key is declared with no ON DELETE clause at all (MySQL then behaves as RESTRICT). Customer 1 still has orders. What happens?\n```sql\nDELETE FROM customers WHERE id = 1;\n```",
          options: ["The DELETE fails, because orders still refer to customer 1", "The customer and their orders are deleted", "The orders are kept with customer_id set to NULL", "Only the customer is deleted, leaving the orders pointing at nothing"],
          answer: 0,
          level: 'medium',
          why: "By default MySQL refuses to delete a parent row that child rows still point to, with a foreign key constraint error. You must delete the orders first or use CASCADE.",
        },
        {
          q: "The cart had 4 rows for user 7. How many rows does user 7 have after all four statements?\n```sql\nSTART TRANSACTION;\nDELETE FROM cart WHERE user_id = 7;\nCOMMIT;\nROLLBACK;\n```",
          options: ["4", "0", "2", "4, because ROLLBACK raises an error and restores them"],
          answer: 1,
          level: 'medium',
          why: "COMMIT made the delete permanent and ended the transaction. The later ROLLBACK has nothing left to undo, so the 4 rows stay deleted.",
        },
        {
          q: "A row has a = 1 and b = 2. What are the values after this runs in MySQL?\n```sql\nUPDATE t SET a = b, b = a;\n```",
          options: ["a = 2, b = 2", "a = 2, b = 1", "a = 1, b = 1", "An error, because a column cannot be used on both sides"],
          answer: 0,
          level: 'hard',
          why: "MySQL evaluates single-table SET assignments from left to right, so a becomes 2 first, and then b = a uses the new a (2). Standard SQL databases such as PostgreSQL would swap the values to 2 and 1.",
        },
        {
          q: "In MySQL, is the log row still there after these statements?\n```sql\nSTART TRANSACTION;\nINSERT INTO logs VALUES (1, 'start');\nCREATE TABLE temp_data (id INT);\nROLLBACK;\n```",
          options: ["No, ROLLBACK removes it", "Yes, because CREATE TABLE causes an implicit COMMIT before it runs", "Yes, because INSERT is never part of a transaction", "No, because the ROLLBACK also drops the logs table"],
          answer: 1,
          level: 'hard',
          why: "DDL statements such as CREATE, ALTER and DROP make MySQL commit the open transaction first. The INSERT was committed then, so the later ROLLBACK cannot undo it.",
        },
        {
          q: "The city column holds Pune, Delhi, NULL, Chennai and Pune (five rows). How many rows remain after this?\n```sql\nDELETE FROM students WHERE city <> 'Pune';\n```",
          options: ["1", "2", "3", "5"],
          answer: 2,
          level: 'hard',
          why: "Delhi and Chennai are deleted. For the NULL row, NULL <> 'Pune' is unknown, not true, so it is kept along with the two Pune rows: 3 rows remain.",
        },
      ],
    },
    assignment: {
      type: 'sql',
      title: 'Fix the Shop Inventory',
      difficulty: 'easy',
      points: 100,
      description: "A small Hyderabad store keeps products(product_id, name, category, price, stock) with 8 products in the Stationery, Kitchen and Toys categories. Prices are whole rupees.\n\nMake these changes, in this order:\n\n1. Increase the price of every Stationery product by 10 rupees.\n\n2. The store sold 8 Funskool Puzzles (product_id 5): reduce its stock by 8.\n\n3. Delete every product whose stock is 0.\n\n4. Add a new product: (9, 'Nataraj Pencil Box', 'Stationery', 30, 150).\n\nThen write these queries:\n\n5. product_id, name, price, stock of every product, sorted by product_id.\n\n6. Each category with its total stock, sorted by category.\n\nOutput: the rows of the two SELECTs one after another, columns separated by | (for example 1|Classmate Notebook|70|120), with no header line.",
      hints: [
        "Every UPDATE and DELETE here needs a WHERE clause; without one, all rows change.",
        "An UPDATE can use the old value: SET stock = stock - 8.",
        "Do the price increase before inserting the new product, so the new product keeps its price of 30.",
      ],
      setup: `CREATE TABLE products (
  product_id INT PRIMARY KEY,
  name VARCHAR(50) NOT NULL,
  category VARCHAR(20) NOT NULL,
  price INT NOT NULL,
  stock INT NOT NULL
);
INSERT INTO products VALUES
(1, 'Classmate Notebook', 'Stationery', 60, 120),
(2, 'Reynolds Pen Pack', 'Stationery', 45, 200),
(3, 'Milton Steel Bottle', 'Kitchen', 650, 35),
(4, 'Prestige Tawa', 'Kitchen', 899, 0),
(5, 'Funskool Puzzle', 'Toys', 399, 12),
(6, 'Camlin Geometry Box', 'Stationery', 120, 60),
(7, 'Lego Classic Set', 'Toys', 2499, 0),
(8, 'Pigeon Kettle', 'Kitchen', 1299, 18);`,
      starter: `-- 1. Increase the price of every Stationery product by 10

-- 2. Reduce the stock of product 5 by 8

-- 3. Delete every product whose stock is 0

-- 4. Insert product 9, Nataraj Pencil Box, Stationery, price 30, stock 150

-- 5. product_id, name, price, stock of every product, sorted by product_id

-- 6. each category with its total stock, sorted by category
`,
      solution: `UPDATE products SET price = price + 10 WHERE category = 'Stationery';

UPDATE products SET stock = stock - 8 WHERE product_id = 5;

DELETE FROM products WHERE stock = 0;

INSERT INTO products (product_id, name, category, price, stock)
VALUES (9, 'Nataraj Pencil Box', 'Stationery', 30, 150);

-- 5
SELECT product_id, name, price, stock FROM products ORDER BY product_id;

-- 6
SELECT category, SUM(stock) FROM products GROUP BY category ORDER BY category;
`,
      output: `1|Classmate Notebook|70|120
2|Reynolds Pen Pack|55|200
3|Milton Steel Bottle|650|35
5|Funskool Puzzle|399|4
6|Camlin Geometry Box|130|60
8|Pigeon Kettle|1299|18
9|Nataraj Pencil Box|30|150
Kitchen|53
Stationery|530
Toys|4`,
    },
  },

  // ───────────────────────────── JOINS ─────────────────────────────
  {
    code: 'JOINS',
    title: 'Joins',
    tech: 'sql',
    quiz: {
      questions: [
        {
          q: "What does an INNER JOIN return?",
          options: ["Only the rows that have a match in both tables", "All rows of the left table", "All rows of both tables, matched or not", "Every combination of rows from the two tables"],
          answer: 0,
          level: 'easy',
          why: "INNER JOIN keeps only pairs of rows that satisfy the ON condition. Rows without a partner in the other table are dropped.",
        },
        {
          q: "What does a LEFT JOIN return?",
          options: ["Only the matching rows", "All rows from the left table, with the matching right-table rows, and NULLs where there is no match", "All rows from the right table", "Only the rows that have no match"],
          answer: 1,
          level: 'easy',
          why: "A LEFT JOIN keeps every row of the first (left) table. When no right-table row matches, the right-side columns are filled with NULL.",
        },
        {
          q: "A CROSS JOIN between a sizes table with 4 rows and a colours table with 3 rows returns how many rows?",
          options: ["7", "4", "3", "12"],
          answer: 3,
          level: 'easy',
          why: "A CROSS JOIN pairs every row of one table with every row of the other, so it returns 4 × 3 = 12 rows (the Cartesian product).",
        },
        {
          q: "In an explicit JOIN, which keyword introduces the join condition?",
          options: ["WHERE only", "ON", "HAVING", "GROUP BY"],
          answer: 1,
          level: 'easy',
          why: "The condition that matches rows is written after ON, for example JOIN orders o ON o.customer_id = c.id. WHERE then filters the joined result.",
        },
        {
          q: "What is a self join?",
          options: ["A join that MySQL adds automatically", "A join with no condition at all", "A join of a table with itself, using two different aliases", "A join of exactly three tables"],
          answer: 2,
          level: 'easy',
          why: "A self join treats one table as two, for example employees e and employees m, to match each employee with their manager in the same table.",
        },
        {
          q: "How many rows does this return?\n```sql\n-- customers(id, name): 1 Asha, 2 Ravi, 3 Meena, 4 Kiran\n-- orders(id, customer_id, amount):\n--   101 1 500, 102 1 300, 103 3 700, 104 5 200\nSELECT c.name, o.amount\nFROM customers c\nINNER JOIN orders o ON o.customer_id = c.id;\n```",
          options: ["2", "3", "4", "6"],
          answer: 1,
          level: 'medium',
          why: "Asha matches orders 101 and 102, and Meena matches 103. Ravi and Kiran have no orders, and order 104 points to customer 5, who does not exist, so these are dropped.",
        },
        {
          q: "Using the same customers and orders, how many rows does this return?\n```sql\nSELECT c.name, o.amount\nFROM customers c\nLEFT JOIN orders o ON o.customer_id = c.id;\n```",
          options: ["3", "4", "5", "6"],
          answer: 2,
          level: 'medium',
          why: "Asha appears twice (two orders), Meena once, and Ravi and Kiran once each with NULL amount: 5 rows. Order 104 is not shown, because only the left table keeps unmatched rows.",
        },
        {
          q: "Which query lists the customers who have never placed an order?",
          options: ["SELECT c.name FROM customers c INNER JOIN orders o ON o.customer_id = c.id WHERE o.id IS NULL;", "SELECT c.name FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.id = NULL;", "SELECT c.name FROM customers c WHERE c.id IS NULL;", "SELECT c.name FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.id IS NULL;"],
          answer: 3,
          level: 'medium',
          why: "The LEFT JOIN keeps customers with no order and fills the order columns with NULL, and IS NULL picks out exactly those rows. An INNER JOIN would already have dropped them, and = NULL is never true.",
        },
        {
          q: "MySQL does not support FULL OUTER JOIN. How do you get the same result?",
          options: ["Use a CROSS JOIN", "Combine a LEFT JOIN and a RIGHT JOIN with UNION", "Use INNER JOIN twice", "Use a LEFT JOIN with DISTINCT"],
          answer: 1,
          level: 'medium',
          why: "The LEFT JOIN gives all left rows, the RIGHT JOIN gives all right rows, and UNION puts them together while removing the duplicated matched rows.",
        },
        {
          q: "employees(id, name, manager_id) stores each employee's manager as another row of the same table. Which query shows each employee with their manager's name?",
          options: ["SELECT e.name, m.name FROM employees e JOIN employees m ON e.manager_id = m.id;", "SELECT e.name, m.name FROM employees e JOIN employees m ON e.id = m.id;", "SELECT e.name, m.name FROM employees e JOIN employees m ON e.manager_id = m.manager_id;", "SELECT name, manager_id.name FROM employees;"],
          answer: 0,
          level: 'medium',
          why: "The employee's manager_id must match the manager's id. Joining e.id = m.id just pairs every employee with themselves.",
        },
        {
          q: "customers has 4 rows and orders has 4 rows. How many rows does this return?\n```sql\nSELECT * FROM customers, orders;\n```",
          options: ["4", "8", "16", "0"],
          answer: 2,
          level: 'medium',
          why: "Listing two tables with a comma and no join condition gives a cross join: every customer is paired with every order, 4 × 4 = 16 rows. Forgetting the condition is a classic bug.",
        },
        {
          q: "Using the same customers and orders, how many rows does this return?\n```sql\nSELECT c.name, o.amount\nFROM customers c\nLEFT JOIN orders o ON o.customer_id = c.id\nWHERE o.amount > 400;\n```",
          options: ["1", "2", "4", "5"],
          answer: 1,
          level: 'medium',
          why: "The WHERE runs after the join and removes every row whose amount is not above 400, including the NULL rows for Ravi and Kiran. Only Asha 500 and Meena 700 remain, so the LEFT JOIN acts like an INNER JOIN here.",
        },
        {
          q: "Now the amount condition moves into ON. How many rows does this return?\n```sql\nSELECT c.name, o.amount\nFROM customers c\nLEFT JOIN orders o ON o.customer_id = c.id AND o.amount > 400;\n```",
          options: ["2", "3", "4", "5"],
          answer: 2,
          level: 'hard',
          why: "A condition in ON only decides which orders match; the LEFT JOIN still keeps every customer. Asha (500) and Meena (700) get an amount, and Ravi and Kiran get NULL: 4 rows.",
        },
        {
          q: "students(id, name), courses(id, title) and enrollments(student_id, course_id). Which query lists each student's name with the title of every course they joined?",
          options: ["SELECT s.name, c.title FROM students s JOIN enrollments e ON e.student_id = s.id JOIN courses c ON c.id = e.course_id;", "SELECT s.name, c.title FROM students s JOIN courses c ON c.id = s.id;", "SELECT s.name, c.title FROM students s JOIN enrollments e ON e.student_id = s.id JOIN courses c;", "SELECT s.name, c.title FROM students s, courses c WHERE s.id = c.id;"],
          answer: 0,
          level: 'hard',
          why: "The junction table connects the two sides, so you join students to enrollments and then enrollments to courses, each with its own condition. Matching s.id = c.id compares unrelated numbers.",
        },
        {
          q: "Which query gives the same rows as this one (the columns may come out in a different order)?\n```sql\nSELECT * FROM orders o\nRIGHT JOIN customers c ON o.customer_id = c.id;\n```",
          options: ["SELECT * FROM orders o LEFT JOIN customers c ON o.customer_id = c.id;", "SELECT * FROM orders o INNER JOIN customers c ON o.customer_id = c.id;", "SELECT * FROM customers c CROSS JOIN orders o;", "SELECT * FROM customers c LEFT JOIN orders o ON o.customer_id = c.id;"],
          answer: 3,
          level: 'hard',
          why: "A RIGHT JOIN keeps every row of the right table, here customers. Swapping the tables and using LEFT JOIN keeps every customer in the same way, which is why most teams write only LEFT JOINs.",
        },
      ],
    },
    assignment: {
      type: 'sql',
      title: 'Library Loans Report',
      difficulty: 'medium',
      points: 100,
      description: "A college library has three tables.\n\nmembers(member_id, name, city): 6 members.\n\nbooks(book_id, title, author): 6 books.\n\nloans(loan_id, member_id, book_id, loan_date, return_date): 8 loans. return_date is NULL while the book is still out.\n\nWrite these queries, in this order:\n\n1. For every loan: the member's name, the book title and the loan_date, sorted by loan_id.\n\n2. The books that are out right now (not returned): title and member name, sorted by title.\n\n3. Every member with the number of loans they have taken, including members with no loans (show 0). Show name and count, sorted by count from high to low, then by name.\n\n4. The titles of books that have never been borrowed, sorted by title.\n\nOutput: each query's rows one after another, columns separated by | (for example Asha Reddy|Wings of Fire|2025-06-02), with no header line. Do not use RIGHT JOIN or FULL JOIN.",
      hints: [
        "Query 1 joins all three tables: members to loans, then loans to books.",
        "For query 3 start FROM members and LEFT JOIN loans, then COUNT(l.loan_id), which does not count the NULL row.",
        "For query 4, LEFT JOIN books to loans and keep the rows where the loan side IS NULL.",
      ],
      setup: `CREATE TABLE members (
  member_id INT PRIMARY KEY,
  name VARCHAR(50) NOT NULL,
  city VARCHAR(30)
);
INSERT INTO members VALUES
(1, 'Asha Reddy', 'Hyderabad'),
(2, 'Ravi Kumar', 'Chennai'),
(3, 'Meena Iyer', 'Pune'),
(4, 'Kiran Rao', 'Hyderabad'),
(5, 'Sneha Patil', 'Bengaluru'),
(6, 'Arjun Nair', 'Kochi');

CREATE TABLE books (
  book_id INT PRIMARY KEY,
  title VARCHAR(100) NOT NULL,
  author VARCHAR(60)
);
INSERT INTO books VALUES
(1, 'Wings of Fire', 'A P J Abdul Kalam'),
(2, 'The Guide', 'R K Narayan'),
(3, 'Godan', 'Munshi Premchand'),
(4, 'The White Tiger', 'Aravind Adiga'),
(5, 'Train to Pakistan', 'Khushwant Singh'),
(6, 'Clean Code', 'Robert C Martin');

CREATE TABLE loans (
  loan_id INT PRIMARY KEY,
  member_id INT,
  book_id INT,
  loan_date DATE,
  return_date DATE,
  FOREIGN KEY (member_id) REFERENCES members(member_id),
  FOREIGN KEY (book_id) REFERENCES books(book_id)
);
INSERT INTO loans VALUES
(1, 1, 1, '2025-06-02', '2025-06-12'),
(2, 1, 3, '2025-06-15', NULL),
(3, 2, 2, '2025-06-05', '2025-06-20'),
(4, 3, 1, '2025-06-14', NULL),
(5, 4, 4, '2025-06-01', '2025-06-09'),
(6, 4, 2, '2025-06-18', NULL),
(7, 4, 6, '2025-06-20', '2025-06-28'),
(8, 5, 3, '2025-06-22', '2025-06-30');`,
      starter: `-- 1. member name, book title, loan_date for every loan, sorted by loan_id

-- 2. title and member name of books not yet returned, sorted by title

-- 3. every member with their number of loans (0 if none), sorted by count high to low, then name

-- 4. titles of books never borrowed, sorted by title
`,
      solution: `-- 1
SELECT m.name, b.title, l.loan_date
FROM loans l
JOIN members m ON m.member_id = l.member_id
JOIN books b ON b.book_id = l.book_id
ORDER BY l.loan_id;

-- 2
SELECT b.title, m.name
FROM loans l
JOIN members m ON m.member_id = l.member_id
JOIN books b ON b.book_id = l.book_id
WHERE l.return_date IS NULL
ORDER BY b.title;

-- 3
SELECT m.name, COUNT(l.loan_id) AS loans_taken
FROM members m
LEFT JOIN loans l ON l.member_id = m.member_id
GROUP BY m.member_id, m.name
ORDER BY loans_taken DESC, m.name;

-- 4
SELECT b.title
FROM books b
LEFT JOIN loans l ON l.book_id = b.book_id
WHERE l.loan_id IS NULL
ORDER BY b.title;
`,
      output: `Asha Reddy|Wings of Fire|2025-06-02
Asha Reddy|Godan|2025-06-15
Ravi Kumar|The Guide|2025-06-05
Meena Iyer|Wings of Fire|2025-06-14
Kiran Rao|The White Tiger|2025-06-01
Kiran Rao|The Guide|2025-06-18
Kiran Rao|Clean Code|2025-06-20
Sneha Patil|Godan|2025-06-22
Godan|Asha Reddy
The Guide|Kiran Rao
Wings of Fire|Meena Iyer
Kiran Rao|3
Asha Reddy|2
Meena Iyer|1
Ravi Kumar|1
Sneha Patil|1
Arjun Nair|0
Train to Pakistan`,
    },
  },

  // ───────────────────────────── SUBQUERIES ─────────────────────────────
  {
    code: 'SUBQUERIES',
    title: 'Subqueries',
    tech: 'sql',
    quiz: {
      questions: [
        {
          q: "What is a subquery?",
          options: ["A SELECT query written inside another SQL statement", "A query that is saved permanently as a table", "A query that can read only indexed columns", "Another name for a stored procedure"],
          answer: 0,
          level: 'easy',
          why: "A subquery (inner query) is a SELECT in brackets inside another statement, for example in WHERE, FROM or SELECT. Its result is used by the outer query.",
        },
        {
          q: "Which operator checks whether a subquery returns at least one row?",
          options: ["IN", "ANY", "EXISTS", "HAS"],
          answer: 2,
          level: 'easy',
          why: "EXISTS is true as soon as the subquery finds one row; it does not care what the row contains. IN compares a value against a list of values.",
        },
        {
          q: "What does a scalar subquery return?",
          options: ["Many rows of one column", "Exactly one value: one row and one column", "A whole table with many columns", "Only TRUE or FALSE"],
          answer: 1,
          level: 'easy',
          why: "A scalar subquery gives a single value, such as (SELECT AVG(salary) FROM emp), so it can be used wherever one value is expected, for example after = or >.",
        },
        {
          q: "Which query finds the employees who earn more than the average salary?",
          options: ["SELECT name FROM emp WHERE salary > AVG(salary);", "SELECT name FROM emp HAVING salary > AVG;", "SELECT name, AVG(salary) FROM emp WHERE salary > AVG;", "SELECT name FROM emp WHERE salary > (SELECT AVG(salary) FROM emp);"],
          answer: 3,
          level: 'easy',
          why: "An aggregate cannot be used directly in WHERE, so the average is worked out in a subquery first and then compared with each row's salary.",
        },
        {
          q: "What is a subquery in the FROM clause called?",
          options: ["A correlated subquery", "A trigger", "A derived table, which MySQL requires to have an alias", "A stored view"],
          answer: 2,
          level: 'easy',
          why: "A subquery in FROM acts as a temporary table for the outer query, so it is called a derived table. MySQL gives an error if you do not name it, as in (...) AS d.",
        },
        {
          q: "How many rows does this return?\n```sql\n-- emp(name, dept, salary):\n-- Asha IT 60000, Ravi HR 45000, Meena IT 75000,\n-- Kiran Sales 40000, Divya HR 52000, Arjun IT 52000\nSELECT name FROM emp\nWHERE salary > (SELECT AVG(salary) FROM emp);\n```",
          options: ["1", "2", "3", "4"],
          answer: 1,
          level: 'medium',
          why: "The six salaries add up to 324000, so the average is 54000. Only Asha (60000) and Meena (75000) earn more than that.",
        },
        {
          q: "Using the same emp table, what does this return?\n```sql\nSELECT MAX(salary) FROM emp\nWHERE salary < (SELECT MAX(salary) FROM emp);\n```",
          options: ["75000", "52000", "60000", "45000"],
          answer: 2,
          level: 'medium',
          why: "The subquery finds the top salary, 75000. The outer query takes the highest salary below that, which is the second highest: 60000.",
        },
        {
          q: "students.id holds 1, 2, 3, 4 and enrollments.student_id holds 1, 3, NULL. What does this return?\n```sql\nSELECT id FROM students\nWHERE id NOT IN (SELECT student_id FROM enrollments);\n```",
          options: ["2 and 4", "1 and 3", "2, 4 and NULL", "No rows"],
          answer: 3,
          level: 'medium',
          why: "NOT IN means 'not equal to 1 AND not equal to 3 AND not equal to NULL'. Any comparison with NULL is unknown, so no row ever passes. Use NOT EXISTS, or filter out NULLs in the subquery.",
        },
        {
          q: "Using the same emp table, and departments(dept, location) holding IT Hyderabad, HR Pune, Sales Hyderabad, how many rows does this return?\n```sql\nSELECT name FROM emp\nWHERE dept IN (SELECT dept FROM departments\n               WHERE location = 'Hyderabad');\n```",
          options: ["2", "3", "4", "6"],
          answer: 2,
          level: 'medium',
          why: "The subquery returns IT and Sales. The emp table has three IT employees and one Sales employee, so 4 names come back.",
        },
        {
          q: "What makes a subquery correlated?",
          options: ["It refers to a column of the outer query, so it is evaluated again for each outer row", "It always runs once, before the outer query starts", "It must be written in the FROM clause", "It can return only a column named id"],
          answer: 0,
          level: 'medium',
          why: "A correlated subquery uses a value from the current outer row, such as e.dept, so its result changes from row to row. A normal subquery does not depend on the outer query.",
        },
        {
          q: "Using the same emp table, which names does this return?\n```sql\nSELECT name FROM emp e\nWHERE salary = (SELECT MAX(salary) FROM emp\n                WHERE dept = e.dept);\n```",
          options: ["Meena only", "Meena, Divya and Kiran", "Meena, Divya, Arjun and Kiran", "Asha, Ravi and Kiran"],
          answer: 1,
          level: 'medium',
          why: "For each employee, the subquery finds the top salary in that employee's own department: IT 75000 (Meena), HR 52000 (Divya), Sales 40000 (Kiran). Arjun earns 52000 but is in IT, where the top is 75000.",
        },
        {
          q: "The IT department has three employees. What happens in MySQL?\n```sql\nSELECT name FROM emp\nWHERE salary = (SELECT salary FROM emp WHERE dept = 'IT');\n```",
          options: ["It returns the three IT employees", "It compares only with the first IT salary", "It returns no rows and no error", "It fails with the error 'Subquery returns more than 1 row'"],
          answer: 3,
          level: 'medium',
          why: "= expects a single value, but the subquery gives three. Use IN instead of = when the subquery can return several rows.",
        },
        {
          q: "orders.customer_id may contain NULLs. Which query safely lists the customers who have never ordered?",
          options: ["SELECT name FROM customers c WHERE id NOT IN (SELECT customer_id FROM orders);", "SELECT name FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);", "SELECT name FROM customers c WHERE id <> (SELECT customer_id FROM orders);", "SELECT name FROM customers c WHERE EXISTS (SELECT 1 FROM orders WHERE customer_id IS NULL);"],
          answer: 1,
          level: 'hard',
          why: "NOT EXISTS checks for a matching order for each customer and is not affected by NULLs. NOT IN returns nothing once a NULL is in the list, and <> with a many-row subquery is an error.",
        },
        {
          q: "Using the same emp table, which departments does this return?\n```sql\nSELECT dept, avg_sal\nFROM (SELECT dept, AVG(salary) AS avg_sal\n      FROM emp GROUP BY dept) AS d\nWHERE avg_sal > 50000;\n```",
          options: ["IT only", "IT and HR", "IT, HR and Sales", "No rows"],
          answer: 0,
          level: 'hard',
          why: "The derived table gives IT 62333.33, HR 48500 and Sales 40000. Only IT is above 50000. HR is a tempting answer because Divya earns 52000, but the department's average is 48500.",
        },
        {
          q: "Query A: SELECT c.name FROM customers c JOIN orders o ON o.customer_id = c.id;\nQuery B: SELECT name FROM customers WHERE id IN (SELECT customer_id FROM orders);\nWhy can A show a customer several times while B shows each customer once?",
          options: ["The join gives one row per matching order, while IN only checks membership, so each customer appears once", "IN deletes duplicate rows from the customers table itself", "A JOIN always repeats rows by mistake and should be avoided", "B leaves out customers who have more than one order"],
          answer: 0,
          level: 'hard',
          why: "A customer with three orders makes three rows in a join. IN just asks 'is this id in the list?', so it is true once per customer. A join needs DISTINCT to give the same result.",
        },
      ],
    },
    assignment: {
      type: 'sql',
      title: 'Salary Insights with Subqueries',
      difficulty: 'medium',
      points: 100,
      description: "A company has departments(dept_id, dept_name, city) with 5 departments and employees(emp_id, name, dept_id, salary) with 10 employees. One department has no employees yet.\n\nWrite these queries using subqueries (not joins), in this order:\n\n1. The name and salary of employees who earn more than the company average, highest salary first, then by name.\n\n2. The names of employees who work in a department located in Hyderabad, sorted by name. Use IN with a subquery.\n\n3. The second highest salary in the company, as a single value.\n\n4. The highest-paid employee(s) of each department: dept_id, name, salary, sorted by dept_id and then name. Use a correlated subquery. If two people share the top salary of a department, show both.\n\n5. The names of departments that have no employees, sorted by dept_name. Use NOT EXISTS.\n\nOutput: each query's rows one after another, columns separated by | (for example Arjun Nair|91000), with no header line.",
      hints: [
        "Query 1: WHERE salary > (SELECT AVG(salary) FROM employees).",
        "Query 3: the highest salary that is less than the highest salary.",
        "Query 4: WHERE salary = (SELECT MAX(salary) FROM employees WHERE dept_id = e.dept_id), with e as the outer alias.",
      ],
      setup: `CREATE TABLE departments (
  dept_id INT PRIMARY KEY,
  dept_name VARCHAR(30) NOT NULL,
  city VARCHAR(30)
);
INSERT INTO departments VALUES
(10, 'Engineering', 'Hyderabad'),
(20, 'Sales', 'Mumbai'),
(30, 'HR', 'Pune'),
(40, 'Support', 'Hyderabad'),
(50, 'Legal', 'Delhi');

CREATE TABLE employees (
  emp_id INT PRIMARY KEY,
  name VARCHAR(50) NOT NULL,
  dept_id INT,
  salary INT,
  FOREIGN KEY (dept_id) REFERENCES departments(dept_id)
);
INSERT INTO employees VALUES
(1, 'Asha Reddy', 10, 82000),
(2, 'Ravi Kumar', 10, 64000),
(3, 'Meena Iyer', 20, 58000),
(4, 'Kiran Rao', 20, 47000),
(5, 'Sneha Patil', 30, 52000),
(6, 'Arjun Nair', 10, 91000),
(7, 'Divya Sharma', 40, 36000),
(8, 'Farhan Ali', 40, 41000),
(9, 'Lakshmi Devi', 20, 58000),
(10, 'Vikram Singh', 30, 45000);`,
      starter: `-- 1. name and salary of employees earning more than the company average, highest first, then by name

-- 2. names of employees in departments located in Hyderabad (IN + subquery), sorted by name

-- 3. the second highest salary

-- 4. dept_id, name, salary of the highest-paid employee(s) in each department (correlated subquery), sorted by dept_id then name

-- 5. names of departments with no employees (NOT EXISTS), sorted by dept_name
`,
      solution: `-- 1
SELECT name, salary FROM employees
WHERE salary > (SELECT AVG(salary) FROM employees)
ORDER BY salary DESC, name;

-- 2
SELECT name FROM employees
WHERE dept_id IN (SELECT dept_id FROM departments WHERE city = 'Hyderabad')
ORDER BY name;

-- 3
SELECT MAX(salary) FROM employees
WHERE salary < (SELECT MAX(salary) FROM employees);

-- 4
SELECT e.dept_id, e.name, e.salary FROM employees e
WHERE e.salary = (SELECT MAX(salary) FROM employees WHERE dept_id = e.dept_id)
ORDER BY e.dept_id, e.name;

-- 5
SELECT d.dept_name FROM departments d
WHERE NOT EXISTS (SELECT 1 FROM employees e WHERE e.dept_id = d.dept_id)
ORDER BY d.dept_name;
`,
      output: `Arjun Nair|91000
Asha Reddy|82000
Ravi Kumar|64000
Lakshmi Devi|58000
Meena Iyer|58000
Arjun Nair
Asha Reddy
Divya Sharma
Farhan Ali
Ravi Kumar
82000
10|Arjun Nair|91000
20|Lakshmi Devi|58000
20|Meena Iyer|58000
30|Sneha Patil|52000
40|Farhan Ali|41000
Legal`,
    },
  },

  // ───────────────────────────── INDEXES_VIEWS ─────────────────────────────
  {
    code: 'INDEXES_VIEWS',
    title: 'Indexes & Views',
    tech: 'sql',
    quiz: {
      questions: [
        {
          q: "What is the main purpose of an index?",
          options: ["To find rows faster without reading the whole table", "To keep a backup copy of the table", "To make foreign keys optional", "To compress the table so it uses less disk"],
          answer: 0,
          level: 'easy',
          why: "An index is a sorted structure that points to rows, like the index at the back of a book, so the database can jump to matching rows instead of scanning everything.",
        },
        {
          q: "Which statement creates an index on the email column of users?",
          options: ["ADD INDEX users.email;", "CREATE INDEX idx_email ON users (email);", "CREATE INDEX ON users = email;", "INDEX users (email) CREATE;"],
          answer: 1,
          level: 'easy',
          why: "The form is CREATE INDEX index_name ON table (column). The index gets a name so you can drop it later.",
        },
        {
          q: "What is a view?",
          options: ["A physical copy of a table, refreshed every night", "An index that covers many columns", "A virtual table defined by a saved SELECT query", "A backup of the whole database"],
          answer: 2,
          level: 'easy',
          why: "A view stores only the query, not the data. Each time you select from the view, the query runs against the current tables.",
        },
        {
          q: "Which command removes a view named top_students?",
          options: ["DELETE VIEW top_students;", "REMOVE VIEW top_students;", "TRUNCATE VIEW top_students;", "DROP VIEW top_students;"],
          answer: 3,
          level: 'easy',
          why: "Views, like tables, are removed with DROP: DROP VIEW top_students. The underlying tables and their data are not affected.",
        },
        {
          q: "Which keyword, placed before a SELECT, shows how MySQL plans to run it, including which index it will use?",
          options: ["SHOW PLAN", "ANALYZE INDEX", "EXPLAIN", "TRACE QUERY"],
          answer: 2,
          level: 'easy',
          why: "EXPLAIN SELECT ... shows the execution plan: the tables read, the possible and chosen indexes (key) and an estimate of rows examined.",
        },
        {
          q: "A table has a composite index on (city, age). Which query can use this index best?",
          options: ["SELECT * FROM users WHERE age = 25;", "SELECT * FROM users WHERE city = 'Pune' AND age = 25;", "SELECT * FROM users WHERE age > 20 AND name = 'Ravi';", "SELECT * FROM users WHERE name = 'Ravi';"],
          answer: 1,
          level: 'medium',
          why: "A composite index is sorted by city first and by age within each city (the leftmost-prefix rule). A search on city, or city and age, can use it; a search on age alone cannot use it efficiently.",
        },
        {
          q: "Why should you NOT add an index on every column?",
          options: ["Every index must be updated on each INSERT, UPDATE and DELETE, which slows writes and uses extra disk space", "Indexes make every SELECT slower", "MySQL allows only one index per table", "Indexes delete duplicate rows from the table"],
          answer: 0,
          level: 'medium',
          why: "Indexes speed up reads but cost something on every write, because each index has to be kept in order. Index the columns you actually search, join or sort on.",
        },
        {
          q: "What happens on the second INSERT?\n```sql\nCREATE UNIQUE INDEX idx_phone ON users (phone);\nINSERT INTO users (id, phone) VALUES (1, '9848011111');\nINSERT INTO users (id, phone) VALUES (2, '9848011111');\n```",
          options: ["It succeeds, because the ids are different", "It succeeds, but phone is set to NULL", "It fails with a duplicate entry error for the index", "It replaces the first row"],
          answer: 2,
          level: 'medium',
          why: "A UNIQUE index both speeds up lookups and forbids duplicate values in that column, so the second row with the same phone number is rejected.",
        },
        {
          q: "emp had 3 IT employees before these statements. What does the last SELECT return?\n```sql\nCREATE VIEW it_staff AS\n  SELECT name, salary FROM emp WHERE dept = 'IT';\nINSERT INTO emp (name, dept, salary) VALUES ('Nikhil', 'IT', 48000);\nSELECT COUNT(*) FROM it_staff;\n```",
          options: ["3", "4", "0", "An error, because a view cannot be counted"],
          answer: 1,
          level: 'medium',
          why: "A view does not keep a copy of the data; its query runs each time you use it. So the new IT employee is counted, giving 4.",
        },
        {
          q: "HR wants trainers to see employee names and departments, but not salaries. What is the best approach?",
          options: ["Copy the table every night without the salary column", "Add an index on the salary column", "Ask the trainers not to select the salary column", "Create a view with only name and dept, and grant the trainers access to the view instead of the table"],
          answer: 3,
          level: 'medium',
          why: "A view can expose only some columns (or rows), and permissions can be given on the view alone. A nightly copy goes out of date, and asking nicely is not security.",
        },
        {
          q: "MySQL (InnoDB) indexes are usually B-trees. Why does that make WHERE id = 500000 fast on a table of a million rows?",
          options: ["It keeps the whole table in memory at all times", "It turns every column into a single hash number", "The tree is sorted and balanced, so it reaches the row in a few steps instead of reading every row", "It sorts the whole table again before each query"],
          answer: 2,
          level: 'medium',
          why: "A balanced, sorted tree narrows the search at each level, so even millions of rows need only a few page reads. Being sorted also helps with ranges and ORDER BY.",
        },
        {
          q: "There is an index on the name column. Which condition can NOT use it to jump to the matching rows?",
          options: ["WHERE name = 'Ravi'", "WHERE name LIKE 'Ra%'", "WHERE name LIKE '%vi'", "WHERE name > 'M'"],
          answer: 2,
          level: 'medium',
          why: "The index is sorted by the start of the name. A pattern that begins with % could match anywhere in that order, so MySQL has to check every row. 'Ra%' fixes the start, so the index helps.",
        },
        {
          q: "Which of these views can usually be used in an UPDATE statement in MySQL?",
          options: ["CREATE VIEW v AS SELECT id, name, city FROM students WHERE city = 'Pune';", "CREATE VIEW v AS SELECT city, COUNT(*) AS n FROM students GROUP BY city;", "CREATE VIEW v AS SELECT DISTINCT city FROM students;", "CREATE VIEW v AS SELECT city FROM students UNION SELECT city FROM teachers;"],
          answer: 0,
          level: 'hard',
          why: "A view is updatable when each of its rows maps to exactly one row of one base table. GROUP BY, DISTINCT, aggregates and UNION break that link, so MySQL cannot tell which row to change.",
        },
        {
          q: "EXPLAIN shows type = ALL and key = NULL for a query. What does that mean?",
          options: ["MySQL is using all the indexes of the table", "MySQL is scanning the full table without using any index", "The query returns all the rows of the table", "The query result came from the cache"],
          answer: 1,
          level: 'hard',
          why: "type ALL is a full table scan, and key NULL means no index was chosen. On a large table this is a sign that a suitable index is missing or cannot be used.",
        },
        {
          q: "There is an index on joined_on (a DATE column). Which statement is true about these two conditions?\n```sql\n-- A\nWHERE YEAR(joined_on) = 2024\n-- B\nWHERE joined_on >= '2024-01-01' AND joined_on < '2025-01-01'\n```",
          options: ["Both use the index in exactly the same way", "Only A can use the index", "Neither can use an index on a DATE column", "B can use the index; A wraps the column in a function, so the index cannot be used directly"],
          answer: 3,
          level: 'hard',
          why: "The index is sorted by joined_on itself, not by YEAR(joined_on), so A must compute YEAR for every row. B compares the raw column with a range, which the index can find directly.",
        },
      ],
    },
    assignment: {
      type: 'sql',
      title: 'Views and Indexes for the Batch Portal',
      difficulty: 'medium',
      points: 100,
      description: "A training institute has students(student_id, name, city, batch) with 8 students in batches JFS-01 and JFS-02, and marks(student_id, subject, score) with each student's Java, SQL and React scores (24 rows).\n\nDo the following, in this order:\n\n1. Create an index idx_marks_student on marks(student_id).\n\n2. Create a composite index idx_students_city_batch on students(city, batch).\n\n3. Create a view student_totals with the columns student_id, name, batch, total (the sum of the student's scores) and average (ROUND(AVG(score), 2)).\n\n4. From the view: name, total, average, sorted by total from high to low, then by name.\n\n5. From the view: each batch with the number of students whose average is 70 or more, sorted by batch.\n\n6. Create a view pune_students with student_id, name, batch of the students from Pune, then select the names from that view, sorted by name.\n\nOutput: the rows of the three SELECTs one after another, columns separated by | (for example Meena Iyer|258|86.0), with no header line. The runner prints a whole average as 86.0.",
      hints: [
        "A view is created with CREATE VIEW name AS SELECT ...; afterwards you select from it like a table.",
        "student_totals needs a join of students and marks and a GROUP BY on the student.",
        "Creating an index prints nothing; only the SELECTs produce output.",
      ],
      setup: `CREATE TABLE students (
  student_id INT PRIMARY KEY,
  name VARCHAR(50) NOT NULL,
  city VARCHAR(30),
  batch VARCHAR(10)
);
INSERT INTO students VALUES
(1, 'Asha Reddy', 'Hyderabad', 'JFS-01'),
(2, 'Ravi Kumar', 'Pune', 'JFS-01'),
(3, 'Meena Iyer', 'Chennai', 'JFS-02'),
(4, 'Kiran Rao', 'Pune', 'JFS-02'),
(5, 'Sneha Patil', 'Pune', 'JFS-01'),
(6, 'Arjun Nair', 'Hyderabad', 'JFS-02'),
(7, 'Divya Sharma', 'Chennai', 'JFS-01'),
(8, 'Farhan Ali', 'Pune', 'JFS-02');

CREATE TABLE marks (
  student_id INT,
  subject VARCHAR(20),
  score INT,
  FOREIGN KEY (student_id) REFERENCES students(student_id)
);
INSERT INTO marks VALUES
(1, 'Java', 82), (1, 'SQL', 76), (1, 'React', 90),
(2, 'Java', 58), (2, 'SQL', 64), (2, 'React', 61),
(3, 'Java', 91), (3, 'SQL', 88), (3, 'React', 79),
(4, 'Java', 67), (4, 'SQL', 72), (4, 'React', 70),
(5, 'Java', 74), (5, 'SQL', 81), (5, 'React', 69),
(6, 'Java', 55), (6, 'SQL', 49), (6, 'React', 62),
(7, 'Java', 88), (7, 'SQL', 70), (7, 'React', 75),
(8, 'Java', 72), (8, 'SQL', 68), (8, 'React', 77);`,
      starter: `-- 1. Create the index idx_marks_student on marks(student_id)

-- 2. Create the composite index idx_students_city_batch on students(city, batch)

-- 3. Create the view student_totals: student_id, name, batch, total, average (rounded to 2 decimals)

-- 4. From the view: name, total, average, sorted by total high to low, then name

-- 5. From the view: each batch with the number of students whose average is 70 or more, sorted by batch

-- 6. Create the view pune_students (student_id, name, batch of Pune students), then select its names sorted by name
`,
      solution: `CREATE INDEX idx_marks_student ON marks (student_id);

CREATE INDEX idx_students_city_batch ON students (city, batch);

CREATE VIEW student_totals AS
SELECT s.student_id, s.name, s.batch,
       SUM(m.score) AS total,
       ROUND(AVG(m.score), 2) AS average
FROM students s
JOIN marks m ON m.student_id = s.student_id
GROUP BY s.student_id, s.name, s.batch;

-- 4
SELECT name, total, average FROM student_totals ORDER BY total DESC, name;

-- 5
SELECT batch, COUNT(*) FROM student_totals
WHERE average >= 70
GROUP BY batch
ORDER BY batch;

-- 6
CREATE VIEW pune_students AS
SELECT student_id, name, batch FROM students WHERE city = 'Pune';

SELECT name FROM pune_students ORDER BY name;
`,
      output: `Meena Iyer|258|86.0
Asha Reddy|248|82.67
Divya Sharma|233|77.67
Sneha Patil|224|74.67
Farhan Ali|217|72.33
Kiran Rao|209|69.67
Ravi Kumar|183|61.0
Arjun Nair|166|55.33
JFS-01|3
JFS-02|2
Farhan Ali
Kiran Rao
Ravi Kumar
Sneha Patil`,
    },
  },
];
