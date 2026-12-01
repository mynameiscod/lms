import { LibTopic } from '../types';

export const hibernateTopics: LibTopic[] = [
  // ─────────────────────────────────────────────────────────────── 1. ORM & JPA
  {
    code: 'ORM_JPA',
    title: 'ORM & JPA Fundamentals',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What does ORM stand for?",
          options: ["Object Request Manager", "Object-Relational Mapping", "Online Relational Model", "Operational Record Mapping"],
          answer: 1,
          level: 'easy',
          why: "ORM means Object-Relational Mapping: mapping Java objects to rows in relational tables. The other names are made up and do not describe what Hibernate does.",
        },
        {
          q: "What is JPA?",
          options: ["A specification: a standard set of interfaces and rules for ORM in Java", "A database made by Oracle", "A JDBC driver for MySQL", "A build tool like Maven"],
          answer: 0,
          level: 'easy',
          why: "JPA (Jakarta Persistence API) only defines interfaces, annotations and rules. It needs an implementation such as Hibernate to actually do the work.",
        },
        {
          q: "How is Hibernate related to JPA?",
          options: ["Hibernate is an older name for JPA", "JPA is a part of Hibernate that handles caching", "Hibernate is an implementation (provider) of the JPA specification", "They are unrelated tools that cannot be used together"],
          answer: 2,
          level: 'easy',
          why: "JPA is the specification and Hibernate is the most popular provider that implements it. Hibernate also offers extra features of its own beyond JPA.",
        },
        {
          q: "Which problem of plain JDBC does an ORM tool like Hibernate mainly reduce?",
          options: ["JDBC cannot connect to MySQL", "JDBC does not support transactions", "JDBC works only with Oracle databases", "Writing repeated code to build SQL and copy each ResultSet column into object fields"],
          answer: 3,
          level: 'easy',
          why: "With JDBC you write SQL, set parameters and copy every column into fields by hand, again and again. JDBC does support transactions and many databases, so those options are wrong.",
        },
        {
          q: "In ORM, one object of an entity class usually corresponds to what in the database?",
          options: ["A whole table", "One row in the table", "One column", "One database schema"],
          answer: 1,
          level: 'easy',
          why: "The entity class maps to a table and each object of that class maps to one row. Each field of the object maps to a column.",
        },
        {
          q: "You are using Hibernate 6. Which package holds the standard JPA annotations such as @Entity and @Id?",
          options: ["javax.persistence", "jakarta.persistence", "org.hibernate.annotations", "java.sql"],
          answer: 1,
          level: 'medium',
          why: "Hibernate 6 uses Jakarta Persistence 3, so the package is jakarta.persistence. Hibernate 5.x used javax.persistence; org.hibernate.annotations holds Hibernate-only extras.",
        },
        {
          q: "Your DAO code uses only jakarta.persistence types such as EntityManager, never Hibernate classes. What is the main advantage?",
          options: ["The code runs without any database", "Queries automatically become faster", "You can switch to another JPA provider such as EclipseLink with little or no code change", "You no longer need a JDBC driver"],
          answer: 2,
          level: 'medium',
          why: "Coding to the JPA standard keeps your code independent of one provider. You still need a database and a JDBC driver, and speed does not change by itself.",
        },
        {
          q: "Which pair correctly matches the JPA standard interfaces to Hibernate's native interfaces?",
          options: ["EntityManager ↔ SessionFactory, EntityManagerFactory ↔ Session", "EntityManager ↔ Transaction, EntityManagerFactory ↔ Configuration", "EntityTransaction ↔ Session, EntityManager ↔ Query", "EntityManagerFactory ↔ SessionFactory, EntityManager ↔ Session"],
          answer: 3,
          level: 'medium',
          why: "EntityManagerFactory and SessionFactory are the heavy, one-per-application factories; EntityManager and Session are the light, per-unit-of-work objects. The first option swaps them.",
        },
        {
          q: "Java classes have inheritance and object references, but tables only have rows, columns and foreign keys. What is this difference called?",
          options: ["Object-relational impedance mismatch", "Normalisation", "Dirty checking", "Lazy loading"],
          answer: 0,
          level: 'medium',
          why: "The impedance mismatch is the gap between the object model and the relational model, and ORM tools exist to bridge it. Dirty checking and lazy loading are Hibernate features, not the name of the problem.",
        },
        {
          q: "How can the same Hibernate entity code run on both MySQL and PostgreSQL?",
          options: ["Hibernate converts the database into an in-memory map", "Hibernate uses a dialect to generate SQL that suits each database", "Both databases accept exactly the same SQL for everything", "You must write two copies of every entity"],
          answer: 1,
          level: 'medium',
          why: "The dialect tells Hibernate the SQL flavour of the database (paging, id generation, data types). Databases differ in SQL details, so one copy of the entities plus the right dialect is enough.",
        },
        {
          q: "Which statement about Hibernate and JDBC is true?",
          options: ["Hibernate removes JDBC completely from the application", "Hibernate talks to the database through its own network protocol", "Hibernate uses JDBC internally to send the SQL it generates", "Hibernate can be used only when JDBC is not installed"],
          answer: 2,
          level: 'medium',
          why: "Hibernate sits on top of JDBC: it builds the SQL and sends it through a JDBC driver and connection. That is why a JDBC driver dependency is still needed.",
        },
        {
          q: "What does this JDBC loop do that Hibernate would do for you automatically?\n```java\nwhile (rs.next()) {\n    Student s = new Student();\n    s.setId(rs.getInt(\"id\"));\n    s.setName(rs.getString(\"name\"));\n    list.add(s);\n}\n```",
          options: ["Opens a new database connection for each row", "Creates the student table", "Commits the transaction", "Copies each column of every row into a new Student object"],
          answer: 3,
          level: 'medium',
          why: "This is manual mapping from ResultSet columns to object fields, which ORM does from the entity's annotations. The loop does not open connections, create tables or commit.",
        },
        {
          q: "A teammate says: \"Now that we use Hibernate, we never need to know SQL.\" Why is this wrong?",
          options: ["You still need SQL to read the generated queries, fix slow ones and write native queries when needed", "Hibernate only works if every query is written by hand in SQL", "Hibernate supports only SELECT, so INSERT must be written in SQL", "SQL is needed only to install Hibernate"],
          answer: 0,
          level: 'hard',
          why: "Hibernate writes most SQL for you, but performance problems (like extra queries) are found by reading the SQL log, and some reports need native SQL. Hibernate does generate INSERT, UPDATE and DELETE itself.",
        },
        {
          q: "Which of these methods is found in Hibernate's native Session but is NOT part of the JPA EntityManager interface?",
          options: ["persist()", "find()", "merge()", "save()"],
          answer: 3,
          level: 'hard',
          why: "save() is Hibernate's own method (deprecated in Hibernate 6). persist(), find() and merge() are standard EntityManager methods, which Session also has because it extends EntityManager.",
        },
        {
          q: "You have a JPA EntityManager called em, but you need a Hibernate-only feature. Which line gives you the Hibernate Session?",
          options: ["Session s = (Session) em.getTransaction();", "Session s = em.unwrap(Session.class);", "Session s = em.getSession();", "Session s = Session.from(em);"],
          answer: 1,
          level: 'hard',
          why: "unwrap() is the JPA way to reach the provider's own object behind the standard interface. getTransaction() returns an EntityTransaction, and the other two methods do not exist.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'JDBC vs Hibernate: Same Insert, Two Ways',
      difficulty: 'easy',
      points: 100,
      description: `Show, with real working code, why ORM exists. You will save the same Student record into a database twice: once with plain JDBC and once with Hibernate (using JPA annotations), then write a short comparison.

Build one Maven project (Java 17, Hibernate 6.x, MySQL 8 or H2) with these parts:

1. A table student with columns id (auto-increment primary key), name, email and course.

2. A class JdbcStudentDao with a method insert(Student s) that uses DriverManager, a PreparedStatement and try-with-resources to insert one student. Also add findAll() that reads every row and copies each column into a Student object by hand.

3. A Student entity class with @Entity, @Table(name = "student"), @Id and @GeneratedValue(strategy = GenerationType.IDENTITY).

4. A class HibernateStudentDao with insert(Student s) using a SessionFactory, Session, Transaction and persist(), and findAll() using the HQL query "from Student".

5. A Main class that inserts one student with each DAO, then prints all students using each findAll(), so the console shows both rows.

6. A file COMPARISON.md (one page) answering: how many lines each insert took; who writes the SQL in each case; what JPA is and what Hibernate is; two benefits of ORM; one situation where plain JDBC or native SQL is still useful.

Constraints: keep database username and password in one place (hibernate.cfg.xml and a single constant for JDBC). Turn on hibernate.show_sql so the Hibernate INSERT is visible in the console.

Done means: the project builds with mvn package, running Main inserts two rows and prints them, and the comparison answers every question in your own words.`,
      deliverables: [
        "GitHub repository link to the Maven project",
        "README with setup steps (database name, how to run Main)",
        "Screenshot of the console showing both inserts, the Hibernate SQL log and both findAll() outputs",
        "COMPARISON.md with the written JDBC vs Hibernate comparison",
      ],
      rubric: [
        { criterion: 'JDBC version', description: 'insert and findAll work with PreparedStatement, try-with-resources and manual column-to-field mapping.', points: 25 },
        { criterion: 'Hibernate version', description: 'Correct entity annotations; insert uses Session, Transaction and persist(); findAll uses HQL.', points: 30 },
        { criterion: 'Runs end to end', description: 'Main inserts with both DAOs and prints both rows; show_sql output visible.', points: 20 },
        { criterion: 'Written comparison', description: 'Answers all questions correctly in own words: JPA vs Hibernate, who writes SQL, benefits, when JDBC still fits.', points: 25 },
      ],
      hints: [
        "Add both mysql-connector-j (or h2) and hibernate-core to pom.xml; Hibernate still needs the JDBC driver.",
        "In Hibernate 6 import annotations from jakarta.persistence, not javax.persistence.",
        "Count lines honestly: include opening the connection, preparing the statement and closing resources in the JDBC count.",
      ],
    },
  },

  // ─────────────────────────────────────────── 2. Architecture & Configuration
  {
    code: 'ARCHITECTURE_CONFIG',
    title: 'Hibernate Architecture & Configuration',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "How many SessionFactory objects should a typical application create for one database?",
          options: ["One per HTTP request", "One per logged-in user", "One for the whole application", "One per entity class"],
          answer: 2,
          level: 'easy',
          why: "SessionFactory is heavy to build and thread-safe, so one is created at startup and shared. Creating one per request or per user wastes time and memory.",
        },
        {
          q: "Which Hibernate object is lightweight, opened for one unit of work and closed after it?",
          options: ["Session", "SessionFactory", "Configuration", "Dialect"],
          answer: 0,
          level: 'easy',
          why: "A Session is cheap to open and is used for one piece of work, then closed. SessionFactory is the heavy object that creates Sessions.",
        },
        {
          q: "What is the default name of Hibernate's XML configuration file?",
          options: ["persistence.properties", "application.xml", "hibernate-mapping.xml", "hibernate.cfg.xml"],
          answer: 3,
          level: 'easy',
          why: "new Configuration().configure() looks for hibernate.cfg.xml on the classpath. JPA's own file is persistence.xml, which is a different file.",
        },
        {
          q: "Which property makes Hibernate print the SQL statements it runs to the console?",
          options: ["hibernate.hbm2ddl.auto", "hibernate.show_sql", "hibernate.dialect", "hibernate.connection.pool_size"],
          answer: 1,
          level: 'easy',
          why: "hibernate.show_sql=true prints each SQL statement. hbm2ddl.auto controls schema creation and dialect sets the SQL flavour.",
        },
        {
          q: "When an application saves an object with Hibernate, in which order do the layers work?",
          options: ["Application → Hibernate → JDBC → Database", "Application → JDBC → Hibernate → Database", "Application → Database → Hibernate → JDBC", "Hibernate → Application → Database → JDBC"],
          answer: 0,
          level: 'easy',
          why: "The application calls Hibernate, Hibernate builds the SQL and sends it through JDBC, and JDBC talks to the database. Hibernate sits on top of JDBC, not below it.",
        },
        {
          q: "What does hibernate.hbm2ddl.auto=create do at startup?",
          options: ["Only checks that the tables match the entities", "Adds missing columns and keeps all data", "Drops the existing tables and creates them again, so old data is lost", "Does nothing to the schema"],
          answer: 2,
          level: 'medium',
          why: "create drops and recreates the tables every time the SessionFactory starts. update is the value that adds missing columns and keeps data.",
        },
        {
          q: "Which hbm2ddl.auto value only checks that the tables match the entities and stops startup with an error if they do not, without changing the schema?",
          options: ["update", "create-drop", "none", "validate"],
          answer: 3,
          level: 'medium',
          why: "validate compares entities with the tables and fails on a mismatch but never alters the database. none skips schema handling completely, so it checks nothing.",
        },
        {
          q: "What does hibernate.hbm2ddl.auto=create-drop do?",
          options: ["Creates the tables only if the database is empty", "Creates the schema at startup and drops it when the SessionFactory is closed", "Drops the schema at startup and never creates it", "Creates a backup before every drop"],
          answer: 1,
          level: 'medium',
          why: "create-drop builds the tables when the SessionFactory starts and removes them when it closes, which suits tests. It does not take backups.",
        },
        {
          q: "Why must one Session not be shared by many threads at the same time?",
          options: ["A Session is not thread-safe: it holds state such as its first-level cache and a connection", "A Session can run only SELECT queries", "Java does not allow objects to be shared between threads", "A Session closes itself after 1 second"],
          answer: 0,
          level: 'medium',
          why: "A Session keeps per-unit-of-work state and is not designed for concurrent use, so each thread should get its own. SessionFactory, in contrast, is thread-safe and shared.",
        },
        {
          q: "What does configure() with no arguments do here?\n```java\nConfiguration cfg = new Configuration().configure();\nSessionFactory sf = cfg.buildSessionFactory();\n```",
          options: ["Creates all tables immediately", "Asks the user for the database URL", "Reads hibernate.cfg.xml from the root of the classpath (for example src/main/resources)", "Reads application.properties from the project folder"],
          answer: 2,
          level: 'medium',
          why: "configure() with no arguments loads hibernate.cfg.xml from the classpath root. In a Maven project that means placing it in src/main/resources.",
        },
        {
          q: "What is the purpose of the hibernate.dialect property?",
          options: ["It sets the language of error messages", "It chooses the logging library", "It sets the number of connections in the pool", "It tells Hibernate which database's SQL flavour to generate"],
          answer: 3,
          level: 'medium',
          why: "The dialect describes the database's SQL details, such as data types and paging syntax. Hibernate 6 can often detect it from the connection, but this is still what the property means.",
        },
        {
          q: "During development you added a new field to an entity. You want Hibernate to add the new column without deleting the existing rows. Which hbm2ddl.auto value fits?",
          options: ["create", "update", "create-drop", "validate"],
          answer: 1,
          level: 'medium',
          why: "update alters the schema to add what is missing and keeps the data. create and create-drop would wipe the rows, and validate would just fail because the column is missing.",
        },
        {
          q: "What is the main problem with this DAO method?\n```java\npublic void save(Student s) {\n    SessionFactory sf = new Configuration().configure().buildSessionFactory();\n    Session session = sf.openSession();\n    Transaction tx = session.beginTransaction();\n    session.persist(s);\n    tx.commit();\n    session.close();\n}\n```",
          options: ["Building a SessionFactory is expensive, so creating one on every call makes the app slow and leaks resources; build it once and reuse it", "persist() cannot be used inside a method", "A transaction cannot be started on a new Session", "session.close() deletes the saved row"],
          answer: 0,
          level: 'hard',
          why: "buildSessionFactory reads the configuration, builds metadata and sets up connections, and this one is never closed. The usual fix is a single SessionFactory created at startup, for example in a HibernateUtil class.",
        },
        {
          q: "Which hbm2ddl.auto setting is the safest choice for a production database?",
          options: ["create", "update", "validate (or none), with schema changes done by reviewed migration scripts", "create-drop"],
          answer: 2,
          level: 'hard',
          why: "In production you never want Hibernate to drop or silently alter tables. validate catches mismatches at startup while tools like Flyway or Liquibase apply changes; update can make wrong or partial changes.",
        },
        {
          q: "What is the difference between sf.openSession() and sf.getCurrentSession()?",
          options: ["There is no difference; they are two names for the same method", "openSession() is for reading only and getCurrentSession() is for writing", "getCurrentSession() always opens a brand new connection to the database", "openSession() always gives a new Session you must close; getCurrentSession() returns the Session bound to the current context and closes it when the transaction ends"],
          answer: 3,
          level: 'hard',
          why: "getCurrentSession() reuses the Session tied to the current context (for example the thread, set by current_session_context_class) and closes it at commit or rollback. openSession() is fully manual, so forgetting close() leaks it.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'Configured Hibernate Project with Auto-Created Table',
      difficulty: 'easy',
      points: 100,
      description: `Set up a clean Hibernate project from scratch and prove that Hibernate creates the table for you.

Build a Maven project (Java 17, Hibernate 6.x, MySQL 8 or H2) for a CodeBegun "Course" catalogue:

1. A hibernate.cfg.xml in src/main/resources with: driver class, connection URL, username, password, dialect, hibernate.hbm2ddl.auto, hibernate.show_sql=true and hibernate.format_sql=true, and a mapping line for your entity.

2. A Course entity with id (generated), title, durationInDays and fee.

3. A HibernateUtil class that builds ONE SessionFactory in a static block (or lazily, once) and has a shutdown() method that closes it.

4. A Main class that opens a Session, starts a Transaction, persists three courses, commits, closes the Session and finally calls HibernateUtil.shutdown().

5. Run the program four times, once with each hbm2ddl.auto value: create, update, validate and create-drop. After each run, check the table in MySQL Workbench or the H2 console and note what happened to the table and the rows.

6. A file CONFIG_NOTES.md with: a small table of your four runs (value, what happened to the table, what happened to the data); one sentence each on Configuration, SessionFactory, Session and Transaction; and why SessionFactory is built only once.

Constraints: do not create the table by hand; Hibernate must create it. Do not create a SessionFactory anywhere except HibernateUtil.

Done means: the first run creates the course table automatically, the console shows the CREATE TABLE and three INSERT statements, and the notes match what you actually saw.`,
      deliverables: [
        "GitHub repository link",
        "hibernate.cfg.xml and pom.xml dependencies (in the repo, also pasted in the README)",
        "Screenshot of the console showing the generated CREATE TABLE and INSERT SQL",
        "CONFIG_NOTES.md with the four-run table and the architecture notes",
      ],
      rubric: [
        { criterion: 'Configuration file', description: 'hibernate.cfg.xml has all required properties with correct values and the entity mapping.', points: 25 },
        { criterion: 'SessionFactory handling', description: 'One SessionFactory in HibernateUtil, reused, closed at the end; Session closed after use.', points: 25 },
        { criterion: 'Automatic table creation', description: 'Table created by hbm2ddl, three rows inserted, SQL visible in the console screenshot.', points: 25 },
        { criterion: 'hbm2ddl experiment and notes', description: 'All four values tried; observations correct; clear one-line explanations of the core objects.', points: 25 },
      ],
      hints: [
        "If configure() says it cannot find the file, check that hibernate.cfg.xml is directly inside src/main/resources.",
        "For validate, try it once after renaming a field in the entity: the startup error is the point of the experiment.",
      ],
    },
  },

  // ─────────────────────────────────────────── 3. Entities & Persistence Lifecycle
  {
    code: 'ENTITY_LIFECYCLE',
    title: 'Entities & the Persistence Lifecycle',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "Which annotation marks a Java class as an entity that Hibernate stores in a table?",
          options: ["@Table", "@Entity", "@Column", "@Persistent"],
          answer: 1,
          level: 'easy',
          why: "@Entity tells JPA the class is persistent. @Table only customises the table name and is optional.",
        },
        {
          q: "Which annotation marks the primary key field of an entity?",
          options: ["@Id", "@Key", "@Primary", "@GeneratedValue"],
          answer: 0,
          level: 'easy',
          why: "Every entity needs one field marked @Id. @GeneratedValue only says how the id value is produced and is used together with @Id.",
        },
        {
          q: "An Employee object is created with new and has never been given to any Session. What state is it in?",
          options: ["Persistent", "Detached", "Transient", "Removed"],
          answer: 2,
          level: 'easy',
          why: "A new object that Hibernate does not know about is transient and has no row yet. Detached means it was once persistent in a Session that is now closed.",
        },
        {
          q: "The entity class is Employee, but the table must be called emp_master. Which annotation does this?",
          options: ["@Entity(table = \"emp_master\")", "@Column(name = \"emp_master\")", "@Name(\"emp_master\")", "@Table(name = \"emp_master\")"],
          answer: 3,
          level: 'easy',
          why: "@Table(name = ...) sets the table name. @Column names a column, and @Entity(name = ...) changes the entity name used in HQL, not the table.",
        },
        {
          q: "Which rule must a JPA entity class follow?",
          options: ["It must be declared final", "It must have a no-argument constructor (public or protected)", "It must extend a Hibernate base class", "All its fields must be public"],
          answer: 1,
          level: 'easy',
          why: "Hibernate creates objects through the no-argument constructor when it loads rows. The class must not be final, and fields are usually private with getters and setters.",
        },
        {
          q: "What state is e in after s.close()?\n```java\nSession s = sf.openSession();\nTransaction tx = s.beginTransaction();\nEmployee e = new Employee(\"Ravi\");\ns.persist(e);\ntx.commit();\ns.close();\n```",
          options: ["Detached", "Transient", "Persistent", "Removed"],
          answer: 0,
          level: 'medium',
          why: "persist() made e persistent and the commit saved its row. Once the Session is closed, e still has its id and row but nothing tracks it, so it is detached.",
        },
        {
          q: "No update() is called. What happens at commit?\n```java\nTransaction tx = s.beginTransaction();\nEmployee e = s.get(Employee.class, 1L);\ne.setSalary(50000);\ntx.commit();\n```",
          options: ["Nothing, because update() was not called", "An exception is thrown because the object was changed", "A new row is inserted with salary 50000", "Hibernate notices the change by dirty checking and runs an UPDATE"],
          answer: 3,
          level: 'medium',
          why: "e is persistent, so Hibernate compares it with the snapshot taken at load time when it flushes. The changed salary is written with an UPDATE automatically.",
        },
        {
          q: "What does @GeneratedValue(strategy = GenerationType.IDENTITY) mean?",
          options: ["The id is copied from the object's hashCode()", "You must set the id yourself before saving", "The database's auto-increment column produces the id when the row is inserted", "Hibernate generates a random UUID string"],
          answer: 2,
          level: 'medium',
          why: "IDENTITY relies on an auto-increment column (as in MySQL), so the id is known only after the INSERT. UUIDs come from the UUID strategy, not IDENTITY.",
        },
        {
          q: "Why should an entity class not be declared final?",
          options: ["Final classes cannot have an @Id field", "Hibernate creates proxy subclasses for lazy loading, and a final class cannot be subclassed", "Final classes cannot be saved in MySQL", "The Java compiler does not allow annotations on final classes"],
          answer: 1,
          level: 'medium',
          why: "Lazy loading uses a generated subclass (a proxy) that loads data when first used. If the class is final, Hibernate cannot create that proxy and lazy loading is lost.",
        },
        {
          q: "What does session.evict(e) do to a persistent object e?",
          options: ["Removes e from the Session's cache, so it becomes detached and its changes are no longer tracked", "Deletes e's row from the table", "Saves e immediately and commits", "Turns e back into a transient object with no id"],
          answer: 0,
          level: 'medium',
          why: "evict() (detach() in JPA) only takes the object out of the persistence context; the row stays. The object keeps its id, so it is detached, not transient.",
        },
        {
          q: "What does this mapping do when Hibernate generates the table?\n```java\n@Column(name = \"emp_name\", nullable = false, length = 60)\nprivate String name;\n```",
          options: ["Creates a column called name that allows NULL", "Limits the Java String to 60 characters at compile time", "Creates a separate table called emp_name", "Maps the field to a column emp_name that is NOT NULL and VARCHAR(60)"],
          answer: 3,
          level: 'medium',
          why: "name sets the column name, nullable = false adds NOT NULL and length sets the VARCHAR size. These affect the generated schema; Java does not check length at compile time.",
        },
        {
          q: "Inside a transaction, s.remove(e) is called on a persistent object. Before the commit, which state is e in?",
          options: ["Transient", "Detached", "Removed", "Persistent"],
          answer: 2,
          level: 'medium',
          why: "remove() marks the object as removed and the DELETE is sent at flush or commit. It is no longer a normal persistent object even though the row still exists until then.",
        },
        {
          q: "d is a detached Employee with id 5. Is the name \"Kiran\" saved?\n```java\nSession s2 = sf.openSession();\ns2.beginTransaction();\nEmployee m = s2.merge(d);\nd.setName(\"Kiran\");\ns2.getTransaction().commit();\n```",
          options: ["Yes, because merge() attaches d to s2", "No, merge() copies d's state into a persistent object m and returns it; d stays detached, so later changes to d are not tracked", "Yes, but only if show_sql is true", "No, merge() throws an exception for detached objects"],
          answer: 1,
          level: 'hard',
          why: "merge() never attaches the object you pass; it returns a different, managed copy. The change must be made on m (or before calling merge) to be saved.",
        },
        {
          q: "d is a detached Employee whose row (id 5, generated by IDENTITY) already exists. What happens here?\n```java\nSession s2 = sf.openSession();\ns2.beginTransaction();\ns2.persist(d);\n```",
          options: ["Hibernate throws an exception saying a detached entity was passed to persist", "A second row is inserted with a new id", "The existing row is updated with d's values", "Nothing happens until the Session is closed"],
          answer: 0,
          level: 'hard',
          why: "persist() is only for transient objects; given an object that already has a generated id, Hibernate throws PersistentObjectException (EntityExistsException in JPA terms). merge() is the method for detached objects.",
        },
        {
          q: "How many UPDATE statements does this run?\n```java\nTransaction tx = s.beginTransaction();\nEmployee e = s.get(Employee.class, 1L);\ns.detach(e);\ne.setSalary(90000);\ntx.commit();\n```",
          options: ["1", "2", "It throws an exception at commit", "0"],
          answer: 3,
          level: 'hard',
          why: "After detach() the Session no longer tracks e, so dirty checking does not see the new salary. No UPDATE is sent and no error happens.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'Employee Lifecycle Demo: Watch the Object States',
      difficulty: 'medium',
      points: 100,
      description: `Write a demo program that walks one Employee object through every persistence state and proves each change with output and the SQL log.

Build a Maven project (Java 17, Hibernate 6.x, MySQL 8 or H2) with show_sql=true:

1. An Employee entity mapped with @Entity, @Table(name = "employees"), @Id, @GeneratedValue(strategy = GenerationType.IDENTITY) and @Column (name not null, length 50; salary; department). Include a no-argument constructor and do not make the class final.

2. A helper method printState(Session s, Employee e, String label) that prints the label, the id, and whether the Session contains the object (s.contains(e)). Use it to decide and print TRANSIENT, PERSISTENT or DETACHED.

3. A LifecycleDemo main class that does these steps, printing the state after each one:
   a. Create a new Employee (transient).
   b. persist() it inside a transaction (persistent) and commit.
   c. Change its salary inside the transaction without calling update() and show that an UPDATE appears in the log (dirty checking).
   d. Close the Session (detached). Change the salary again and show that no SQL runs.
   e. Open a new Session and merge() the detached object. Print whether the returned object and the original are the same instance, and which one is persistent.
   f. evict() (or detach()) the merged object, change it, commit, and show no UPDATE runs.
   g. Load it again, remove() it and commit (removed, then the row is gone).

4. Each step must have a comment above it explaining in one or two lines what state the object moves to and why.

5. A short STATES.md listing the four states with one sentence each and a small diagram (plain text arrows are fine) of which method moves an object between states.

Constraints: one SessionFactory only; close every Session; every write inside a transaction.

Done means: running LifecycleDemo prints the state after every step and the SQL log matches it (INSERT at b, UPDATE at c, nothing at d and f, DELETE at g).`,
      deliverables: [
        "GitHub repository link",
        "README with how to run LifecycleDemo",
        "Full console output (text file or screenshots) with states and SQL log",
        "STATES.md with the four states and the transition diagram",
      ],
      rubric: [
        { criterion: 'Entity mapping', description: 'Correct annotations, column rules, no-arg constructor, non-final class.', points: 20 },
        { criterion: 'Lifecycle steps', description: 'All steps a to g implemented with the right methods; state printed after each.', points: 35 },
        { criterion: 'SQL log proof', description: 'Output shows dirty-check UPDATE, no SQL for detached and evicted changes, DELETE at the end.', points: 25 },
        { criterion: 'Comments and STATES.md', description: 'Comments correctly explain each transition; diagram and definitions are accurate.', points: 20 },
      ],
      hints: [
        "s.contains(e) returns true only for objects the Session is managing; combine it with whether the id is null to tell transient from detached.",
        "merge() returns a new managed object; print original == merged to see that they differ.",
        "Make each step's output start with a clear label like \"STEP C\" so the trainer can match it to the SQL lines.",
      ],
    },
  },

  // ─────────────────────────────────────────── 4. CRUD, Transactions & 1st-level cache
  {
    code: 'CRUD_TRANSACTIONS',
    title: 'CRUD Operations, Transactions & the First-Level Cache',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "Which method starts a transaction on a Hibernate Session?",
          options: ["session.startWork()", "session.openTransaction()", "session.beginTransaction()", "session.commit()"],
          answer: 2,
          level: 'easy',
          why: "beginTransaction() starts a transaction and returns a Transaction object. commit() is called on that Transaction to finish it.",
        },
        {
          q: "Which method undoes all changes made in the current transaction?",
          options: ["tx.rollback()", "tx.commit()", "session.flush()", "session.close()"],
          answer: 0,
          level: 'easy',
          why: "rollback() cancels the transaction's changes in the database. flush() sends SQL, and close() alone does not explicitly undo anything.",
        },
        {
          q: "What is the scope of Hibernate's first-level cache?",
          options: ["The whole application", "One Session", "One database table", "All Sessions of one user"],
          answer: 1,
          level: 'easy',
          why: "Each Session has its own first-level cache (the persistence context), and it is always on. A cache shared across Sessions is the optional second-level cache.",
        },
        {
          q: "Which Session method deletes a persistent entity, JPA style?",
          options: ["session.drop(e)", "session.erase(e)", "session.purge(e)", "session.remove(e)"],
          answer: 3,
          level: 'easy',
          why: "remove() is the JPA method (Hibernate's older delete() does the same). The other method names do not exist on Session.",
        },
        {
          q: "session.get(Book.class, 999L) is called and there is no row with id 999. What does it return?",
          options: ["null", "An empty Book object", "A proxy that fails later", "The last Book in the table"],
          answer: 0,
          level: 'easy',
          why: "get() hits the database (or cache) at once and returns null when no row exists. The proxy that fails later is what load()/getReference() gives.",
        },
        {
          q: "How many SELECT queries does this run? (Book 1 exists.)\n```java\nSession s = sf.openSession();\nBook b1 = s.get(Book.class, 1L);\nBook b2 = s.get(Book.class, 1L);\nSystem.out.println(b1 == b2);\n```",
          options: ["0", "1", "2", "It depends on show_sql"],
          answer: 1,
          level: 'medium',
          why: "The first get() runs a SELECT and puts the Book in the Session's first-level cache. The second get() with the same id is served from that cache, so it is one SELECT and b1 == b2 prints true.",
        },
        {
          q: "How many SELECT queries does this run? (Book 1 exists, no second-level cache.)\n```java\nSession s1 = sf.openSession();\nBook a = s1.get(Book.class, 1L);\ns1.close();\nSession s2 = sf.openSession();\nBook b = s2.get(Book.class, 1L);\n```",
          options: ["1", "It throws an exception", "2", "0"],
          answer: 2,
          level: 'medium',
          why: "The first-level cache belongs to one Session, so s2 starts empty and must query again. Only a second-level cache could avoid the second SELECT.",
        },
        {
          q: "There is no row with id 999. What happens?\n```java\nStudent st = session.load(Student.class, 999L);\nSystem.out.println(\"Loaded\");\nSystem.out.println(st.getName());\n```",
          options: ["load() returns null and the second println prints null", "load() throws an exception immediately, so nothing is printed", "Both lines print and getName() returns an empty string", "\"Loaded\" is printed, then ObjectNotFoundException is thrown when getName() is called"],
          answer: 3,
          level: 'medium',
          why: "load() (getReference() in JPA) returns a proxy without querying. The SELECT happens when getName() needs data, and only then does Hibernate find the row missing and throw.",
        },
        {
          q: "Why is tx.commit() needed after session.persist(book)?",
          options: ["Changes are sent to the database at flush (which commit triggers) and become permanent only when the transaction commits", "persist() does not work at all without a later close()", "commit() generates the id for the object", "commit() prints the SQL to the console"],
          answer: 0,
          level: 'medium',
          why: "Without a commit the work stays inside an unfinished transaction and is rolled back. Id generation and SQL printing are not what commit is for.",
        },
        {
          q: "How many SELECT queries does this run? (Book 1 exists.)\n```java\nBook b1 = s.get(Book.class, 1L);\ns.clear();\nBook b2 = s.get(Book.class, 1L);\n```",
          options: ["1", "2", "0", "3"],
          answer: 1,
          level: 'medium',
          why: "clear() empties the Session's first-level cache and detaches all its objects. The second get() finds nothing cached and runs another SELECT.",
        },
        {
          q: "What does session.flush() do?",
          options: ["Commits the transaction", "Empties the first-level cache", "Sends the pending SQL to the database now, without committing", "Closes the database connection"],
          answer: 2,
          level: 'medium',
          why: "flush() synchronises the Session's changes with the database, but the transaction can still be rolled back. Emptying the cache is clear(), not flush().",
        },
        {
          q: "In this standard pattern, what belongs in the catch block?\n```java\nSession s = sf.openSession();\nTransaction tx = null;\ntry {\n    tx = s.beginTransaction();\n    // save or update work\n    tx.commit();\n} catch (Exception ex) {\n    // ???\n} finally {\n    s.close();\n}\n```",
          options: ["tx.commit(), to save whatever worked", "s.flush(), to send the remaining SQL", "Nothing, Hibernate always rolls back by itself", "if (tx != null) tx.rollback(); then log or rethrow the exception"],
          answer: 3,
          level: 'medium',
          why: "When something fails, the transaction must be rolled back so no half-done work is saved, and the error must not be hidden. Committing or flushing in the catch would save partial changes.",
        },
        {
          q: "Book's id uses GenerationType.IDENTITY and show_sql is on. Which SQL statements run?\n```java\nTransaction tx = s.beginTransaction();\nBook b = new Book(\"Java Basics\");\ns.persist(b);\nb.setPrice(450);\ntx.commit();\n```",
          options: ["One INSERT and one UPDATE", "Only one INSERT that already has price 450", "Only one UPDATE", "None until session.close()"],
          answer: 0,
          level: 'hard',
          why: "With IDENTITY, Hibernate must run the INSERT at persist() to get the id, before the price is set. At commit, dirty checking finds the new price and runs an UPDATE. (With a SEQUENCE id the INSERT would wait for the flush and include the price.)",
        },
        {
          q: "d is a detached copy of Book 1. What happens?\n```java\nSession s2 = sf.openSession();\nTransaction tx = s2.beginTransaction();\nBook p = s2.get(Book.class, 1L);\ns2.update(d);\n```",
          options: ["d replaces p in the Session and the UPDATE runs at commit", "NonUniqueObjectException, because s2 already holds a different object with id 1; merge() should be used instead", "A second row with id 1 is inserted", "Nothing happens because update() is ignored for detached objects"],
          answer: 1,
          level: 'hard',
          why: "A Session can hold only one object per id. update() tries to attach d while p is already there, so Hibernate throws; merge() copies d's values into p instead.",
        },
        {
          q: "Book 1 has price 300 before this runs. What is its price in the database afterwards?\n```java\nTransaction tx = s.beginTransaction();\nBook b = s.get(Book.class, 1L);\nb.setPrice(500);\ns.flush();\ntx.rollback();\n```",
          options: ["500, because flush() already saved it", "500, but only in MySQL", "300, because flush() sent the UPDATE but the rollback undid it", "0, because rollback clears the column"],
          answer: 2,
          level: 'hard',
          why: "flush() sends the UPDATE inside the open transaction, but it is not permanent until commit. rollback() cancels it, so the database keeps 300.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'Library Book Manager: CRUD Console App with Cache Demo',
      difficulty: 'medium',
      points: 100,
      description: `Build a small console app for the CodeBegun library that manages books with Hibernate, uses transactions properly and proves how the first-level cache works.

Build a Maven project (Java 17, Hibernate 6.x, MySQL 8 or H2) with show_sql=true:

1. A Book entity: id (generated), title, author, price, available (boolean).

2. A BookDao class with these methods, each using its own Session and a transaction for writes:
   - addBook(Book b) using persist()
   - findById(Long id) using get(); print "Book not found" when it returns null
   - listAll() using the HQL query "from Book"
   - updatePrice(Long id, double newPrice) by loading the book and changing the field (dirty checking, no update() call)
   - deleteBook(Long id) using remove()

3. Every write method uses try / catch / finally: commit on success, rollback in the catch, close the Session in finally.

4. A menu-driven Main (Scanner) with options: 1 Add, 2 Find, 3 List, 4 Update price, 5 Delete, 6 Cache demo, 0 Exit.

5. Cache demo (option 6) prints labelled output for three cases and lets the SQL log prove each one:
   a. get() the same id twice in one Session: only one SELECT.
   b. get() the same id in two different Sessions: two SELECTs.
   c. get(), then session.clear(), then get() again: two SELECTs.

6. A rollback demo: start a transaction, change a price, call flush(), then roll back, and show with a fresh get() that the old price is still in the database.

Constraints: one SessionFactory for the whole app; never leave a Session open; no hand-written SQL.

Done means: all menu options work, invalid ids are handled without a crash, and the log for the cache and rollback demos matches the expected number of statements.`,
      deliverables: [
        "GitHub repository link",
        "README with setup and run steps and the menu options",
        "Screenshots or a text file of the SQL log for the cache demo and the rollback demo",
        "pom.xml dependencies used (listed in the README)",
      ],
      rubric: [
        { criterion: 'CRUD operations', description: 'Add, find, list, update (by dirty checking) and delete all work; missing ids handled cleanly.', points: 30 },
        { criterion: 'Transaction handling', description: 'Commit, rollback in catch, Session closed in finally; one SessionFactory.', points: 20 },
        { criterion: 'First-level cache demo', description: 'All three cases implemented; SQL log shows 1, 2 and 2 SELECTs as expected.', points: 25 },
        { criterion: 'Rollback demo', description: 'flush then rollback shown; fresh read proves the old value stayed.', points: 15 },
        { criterion: 'Code quality and README', description: 'Clear DAO and menu separation, readable names, accurate README.', points: 10 },
      ],
      hints: [
        "Print a line like \"--- second get, same session ---\" before each call so the SQL lines are easy to match.",
        "updatePrice needs no update() call: load the book in a transaction, set the price, commit.",
      ],
    },
  },

  // ─────────────────────────────────────────── 5. Relationships & HQL
  {
    code: 'MAPPINGS_HQL',
    title: 'Relationships & HQL',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "One Department has many Employees. Which annotation goes on the List<Employee> field inside Department?",
          options: ["@ManyToOne", "@OneToMany", "@OneToOne", "@ManyToMany"],
          answer: 1,
          level: 'easy',
          why: "From Department's side it is one department to many employees, so @OneToMany. The Employee side uses @ManyToOne.",
        },
        {
          q: "Which annotation names the foreign key column used for a relationship?",
          options: ["@JoinColumn", "@ForeignKey", "@Column", "@MappedBy"],
          answer: 0,
          level: 'easy',
          why: "@JoinColumn(name = \"department_id\") names the foreign key column. mappedBy is an attribute, not an annotation, and @Column is for simple value columns.",
        },
        {
          q: "In HQL, which names do you write in the query?",
          options: ["Table names and column names", "Only the database name", "Entity class names and their field (property) names", "Java package names"],
          answer: 2,
          level: 'easy',
          why: "HQL works on the object model: from Employee e where e.salary > 1000. Table and column names are used in native SQL, not HQL.",
        },
        {
          q: "By the JPA specification, what is the default fetch type of @ManyToOne?",
          options: ["LAZY", "There is no default; it must always be set", "JOIN", "EAGER"],
          answer: 3,
          level: 'easy',
          why: "JPA makes single-valued associations (@ManyToOne, @OneToOne) EAGER by default. JOIN is a fetch mode, not a FetchType value.",
        },
        {
          q: "By the JPA specification, what is the default fetch type of @OneToMany?",
          options: ["LAZY", "EAGER", "JOIN", "SUBSELECT"],
          answer: 0,
          level: 'easy',
          why: "Collection associations (@OneToMany, @ManyToMany) are LAZY by default, so the list loads only when first used. Loading every collection eagerly would be very costly.",
        },
        {
          q: "What does mappedBy mean in this Department field?\n```java\n@OneToMany(mappedBy = \"department\")\nprivate List<Employee> employees;\n```",
          options: ["Hibernate creates a join table called department", "The Employee.department field owns the relationship and holds the foreign key; this side is the inverse side", "The employees list is saved in a column called department", "Department becomes the owning side of the relationship"],
          answer: 1,
          level: 'medium',
          why: "mappedBy points to the field on the other side that owns the mapping, so the foreign key lives in the employee table. Without mappedBy, Hibernate would treat it as a separate unidirectional mapping with a join table.",
        },
        {
          q: "In a bidirectional Department–Employee (one-to-many / many-to-one) mapping, which side is the owning side?",
          options: ["The Department side, because it has the list", "Both sides equally", "Whichever entity was saved first", "The Employee side with @ManyToOne, because its table holds the foreign key"],
          answer: 3,
          level: 'medium',
          why: "The owning side is the one whose table has the foreign key, here Employee. Hibernate writes the department_id column based only on Employee.department.",
        },
        {
          q: "Department.employees is mapped with cascade = CascadeType.PERSIST. What does that do?",
          options: ["Loads employees eagerly with the department", "Deletes employees when the department is deleted", "Persisting a new department also persists the new employees in its list", "Makes the employee table read-only"],
          answer: 2,
          level: 'medium',
          why: "Cascade passes an operation from parent to children, and PERSIST passes only persist(). Deleting children needs REMOVE (or ALL); fetching is controlled by FetchType, not cascade.",
        },
        {
          q: "What is :min in this query?\n```java\nList<Employee> list = session\n    .createQuery(\"from Employee e where e.salary > :min\", Employee.class)\n    .setParameter(\"min\", 30000.0)\n    .getResultList();\n```",
          options: ["A named parameter whose value is given with setParameter", "A column called min in the employee table", "An HQL function that finds the minimum salary", "A syntax error; HQL only allows ? parameters"],
          answer: 0,
          level: 'medium',
          why: "A colon followed by a name is a named parameter, filled safely by setParameter(). Using parameters instead of joining strings also prevents SQL injection.",
        },
        {
          q: "What does this query return?\n```java\nList<Object[]> rows = session\n    .createQuery(\"select e.name, e.salary from Employee e\", Object[].class)\n    .getResultList();\n```",
          options: ["A list of full Employee objects", "A single Object[] with all names", "A list of Object[] arrays, each holding one employee's name and salary", "A Map from name to salary"],
          answer: 2,
          level: 'medium',
          why: "Selecting more than one property is a projection, and each result row comes back as an Object[] in the order selected. Full entities come back only when you select the entity itself.",
        },
        {
          q: "The Employee entity is mapped to a table called emp_table. Why does this HQL fail?\n```java\nsession.createQuery(\"from emp_table\", Employee.class).getResultList();\n```",
          options: ["HQL queries must start with SELECT", "HQL needs the entity name Employee, not the table name emp_table", "Table names in HQL must be in capital letters", "createQuery cannot take a result class"],
          answer: 1,
          level: 'medium',
          why: "HQL refers to entities, so it should be \"from Employee\". The leading select is optional in HQL, and case is not the problem.",
        },
        {
          q: "Department.employees is LAZY and there are 10 departments. How many SELECT queries does this run?\n```java\nList<Department> depts = session\n    .createQuery(\"from Department\", Department.class).getResultList();\nfor (Department d : depts) {\n    System.out.println(d.getEmployees().size());\n}\n```",
          options: ["1", "2", "10", "11"],
          answer: 3,
          level: 'medium',
          why: "One query loads the 10 departments, then each lazy list runs its own SELECT when size() is called: 1 + 10 = 11. This is the N+1 problem.",
        },
        {
          q: "Department.employees has mappedBy = \"department\". What is stored in Sita's department_id column after the commit?\n```java\nTransaction tx = s.beginTransaction();\nDepartment d = s.get(Department.class, 1L);\nEmployee e = new Employee(\"Sita\");\nd.getEmployees().add(e);   // e.setDepartment(d) is NOT called\ns.persist(e);\ntx.commit();\n```",
          options: ["NULL, because Hibernate writes the foreign key only from the owning side, Employee.department, which was never set", "1, because the employee was added to department 1's list", "An exception is thrown at commit", "Hibernate inserts a second department row"],
          answer: 0,
          level: 'hard',
          why: "Changes to the inverse (mappedBy) side are ignored when writing the foreign key. Always set both sides, usually with a helper like addEmployee() that also calls e.setDepartment(this).",
        },
        {
          q: "Which HQL loads all departments together with their employees in a single query, avoiding N+1?",
          options: ["from Department d where d.employees is not empty", "select d from Department d left join d.employees", "select distinct d from Department d join fetch d.employees", "from Department d order by d.employees"],
          answer: 2,
          level: 'hard',
          why: "join fetch tells Hibernate to load the collection in the same SQL, and distinct removes repeated departments. A plain join only filters or joins rows; it does not fill the lazy collection.",
        },
        {
          q: "The mapping is @OneToMany(mappedBy = \"department\", cascade = CascadeType.ALL, orphanRemoval = true). Inside a transaction you call d.getEmployees().remove(e) and also e.setDepartment(null), then commit. What happens to e's row?",
          options: ["Only its department_id becomes NULL and the row stays", "The row is deleted, because orphanRemoval removes a child taken out of the collection", "Nothing changes, because remove() on a list is not a Hibernate method", "The whole department is deleted"],
          answer: 1,
          level: 'hard',
          why: "orphanRemoval = true deletes a child that is removed from its parent's collection. Without it, the row would remain with a NULL department_id after the owning side is cleared.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'Department–Employee Mapping with Cascade and HQL Reports',
      difficulty: 'medium',
      points: 100,
      description: `Model a company's departments and employees with a bidirectional one-to-many relationship, save them with cascade, and write HQL reports, including one that fixes the N+1 problem.

Build a Maven project (Java 17, Hibernate 6.x, MySQL 8 or H2) with show_sql=true:

1. A Department entity (id, name, location) with @OneToMany(mappedBy = "department", cascade = CascadeType.ALL, orphanRemoval = true) List<Employee> employees.

2. An Employee entity (id, name, salary, designation) with @ManyToOne(fetch = FetchType.LAZY) and @JoinColumn(name = "department_id") Department department.

3. Helper methods in Department: addEmployee(Employee e) and removeEmployee(Employee e) that update BOTH sides of the relationship.

4. A DataLoader that creates 3 departments with 3 to 4 employees each and saves them by persisting only the departments (cascade saves the employees). The log must show the employee INSERTs without any persist() call on an employee.

5. Three HQL queries, each printed with a heading:
   a. Filter: all employees with salary above a value, using a named parameter (:minSalary).
   b. Projection: "select e.name, e.department.name from Employee e" printed as "Name - Department" from the Object[] rows.
   c. Named parameter by department name: all employees of a given department, ordered by salary descending.

6. N+1 demo: load all departments with "from Department" and print each department's employee count; count the SELECTs in the log. Then do the same with "select distinct d from Department d join fetch d.employees" and show it runs one query.

7. Orphan removal demo: remove one employee with removeEmployee(), commit, and show the DELETE in the log.

Constraints: no native SQL; use entity and field names only in HQL; one SessionFactory.

Done means: the tables department and employee are created with a department_id foreign key, cascade saves everything, the three reports print correct results, and the README states the SELECT count before and after the join fetch fix.`,
      deliverables: [
        "GitHub repository link",
        "README with setup steps and the N+1 SELECT counts before and after the fix",
        "Console output / SQL log screenshots for the cascade insert, the three HQL reports, the N+1 demo and the orphan removal",
        "A screenshot of the generated tables showing the department_id foreign key",
      ],
      rubric: [
        { criterion: 'Relationship mapping', description: 'Correct @OneToMany/@ManyToOne with mappedBy, @JoinColumn, LAZY fetch and helper methods updating both sides.', points: 25 },
        { criterion: 'Cascade and orphan removal', description: 'Employees saved only via the department; removing from the list deletes the row.', points: 20 },
        { criterion: 'HQL queries', description: 'Filter, projection and named-parameter queries are correct, use entity/property names and print clearly.', points: 30 },
        { criterion: 'N+1 demonstration', description: 'Shows the extra SELECTs, fixes them with join fetch, and reports both counts correctly.', points: 15 },
        { criterion: 'Code quality and README', description: 'Clean structure, readable output, accurate README.', points: 10 },
      ],
      hints: [
        "If department_id comes out NULL, check that addEmployee() also calls e.setDepartment(this).",
        "Reading d.getEmployees() after the Session is closed throws LazyInitializationException; do the counting while the Session is open.",
        "Avoid putting the employees list in Department's toString(); with a bidirectional mapping it can loop forever.",
      ],
    },
  },
];
