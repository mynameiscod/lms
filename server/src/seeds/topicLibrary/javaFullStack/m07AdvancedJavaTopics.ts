import { LibTopic } from '../types';

export const advancedJavaTopics: LibTopic[] = [
  // ───────────────────────────── JDBC BASICS ─────────────────────────────
  {
    code: 'JDBC_BASICS',
    title: 'JDBC Architecture, Drivers & Connections',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What is JDBC?",
          options: ["A standard Java API for connecting to relational databases and running SQL on them", "A database that comes built into the JDK", "A tool that turns Java classes into tables automatically", "A web server used to run Java programs"],
          answer: 0,
          level: 'easy',
          why: "JDBC (Java Database Connectivity) is a set of interfaces in java.sql that lets Java code talk to any relational database through a driver. It is not a database itself, and mapping classes to tables is what ORM tools like Hibernate do.",
        },
        {
          q: "Which JDBC driver type is used in almost every project today?",
          options: ["Type 1, the JDBC-ODBC bridge", "Type 4, the pure Java (thin) driver that talks the database's own network protocol", "Type 2, the native-API driver that needs C libraries on every machine", "Type 3, the network driver that goes through a middleware server"],
          answer: 1,
          level: 'easy',
          why: "A Type 4 driver is a single JAR written fully in Java, so it works on any machine with no extra installation. MySQL Connector/J, the PostgreSQL driver and Oracle's thin driver are all Type 4; the JDBC-ODBC bridge was removed in Java 8.",
        },
        {
          q: "Which call is the classic way to open a database connection in plain JDBC?",
          options: ["new Connection(url, user, password)", "Driver.connect(url)", "DriverManager.getConnection(url, user, password)", "Database.open(url, user, password)"],
          answer: 2,
          level: 'easy',
          why: "DriverManager.getConnection finds a registered driver that understands the URL and returns a Connection. Connection is an interface, so you can never write new Connection(...).",
        },
        {
          q: "Which is a correct JDBC URL for a MySQL database named college running on your own machine on the default port?",
          options: ["mysql://localhost:3306/college", "jdbc:mysql:localhost/college:3306", "http://localhost:3306/college", "jdbc:mysql://localhost:3306/college"],
          answer: 3,
          level: 'easy',
          why: "A JDBC URL starts with jdbc:, then the sub-protocol (mysql), then //host:port/database. Without the jdbc: prefix DriverManager will not find a driver for it.",
        },
        {
          q: "Which checked exception do most JDBC methods (getConnection, executeQuery, close) declare?",
          options: ["SQLException", "IOException", "DatabaseException", "ClassCastException"],
          answer: 0,
          level: 'easy',
          why: "Almost every method in java.sql declares throws SQLException, so you must catch it or declare it. There is no DatabaseException in the JDK, and IOException is for files and streams.",
        },
        {
          q: "With a JDBC 4 driver JAR on the classpath, what is true about the line Class.forName(\"com.mysql.cj.jdbc.Driver\")?",
          options: ["It is required, otherwise getConnection always fails", "It is optional, because JDBC 4 drivers register themselves automatically through the service file inside the JAR", "It creates the database if it does not exist", "It opens a connection and keeps it ready"],
          answer: 1,
          level: 'medium',
          why: "Since JDBC 4.0, DriverManager uses Java's ServiceLoader to load every driver listed in META-INF/services/java.sql.Driver of the JARs on the classpath. Class.forName only loads the driver class; it never connects or creates anything.",
        },
        {
          q: "Your console app should use an SQLite database file named students.db in the current folder. Which URL is correct?",
          options: ["jdbc:sqlite://localhost/students.db", "sqlite:students.db", "jdbc:sqlite:students.db", "jdbc:sqlite:3306/students"],
          answer: 2,
          level: 'medium',
          why: "SQLite is a file database with no server, so the URL is just jdbc:sqlite: followed by the file path. There is no host or port, and the file is created if it does not exist.",
        },
        {
          q: "Your program fails with \"java.sql.SQLException: No suitable driver found for jdbc:mysql://localhost:3306/college\". What is the most likely cause?",
          options: ["The table does not exist", "The password is wrong", "The SQL query has a syntax error", "The MySQL driver JAR is not on the classpath (or the URL prefix is mistyped)"],
          answer: 3,
          level: 'medium',
          why: "\"No suitable driver\" means no registered driver accepted the URL, which happens when the driver JAR is missing or the URL is wrong. A wrong password gives an \"Access denied\" error from the database instead.",
        },
        {
          q: "What is printed?\n```java\nclass Res implements AutoCloseable {\n    String n;\n    Res(String n) { this.n = n; System.out.println(\"open \" + n); }\n    public void close() { System.out.println(\"close \" + n); }\n}\n// in main:\ntry (Res a = new Res(\"A\"); Res b = new Res(\"B\")) {\n    System.out.println(\"body\");\n}\n```",
          options: ["open A, open B, body, close B, close A (each on its own line)", "open A, open B, body, close A, close B (each on its own line)", "open A, open B, body (each on its own line)", "open A, body, close A, open B, close B (each on its own line)"],
          answer: 0,
          level: 'medium',
          why: "Try-with-resources closes resources in the reverse order they were opened, so B closes before A. This is exactly why a ResultSet closes before its Statement and the Statement before its Connection.",
        },
        {
          q: "Why should a Connection be opened inside try-with-resources?",
          options: ["It makes the connection faster", "Connection implements AutoCloseable, so it is closed automatically even when an exception is thrown", "It stops SQLException from ever happening", "It is the only way to use DriverManager"],
          answer: 1,
          level: 'medium',
          why: "Every resource declared in the try header is closed when the block ends, normally or by an exception. It does not stop SQLException; you still catch it.",
        },
        {
          q: "What is the problem with this code?\n```java\nConnection con = DriverManager.getConnection(url, user, pass);\nStatement st = con.createStatement();\nst.executeUpdate(\"DELETE FROM temp_log\");\ncon.close();\n```",
          options: ["createStatement needs the SQL as an argument", "executeUpdate cannot run a DELETE", "If executeUpdate throws an exception, con.close() never runs and the connection leaks", "close() must be called before executeUpdate"],
          answer: 2,
          level: 'medium',
          why: "close() is only reached when nothing fails. In a long-running app the leaked connections pile up until the database refuses new ones; try-with-resources fixes this. executeUpdate is the right method for DELETE.",
        },
        {
          q: "Which SQLException method gives the standard five-character code (like \"23000\" for a constraint violation) that is the same across databases?",
          options: ["getErrorCode()", "getMessage()", "getCause()", "getSQLState()"],
          answer: 3,
          level: 'medium',
          why: "getSQLState() returns the standard SQLSTATE code. getErrorCode() returns the vendor's own number (for example 1062 in MySQL for a duplicate key), which changes from database to database.",
        },
        {
          q: "Connection, Statement and ResultSet in java.sql are interfaces. When you call DriverManager.getConnection(...), what object do you actually get back?",
          options: ["An object of a class from the driver JAR (for example MySQL's own connection class) that implements Connection", "An object of a class named Connection inside the JDK", "A null value until you call connect()", "A proxy created by the compiler at build time"],
          answer: 0,
          level: 'hard',
          why: "The JDK only defines the interfaces; each database vendor ships classes that implement them. Your code depends on the interface, which is why you can switch from MySQL to PostgreSQL by changing the driver JAR and URL.",
        },
        {
          q: "What is printed?\n```java\nclass Res implements AutoCloseable {\n    String n;\n    Res(String n) { this.n = n; System.out.println(\"open \" + n); }\n    public void close() { System.out.println(\"close \" + n); }\n}\n// in main:\ntry (Res a = new Res(\"A\")) {\n    System.out.println(\"body\");\n    throw new RuntimeException(\"x\");\n} catch (RuntimeException e) {\n    System.out.println(\"caught \" + e.getMessage());\n}\n```",
          options: ["open A, body, caught x, close A (each on its own line)", "open A, body, close A, caught x (each on its own line)", "open A, body, caught x (each on its own line)", "open A, close A, body, caught x (each on its own line)"],
          answer: 1,
          level: 'hard',
          why: "The resource is closed as soon as the try block ends, before the catch block runs. So by the time you are in catch, a Connection declared in the try header is already closed.",
        },
        {
          q: "A busy web application opens a new connection with DriverManager.getConnection for every request. Why do real projects use a connection pool (a DataSource such as HikariCP) instead?",
          options: ["DriverManager cannot connect to MySQL from a web app", "A pool removes the need to close connections", "Opening a real connection is slow (network handshake and login), so a pool keeps some open and reuses them; close() returns the connection to the pool", "A pool lets one connection run unlimited queries at the same time"],
          answer: 2,
          level: 'hard',
          why: "Creating a physical connection can take tens of milliseconds, which is wasted on every request. With a pool you still call close(), but it hands the connection back for reuse instead of really closing it.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'Student Records Console App with JDBC',
      difficulty: 'easy',
      points: 100,
      description: `Build a small menu-driven console application that stores student records in a real database using plain JDBC. You may use SQLite (easiest, no server) or MySQL.

Features:

1. On start, connect to the database with DriverManager.getConnection and print "Connected to <database product name>" using con.getMetaData().getDatabaseProductName().

2. Create the table student (id INTEGER PRIMARY KEY, name VARCHAR(60) NOT NULL, email VARCHAR(80) UNIQUE, course VARCHAR(40)) if it does not already exist.

3. Show a menu: 1. Add student  2. List all students  3. Exit. Repeat until the user picks Exit.

4. "Add student" reads name, email and course from the keyboard and inserts one row, then prints "Saved".

5. "List all students" prints every row as a neat table (id, name, email, course), or "No students yet" when the table is empty.

6. If an insert fails (for example a duplicate email), catch the SQLException and print a friendly message with e.getSQLState() and e.getMessage(). The program must keep running.

Constraints: keep the URL, user and password in one place (a constants class or a db.properties file). Close every Connection, Statement and ResultSet with try-with-resources; no close() calls in finally blocks. Use a build tool (Maven or Gradle) or a lib folder for the driver JAR and explain which in the README.

Done means: a fresh clone builds and runs with the README steps, the table is created on first run, students added in one run are still listed after you restart the program, and a duplicate email shows the friendly error instead of a stack trace.`,
      deliverables: [
        'GitHub repository link with the source code',
        'README with the database used, how the driver is added, and exact build and run steps',
        'The SQL script that creates the student table',
        'Screenshots of: adding two students, listing them, restarting and listing again, and the duplicate-email error message',
      ],
      rubric: [
        { criterion: 'Connection and table setup', description: 'Correct JDBC URL, connects with DriverManager, prints the product name, creates the table only if missing.', points: 25 },
        { criterion: 'Insert and list work', description: 'Rows are saved and listed correctly, data survives a restart, empty table handled.', points: 30 },
        { criterion: 'Resource handling', description: 'Every Connection, Statement and ResultSet is closed with try-with-resources; settings kept in one place.', points: 20 },
        { criterion: 'Error handling', description: 'SQLException is caught with a clear message showing SQLState; the menu keeps running.', points: 15 },
        { criterion: 'README and code quality', description: 'Clear setup steps, sensible class and method names, no copy-pasted blocks.', points: 10 },
      ],
      hints: [
        'For SQLite add the org.xerial:sqlite-jdbc dependency; for MySQL add com.mysql:mysql-connector-j.',
        'CREATE TABLE IF NOT EXISTS works in both SQLite and MySQL, so you can run it every time the app starts.',
        'Put the menu loop in main and give each menu option its own method, each opening its own connection in try-with-resources.',
      ],
    },
  },

  // ───────────────────────── STATEMENTS & RESULTSET ─────────────────────────
  {
    code: 'JDBC_STATEMENTS',
    title: 'Statement, PreparedStatement & ResultSet',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What is the main reason to use PreparedStatement instead of Statement when the SQL includes values typed by the user?",
          options: ["PreparedStatement can only run SELECT queries", "The values are sent separately through ? placeholders, so user input can never change the SQL itself (no SQL injection)", "PreparedStatement does not need a Connection", "Statement cannot run on MySQL"],
          answer: 1,
          level: 'easy',
          why: "With placeholders the SQL is fixed first and the values are bound later as pure data, so a quote in the input cannot break out of the string. PreparedStatement runs any SQL, not just SELECT.",
        },
        {
          q: "In the SQL \"INSERT INTO course(name, fee) VALUES (?, ?)\", what index do you pass to set the first ? placeholder?",
          options: ["0", "-1", "1", "It depends on the column name"],
          answer: 2,
          level: 'easy',
          why: "JDBC indexes start at 1, both for placeholders (setString(1, ...)) and for ResultSet columns (getString(1)). Using 0 throws an SQLException.",
        },
        {
          q: "Which method should you call to run a SELECT query and read the rows?",
          options: ["executeUpdate()", "executeBatch()", "commit()", "executeQuery()"],
          answer: 3,
          level: 'easy',
          why: "executeQuery() runs a SELECT and returns a ResultSet. executeUpdate() is for INSERT, UPDATE, DELETE and DDL, and returns a row count.",
        },
        {
          q: "What does executeUpdate() return after running an UPDATE statement?",
          options: ["An int: the number of rows that were changed", "A ResultSet with the changed rows", "A boolean: true if it worked", "Nothing, its return type is void"],
          answer: 0,
          level: 'easy',
          why: "executeUpdate returns the number of affected rows, which is useful to check that the record you meant to change really existed (0 means nothing matched).",
        },
        {
          q: "Where is the ResultSet cursor right after executeQuery() returns?",
          options: ["On the first row", "Before the first row; you must call next() to move to the first row", "On the last row", "On the column headers row, which you skip with skip()"],
          answer: 1,
          level: 'easy',
          why: "The cursor starts before the first row. Each next() moves one row ahead and returns false when there are no more rows, which is why we write while (rs.next()).",
        },
        {
          q: "Which line creates the SQL injection risk?\n```java\nString name = request.getParameter(\"name\");                        // line 1\nString sql = \"SELECT * FROM users WHERE name = '\" + name + \"'\";   // line 2\nStatement st = con.createStatement();                             // line 3\nResultSet rs = st.executeQuery(sql);                              // line 4\n```",
          options: ["Line 1", "Line 3", "Line 2", "Line 4"],
          answer: 2,
          level: 'medium',
          why: "Line 2 glues the user's text straight into the SQL, so the text can change the meaning of the query. Line 4 only runs what line 2 built; the fix is a PreparedStatement with WHERE name = ?.",
        },
        {
          q: "A login query is built as \"SELECT * FROM users WHERE name = '\" + name + \"'\" and a user types this as the name:\n```text\n' OR '1'='1\n```\nWhat happens?",
          options: ["The query fails with a syntax error and nothing is returned", "Only the user named ' OR '1'='1 is returned", "The users table is deleted", "The WHERE becomes name = '' OR '1'='1', which is true for every row, so all users are returned"],
          answer: 3,
          level: 'medium',
          why: "The quotes in the input close the string and add an OR condition that is always true. With a PreparedStatement the same text would just be searched as a strange name and match nothing.",
        },
        {
          q: "What is wrong with this code?\n```java\nPreparedStatement ps = con.prepareStatement(\n    \"UPDATE product SET price = ? WHERE id = ?\");\nps.setInt(1, 101);\nps.setDouble(2, 499.0);\nps.executeUpdate();\n```",
          options: ["The values are in the wrong placeholders: price is set to 101 and it looks for id 499", "setDouble does not exist", "Placeholders must be numbered ?1 and ?2", "executeQuery should be used for UPDATE"],
          answer: 0,
          level: 'medium',
          why: "Placeholder 1 is price and placeholder 2 is id, in the order they appear in the SQL. The fix is ps.setDouble(1, 499.0) and ps.setInt(2, 101).",
        },
        {
          q: "The query is \"SELECT id, name, fee FROM course\". Which call reads the fee of the current row?",
          options: ["rs.getDouble(2)", "rs.getDouble(3)", "rs.getDouble(0)", "rs.getDouble(\"course.fee.value\")"],
          answer: 1,
          level: 'medium',
          why: "Columns are numbered from 1 in the order of the SELECT list, so fee is column 3. rs.getDouble(\"fee\") would also work and is easier to read.",
        },
        {
          q: "What does the boolean returned by execute() tell you?",
          options: ["Whether the SQL had any syntax errors", "Whether autocommit is on", "true if the result is a ResultSet (get it with getResultSet()), false if it is an update count or nothing", "true if at least one row was changed"],
          answer: 2,
          level: 'medium',
          why: "execute() can run any SQL, so it tells you what kind of result came back. Errors are reported as SQLException, not as false.",
        },
        {
          q: "You need to insert 500 products with one PreparedStatement as fast as possible. Which approach is right?",
          options: ["Create a new PreparedStatement for each product and call executeQuery()", "Join all 500 rows into one long string and run it with Statement", "Call executeUpdate() 500 times, one per product, opening a new Connection each time", "For each product set the values and call ps.addBatch(), then call ps.executeBatch() once"],
          answer: 3,
          level: 'medium',
          why: "Batching sends many sets of values in one trip to the database, which is far faster than 500 separate round trips. executeBatch() returns an int[] with the row count for each one.",
        },
        {
          q: "Can you write \"SELECT * FROM ? WHERE id = ?\" and set the table name with setString(1, \"student\")?",
          options: ["No. Placeholders can only stand for values, not table or column names", "Yes, any part of SQL can be a placeholder", "Yes, but only with Statement", "Only if the table name is in capital letters"],
          answer: 0,
          level: 'medium',
          why: "The database prepares the query plan before the values arrive, so it must know the table and columns. If the table name must change, choose it from a fixed list in your code, never from raw user input.",
        },
        {
          q: "The query matches exactly 3 rows. How many names are printed?\n```java\nResultSet rs = ps.executeQuery();\nrs.next();\nwhile (rs.next()) {\n    System.out.println(rs.getString(\"name\"));\n}\n```",
          options: ["3", "2", "1", "0"],
          answer: 1,
          level: 'hard',
          why: "The first rs.next() moves to row 1 but nothing prints it; the loop's next() then moves to row 2 and row 3. This is a common bug that silently skips the first record.",
        },
        {
          q: "You want products whose name contains the text the user typed (in the variable text). Which code is correct and safe?",
          options: ["prepareStatement(\"SELECT * FROM product WHERE name LIKE '%?%'\") then setString(1, text)", "prepareStatement(\"SELECT * FROM product WHERE name LIKE '%\" + text + \"%'\")", "prepareStatement(\"SELECT * FROM product WHERE name LIKE ?\") then setString(1, \"%\" + text + \"%\")", "prepareStatement(\"SELECT * FROM product WHERE name LIKE %?%\") then setString(1, text)"],
          answer: 2,
          level: 'hard',
          why: "The % signs belong in the value you bind, not in the SQL. A ? inside quotes is just a literal question mark, and concatenating text brings back SQL injection.",
        },
        {
          q: "The column discount is NULL in the current row. What does rs.getInt(\"discount\") return, and how do you tell it apart from a real 0?",
          options: ["It returns null; compare with == null", "It throws a NullPointerException", "It returns -1; check for -1", "It returns 0; call rs.wasNull() right after to see if the value was NULL"],
          answer: 3,
          level: 'hard',
          why: "getInt returns a primitive int, which cannot be null, so SQL NULL comes back as 0. rs.wasNull() reports whether the last column read was NULL; alternatively read it with rs.getObject(\"discount\", Integer.class).",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'Injection-Safe Product Search with Batch Import',
      difficulty: 'medium',
      points: 100,
      description: `Build a console Product Catalogue that searches a database safely and loads data in bulk. Use SQLite or MySQL with plain JDBC.

Features:

1. Create the table product (id INTEGER PRIMARY KEY, name VARCHAR(80), category VARCHAR(40), price DECIMAL(10,2), stock INT).

2. Batch import: read products.csv (at least 50 lines you create yourself: name,category,price,stock) and insert all rows with ONE PreparedStatement using addBatch() and executeBatch(). Print how many rows were inserted (add up the int[] it returns) and how long it took in milliseconds.

3. Search by name: the user types any text and you show every product whose name contains it (LIKE with % in the bound value), with id, name, category, price.

4. Filter by category and maximum price: two inputs, both bound with placeholders (setString and setBigDecimal or setDouble).

5. Update stock: the user enters an id and a new stock value; print "Updated" when executeUpdate returns 1 and "No product with id X" when it returns 0.

6. Injection proof: add a menu option "Unsafe search (demo only)" that builds the SQL with string concatenation using Statement. Show in your README that typing ' OR '1'='1 into the unsafe search dumps every product, while the same input in the safe search returns nothing.

Constraints: every query except the demo option uses PreparedStatement with ? placeholders. Read ResultSet columns by name. Close all resources with try-with-resources. Keep SQL in one DAO class (ProductDao) and the menu in another class.

Done means: the import loads all CSV rows in one batch, all searches work, the stock update reports 0-row updates correctly, and the README shows the injection test side by side.`,
      deliverables: [
        'GitHub repository link with the source code and products.csv',
        'README with setup and run steps and an "SQL injection test" section',
        'Screenshots of the batch import result, a safe search, and the unsafe vs safe search with the input \' OR \'1\'=\'1',
        'The SQL script that creates the product table',
      ],
      rubric: [
        { criterion: 'Safe queries', description: 'Every real query uses PreparedStatement with correctly numbered placeholders; LIKE value built in Java, not in the SQL.', points: 30 },
        { criterion: 'Batch import', description: 'One PreparedStatement, addBatch per row, a single executeBatch; row count and time printed.', points: 25 },
        { criterion: 'Injection demonstration', description: 'Unsafe option clearly dumps all rows with the attack input; safe search returns none; explained in own words.', points: 20 },
        { criterion: 'ResultSet and update handling', description: 'Columns read by name, empty results handled, update reports 0 vs 1 rows correctly.', points: 15 },
        { criterion: 'Structure and resources', description: 'DAO separated from the menu; try-with-resources everywhere.', points: 10 },
      ],
      hints: [
        'Read the CSV with Files.readAllLines(Path.of("products.csv")) and line.split(",").',
        'For a big import, wrap the batch in con.setAutoCommit(false) and con.commit() to make it much faster, especially on SQLite.',
        'Use System.currentTimeMillis() before and after executeBatch() to measure the time.',
      ],
    },
  },

  // ───────────────────────────── TRANSACTIONS ─────────────────────────────
  {
    code: 'JDBC_TRANSACTIONS',
    title: 'Transaction Management in JDBC',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What is the autocommit setting of a new JDBC Connection by default?",
          options: ["false: nothing is saved until you call commit()", "It is not set until you call setAutoCommit", "true: every statement is committed as soon as it runs", "true only for SELECT statements"],
          answer: 2,
          level: 'easy',
          why: "A fresh connection is in autocommit mode, so each INSERT, UPDATE or DELETE becomes permanent immediately. To group statements into one transaction you must turn it off.",
        },
        {
          q: "Which call starts a manual transaction so that several statements succeed or fail together?",
          options: ["con.beginTransaction()", "con.startCommit()", "con.setTransaction(true)", "con.setAutoCommit(false)"],
          answer: 3,
          level: 'easy',
          why: "Turning autocommit off means the following statements stay pending until you call commit() or rollback(). JDBC has no beginTransaction() method.",
        },
        {
          q: "Which call undoes all the changes made in the current transaction?",
          options: ["con.rollback()", "con.close()", "con.undo()", "con.clearWarnings()"],
          answer: 0,
          level: 'easy',
          why: "rollback() discards every change since the last commit. clearWarnings() only clears warning messages, and there is no undo() method.",
        },
        {
          q: "What does the A (Atomicity) in ACID mean for a transaction?",
          options: ["It runs very quickly", "All of its steps happen, or none of them do", "It can only change one table", "It is saved in more than one place"],
          answer: 1,
          level: 'easy',
          why: "Atomic means all-or-nothing: if any step fails, the database is left as if the transaction never started. Saving data safely to disk is Durability, the D in ACID.",
        },
        {
          q: "In a typical JDBC transaction, where should con.rollback() be called?",
          options: ["Right after setAutoCommit(false)", "Before every executeUpdate()", "In the catch block, when one of the statements throws an exception", "After con.commit() succeeds"],
          answer: 2,
          level: 'easy',
          why: "The pattern is: turn autocommit off, run the statements, commit at the end of the try block, and roll back in the catch block if anything failed.",
        },
        {
          q: "Autocommit is left ON. The debit update runs, then an exception is thrown before the credit update. What is the result?\n```java\ndebit.executeUpdate();   // takes 5000 from account A\nif (true) throw new RuntimeException(\"network error\");\ncredit.executeUpdate();  // adds 5000 to account B\n```",
          options: ["Both updates are undone automatically", "Neither update ran", "The database waits for you to call commit()", "Account A has lost 5000 and account B got nothing, because the debit was already committed"],
          answer: 3,
          level: 'medium',
          why: "In autocommit mode the debit became permanent the moment it ran, so the money simply disappears. That is exactly why a transfer needs setAutoCommit(false), commit and rollback.",
        },
        {
          q: "What does this code leave in the database?\n```java\ncon.setAutoCommit(false);\ninsertOrder.executeUpdate();            // step 1\nSavepoint sp = con.setSavepoint(\"afterOrder\");\ninsertCoupon.executeUpdate();           // step 2\ncon.rollback(sp);\ncon.commit();\n```",
          options: ["Only the order from step 1", "Both the order and the coupon", "Nothing, rollback(sp) undoes the whole transaction", "Only the coupon from step 2"],
          answer: 0,
          level: 'medium',
          why: "rollback(sp) undoes only the work done after the savepoint, so step 2 is cancelled while step 1 stays pending. The commit() then makes step 1 permanent.",
        },
        {
          q: "What is a \"dirty read\"?",
          options: ["Reading a row that has been deleted from disk", "Reading data that another transaction has changed but not yet committed", "Reading the same row twice and getting the same value", "Reading data without a WHERE clause"],
          answer: 1,
          level: 'medium',
          why: "If the other transaction later rolls back, you have used a value that never really existed. The READ_COMMITTED level and above prevent dirty reads.",
        },
        {
          q: "Which isolation level prevents dirty reads but still allows non-repeatable reads (reading the same row twice and getting different values)?",
          options: ["TRANSACTION_READ_UNCOMMITTED", "TRANSACTION_SERIALIZABLE", "TRANSACTION_READ_COMMITTED", "TRANSACTION_REPEATABLE_READ"],
          answer: 2,
          level: 'medium',
          why: "READ_COMMITTED only shows committed data, but another transaction may commit a change between your two reads. REPEATABLE_READ and SERIALIZABLE also prevent that; READ_UNCOMMITTED allows dirty reads.",
        },
        {
          q: "Which call sets the isolation level for a connection?",
          options: ["con.setIsolation(\"SERIALIZABLE\")", "DriverManager.setIsolationLevel(4)", "con.commit(Connection.TRANSACTION_SERIALIZABLE)", "con.setTransactionIsolation(Connection.TRANSACTION_SERIALIZABLE)"],
          answer: 3,
          level: 'medium',
          why: "setTransactionIsolation takes one of the TRANSACTION_* constants defined in Connection. It is set per connection, usually before the transaction starts.",
        },
        {
          q: "For the debit you run \"UPDATE account SET balance = balance - ? WHERE id = ? AND balance >= ?\" and executeUpdate() returns 0. What should your transfer code do?",
          options: ["Treat it as insufficient balance (or a wrong account), roll back and tell the user", "Nothing; JDBC already threw an exception", "Run the credit anyway, because the query did not fail", "Call commit() to save the 0 rows"],
          answer: 0,
          level: 'medium',
          why: "An UPDATE that matches no rows is not an error, so no SQLException is thrown. Your code must check the returned count and roll back, otherwise the credit would create money from nowhere.",
        },
        {
          q: "Why must the debit and the credit of one transfer use the same Connection object?",
          options: ["Two connections cannot open the same table", "A transaction belongs to a single connection; statements on a different connection are a separate transaction that commits or rolls back on its own", "Using two connections makes the transfer slower but otherwise works the same", "The driver only allows one Statement per connection"],
          answer: 1,
          level: 'medium',
          why: "commit() and rollback() act only on the work of the connection they are called on. If the credit used another connection, rolling back the first one would not undo it.",
        },
        {
          q: "What is the mistake in this transfer?\n```java\ncon.setAutoCommit(false);\ndebit.executeUpdate();\ncon.commit();\ncredit.executeUpdate();\ncon.commit();\n```",
          options: ["setAutoCommit(false) must come after the first update", "commit() cannot be called twice on one connection", "The debit is committed on its own, so if the credit fails a rollback can no longer undo the debit", "There is no mistake; two commits are safer than one"],
          answer: 2,
          level: 'hard',
          why: "A commit ends the transaction. Committing between the two steps splits one transfer into two transactions, which loses the all-or-nothing guarantee. Commit once, after both updates.",
        },
        {
          q: "According to the SQL standard, which problem can still happen at TRANSACTION_REPEATABLE_READ that SERIALIZABLE prevents?",
          options: ["Dirty reads", "Lost commits", "Non-repeatable reads", "Phantom reads: running the same WHERE query twice and finding new rows another transaction inserted"],
          answer: 3,
          level: 'hard',
          why: "REPEATABLE_READ keeps the rows you already read unchanged but, by the standard, does not stop new matching rows from appearing. SERIALIZABLE makes transactions behave as if they ran one after another. (MySQL's InnoDB goes further than the standard, but the standard allows phantoms.)",
        },
        {
          q: "Why does this code not compile?\n```java\ntry (Connection con = DriverManager.getConnection(url, user, pass)) {\n    con.setAutoCommit(false);\n    debit.executeUpdate();\n    credit.executeUpdate();\n    con.commit();\n} catch (SQLException e) {\n    con.rollback();\n}\n```",
          options: ["con is declared in the try-with-resources header, so it is not visible in the catch block (and it is already closed there)", "rollback() is not allowed inside catch", "setAutoCommit cannot be called inside try-with-resources", "commit() must be in a finally block"],
          answer: 0,
          level: 'hard',
          why: "A resource variable's scope is only the try block, and it is closed before catch runs. The usual fix is a nested try inside the outer try-with-resources, with the inner catch calling con.rollback() and rethrowing.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'Bank Transfer with Commit and Rollback',
      difficulty: 'medium',
      points: 100,
      description: `Build a console Bank Transfer app that moves money between accounts in one JDBC transaction, and prove that a failure in the middle leaves both accounts unchanged.

Features:

1. Create the table account (acc_no VARCHAR(12) PRIMARY KEY, holder VARCHAR(60), balance DECIMAL(12,2) NOT NULL CHECK (balance >= 0)) and a table txn_log (id INTEGER PRIMARY KEY, from_acc VARCHAR(12), to_acc VARCHAR(12), amount DECIMAL(12,2), status VARCHAR(10), created_at TIMESTAMP).

2. Seed at least 3 accounts with opening balances.

3. Menu: 1. Show balances  2. Transfer  3. Show transaction log  4. Exit.

4. Transfer asks for from account, to account and amount, then in ONE transaction: debits the source (UPDATE ... WHERE acc_no = ? AND balance >= ?), credits the target, and inserts a SUCCESS row into txn_log. Commit only after all three succeed.

5. If the debit or credit returns 0 rows (insufficient balance or unknown account) or any SQLException happens, roll back, then write a FAILED row to txn_log in a separate small transaction, and show a clear message.

6. Failure test: add a "simulate crash" option (for example, a yes/no question) that throws an exception after the debit and before the credit. Show that after the rollback both balances are exactly as before.

7. Savepoint: set a savepoint after the credit. Add an optional "transfer remark" insert after it; if only that remark insert fails, roll back to the savepoint and still commit the transfer. In the README, explain why the remark may be undone on its own while the debit and credit must always be committed or rolled back together.

Constraints: use setAutoCommit(false), commit and rollback on a single Connection per transfer; PreparedStatement for every query; try-with-resources for every resource; money in BigDecimal, never double.

Done means: normal transfers update both balances and the log, every failure case leaves balances untouched, and the README shows before and after balances for the crash test.`,
      deliverables: [
        'GitHub repository link with the source code',
        'README with setup and run steps, and the savepoint explanation',
        'The SQL script that creates and seeds the tables',
        'Screenshots of: a successful transfer, an insufficient-balance transfer, and the simulated crash with balances before and after',
      ],
      rubric: [
        { criterion: 'Correct transaction', description: 'Autocommit off, debit + credit + log on one connection, single commit at the end.', points: 30 },
        { criterion: 'Rollback on failure', description: 'Zero-row updates and exceptions both roll back; crash test proves balances are unchanged; FAILED row logged.', points: 30 },
        { criterion: 'Safe and precise code', description: 'PreparedStatement everywhere, BigDecimal for money, try-with-resources for every resource.', points: 20 },
        { criterion: 'Understanding shown', description: 'README explains autocommit, the crash test and the savepoint question correctly in own words.', points: 20 },
      ],
      hints: [
        'Structure: try (Connection con = ...) { con.setAutoCommit(false); try { ...; con.commit(); } catch (Exception e) { con.rollback(); throw e; } }',
        'Use ps.setBigDecimal and rs.getBigDecimal for balances, and compare amounts with compareTo, not equals.',
        'SQLite enforces CHECK constraints, so a negative balance will also throw an SQLException you can use as another failure test.',
      ],
    },
  },

  // ───────────────────────────── SERVLET BASICS ─────────────────────────────
  {
    code: 'SERVLET_BASICS',
    title: 'Web App Architecture & Servlet Basics',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What does a web container such as Apache Tomcat do for your servlets?",
          options: ["It stores your database tables", "It receives HTTP requests, maps the URL to the right servlet, creates request/response objects and manages the servlet's lifecycle", "It compiles your HTML into Java", "It runs only in the user's browser"],
          answer: 1,
          level: 'easy',
          why: "The container is the server-side program that hosts your web app: it handles HTTP, threads and the init/service/destroy calls. The browser is the client and never runs servlets.",
        },
        {
          q: "In what order does the container call these servlet lifecycle methods?",
          options: ["service(), init(), destroy()", "destroy(), init(), service()", "init() once, then service() for each request, then destroy() once when the servlet is removed", "init() before every request, then destroy() after every request"],
          answer: 2,
          level: 'easy',
          why: "init runs once when the servlet is loaded, service runs for every request (and calls doGet, doPost and so on), and destroy runs once when the app is stopped or undeployed.",
        },
        {
          q: "A form has method=\"post\". Which HttpServlet method handles its submission?",
          options: ["doGet()", "init()", "doSubmit()", "doPost()"],
          answer: 3,
          level: 'easy',
          why: "HttpServlet's service() looks at the HTTP method and calls doPost for POST requests. There is no doSubmit method.",
        },
        {
          q: "How do you read the value the user typed into <input name=\"email\"> inside doPost?",
          options: ["request.getParameter(\"email\")", "response.getParameter(\"email\")", "request.getAttribute(\"email\")", "session.getValue(\"email\")"],
          answer: 0,
          level: 'easy',
          why: "Form fields arrive as request parameters, read with getParameter using the input's name. getAttribute reads objects your own code stored on the request, not form data.",
        },
        {
          q: "What does @WebServlet(\"/enquiry\") on a servlet class do?",
          options: ["Makes the servlet run only once", "Maps the servlet to the URL /enquiry inside your web application", "Creates a file named enquiry.html", "Sends every response to /enquiry"],
          answer: 1,
          level: 'easy',
          why: "The annotation registers the servlet and its URL pattern without web.xml. If the app's context path is /shop, the full URL becomes http://host:8080/shop/enquiry.",
        },
        {
          q: "How many objects of one servlet class does the container normally create, and how are many users served?",
          options: ["One object per user session", "One object per request, thrown away after the response", "One object, and many threads call its service() method at the same time", "One object for each browser tab that opens the site"],
          answer: 2,
          level: 'medium',
          why: "The container creates a single instance and runs each request on its own thread through that instance. That is why instance fields in a servlet are shared by all users.",
        },
        {
          q: "Before calling response.getWriter(), which call makes the browser show your output as a web page instead of plain text?",
          options: ["response.setHeader(\"Page\", \"yes\")", "request.setContentType(\"text/html\")", "response.sendRedirect(\"text/html\")", "response.setContentType(\"text/html\")"],
          answer: 3,
          level: 'medium',
          why: "setContentType sets the Content-Type header of the response, which tells the browser how to treat the body. It is a method of the response, not the request.",
        },
        {
          q: "A servlet calls request.getRequestDispatcher(\"/result.jsp\").forward(request, response). What does the browser's address bar show afterwards?",
          options: ["Still the servlet's URL, because the forward happens inside the server on the same request", "/result.jsp, because the browser made a new request", "A blank address", "The servlet URL followed by /result.jsp"],
          answer: 0,
          level: 'medium',
          why: "forward hands the same request to another resource on the server; the browser never knows. sendRedirect is the one that makes the browser request a new URL.",
        },
        {
          q: "A servlet runs request.setAttribute(\"msg\", \"Saved\") and then response.sendRedirect(\"result.jsp\"). What does ${msg} show on result.jsp?",
          options: ["Saved", "Nothing, because the redirect makes a brand-new request and request attributes do not survive it", "The text ${msg}", "An error page"],
          answer: 1,
          level: 'medium',
          why: "A redirect sends a 302 response and the browser makes a fresh request, which has empty attributes. Use forward to keep them, or store the message in the session for a redirect.",
        },
        {
          q: "How is RequestDispatcher.include() different from forward()?",
          options: ["include() changes the URL in the browser", "include() works only with HTML files", "include() adds the other resource's output into the current response and then control comes back to your servlet", "include() sends the request to a different server"],
          answer: 2,
          level: 'medium',
          why: "include is used to pull in shared pieces like a header or footer; your servlet continues after it. forward passes control completely, and anything written before it is discarded.",
        },
        {
          q: "In web.xml, which element connects a URL pattern to a servlet declared in a <servlet> element?",
          options: ["<url-servlet>", "<welcome-file>", "<context-param>", "<servlet-mapping>, using the same <servlet-name>"],
          answer: 3,
          level: 'medium',
          why: "<servlet> gives a name to the class and <servlet-mapping> links that name to a <url-pattern>. context-param holds app-wide settings and welcome-file sets the default page.",
        },
        {
          q: "When is init() called if the servlet has no load-on-startup setting?",
          options: ["Once, when the first request for that servlet arrives", "Before every request", "Every time the user opens a new browser tab", "Only when destroy() fails"],
          answer: 0,
          level: 'medium',
          why: "By default the servlet is loaded lazily on its first request; with loadOnStartup (or <load-on-startup>) the container loads it when the app starts. Either way init() runs only once.",
        },
        {
          q: "What is the problem with this servlet?\n```java\n@WebServlet(\"/visit\")\npublic class VisitServlet extends HttpServlet {\n    private int count = 0;\n    protected void doGet(HttpServletRequest req, HttpServletResponse resp)\n            throws IOException {\n        count++;\n        resp.getWriter().println(\"Visits: \" + count);\n    }\n}\n```",
          options: ["count is reset to 0 for each request", "count is shared by every request, and many threads change it at once, so some increments can be lost", "doGet cannot write output", "A servlet is not allowed to have fields"],
          answer: 1,
          level: 'hard',
          why: "Because there is one servlet object and many threads, count++ (read, add, write) can overlap and lose updates. Use an AtomicInteger, or better, keep such data in a database, never in plain instance fields.",
        },
        {
          q: "What happens when this code runs?\n```java\nPrintWriter out = response.getWriter();\nout.println(\"Hi\");\nout.flush();\nrequest.getRequestDispatcher(\"/next.jsp\").forward(request, response);\n```",
          options: ["The page shows Hi followed by next.jsp", "next.jsp is shown and Hi is discarded", "An IllegalStateException, because flush() already committed the response to the browser", "The browser is redirected to next.jsp"],
          answer: 2,
          level: 'hard',
          why: "After flush() the status and headers are already sent, so the container cannot hand the response to another resource. Without the flush, forward would clear the unsent buffer and show only next.jsp.",
        },
        {
          q: "A form has <input name=\"phone\"> which the user leaves blank, and has no field named city. What do getParameter(\"phone\") and getParameter(\"city\") return?",
          options: ["null and null", "\"\" and \"\"", "null and \"\"", "\"\" (empty string) and null"],
          answer: 3,
          level: 'hard',
          why: "A field that exists but is empty is sent as phone= so its value is an empty string. A field that was never sent returns null, so validation must check both cases.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'Course Enquiry Form App on Tomcat',
      difficulty: 'easy',
      points: 100,
      description: `Build a small web application, deployed on Apache Tomcat, where visitors send a course enquiry. Use plain servlets (no Spring).

Features:

1. EnquiryServlet mapped with @WebServlet("/enquiry"). doGet writes an HTML form (setContentType("text/html")) with fields: name, phone, email, course (a select with at least 4 courses) and message.

2. doPost reads every field with getParameter, trims it and validates: name is required; phone must be 10 digits; email must contain @ and a dot; course must be one of the listed values.

3. If validation fails, show the form again with the error messages next to the fields and the values the user already typed filled back in.

4. If validation passes, store the enquiry in an in-memory List kept in the ServletContext (attribute "enquiries") and forward with RequestDispatcher to a ThankYou servlet or thankyou.jsp that shows "Thank you, <name>. Our counsellor will call you on <phone>."

5. A second servlet mapped in web.xml (not with an annotation) at /admin/enquiries lists all saved enquiries in an HTML table.

6. After a successful POST, explain in the README what happens if the user presses F5 on the thank-you page, and change the flow to Post/Redirect/Get with sendRedirect so a refresh does not resubmit.

Constraints: no scriptlets; use init() in the admin servlet to log a line when it loads and destroy() to log when the app stops. Escape user text before writing it into HTML (replace < > & and quotes). Package as a WAR built with Maven.

Done means: the WAR deploys on Tomcat 10 (or 9), bad input shows errors with values kept, good input reaches the thank-you page, the admin page lists the enquiries, and refresh after submit does not create a duplicate.`,
      deliverables: [
        'GitHub repository link with the Maven project',
        'README with Tomcat version, build command and the deploy and run steps, plus the F5 / Post-Redirect-Get explanation',
        'Screenshots of: the empty form, the form with validation errors, the thank-you page and the admin list',
        'The Tomcat log lines showing init() and destroy() messages',
      ],
      rubric: [
        { criterion: 'Servlet mapping and lifecycle', description: 'Annotation and web.xml mappings both work; init and destroy log correctly; WAR deploys.', points: 20 },
        { criterion: 'Form handling and validation', description: 'doGet shows the form, doPost reads and validates every field, errors shown with values kept.', points: 30 },
        { criterion: 'Forward and redirect', description: 'Correct use of RequestDispatcher forward, then Post/Redirect/Get so refresh does not resubmit; explained well.', points: 25 },
        { criterion: 'Safety and code quality', description: 'User text escaped in HTML, content type set, readable code split into small methods.', points: 15 },
        { criterion: 'Submission', description: 'Clear README and complete screenshots.', points: 10 },
      ],
      hints: [
        'Tomcat 10+ uses the jakarta.servlet packages and Tomcat 9 uses javax.servlet; pick the servlet-api dependency that matches your Tomcat, with scope provided.',
        'For a redirect after POST, put the name and phone in the session (or the URL) so the thank-you page can still show them.',
        'phone.matches("\\\\d{10}") checks for exactly 10 digits.',
      ],
    },
  },

  // ─────────────────────────── SESSIONS & CONTEXT ───────────────────────────
  {
    code: 'SERVLET_SESSIONS',
    title: 'ServletContext, ServletConfig & Session Management',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "Why do web applications need session management at all?",
          options: ["Because HTTP is stateless: each request is independent and the server does not remember earlier requests by itself", "Because servlets cannot read form data", "Because browsers delete pages after loading them", "Because databases cannot store user data"],
          answer: 0,
          level: 'easy',
          why: "HTTP has no built-in memory between requests, so without cookies or sessions the server cannot tell that two requests came from the same logged-in user.",
        },
        {
          q: "Which call returns the user's current session, creating a new one if none exists?",
          options: ["request.getSession(false)", "request.getSession()", "response.getSession()", "new HttpSession()"],
          answer: 1,
          level: 'easy',
          why: "getSession() is the same as getSession(true): it returns the existing session or creates one. getSession(false) returns null instead of creating one.",
        },
        {
          q: "After a successful login, how do you remember the user for the following requests?",
          options: ["request.setAttribute(\"user\", user)", "Store the user in a static field of the servlet", "session.setAttribute(\"user\", user)", "response.setHeader(\"user\", user.getName())"],
          answer: 2,
          level: 'easy',
          why: "Session attributes live across requests for the same user. A request attribute disappears after one request, and a static field would be shared by every user.",
        },
        {
          q: "Which call should a logout servlet make to end the user's session completely?",
          options: ["session.removeAll()", "session.close()", "session.setAttribute(\"user\", \"\")", "session.invalidate()"],
          answer: 3,
          level: 'easy',
          why: "invalidate() destroys the session and all its attributes, so the old session ID no longer works. There is no close() or removeAll() on HttpSession.",
        },
        {
          q: "Where is a cookie stored?",
          options: ["In the user's browser, which sends it back with every request to that site", "In the server's database", "Inside the servlet's init parameters", "In the ServletContext"],
          answer: 0,
          level: 'easy',
          why: "The server sends a cookie in a Set-Cookie header and the browser keeps it and returns it in the Cookie header. The session ID itself usually travels in a cookie named JSESSIONID.",
        },
        {
          q: "What is the difference between ServletConfig and ServletContext?",
          options: ["They are two names for the same object", "ServletConfig belongs to one servlet (its own init parameters); ServletContext is one object for the whole web application, shared by all servlets", "ServletConfig is shared by the whole app; ServletContext belongs to one servlet", "ServletContext exists only while a request is running"],
          answer: 1,
          level: 'medium',
          why: "Each servlet gets its own ServletConfig, while there is exactly one ServletContext per deployed app. That makes the context the place for app-wide settings and shared objects.",
        },
        {
          q: "web.xml has <context-param> with <param-name>supportEmail</param-name>. Which code reads it inside a servlet?",
          options: ["getServletConfig().getInitParameter(\"supportEmail\")", "request.getParameter(\"supportEmail\")", "getServletContext().getInitParameter(\"supportEmail\")", "session.getAttribute(\"supportEmail\")"],
          answer: 2,
          level: 'medium',
          why: "context-param values belong to the application and are read from the ServletContext. getServletConfig().getInitParameter reads <init-param> values defined inside one <servlet> element.",
        },
        {
          q: "What does this code do?\n```java\nCookie c = new Cookie(\"name\", \"Ravi\");\nc.setMaxAge(7 * 24 * 60 * 60);\nresponse.addCookie(c);\n```",
          options: ["Stores Ravi in the session for 7 minutes", "Creates a cookie that is deleted when the browser closes", "Saves the cookie in the server for 7 days", "Asks the browser to keep a cookie name=Ravi for 7 days"],
          answer: 3,
          level: 'medium',
          why: "setMaxAge takes seconds, and 7*24*60*60 is one week, so the browser stores the cookie on disk for 7 days. Without setMaxAge it would be a session cookie that disappears when the browser closes.",
        },
        {
          q: "How do you delete a cookie named name that you set earlier?",
          options: ["Send a cookie with the same name (and path) with setMaxAge(0)", "Call request.removeCookie(\"name\")", "Call session.invalidate()", "Set its value to null and do not send it"],
          answer: 0,
          level: 'medium',
          why: "There is no delete method; you tell the browser to expire it by sending the same cookie with max age 0. invalidate() only ends the server-side session.",
        },
        {
          q: "What does session.setMaxInactiveInterval(600) mean?",
          options: ["The session ends exactly 600 seconds after login, even if the user is active", "The session ends if the user sends no request for 10 minutes", "The session can hold at most 600 attributes", "The session ends after 600 requests"],
          answer: 1,
          level: 'medium',
          why: "The value is in seconds and measures idle time since the last request. In web.xml, <session-timeout> sets the same thing but in minutes.",
        },
        {
          q: "What is the purpose of response.encodeURL(\"cart\") when building links?",
          options: ["It converts the URL to HTTPS", "It hides the URL from the user", "It adds the session ID to the link (URL rewriting) when the browser does not accept cookies", "It encrypts the request parameters"],
          answer: 2,
          level: 'medium',
          why: "If cookies are disabled, the container can keep the session by adding ;jsessionid=... to each link. encodeURL adds it only when needed and leaves the URL unchanged when cookies work.",
        },
        {
          q: "A protected page uses request.getSession(false). What does it return when the visitor has never logged in and has no session?",
          options: ["A new empty session", "An IllegalStateException", "The session of the last user who logged in", "null"],
          answer: 3,
          level: 'medium',
          why: "getSession(false) never creates a session; it returns null when none exists. That makes it handy for checking login without creating sessions for every visitor.",
        },
        {
          q: "What is wrong with this check on a protected page?\n```java\nHttpSession s = request.getSession(false);\nif (s.getAttribute(\"user\") == null) {\n    response.sendRedirect(\"login.jsp\");\n    return;\n}\n```",
          options: ["When the visitor has no session, s is null and s.getAttribute throws a NullPointerException; check s == null first", "getAttribute cannot be compared with null", "sendRedirect cannot be used for a login page", "The return statement stops the redirect"],
          answer: 0,
          level: 'hard',
          why: "getSession(false) returns null for a new visitor, so the code crashes instead of redirecting. The safe test is if (s == null || s.getAttribute(\"user\") == null).",
        },
        {
          q: "What does request.getCookies() return when the browser sent no cookies with the request?",
          options: ["An empty array", "null", "An array with one empty cookie", "It throws an SQLException"],
          answer: 1,
          level: 'hard',
          why: "The method returns null, not an empty array, when there are no cookies. Looping over it with a for-each without a null check throws a NullPointerException.",
        },
        {
          q: "What happens here?\n```java\nHttpSession session = request.getSession();\nsession.setAttribute(\"user\", \"asha\");\nsession.invalidate();\nObject u = session.getAttribute(\"user\");\n```",
          options: ["u is \"asha\"", "u is null", "getAttribute throws an IllegalStateException because the session is already invalidated", "A new session is created automatically and u is null"],
          answer: 2,
          level: 'hard',
          why: "Calling most methods on an invalidated session throws IllegalStateException. To work with a new session after logout, call request.getSession() again.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'Login and Logout App with HttpSession and Cookies',
      difficulty: 'medium',
      points: 100,
      description: `Build a small "Student Portal" web app on Tomcat that has a working login, a protected dashboard and logout, using servlets, HttpSession and a cookie.

Features:

1. login.jsp (or a LoginServlet doGet) shows a username and password form with a "Remember my name" checkbox. If the remember cookie exists, the username box is already filled in.

2. LoginServlet doPost checks the username and password against at least 3 users (an in-memory Map, or a users table through JDBC if you like). On success: get the session, store the user with setAttribute, set the timeout to 15 minutes with setMaxInactiveInterval, and redirect to /dashboard. On failure: show the form again with "Wrong username or password".

3. If "Remember my name" is ticked, add a cookie lastUser with the username for 30 days; if it is not ticked, delete that cookie (max age 0).

4. DashboardServlet (/dashboard) is protected: it uses getSession(false) and redirects to the login page when there is no session or no user in it. It shows "Welcome, <name>", the session ID, the time the session was created and a visit counter stored in the session.

5. LogoutServlet invalidates the session and redirects to the login page with the message "You have logged out". Pressing the browser's Back button and refreshing the dashboard must send you to login.

6. Read the app name and support email from <context-param> in web.xml through the ServletContext, and show them in the page footer. Read one <init-param> (for example maxLoginAttempts) through ServletConfig in LoginServlet and block login for that session after that many wrong tries.

Constraints: never store the password in the session or in a cookie. Handle getCookies() returning null. No scriptlets; use EL in JSPs.

Done means: login, the protected page, logout, the remember-name cookie and the attempts limit all work, and opening /dashboard in a private window goes straight to login.`,
      deliverables: [
        'GitHub repository link with the Maven project',
        'README with setup and run steps and the test usernames and passwords',
        'Screenshots of: login with the remembered name, the dashboard, the blocked login after too many tries, and the browser DevTools cookie list showing JSESSIONID and lastUser',
        'A short note (5 to 8 lines) explaining how the session ID travels between browser and server',
      ],
      rubric: [
        { criterion: 'Login and protected page', description: 'Correct credential check, session attribute set, dashboard redirects when there is no session or user.', points: 30 },
        { criterion: 'Logout and timeout', description: 'invalidate() on logout, Back + refresh goes to login, 15-minute timeout set.', points: 20 },
        { criterion: 'Cookie handling', description: 'Remember cookie set for 30 days, deleted when unticked, null cookie array handled.', points: 20 },
        { criterion: 'Context and config parameters', description: 'context-param read from ServletContext, init-param from ServletConfig, attempts limit works.', points: 15 },
        { criterion: 'Security and explanation', description: 'No password stored in session or cookie; clear explanation of the session ID flow.', points: 15 },
      ],
      hints: [
        'Write a small helper method findCookie(request, "lastUser") that returns null when getCookies() is null or the cookie is missing.',
        'Add response.setHeader("Cache-Control", "no-store") on the dashboard so the Back button does not show a cached copy.',
        'Keep the failed-attempt counter in the session as an Integer attribute.',
      ],
    },
  },

  // ───────────────────────────── JSP & MVC ─────────────────────────────
  {
    code: 'JSP_MVC',
    title: 'JSP, EL, JSTL & the MVC Pattern',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What happens the first time a JSP page is requested?",
          options: ["The browser compiles it into HTML", "The container translates it into a servlet Java class, compiles it, and then runs that servlet", "It is sent to the browser as it is, with the Java code visible", "It is turned into a JavaScript file"],
          answer: 1,
          level: 'easy',
          why: "A JSP is really a servlet written in an HTML-friendly way. After the first translation and compile, later requests run the compiled servlet directly until the JSP file changes.",
        },
        {
          q: "A servlet stored a request attribute named studentName. Which JSP code shows its value using Expression Language?",
          options: ["<%= studentName %>", "#{request.studentName()}", "${studentName}", "@studentName"],
          answer: 2,
          level: 'easy',
          why: "EL finds the attribute by name in the page, request, session and application scopes and prints it. <%= studentName %> would need a Java variable with that name, which does not exist.",
        },
        {
          q: "Which JSP directive must you add before you can use JSTL tags like <c:forEach>?",
          options: ["The page directive", "The include directive", "The import directive", "The taglib directive, with prefix=\"c\" and the JSTL core URI"],
          answer: 3,
          level: 'easy',
          why: "<%@ taglib prefix=\"c\" uri=\"...\" %> tells the JSP which tag library the c: prefix refers to. The page directive sets things like contentType and imports, and include pastes in another file.",
        },
        {
          q: "In a servlet-and-JSP MVC application, which part acts as the Controller?",
          options: ["The servlet that receives the request, calls the model or DAO and chooses the view", "The JSP page that shows the HTML", "The database table", "The CSS file"],
          answer: 0,
          level: 'easy',
          why: "The controller servlet handles the request and decides what happens; the model (and DAO) holds the data and logic; the JSP is the view that only displays it.",
        },
        {
          q: "Which JSTL tag repeats a block once for each item in a list?",
          options: ["<c:if>", "<c:forEach>", "<c:out>", "<c:set>"],
          answer: 1,
          level: 'easy',
          why: "<c:forEach var=\"x\" items=\"${list}\"> loops over a collection. c:if is a condition, c:out prints a value and c:set stores one.",
        },
        {
          q: "Why do teams avoid scriptlets (<% ... %> Java code) in JSP pages?",
          options: ["Scriptlets do not compile", "Scriptlets make pages load in the browser more slowly", "They mix Java logic into the view, which makes pages hard to read, test and maintain; logic belongs in the servlet or model, and the JSP should use EL and JSTL", "Scriptlets work only in Tomcat"],
          answer: 2,
          level: 'medium',
          why: "Scriptlets still work, but they turn views into tangled Java and HTML. Keeping logic in Java classes and display in EL/JSTL is the clean MVC separation.",
        },
        {
          q: "In what order does ${user} search the scopes when no scope is named?",
          options: ["application, session, request, page", "session only", "request, then the database", "page, request, session, application"],
          answer: 3,
          level: 'medium',
          why: "EL starts from the narrowest scope and stops at the first match. You can be explicit with ${sessionScope.user} or ${requestScope.user}.",
        },
        {
          q: "How is <%@ include file=\"header.jsp\" %> different from <jsp:include page=\"header.jsp\" />?",
          options: ["The directive copies header.jsp's source into the page at translation time; the action includes header.jsp's output at request time", "They are exactly the same", "The directive runs at request time; the action at translation time", "Only the action can include a JSP; the directive includes only images"],
          answer: 0,
          level: 'medium',
          why: "The include directive is a static paste done once when the JSP is translated. <jsp:include> calls the other page on every request, so it always picks up its latest output.",
        },
        {
          q: "In this JSTL loop, what does ${c.name} do for each Course object?\n```jsp\n<c:forEach var=\"c\" items=\"${courses}\">\n    <li>${c.name}</li>\n</c:forEach>\n```",
          options: ["It reads a public field called name directly", "It calls the getter c.getName()", "It looks for a request parameter called name", "It calls c.toString() and cuts out the name"],
          answer: 1,
          level: 'medium',
          why: "EL property access follows JavaBean rules, so .name calls getName(). The Course class needs a public getName() method; a private field alone is not enough.",
        },
        {
          q: "A page shows a comment typed by a user. Why is <c:out value=\"${comment}\"/> safer than just ${comment}?",
          options: ["c:out is faster", "c:out stores the comment in the database", "c:out escapes characters like < > & by default, so a comment containing a <script> tag is shown as text instead of running (XSS protection)", "Plain ${comment} does not print anything"],
          answer: 2,
          level: 'medium',
          why: "In a JSP, plain EL text is written out without HTML escaping. c:out has escapeXml=\"true\" by default, which turns < into &lt; and so on.",
        },
        {
          q: "Which implicit object is available only in a JSP that has isErrorPage=\"true\" in its page directive?",
          options: ["session", "application", "out", "exception"],
          answer: 3,
          level: 'medium',
          why: "The exception object holds the Throwable that sent the user to the error page, so it exists only on error pages. request, session, application and out are available on every JSP (session unless session=\"false\").",
        },
        {
          q: "Which tag shows \"Your cart is empty\" when the list cart is null or has no items?",
          options: ["<c:if test=\"${empty cart}\">Your cart is empty</c:if>", "<c:if test=\"${cart == 0}\">Your cart is empty</c:if>", "<c:if test=\"cart.isEmpty()\">Your cart is empty</c:if>", "<c:if value=\"${cart}\">Your cart is empty</c:if>"],
          answer: 0,
          level: 'medium',
          why: "The EL empty operator is true for null, empty strings and empty collections. Without ${ } the test is just a string, and c:if uses test, not value.",
        },
        {
          q: "Which order correctly describes one request in a servlet + DAO + JSP MVC app?",
          options: ["Browser → JSP → DAO → servlet → database", "Browser → controller servlet → DAO queries the database → servlet puts the result in a request attribute → forward to the JSP → HTML back to the browser", "Browser → DAO → JSP → servlet → browser", "Browser → database → JSP → servlet"],
          answer: 1,
          level: 'hard',
          why: "The controller gets the data through the DAO, hands it to the view as a request attribute, and forwards. The JSP never talks to the database itself.",
        },
        {
          q: "Why do many projects keep their JSP views inside /WEB-INF/views/ instead of the web root?",
          options: ["JSPs only compile inside WEB-INF", "It makes the pages load faster", "Files under WEB-INF cannot be opened directly by a URL, so users must go through the controller, which prepares the data first", "Tomcat deletes JSPs outside WEB-INF"],
          answer: 2,
          level: 'hard',
          why: "The container never serves WEB-INF contents directly, but a servlet can still forward to them. This stops users from opening a view with no data in it.",
        },
        {
          q: "In the servlet generated from this JSP, where does each count variable end up?\n```jsp\n<%! int count = 0; %>\n<% int hits = 0; %>\n```",
          options: ["Both become local variables of the service method", "Both become fields of the class", "count is a local variable; hits is a field", "count becomes a field of the generated servlet (shared by all requests); hits is a local variable created fresh on each request"],
          answer: 3,
          level: 'hard',
          why: "A declaration <%! %> adds members to the servlet class, so count is shared by every user and thread. A scriptlet's code goes inside the _jspService method, so hits is local and starts at 0 each time.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'Mini MVC Course Catalogue (Servlet + DAO + JSP)',
      difficulty: 'medium',
      points: 100,
      description: `Build a "CodeBegun Course Catalogue" web app on Tomcat using the MVC pattern: a controller servlet, a DAO over JDBC and JSP views with EL and JSTL. No scriptlets anywhere.

Features:

1. Model: a Course class (id, name, category, durationWeeks, fee, mode) with getters and setters, and a course table in MySQL or SQLite with at least 10 rows.

2. DAO: CourseDao with findAll(), findByCategory(String), findById(int) and add(Course), all using PreparedStatement and try-with-resources. Get connections from one small helper class (or a DataSource) that reads the URL, user and password from a properties file.

3. Controller: one CourseServlet mapped to /courses that uses a request parameter action (list, view, addForm, add). It calls the DAO, puts the results in request attributes and forwards to JSPs inside /WEB-INF/views/.

4. Views: list.jsp shows all courses in a table with <c:forEach>, a category filter dropdown, the fee formatted with <fmt:formatNumber>, and "No courses found" with <c:if test="\${empty courses}">. view.jsp shows one course. add.jsp is a form; on bad input the controller forwards back with error messages and the typed values kept.

5. After a successful add, redirect (Post/Redirect/Get) to /courses?action=list and show a one-time "Course added" message stored in the session and removed after it is shown.

6. A shared header and footer pulled in with <jsp:include> or the include directive on every page; print user-typed text with <c:out>.

Constraints: the JSPs contain no Java code (no <% %>, <%= %> or <%! %>); the servlet contains no HTML; the DAO contains no servlet classes. Views live under WEB-INF so they cannot be opened directly.

Done means: listing, filtering, viewing and adding all work end to end against the real database; opening /WEB-INF/views/list.jsp in the browser gives 404; and a search of the project for "<%" finds only taglib and page directives.`,
      deliverables: [
        'GitHub repository link with the Maven WAR project',
        'README with setup and run steps and a simple diagram (image or text) of the request flow: browser, controller, DAO, database, JSP',
        'The SQL script that creates and fills the course table',
        'Screenshots of: the list with a filter applied, one course page, the add form with errors, and the "Course added" message',
      ],
      rubric: [
        { criterion: 'MVC separation', description: 'Controller, DAO, model and views each do only their own job; views under WEB-INF reached only by forward.', points: 30 },
        { criterion: 'DAO and database', description: 'All four DAO methods work with PreparedStatement and try-with-resources; settings in a properties file.', points: 25 },
        { criterion: 'JSP with EL and JSTL', description: 'c:forEach, c:if, c:out and fmt used correctly; no scriptlets; shared header and footer.', points: 25 },
        { criterion: 'Add flow and validation', description: 'Errors shown with values kept; Post/Redirect/Get with a one-time flash message.', points: 20 },
      ],
      hints: [
        'Add the JSTL API and implementation dependencies that match your Tomcat version (Jakarta JSTL for Tomcat 10+), or tags like <c:forEach> will print as plain text.',
        'A switch on the action parameter in doGet and doPost keeps the controller short; send unknown actions to the list.',
        'For the flash message: set it in the session before the redirect, then in the list action move it into a request attribute and remove it from the session.',
      ],
    },
  },
];
