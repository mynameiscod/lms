import { LibTopic } from '../types';

export const springB: LibTopic[] = [
  // ───────────────────────────── REST CONTROLLERS ─────────────────────────────
  {
    code: 'REST_CONTROLLERS',
    title: 'REST APIs with Spring MVC',
    description: 'REST principles, resources and HTTP verbs, @RestController and the mapping annotations, @PathVariable / @RequestParam / @RequestBody, JSON with Jackson, ResponseEntity and status codes, and testing with Postman.',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "@RestController is a short way of writing which two annotations together?",
          options: ["@Controller + @Component", "@Controller + @ResponseBody", "@Service + @ResponseBody", "@Component + @RequestBody"],
          answer: 1,
          level: 'easy',
          why: "@RestController = @Controller + @ResponseBody, so every method's return value is written straight into the response body (as JSON). @RequestBody is for reading the request, not writing the response.",
        },
        {
          q: "In a REST API, which HTTP verb is normally used to create a new task with a request like `/api/tasks`?",
          options: ["GET", "DELETE", "POST", "HEAD"],
          answer: 2,
          level: 'easy',
          why: "POST to a collection URL creates a new resource inside it. GET only reads and DELETE removes.",
        },
        {
          q: "Which annotation reads the `{id}` part of the URL `/api/tasks/{id}` into a method parameter?",
          options: ["@PathVariable", "@RequestParam", "@RequestBody", "@ModelAttribute"],
          answer: 0,
          level: 'easy',
          why: "@PathVariable binds a {placeholder} from the URL path. @RequestParam reads query-string values like ?status=OPEN.",
        },
        {
          q: "Which library does Spring Boot use by default to convert Java objects to JSON and back?",
          options: ["Gson", "org.json", "JAXB", "Jackson"],
          answer: 3,
          level: 'easy',
          why: "spring-boot-starter-web brings in Jackson, and its ObjectMapper converts objects to JSON and JSON to objects. Gson can be added, but it is not the default.",
        },
        {
          q: "Which HTTP status code means a new resource was created successfully?",
          options: ["200 OK", "204 No Content", "201 Created", "302 Found"],
          answer: 2,
          level: 'easy',
          why: "201 Created is the right reply to a successful POST that made something new. 200 is a general success and 204 means success with no body.",
        },
        {
          q: "What happens when a client calls `GET /tasks` with no `status` in the query string?\n```java\n@GetMapping(\"/tasks\")\npublic List<TaskDto> search(@RequestParam String status) {\n    return service.findByStatus(status);\n}\n```",
          options: ["status is null and the method runs", "400 Bad Request, because the parameter is required by default", "404 Not Found", "500 Internal Server Error"],
          answer: 1,
          level: 'medium',
          why: "@RequestParam is required = true by default, so Spring rejects the request with 400 before the method runs. Use required = false or defaultValue to make it optional.",
        },
        {
          q: "What status code does this endpoint return when the delete works?\n```java\n@DeleteMapping(\"/tasks/{id}\")\npublic ResponseEntity<Void> delete(@PathVariable Long id) {\n    service.delete(id);\n    return ResponseEntity.noContent().build();\n}\n```",
          options: ["200 OK", "201 Created", "204 No Content", "404 Not Found"],
          answer: 2,
          level: 'medium',
          why: "ResponseEntity.noContent() builds a 204 No Content reply: success with an empty body. 200 would come from ResponseEntity.ok().",
        },
        {
          q: "Which statement about PUT and POST is correct?",
          options: ["Sending the same PUT twice leaves the resource in the same state as sending it once; sending the same POST twice usually creates two resources", "POST is idempotent and PUT is not", "Both PUT and POST are idempotent", "Neither PUT nor POST should ever change data"],
          answer: 0,
          level: 'medium',
          why: "PUT replaces the resource at a known URL, so repeating it gives the same result (idempotent). POST creates a new item each time, so a repeated POST can make duplicates.",
        },
        {
          q: "The client sends a JSON body, but every field of `dto` arrives as null. Which annotation is missing?\n```java\n@PostMapping(\"/tasks\")\npublic ResponseEntity<TaskDto> create(TaskDto dto) {\n    return ResponseEntity.status(201).body(service.create(dto));\n}\n```",
          options: ["@PathVariable on dto", "@RequestBody on dto", "@ResponseBody on the method", "@RequestParam on dto"],
          answer: 1,
          level: 'medium',
          why: "Without @RequestBody, Spring fills the object from query/form parameters, not from the JSON body, so the fields stay null. @ResponseBody is already implied by @RestController and is about the response.",
        },
        {
          q: "In a class marked only `@Controller` (not `@RestController`), what happens with this method?\n```java\n@GetMapping(\"/home\")\npublic String home() {\n    return \"home\";\n}\n```",
          options: ["The text home is sent back as the response body", "It does not compile", "Spring returns the JSON {\"value\":\"home\"}", "Spring treats \"home\" as a view name and tries to render a template called home"],
          answer: 3,
          level: 'medium',
          why: "In a plain @Controller, a returned String is a view name for a template engine. Only with @ResponseBody (or @RestController) is it written as the body.",
        },
        {
          q: "Which request reaches the `tasks()` method?\n```java\n@RestController\n@RequestMapping(\"/api/projects\")\npublic class ProjectController {\n    @GetMapping(\"/{projectId}/tasks\")\n    public List<TaskDto> tasks(@PathVariable Long projectId) { ... }\n}\n```",
          options: ["GET /api/projects/7/tasks", "GET /projects/7/tasks", "GET /api/projects/tasks?projectId=7", "POST /api/projects/7/tasks"],
          answer: 0,
          level: 'medium',
          why: "The class-level path /api/projects is joined with the method path /{projectId}/tasks, and the verb must be GET. The query-string form would need @RequestParam, not @PathVariable.",
        },
        {
          q: "A client wants to change only the `status` field of a task and leave every other field as it is. Which verb fits best?",
          options: ["POST", "GET", "PUT", "PATCH"],
          answer: 3,
          level: 'medium',
          why: "PATCH is for a partial update. PUT means \"replace the whole resource\", so fields left out of a PUT body would be cleared.",
        },
        {
          q: "`service.findById(id)` returns `Optional<TaskDto>`. What does the client get when no task has that id?\n```java\n@GetMapping(\"/tasks/{id}\")\npublic ResponseEntity<TaskDto> get(@PathVariable Long id) {\n    return service.findById(id)\n            .map(ResponseEntity::ok)\n            .orElse(ResponseEntity.notFound().build());\n}\n```",
          options: ["200 OK with a null body", "404 Not Found with an empty body", "500 because of NoSuchElementException", "204 No Content"],
          answer: 1,
          level: 'hard',
          why: "An empty Optional skips map() and orElse() returns the 404 response that notFound().build() made. No get() is called, so there is no NoSuchElementException.",
        },
        {
          q: "After saving a new task you want to reply 201 Created, with a Location header pointing to the new task and the task in the body. Which line fills the blank?\n```java\nTaskDto saved = service.create(dto);\nURI location = URI.create(\"/api/tasks/\" + saved.getId());\nreturn ______;\n```",
          options: ["ResponseEntity.ok(location)", "ResponseEntity.accepted().body(location)", "ResponseEntity.created(location).body(saved)", "ResponseEntity.status(201).header(location)"],
          answer: 2,
          level: 'hard',
          why: "ResponseEntity.created(uri) sets status 201 and the Location header, and body() adds the saved task. ok() gives 200, accepted() gives 202, and header() needs a header name and value, so the last one does not compile.",
        },
        {
          q: "What does the client get for `GET /tasks/abc`?\n```java\n@GetMapping(\"/tasks/{id}\")\npublic TaskDto get(@PathVariable Long id) { ... }\n```",
          options: ["id is set to 0 and the method runs", "500 Internal Server Error", "404 Not Found", "400 Bad Request, because abc cannot be converted to Long"],
          answer: 3,
          level: 'hard',
          why: "Spring fails to convert \"abc\" to Long (MethodArgumentTypeMismatchException) and answers 400 Bad Request. The URL pattern did match, so it is not a 404.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'TaskFlow API: REST Endpoints for Projects and Tasks',
      difficulty: 'medium',
      points: 100,
      description: `This is step 1 of the course project "TaskFlow API (CRUD, JPA, validation)". You build the REST layer of a small task manager: projects that hold tasks. In this step you may keep the data in memory (a Map inside a service class); the next steps add validation and a real database.

Create a Spring Boot 3 project (Java 17, dependency: Spring Web) named taskflow-api, with packages controller, service and dto (or model). Build these endpoints:

1. GET /api/projects returns all projects (200).

2. GET /api/projects/{id} returns one project (200), or 404 if the id does not exist.

3. POST /api/projects creates a project from a JSON body { "name", "description" } and returns 201 Created with a Location header and the saved project.

4. PUT /api/projects/{id} replaces a project (200), or 404.

5. DELETE /api/projects/{id} deletes a project and returns 204 No Content, or 404.

6. GET /api/projects/{projectId}/tasks lists the tasks of one project, with an optional ?status=OPEN|IN_PROGRESS|DONE filter (@RequestParam with required = false).

7. POST /api/projects/{projectId}/tasks creates a task { "title", "status", "dueDate" } inside a project (201).

8. PATCH /api/tasks/{id}/status changes only the status of a task (200).

9. DELETE /api/tasks/{id} returns 204.

Constraints: use @RestController and @RequestMapping("/api") at class level; return ResponseEntity from every method so the status code is chosen on purpose; controllers call a service class and never hold the data themselves; ids are generated by the service (an AtomicLong is fine).

Test every endpoint in Postman: make a collection called TaskFlow with one request per endpoint, including at least two failure cases (a 404 for a missing id and a 400 for GET /api/tasks/abc style bad ids). Export the collection as JSON.

Done means: the app starts with mvn spring-boot:run, every request in your collection returns the status code written in your README, and the code is pushed to GitHub.`,
      deliverables: [
        'GitHub repository link for taskflow-api with the controller, service and dto packages',
        'README with the table of endpoints: method, URL, request body, success status code and failure status code',
        'Postman collection exported as JSON (TaskFlow.postman_collection.json) committed in the repository',
        'Screenshots from Postman of POST (201 with Location header), DELETE (204) and one 404 response',
      ],
      rubric: [
        { criterion: 'Correct endpoints and verbs', description: 'All nine endpoints exist with the right HTTP verb, URL shape, @PathVariable / @RequestParam / @RequestBody used correctly.', points: 35 },
        { criterion: 'Right status codes', description: '201 with Location for create, 204 for delete, 200 for reads and updates, 404 for missing ids, chosen through ResponseEntity.', points: 25 },
        { criterion: 'Layered, clean code', description: 'Controllers are thin and call a service; DTO classes are used for request and response; naming is clear.', points: 15 },
        { criterion: 'Postman testing', description: 'Exported collection covers every endpoint plus the failure cases; screenshots match the README.', points: 15 },
        { criterion: 'README and repository', description: 'The README explains how to run the app and lists every endpoint; commits are meaningful.', points: 10 },
      ],
      hints: [
        'ResponseEntity.created(URI.create("/api/projects/" + id)).body(saved) gives 201 plus the Location header in one line.',
        'Keep the data in a ConcurrentHashMap<Long, ProjectDto> inside the service; return Optional from findById so the controller can choose 200 or 404.',
        'In Postman, save the id from a POST response into a collection variable so the later GET, PUT and DELETE requests can use {{projectId}}.',
      ],
    },
  },

  // ───────────────────────────── DTOs & VALIDATION ─────────────────────────────
  {
    code: 'DTO_VALIDATION',
    title: 'DTOs, Validation & Global Exception Handling',
    description: 'Why DTOs, mapping entity to DTO, Bean Validation annotations with @Valid, MethodArgumentNotValidException, @RestControllerAdvice with @ExceptionHandler, consistent error bodies and a custom ResourceNotFoundException.',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What is the main reason for returning a DTO from a REST API instead of the JPA entity itself?",
          options: ["The entity can expose internal fields (such as a password hash), ties the API to the table design and can cause lazy-loading or endless-loop JSON problems", "Entities can never be converted to JSON", "DTOs make database queries run faster", "Spring Boot refuses to return an entity from a controller"],
          answer: 0,
          level: 'easy',
          why: "A DTO lets you choose exactly what the client sees and change the database without breaking the API. Entities can be serialised, which is exactly why they leak data by accident.",
        },
        {
          q: "Which annotation rejects null, \"\" and \"   \" (only spaces) for a String field?",
          options: ["@NotNull", "@NotEmpty", "@NotBlank", "@Size(min = 0)"],
          answer: 2,
          level: 'easy',
          why: "@NotBlank needs at least one non-space character. @NotNull allows \"\" and @NotEmpty allows \"   \".",
        },
        {
          q: "In Spring Boot 3, the validation annotations such as @NotBlank are imported from which package?",
          options: ["javax.validation.constraints", "jakarta.validation.constraints", "org.springframework.validation", "java.util.validation"],
          answer: 1,
          level: 'easy',
          why: "Spring Boot 3 moved to Jakarta EE, so it is jakarta.validation.constraints. javax.validation was used up to Spring Boot 2.",
        },
        {
          q: "Which starter must you add so that @Valid and @NotBlank actually work in a Spring Boot 3 project?",
          options: ["spring-boot-starter-web", "spring-boot-starter-data-jpa", "spring-boot-starter-security", "spring-boot-starter-validation"],
          answer: 3,
          level: 'easy',
          why: "spring-boot-starter-validation brings Hibernate Validator. Since Spring Boot 2.3 the web starter no longer includes it.",
        },
        {
          q: "What does a class marked `@RestControllerAdvice` do?",
          options: ["It replaces every @RestController in the project", "It validates request bodies automatically without @Valid", "It holds @ExceptionHandler methods that apply to all controllers and writes their return value as the response body", "It logs every request to a file"],
          answer: 2,
          level: 'easy',
          why: "@RestControllerAdvice = @ControllerAdvice + @ResponseBody: one central place for exception handlers that return JSON. It does not trigger validation itself.",
        },
        {
          q: "`TaskRequest` has `@NotBlank private String title;`. What happens when a client posts `{\"title\": \"\"}`?\n```java\n@PostMapping(\"/tasks\")\npublic ResponseEntity<TaskDto> create(@RequestBody TaskRequest req) {\n    return ResponseEntity.status(201).body(service.create(req));\n}\n```",
          options: ["400 Bad Request automatically", "The method runs normally; the constraints are not checked because @Valid is missing", "500 Internal Server Error", "422 Unprocessable Entity"],
          answer: 1,
          level: 'medium',
          why: "Constraints on a request body are only checked when the parameter is marked @Valid (or @Validated). Without it the empty title goes straight to the service.",
        },
        {
          q: "When a `@Valid @RequestBody` object fails validation, which exception does Spring throw?",
          options: ["HttpMessageNotReadableException", "ConstraintViolationException", "IllegalArgumentException", "MethodArgumentNotValidException"],
          answer: 3,
          level: 'medium',
          why: "A failed @Valid @RequestBody raises MethodArgumentNotValidException. HttpMessageNotReadableException is for broken JSON that cannot be parsed at all.",
        },
        {
          q: "If no exception handler is written, what status code does the client get when `@Valid` fails on a request body?",
          options: ["400 Bad Request", "404 Not Found", "500 Internal Server Error", "200 OK with an errors list"],
          answer: 0,
          level: 'medium',
          why: "Spring's default handling maps MethodArgumentNotValidException to 400 Bad Request. You write a handler to give a clearer body, not to change it from 500.",
        },
        {
          q: "Which annotation on an `Integer age` field makes sure the value is at least 18?",
          options: ["@Size(min = 18)", "@Min(18)", "@Pattern(regexp = \"18\")", "@Positive(18)"],
          answer: 1,
          level: 'medium',
          why: "@Min sets the smallest allowed number. @Size is for the length of strings and collections, not numbers.",
        },
        {
          q: "This handler sits in a `@RestControllerAdvice` class. What does the client receive when a service throws `ResourceNotFoundException(\"Task 9 not found\")`?\n```java\n@ExceptionHandler(ResourceNotFoundException.class)\n@ResponseStatus(HttpStatus.NOT_FOUND)\npublic ApiError handle(ResourceNotFoundException ex) {\n    return new ApiError(404, ex.getMessage());\n}\n```",
          options: ["200 OK with the ApiError body", "500, because an exception was thrown", "404 with the ApiError written as JSON", "404 with an empty body"],
          answer: 2,
          level: 'medium',
          why: "@ResponseStatus sets 404 and @RestControllerAdvice writes the returned ApiError as JSON. The exception is handled, so it never becomes a 500.",
        },
        {
          q: "A request has a blank title and a wrong email. What does this handler send back?\n```java\n@ExceptionHandler(MethodArgumentNotValidException.class)\npublic ResponseEntity<Map<String, String>> handle(MethodArgumentNotValidException ex) {\n    Map<String, String> errors = new HashMap<>();\n    ex.getBindingResult().getFieldErrors()\n      .forEach(fe -> errors.put(fe.getField(), fe.getDefaultMessage()));\n    return ResponseEntity.badRequest().body(errors);\n}\n```",
          options: ["400 with a JSON object that maps each failing field (title, email) to its message", "400 with only the first error", "500, because a Map is not a DTO", "422 with a list of exception names"],
          answer: 0,
          level: 'medium',
          why: "getFieldErrors() returns every failed field, and each is put in the map, so both title and email appear. badRequest() sets 400.",
        },
        {
          q: "A field is marked only `@Email private String email;`. The client leaves email out, so it is null. What does validation say?",
          options: ["It fails with an \"invalid email\" message", "It passes, because @Email treats null as valid; add @NotBlank if the email is required", "It throws NullPointerException", "It sets email to an empty string"],
          answer: 1,
          level: 'medium',
          why: "Almost all Bean Validation constraints except @NotNull/@NotBlank/@NotEmpty accept null. Combine @Email with @NotBlank to make the field required.",
        },
        {
          q: "`TaskRequest` has a field `private AssigneeDto assignee;` (no annotation on it), and `AssigneeDto` has `@NotBlank private String name;`. The controller uses `@Valid @RequestBody TaskRequest req`. A request comes with `\"assignee\": {\"name\": \"\"}`. What happens?",
          options: ["The blank name is rejected automatically", "It does not compile", "It is checked only for PUT requests", "The blank name is not checked, because the assignee field itself is not marked @Valid"],
          answer: 3,
          level: 'hard',
          why: "Validation goes into a nested object only when the field is marked @Valid (cascaded validation). Without it only TaskRequest's own fields are checked.",
        },
        {
          q: "One `@RestControllerAdvice` has two handlers: one for `Exception` (written first) and one for `ResourceNotFoundException`, which extends `RuntimeException`. A service throws `ResourceNotFoundException`. Which handler runs?",
          options: ["The Exception handler, because it is written first", "Both handlers run, one after the other", "The ResourceNotFoundException handler, because Spring picks the closest matching exception type", "The app fails to start because the handlers are ambiguous"],
          answer: 2,
          level: 'hard',
          why: "Spring chooses the handler whose exception type is nearest in the class hierarchy, not the first written. The Exception handler is a fallback for everything else.",
        },
        {
          q: "Which phone value passes this check?\n```java\n@Pattern(regexp = \"^[6-9]\\\\d{9}$\", message = \"Enter a 10-digit mobile number\")\nprivate String phone;\n```",
          options: ["9876543210", "+919876543210", "5876543210", "98765 43210"],
          answer: 0,
          level: 'hard',
          why: "The pattern needs a first digit 6–9 followed by exactly 9 more digits and nothing else. +91, a leading 5 or a space all break it.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'TaskFlow API: DTOs, Validation and Clean Error Responses',
      difficulty: 'medium',
      points: 100,
      description: `This is step 2 of the course project "TaskFlow API (CRUD, JPA, validation)". Continue in the same taskflow-api repository from step 1. The goal: bad input is rejected with a clear 400, missing data gives a clear 404, and every error the client sees has the same JSON shape.

1. Add spring-boot-starter-validation. Create request DTOs ProjectRequest and TaskRequest, and response DTOs ProjectResponse and TaskResponse. Controllers accept only request DTOs and return only response DTOs.

2. Write a mapper class (TaskMapper / ProjectMapper, plain Java, no library needed) with toEntity(request) and toResponse(entity) methods. The model classes may hold fields the client must not see (for example createdBy or internalNotes); prove they never appear in a response.

3. Validation rules: project name @NotBlank and @Size(max = 60); task title @NotBlank and @Size(min = 3, max = 100); status @NotNull; dueDate @FutureOrPresent; an optional ownerEmail with @Email. Write your own friendly message on every constraint.

4. Put @Valid on every @RequestBody parameter.

5. Create ResourceNotFoundException (extends RuntimeException) and throw it from the service whenever an id does not exist.

6. Create one GlobalExceptionHandler with @RestControllerAdvice that handles MethodArgumentNotValidException (400), ResourceNotFoundException (404), MethodArgumentTypeMismatchException (400) and a fallback Exception (500, without the stack trace).

7. Every error body must use one ApiError shape: timestamp, status, error, message, path, and for validation errors a fieldErrors map of field name to message.

Constraints: no try/catch blocks in controllers; no entity class is ever returned from a controller; the 500 body must not leak exception class names or stack traces.

Done means: in Postman, a valid POST still gives 201, a POST with three bad fields gives one 400 listing all three fields, a GET on a missing id gives a 404 ApiError, and the README shows a sample of each error body.`,
      deliverables: [
        'GitHub link to the taskflow-api repository with the new dto, mapper and exception packages',
        'Updated Postman collection export with at least four failing requests (blank title, short title, past due date, missing id)',
        'README section "Error responses" with sample JSON for 400 validation, 404 and 500',
        'Screenshots of the 400 response listing several field errors and of a 404 ApiError',
      ],
      rubric: [
        { criterion: 'DTOs and mapping', description: 'Separate request and response DTOs; a mapper converts both ways; no entity or hidden field leaks into any response.', points: 25 },
        { criterion: 'Validation rules', description: 'Every listed constraint is present with a friendly message, @Valid is on each @RequestBody, and nested or optional fields behave correctly.', points: 25 },
        { criterion: 'Global exception handling', description: 'One @RestControllerAdvice handles all four cases with the right status codes; no try/catch in controllers; 500 hides internals.', points: 30 },
        { criterion: 'Consistent error body', description: 'Every error uses the same ApiError shape, with a fieldErrors map for validation errors.', points: 10 },
        { criterion: 'Testing and README', description: 'Postman collection and README samples show each error case and match what the API really returns.', points: 10 },
      ],
      hints: [
        'Inside the MethodArgumentNotValidException handler, loop over ex.getBindingResult().getFieldErrors() and put fe.getField() and fe.getDefaultMessage() in a LinkedHashMap.',
        'Add HttpServletRequest as a parameter of the handler method and use request.getRequestURI() to fill the path field.',
        'A Java record (public record ApiError(Instant timestamp, int status, String error, String message, String path, Map<String, String> fieldErrors) {}) is a quick way to build the error body.',
      ],
    },
  },

  // ───────────────────────────── SPRING DATA JPA ─────────────────────────────
  {
    code: 'DATA_JPA',
    title: 'Spring Data JPA: Repositories, Queries & Paging',
    description: 'JpaRepository and its built-in methods, Optional from findById, derived query methods, @Query with JPQL and native SQL, named parameters, paging and sorting with Pageable, Page vs Slice, @Transactional and the controller-service-repository layers.',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "In `public interface TaskRepository extends JpaRepository<Task, Long>`, what does `Long` stand for?",
          options: ["The type of the Task entity's primary key (the @Id field)", "The maximum number of rows", "The version number of the table", "The default page size"],
          answer: 0,
          level: 'easy',
          why: "The two type parameters are the entity class and the type of its @Id. Page size and versions have nothing to do with it.",
        },
        {
          q: "What does `taskRepository.findById(5L)` return?",
          options: ["A Task, or null if not found", "An Optional<Task>", "A List<Task>", "An Iterable<Task>"],
          answer: 1,
          level: 'easy',
          why: "findById returns Optional<Task>, which is empty when no row has that id. This pushes you to handle the \"not found\" case instead of getting a surprise null.",
        },
        {
          q: "Do you need to write a class that implements `TaskRepository extends JpaRepository<Task, Long>`?",
          options: ["Yes, you must implement every method", "Only for the save() method", "No, Spring Data creates the implementation at runtime", "Only when you use @Query"],
          answer: 2,
          level: 'easy',
          why: "Spring Data generates a proxy class for the interface when the app starts, including derived and @Query methods. You only declare the methods.",
        },
        {
          q: "Which built-in repository method both inserts a new entity and updates an existing one?",
          options: ["persist()", "insert()", "update()", "save()"],
          answer: 3,
          level: 'easy',
          why: "save() inserts when the entity is new (for example id is null) and merges the changes when it already exists. JpaRepository has no insert() or update() methods.",
        },
        {
          q: "Which annotation on a service method makes several database changes succeed together or roll back together?",
          options: ["@Repository", "@Service", "@Transactional", "@Atomic"],
          answer: 2,
          level: 'easy',
          why: "@Transactional runs the method in one transaction: commit at the end, roll back if a runtime exception escapes. @Repository and @Service only mark the bean's role.",
        },
        {
          q: "Which users does this derived query return for `findByAgeGreaterThan(25)`?\n```java\nList<User> findByAgeGreaterThan(int age);\n```",
          options: ["Users with age 25 or more", "Users with age more than 25", "Users with age less than 25", "Users with age exactly 25"],
          answer: 1,
          level: 'medium',
          why: "GreaterThan becomes age > ?, which leaves out 25 itself. For 25 or more, the keyword is GreaterThanEqual.",
        },
        {
          q: "What does `findByNameContainingIgnoreCase(\"ram\")` select?\n```java\nList<Student> findByNameContainingIgnoreCase(String part);\n```",
          options: ["Only students named exactly ram", "Students whose name starts with ram, case-sensitive", "Students whose name contains ram anywhere, in any case (for example Ramesh, Sriram)", "Nothing: the app fails because Containing is not a keyword"],
          answer: 2,
          level: 'medium',
          why: "Containing wraps the value as %ram% in a LIKE and IgnoreCase compares upper-cased values, so Ramesh and Sriram both match. StartingWith would only match the start.",
        },
        {
          q: "In this query, what are `Task` and `t`?\n```java\n@Query(\"SELECT t FROM Task t WHERE t.status = :status AND t.project.id = :pid\")\nList<Task> byStatus(@Param(\"status\") TaskStatus status, @Param(\"pid\") Long projectId);\n```",
          options: ["Task is the entity class name and t is an alias; JPQL works with entity classes and their fields, not table and column names", "Task is the MySQL table name and t is a column", "Task is the repository name and t is a variable", "Task is a stored procedure and t its parameter"],
          answer: 0,
          level: 'medium',
          why: "JPQL is written against entities, so Task means the @Entity class and t.project.id walks its fields. :status and :pid are named parameters filled by @Param.",
        },
        {
          q: "Which rows does this request return?\n```java\nPageable p = PageRequest.of(2, 10, Sort.by(\"dueDate\").descending());\nPage<Task> page = taskRepository.findAll(p);\n```",
          options: ["Rows 11–20, sorted by dueDate", "Rows 2–10", "Rows 21–30, earliest dueDate first", "Rows 21–30, latest dueDate first"],
          answer: 3,
          level: 'medium',
          why: "Page numbers start at 0, so page 2 with size 10 is rows 21–30. descending() puts the latest due dates first.",
        },
        {
          q: "What is the difference between `Page<Task>` and `Slice<Task>` as a return type?",
          options: ["Slice runs an extra count query, Page does not", "Page also runs a count query, so it knows totalElements and totalPages; Slice only knows whether there is a next slice", "They are exactly the same", "Page cannot be sorted, Slice can"],
          answer: 1,
          level: 'medium',
          why: "Page needs the total, so Spring Data runs a SELECT COUNT as well. Slice skips that query, which is cheaper for \"load more\" screens.",
        },
        {
          q: "What is true about this method?\n```java\n@Query(value = \"SELECT * FROM tasks WHERE status = ?1\", nativeQuery = true)\nList<Task> findByStatusNative(String status);\n```",
          options: ["It is plain SQL using the database's table and column names; nativeQuery = true tells Spring not to treat it as JPQL", "It is JPQL, so tasks must be the entity class name", "Positional parameters like ?1 are not allowed in native queries", "It always returns a Page"],
          answer: 0,
          level: 'medium',
          why: "With nativeQuery = true the string goes to MySQL as it is, so it uses table/column names. ?1 means the first method argument.",
        },
        {
          q: "Which line turns a missing task into your own `ResourceNotFoundException` in the service?",
          options: ["Task t = repo.findById(id).get();", "Task t = repo.findById(id).isEmpty();", "Task t = repo.findById(id).orElseThrow(() -> new ResourceNotFoundException(\"Task \" + id + \" not found\"));", "Task t = repo.findById(id) == null ? throw new ResourceNotFoundException() : t;"],
          answer: 2,
          level: 'medium',
          why: "orElseThrow returns the task or throws the exception you supply. get() would throw NoSuchElementException instead, isEmpty() returns a boolean, and the last line is not valid Java.",
        },
        {
          q: "`Task` has a `project` field (a Project entity with an id) and a `status` field. What does this method select?\n```java\nList<Task> findByProjectIdAndStatusOrderByDueDateAsc(Long projectId, TaskStatus status);\n```",
          options: ["Tasks of that project OR with that status", "All tasks sorted by due date; the parameters are ignored", "Nothing: the app fails because OrderBy cannot be combined with And", "Tasks of that project that also have that status, earliest due date first"],
          answer: 3,
          level: 'hard',
          why: "ProjectId walks into task.project.id, And joins both conditions, and OrderByDueDateAsc sorts by due date rising. Or would be needed for either condition.",
        },
        {
          q: "`reassign` updates rows in the database. After the exception is thrown, are those updates saved?\n```java\n@Service\npublic class TaskService {\n    @Transactional\n    public void moveTasks(Long from, Long to) {\n        taskRepo.reassign(from, to);\n        Project target = projectRepo.findById(to).orElseThrow();\n        if (target.isClosed()) {\n            throw new IllegalStateException(\"Target project is closed\");\n        }\n    }\n}\n```",
          options: ["Yes, the update ran first, so it stays saved", "No: a RuntimeException leaving a @Transactional method rolls back the whole transaction", "No, but only because IllegalStateException is a checked exception", "Only if rollbackFor = Exception.class is added"],
          answer: 1,
          level: 'hard',
          why: "By default @Transactional rolls back on any unchecked (runtime) exception, and IllegalStateException is unchecked. rollbackFor is only needed to roll back on checked exceptions.",
        },
        {
          q: "Calling this method fails with an error saying the query is not a SELECT. What is missing?\n```java\n@Query(\"UPDATE Task t SET t.done = true WHERE t.project.id = :pid\")\nint closeAll(@Param(\"pid\") Long pid);\n```",
          options: ["@Modifying on the method (and calling it inside a @Transactional method)", "nativeQuery = true", "The method must return void", "@Param must be removed"],
          answer: 0,
          level: 'hard',
          why: "UPDATE and DELETE queries need @Modifying, and they must run in a transaction. The return type int (rows changed) is fine and the JPQL itself is correct.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'TaskFlow API: Persistence with Spring Data JPA on MySQL',
      difficulty: 'medium',
      points: 100,
      description: `This is step 3 of the course project "TaskFlow API (CRUD, JPA, validation)". Replace the in-memory Map from steps 1 and 2 with a real MySQL database using Spring Data JPA. The API from the outside must keep working exactly as before, plus paging, sorting and search.

1. Add spring-boot-starter-data-jpa and the MySQL driver (mysql-connector-j). Create a database taskflow and configure it in application.properties, reading the username and password from environment variables (DB_USER, DB_PASSWORD), not hard-coded.

2. Make Project and Task @Entity classes: Project (id, name, description, createdAt) and Task (id, title, status as an @Enumerated(EnumType.STRING) enum, dueDate, priority 1–5, and a @ManyToOne Project project). Use @OneToMany(mappedBy = "project") on Project only if you need it, and keep entities out of responses (use your step-2 DTOs).

3. Create ProjectRepository and TaskRepository extending JpaRepository. Use only built-in methods (save, findById, findAll, deleteById, existsById) for the normal CRUD.

4. Add these derived query methods and use them in endpoints: findByProjectId(Long projectId, Pageable pageable), findByStatus(TaskStatus status), findByTitleContainingIgnoreCase(String text), findByDueDateBefore(LocalDate date) for overdue tasks.

5. Add one @Query in JPQL with named parameters (for example tasks of a project with priority at least :min), and one native @Query (for example a count of tasks per status for a project).

6. GET /api/tasks?page=0&size=5&sort=dueDate,asc must return a page of tasks: accept a Pageable parameter in the controller, return a page DTO with content, page, size, totalElements and totalPages.

7. GET /api/tasks/search?q=report returns tasks whose title contains the text; GET /api/tasks/overdue returns tasks whose due date has passed and are not DONE.

8. Mark service methods that change data with @Transactional, and read-only ones with @Transactional(readOnly = true). Deleting a project must also delete its tasks in one transaction.

Constraints: controller → service → repository only (controllers never call repositories); findById results are handled with orElseThrow and your ResourceNotFoundException; add a data.sql or a seeder with at least 3 projects and 20 tasks so paging can be shown.

Done means: after a restart the data is still there, paging and sorting change the results as expected in Postman, and the README shows the SQL schema Hibernate created.`,
      deliverables: [
        'GitHub link to the taskflow-api repository with entity, repository and updated service packages',
        'README with database setup steps, the list of repository methods (derived, JPQL and native) and which endpoint uses each',
        'Postman collection export including paging/sorting requests (two different page and sort values) and the search and overdue endpoints',
        'Screenshot of MySQL Workbench (or the mysql client) showing the tasks table with seeded data',
        'Screenshot of one paged response showing totalElements and totalPages',
      ],
      rubric: [
        { criterion: 'Entities and mapping', description: 'Project and Task entities with correct @Id, @ManyToOne, enum stored as STRING; DTOs still used for every response.', points: 20 },
        { criterion: 'Repositories and queries', description: 'Built-in methods for CRUD; the four derived queries, one JPQL @Query with named parameters and one native query all work and are used.', points: 30 },
        { criterion: 'Paging and sorting', description: 'GET /api/tasks honours page, size and sort; the response carries page metadata; page numbers start at 0.', points: 20 },
        { criterion: 'Layers and transactions', description: 'Controller-service-repository structure respected; @Transactional on writing methods; cascading project delete is atomic; missing ids give 404.', points: 20 },
        { criterion: 'Setup, data and README', description: 'Credentials come from environment variables; seed data exists; README and screenshots make the project easy to run and check.', points: 10 },
      ],
      hints: [
        'Turn on spring.jpa.show-sql=true while developing so you can see the SQL each derived method produces.',
        'A controller parameter like @PageableDefault(size = 5, sort = "dueDate") Pageable pageable reads ?page=&size=&sort= for you.',
        'Use page.map(taskMapper::toResponse) to turn a Page<Task> into a Page<TaskResponse> without losing the paging numbers.',
      ],
    },
  },

  // ───────────────────────────── SECURITY & JWT ─────────────────────────────
  {
    code: 'SECURITY_JWT',
    title: 'Spring Security & JWT',
    description: 'Authentication vs authorisation, the security filter chain, SecurityFilterChain configuration in Spring Security 6, BCrypt, UserDetailsService, stateless sessions, JWT structure and validation, roles with hasRole and @PreAuthorize, 401 vs 403, CORS and keeping secrets out of code.',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What is the difference between authentication and authorisation?",
          options: ["Authentication checks who you are; authorisation checks what you are allowed to do", "Authentication checks what you can do; authorisation checks who you are", "They mean the same thing", "Authentication is for APIs and authorisation is for web pages"],
          answer: 0,
          level: 'easy',
          why: "Logging in proves your identity (authentication). Deciding whether that user may call an endpoint, for example by role, is authorisation.",
        },
        {
          q: "What are the three parts of a JWT, separated by dots?",
          options: ["username.password.role", "header.payload.signature", "header.body.footer", "key.value.expiry"],
          answer: 1,
          level: 'easy',
          why: "A JWT is header.payload.signature, each part Base64URL-encoded. A password must never be inside it.",
        },
        {
          q: "Which PasswordEncoder should be used to store user passwords?",
          options: ["Base64 encoding", "MD5 hashing", "BCryptPasswordEncoder", "NoOpPasswordEncoder"],
          answer: 2,
          level: 'easy',
          why: "BCrypt is a slow hash with a built-in random salt, made for passwords. Base64 can be reversed by anyone and MD5 is far too fast to resist guessing.",
        },
        {
          q: "A request reaches a protected endpoint with no token at all. Which status code should the API return?",
          options: ["403 Forbidden", "400 Bad Request", "404 Not Found", "401 Unauthorized"],
          answer: 3,
          level: 'easy',
          why: "401 means \"we do not know who you are, please authenticate\". 403 is for a known user who lacks permission.",
        },
        {
          q: "In the usual setup for a React front end and a stateless Spring API, how does the client send the JWT with each request?",
          options: ["In the request body of every GET", "In an X-Token query parameter", "In the header Authorization: Bearer <token>", "In the Accept header"],
          answer: 2,
          level: 'easy',
          why: "The standard way is the Authorization header with the Bearer scheme, which your JWT filter reads. GET requests should not carry a body.",
        },
        {
          q: "A logged-in user with role CANDIDATE calls an endpoint that only RECRUITER may use. Which status code is correct?",
          options: ["401 Unauthorized", "403 Forbidden", "404 Not Found", "500 Internal Server Error"],
          answer: 1,
          level: 'medium',
          why: "The user is authenticated but not allowed, which is 403. 401 is only for a missing or invalid identity.",
        },
        {
          q: "A JWT is signed with HS256. Can someone who steals the token read the payload?",
          options: ["No, signing encrypts the payload", "Yes: the payload is only Base64URL-encoded; the signature proves it was not changed, so never put secrets in it", "Only the server that holds the key can read it", "Only after the token expires"],
          answer: 1,
          level: 'medium',
          why: "Signing protects integrity, not secrecy; anyone can decode the payload (try jwt.io). Encryption (JWE) is a different thing.",
        },
        {
          q: "What does this line in a `SecurityFilterChain` bean do?\n```java\nhttp.sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS));\n```",
          options: ["Spring Security will not create or use an HTTP session to remember the user; every request must bring its own token", "It turns off all security checks", "It deletes the user after each request", "It turns off CSRF protection"],
          answer: 0,
          level: 'medium',
          why: "STATELESS means no JSESSIONID-based login is kept, which fits a JWT API. CSRF is switched off separately with http.csrf(...).",
        },
        {
          q: "`.requestMatchers(\"/api/jobs/**\").hasRole(\"RECRUITER\")` checks for which authority on the user?",
          options: ["RECRUITER", "USER_RECRUITER", "AUTH_RECRUITER", "ROLE_RECRUITER"],
          answer: 3,
          level: 'medium',
          why: "hasRole adds the ROLE_ prefix for you, so the user must have the authority ROLE_RECRUITER. hasAuthority(\"RECRUITER\") would check the name without the prefix.",
        },
        {
          q: "You wrote `@PreAuthorize(\"hasRole('RECRUITER')\")` on a controller method, but candidates can still call it. What is most likely missing?",
          options: ["@EnableWebMvc", "@EnableJpaRepositories", "@EnableMethodSecurity on a configuration class", "@EnableScheduling"],
          answer: 2,
          level: 'medium',
          why: "In Spring Security 6, @PreAuthorize is only checked after @EnableMethodSecurity is added. The other annotations switch on unrelated features.",
        },
        {
          q: "Where should the JWT signing secret be kept?",
          options: ["In an environment variable or secret store, read through application.properties", "As a constant in JwtService.java", "Inside the token payload", "In the React app so it can sign tokens too"],
          answer: 0,
          level: 'medium',
          why: "A secret in code ends up in Git and in every copy of the project. Anyone who has the secret can make valid tokens, so it must never reach the payload or the browser.",
        },
        {
          q: "Your `JwtAuthFilter` is added with `http.addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class)`. What should it do for a request with a valid Bearer token?",
          options: ["Issue a fresh token on every request", "Save the token in the database", "Redirect the request to /login", "Read the token, check its signature and expiry, load the user and put an Authentication into the SecurityContextHolder"],
          answer: 3,
          level: 'medium',
          why: "Setting the Authentication in the SecurityContext is what tells the later authorisation checks who the user is. Without it the request is treated as anonymous and gets 401.",
        },
        {
          q: "The React app on http://localhost:3000 calls the API on http://localhost:8080. Postman works, but the browser shows a CORS error. Why?",
          options: ["The browser blocks calls to another origin unless the API answers with Access-Control-Allow-Origin for http://localhost:3000; configure a CorsConfigurationSource and enable http.cors(...)", "Postman sends a different JWT", "The API server is down", "React must use https to call any API"],
          answer: 0,
          level: 'hard',
          why: "CORS is enforced by browsers only, which is why Postman is unaffected. With Spring Security, CORS must be enabled in the filter chain so preflight OPTIONS requests are answered before the auth checks.",
        },
        {
          q: "What happens with this Spring Security 6 configuration?\n```java\nhttp\n  .csrf(csrf -> csrf.disable())\n  .authorizeHttpRequests(auth -> auth\n      .anyRequest().authenticated()\n      .requestMatchers(\"/api/auth/**\").permitAll());\n```",
          options: ["/api/auth/** is public and everything else needs a login", "Everything becomes public", "The app fails to start: no rule may come after anyRequest(), so permitAll rules must be written first", "Only /api/auth/** needs a login"],
          answer: 2,
          level: 'hard',
          why: "Rules are matched in order and anyRequest() must be last; Spring Security 6 throws an error at startup if requestMatchers follows it. Put the permitAll lines before anyRequest().authenticated().",
        },
        {
          q: "At login, why do we call `passwordEncoder.matches(rawPassword, storedHash)` instead of `passwordEncoder.encode(rawPassword).equals(storedHash)`?",
          options: ["matches() is faster than equals()", "BCrypt adds a random salt, so encoding the same password twice gives different hashes; matches() reads the salt from the stored hash and checks correctly", "encode() is deprecated in Spring Security 6", "The stored hash is encrypted and matches() decrypts it first"],
          answer: 1,
          level: 'hard',
          why: "Each encode() call uses a new salt, so equals() would almost always be false. BCrypt hashes cannot be decrypted; matches() re-hashes with the same salt and compares.",
        },
      ],
    },
    assignment: {
      type: 'project',
      title: 'HireHub Secured Backend: JWT Login and Role-Based Access',
      difficulty: 'medium',
      points: 100,
      description: `This is a step of the course project "HireHub secured backend (JWT, roles)". HireHub is a small job portal: recruiters post jobs, candidates browse and apply. In this step you secure the API with Spring Security 6 and JWT so that only the right users can call each endpoint.

Build on a Spring Boot 3 project (Spring Web, Spring Data JPA, MySQL, Validation, Spring Security) and a JWT library such as io.jsonwebtoken (jjwt).

1. A User entity (id, name, email unique, password, role) where role is an enum RECRUITER or CANDIDATE. Passwords are stored only as BCrypt hashes.

2. POST /api/auth/register takes { name, email, password, role } with validation (email format, password at least 8 characters) and returns 201. A duplicate email returns 409 Conflict with your error body.

3. POST /api/auth/login takes { email, password } and returns 200 with { "token": "...", "role": "...", "expiresIn": 3600 }. Wrong email or password returns 401 with a generic message (do not say which one was wrong).

4. A UserDetailsService that loads users by email, and a JwtService that creates tokens (subject = email, a role claim, 1 hour expiry) and validates signature and expiry.

5. A JwtAuthFilter (extends OncePerRequestFilter) that reads Authorization: Bearer <token>, validates it and sets the Authentication in the SecurityContextHolder. It is added before UsernamePasswordAuthenticationFilter.

6. A SecurityFilterChain bean: CSRF disabled, sessions STATELESS, /api/auth/** and GET /api/jobs public, POST/PUT/DELETE /api/jobs/** only for RECRUITER, POST /api/jobs/{id}/apply only for CANDIDATE, GET /api/applications/mine for CANDIDATE, GET /api/jobs/{id}/applications for RECRUITER (use @PreAuthorize with @EnableMethodSecurity on at least one of these), everything else authenticated.

7. Return JSON bodies (not HTML pages) for 401 and 403 by adding an AuthenticationEntryPoint and an AccessDeniedHandler.

8. CORS: allow http://localhost:3000 (the React front end) with the Authorization header and methods GET, POST, PUT, DELETE, OPTIONS.

Constraints: the JWT secret and DB password come from environment variables (JWT_SECRET, DB_PASSWORD) and are never committed; no password or hash is ever returned in a response; no deprecated WebSecurityConfigurerAdapter.

Done means: in Postman you can show, in order, register two users (one of each role), log in as each, a recruiter creating a job (201), a candidate trying to create a job (403), a call with no token (401), a call with a tampered or expired token (401), and a candidate applying to the job (201).`,
      deliverables: [
        'GitHub link to the hirehub-backend repository (with .env or secrets excluded by .gitignore)',
        'README explaining the security setup: the endpoint-to-role table, how to set JWT_SECRET and how to get a token',
        'Postman collection export with an environment variable for the token and requests for every case listed under "Done means"',
        'Screenshots of the 401 (no token), 403 (wrong role) and 201 (allowed) responses, plus the users table showing BCrypt hashes',
      ],
      rubric: [
        { criterion: 'Register and login', description: 'BCrypt hashing, validation, 409 for duplicate email, login returns a signed JWT with role and expiry; wrong credentials give a generic 401.', points: 25 },
        { criterion: 'JWT filter and stateless chain', description: 'SecurityFilterChain bean in Spring Security 6 style; STATELESS sessions; the filter validates signature and expiry and sets the SecurityContext correctly.', points: 25 },
        { criterion: 'Role-based access', description: 'Every endpoint is protected exactly as specified with hasRole and @PreAuthorize; 401 and 403 are returned as JSON in the right cases.', points: 25 },
        { criterion: 'Safe configuration and CORS', description: 'Secrets come from environment variables, nothing sensitive in Git or responses, CORS allows the React origin only.', points: 15 },
        { criterion: 'Postman proof and README', description: 'Collection and screenshots demonstrate every case; README is clear enough for a teammate to run the project.', points: 10 },
      ],
      hints: [
        'Store the role in the token as a claim and, in the filter, build new SimpleGrantedAuthority("ROLE_" + role) so hasRole("RECRUITER") matches.',
        'Expose an AuthenticationManager bean from AuthenticationConfiguration and call authenticate(new UsernamePasswordAuthenticationToken(email, password)) in the login service; catch BadCredentialsException to return 401.',
        'Write the requestMatchers rules from most specific to least specific, with anyRequest().authenticated() last.',
      ],
    },
  },
];
