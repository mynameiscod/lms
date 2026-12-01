import { LibTopic } from '../types';

export const coreJavaC: LibTopic[] = [
  // ───────────────────────────── ABSTRACTION_INTERFACES ─────────────────────────────
  {
    code: 'ABSTRACTION_INTERFACES',
    title: 'Abstraction: Abstract Classes & Interfaces',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What happens when this code is compiled?\n```java\nabstract class Shape {\n  abstract double area();\n}\nclass Main {\n  public static void main(String[] args) {\n    Shape s = new Shape();\n  }\n}\n```",
          options: ["It compiles and prints nothing", "Compile error: Shape is abstract; cannot be instantiated", "It compiles but throws an exception at run time", "Compile error: area() must have a body"],
          answer: 1,
          level: 'easy',
          why: "You can never create an object of an abstract class with new. An abstract method is allowed to have no body; only the object creation is the problem.",
        },
        {
          q: "Which keyword does a class use to take on an interface?",
          options: ["inherits", "uses", "implements", "extends"],
          answer: 2,
          level: 'easy',
          why: "A class implements an interface. extends is used when a class inherits another class (or an interface extends another interface).",
        },
        {
          q: "What is an abstract method?",
          options: ["A method with no body that a concrete subclass must override", "A method that is private and cannot be called", "A method that runs automatically when the object is created", "A static method that belongs to the class"],
          answer: 0,
          level: 'easy',
          why: "An abstract method only declares the signature and ends with a semicolon. Every non-abstract subclass must give it a body. The method that runs on object creation is a constructor.",
        },
        {
          q: "A field declared in an interface, like `int MAX = 5;`, is automatically:",
          options: ["private and static", "protected and final", "public, with one copy per object", "public, static and final"],
          answer: 3,
          level: 'easy',
          why: "Every field in an interface is a constant: public static final, even if you do not write those words. So there is only one copy and it cannot be changed.",
        },
        {
          q: "How many interfaces can one class implement?",
          options: ["Only one", "At most two", "Any number, separated by commas", "None, if the class already extends another class"],
          answer: 2,
          level: 'easy',
          why: "A class can extend only one class but implement many interfaces, for example class Phone implements Camera, MusicPlayer. Extending a class does not stop it from implementing interfaces.",
        },
        {
          q: "What is printed?\n```java\nabstract class Vehicle {\n  Vehicle() { System.out.print(\"V \"); }\n  abstract void run();\n}\nclass Bike extends Vehicle {\n  Bike() { System.out.print(\"B \"); }\n  void run() { System.out.print(\"run\"); }\n}\nclass Main {\n  public static void main(String[] args) {\n    Vehicle v = new Bike();\n    v.run();\n  }\n}\n```",
          options: ["B run", "V B run", "Compile error: an abstract class cannot have a constructor", "B V run"],
          answer: 1,
          level: 'medium',
          why: "An abstract class can have a constructor; it runs when a subclass object is created. The parent constructor runs first (V), then the child's (B), then run() is called.",
        },
        {
          q: "What is printed?\n```java\ninterface Greeter {\n  default String greet() { return \"Hello\"; }\n}\nclass Hindi implements Greeter {\n  public String greet() { return \"Namaste\"; }\n}\nclass English implements Greeter { }\nclass Main {\n  public static void main(String[] args) {\n    Greeter a = new Hindi();\n    Greeter b = new English();\n    System.out.println(a.greet() + \" \" + b.greet());\n  }\n}\n```",
          options: ["Hello Hello", "Namaste Namaste", "Compile error: English does not implement greet()", "Namaste Hello"],
          answer: 3,
          level: 'medium',
          why: "A default method has a body, so a class may override it (Hindi) or simply use it (English). English does not have to implement greet() because it is not abstract.",
        },
        {
          q: "Why does this NOT compile?\n```java\ninterface Payable {\n  void pay(int amount);\n}\nclass Upi implements Payable {\n  void pay(int amount) {\n    System.out.println(\"Paid \" + amount);\n  }\n}\n```",
          options: ["pay in Upi must be public, because interface methods are public", "Upi must be declared abstract", "An interface method cannot take a parameter", "Upi must call super.pay(amount) first"],
          answer: 0,
          level: 'medium',
          why: "Interface methods are public, and an overriding method cannot make access weaker. Without the public keyword, pay in Upi has package access, so the compiler rejects it.",
        },
        {
          q: "Which call compiles?\n```java\ninterface MathUtil {\n  static int square(int x) { return x * x; }\n}\nclass Calc implements MathUtil { }\n```",
          options: ["new Calc().square(4)", "Calc.square(4)", "MathUtil.square(4)", "MathUtil.super.square(4)"],
          answer: 2,
          level: 'medium',
          why: "A static method in an interface is not inherited by the classes that implement it. It can only be called through the interface name, MathUtil.square(4).",
        },
        {
          q: "Can an abstract class have zero abstract methods?",
          options: ["Yes, and it still cannot be instantiated with new", "No, it must have at least one abstract method", "Yes, and then it can be instantiated with new", "Only if it also implements an interface"],
          answer: 0,
          level: 'medium',
          why: "Marking a class abstract is enough to stop new on it, even when all its methods have bodies. It is a way to say: use this only as a parent class.",
        },
        {
          q: "What happens when this is compiled?\n```java\nabstract class Account {\n  abstract double interest();\n  abstract String type();\n}\nclass Savings extends Account {\n  double interest() { return 4.0; }\n}\n```",
          options: ["It compiles; type() returns null by default", "Compile error: Savings must override type() or be declared abstract", "It compiles, but calling type() throws an exception", "Compile error: Account needs a constructor"],
          answer: 1,
          level: 'medium',
          why: "A concrete subclass must give a body to every abstract method it inherits. Savings skips type(), so it must either add it or be marked abstract itself.",
        },
        {
          q: "What happens?\n```java\ninterface Config {\n  int MAX = 5;\n}\nclass Main implements Config {\n  public static void main(String[] args) {\n    MAX = 10;\n    System.out.println(MAX);\n  }\n}\n```",
          options: ["It prints 10", "It prints 5", "Compile error: cannot assign a value to final variable MAX", "It compiles but fails at run time"],
          answer: 2,
          level: 'medium',
          why: "Interface fields are public static final, so MAX is a constant. Assigning to it is caught by the compiler; the code never runs.",
        },
        {
          q: "What is printed?\n```java\ninterface A { default String hi() { return \"A\"; } }\ninterface B { default String hi() { return \"B\"; } }\nclass C implements A, B {\n  public String hi() { return A.super.hi() + B.super.hi(); }\n}\nclass Main {\n  public static void main(String[] args) {\n    System.out.println(new C().hi());\n  }\n}\n```",
          options: ["A", "B", "AB", "Compile error: a class cannot implement two interfaces with the same default method"],
          answer: 2,
          level: 'hard',
          why: "When two interfaces give the same default method, the class must override it, and it can call a chosen one with InterfaceName.super.method(). Here both are called, giving AB.",
        },
        {
          q: "Which of these can an abstract class have, but an interface cannot?",
          options: ["Instance fields that hold each object's state, and constructors", "Methods with a body", "static methods", "Constants"],
          answer: 0,
          level: 'hard',
          why: "Interfaces can have default and static methods with bodies, and constants, but no instance fields and no constructors. Use an abstract class when subclasses share state.",
        },
        {
          q: "What is printed?\n```java\nabstract class Base {\n  Base() { show(); }\n  abstract void show();\n}\nclass Child extends Base {\n  int x = 5;\n  void show() { System.out.println(\"x = \" + x); }\n}\nclass Main {\n  public static void main(String[] args) {\n    new Child();\n  }\n}\n```",
          options: ["x = 5", "x = 0", "Compile error: a constructor cannot call an abstract method", "NullPointerException"],
          answer: 1,
          level: 'hard',
          why: "The Base constructor runs before Child's field x = 5 is set, but the call show() still goes to Child's version. At that moment x still has its default value 0.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Payment Gateway with an Interface',
      difficulty: 'medium',
      points: 100,
      description: "An online shop accepts three payment methods. Each method charges a different fee. Model them with abstraction and print a bill for every payment.\n\nYou must write:\n- an interface PaymentMethod with the abstract methods String label() and double fee(double amount), and a default method double total(double amount) that returns amount + fee(amount);\n- an abstract class BasePayment that implements PaymentMethod, stores the label through its constructor and returns it from label();\n- three classes that extend BasePayment: Upi (fee 0), Card (fee is 2% of the amount) and NetBanking (flat fee of 10).\nMain must use the PaymentMethod type, not if-else on the fee rules.\n\nInput:\nLine 1: N, the number of payments.\nNext N lines: CODE amount, for example CARD 1000. CODE is one of UPI, CARD, NETBANKING (exact uppercase). Any other code is invalid.\n\nOutput:\nFor a valid payment: LABEL: amount A, fee F, total T (all numbers with 2 decimals).\nFor an invalid code: Invalid method: CODE\nLast line: Collected: X, the sum of the totals of the valid payments, with 2 decimals.\n\nExample input:\n4\nUPI 500\nCARD 1000\nNETBANKING 250.5\nCASH 100\n\nExample output:\nUPI: amount 500.00, fee 0.00, total 500.00\nCARD: amount 1000.00, fee 20.00, total 1020.00\nNETBANKING: amount 250.50, fee 10.00, total 260.50\nInvalid method: CASH\nCollected: 1780.50",
      hints: [
        "Write a small helper that turns a code into a PaymentMethod object (new Upi(), new Card() ...) and returns null for an unknown code.",
        "BasePayment's constructor takes the label, so Upi's constructor can simply call super(\"UPI\").",
        "Use String.format(\"%.2f\", value) for every number you print.",
      ],
      starter: `import java.util.Scanner;

// TODO: interface PaymentMethod with label(), fee(amount) and a default total(amount)

// TODO: abstract class BasePayment implements PaymentMethod (stores the label)

// TODO: classes Upi, Card and NetBanking extending BasePayment

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.next());
        double collected = 0;
        for (int i = 0; i < n; i++) {
            String code = sc.next();
            double amount = Double.parseDouble(sc.next());
            // TODO: find the PaymentMethod for code, print its line or "Invalid method: CODE"
        }
        // TODO: print Collected: X
    }
}
`,
      solution: `import java.util.Scanner;

interface PaymentMethod {
    String label();

    double fee(double amount);

    default double total(double amount) {
        return amount + fee(amount);
    }
}

abstract class BasePayment implements PaymentMethod {
    private final String label;

    BasePayment(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }
}

class Upi extends BasePayment {
    Upi() { super("UPI"); }

    public double fee(double amount) { return 0; }
}

class Card extends BasePayment {
    Card() { super("CARD"); }

    public double fee(double amount) { return amount * 0.02; }
}

class NetBanking extends BasePayment {
    NetBanking() { super("NETBANKING"); }

    public double fee(double amount) { return 10; }
}

public class Main {
    static PaymentMethod find(String code) {
        switch (code) {
            case "UPI": return new Upi();
            case "CARD": return new Card();
            case "NETBANKING": return new NetBanking();
            default: return null;
        }
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.next());
        double collected = 0;
        for (int i = 0; i < n; i++) {
            String code = sc.next();
            double amount = Double.parseDouble(sc.next());
            PaymentMethod m = find(code);
            if (m == null) {
                System.out.println("Invalid method: " + code);
                continue;
            }
            double total = m.total(amount);
            collected += total;
            System.out.println(m.label() + ": amount " + String.format("%.2f", amount)
                    + ", fee " + String.format("%.2f", m.fee(amount))
                    + ", total " + String.format("%.2f", total));
        }
        System.out.println("Collected: " + String.format("%.2f", collected));
    }
}
`,
      tests: [
        { input: "4\nUPI 500\nCARD 1000\nNETBANKING 250.5\nCASH 100", output: "UPI: amount 500.00, fee 0.00, total 500.00\nCARD: amount 1000.00, fee 20.00, total 1020.00\nNETBANKING: amount 250.50, fee 10.00, total 260.50\nInvalid method: CASH\nCollected: 1780.50" },
        { input: "1\nCARD 250", output: "CARD: amount 250.00, fee 5.00, total 255.00\nCollected: 255.00" },
        { input: "2\nCHEQUE 100\nBITCOIN 5", output: "Invalid method: CHEQUE\nInvalid method: BITCOIN\nCollected: 0.00" },
        { input: "3\nUPI 1\nNETBANKING 5\nCARD 50", output: "UPI: amount 1.00, fee 0.00, total 1.00\nNETBANKING: amount 5.00, fee 10.00, total 15.00\nCARD: amount 50.00, fee 1.00, total 51.00\nCollected: 67.00" },
        { input: "3\nCARD 1999.5\nupi 100\nUPI 0", output: "CARD: amount 1999.50, fee 39.99, total 2039.49\nInvalid method: upi\nUPI: amount 0.00, fee 0.00, total 0.00\nCollected: 2039.49", hidden: true },
        { input: "5\nNETBANKING 1000\nNETBANKING 1000\nCARD 100\nUPI 750.25\nWALLET 300", output: "NETBANKING: amount 1000.00, fee 10.00, total 1010.00\nNETBANKING: amount 1000.00, fee 10.00, total 1010.00\nCARD: amount 100.00, fee 2.00, total 102.00\nUPI: amount 750.25, fee 0.00, total 750.25\nInvalid method: WALLET\nCollected: 2872.25", hidden: true },
      ],
    },
  },

  // ───────────────────────────── LAMBDAS ─────────────────────────────
  {
    code: 'LAMBDAS',
    title: 'Functional Interfaces & Lambda Expressions',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What makes an interface a functional interface?",
          options: ["It has exactly one abstract method", "It has only default methods", "It is declared final", "It has at least two abstract methods"],
          answer: 0,
          level: 'easy',
          why: "A functional interface has exactly one abstract method, so a lambda knows which method it is writing. Default and static methods do not count.",
        },
        {
          q: "What is printed?\n```java\nPredicate<Integer> isEven = n -> n % 2 == 0;\nSystem.out.println(isEven.test(7));\n```",
          options: ["true", "7", "false", "Compile error: a lambda cannot return boolean"],
          answer: 2,
          level: 'easy',
          why: "A Predicate's test method returns a boolean. 7 % 2 is 1, not 0, so the lambda returns false.",
        },
        {
          q: "Which built-in functional interface takes no input and returns a value?",
          options: ["Consumer<T>", "Supplier<T>", "Predicate<T>", "Function<T, R>"],
          answer: 1,
          level: 'easy',
          why: "Supplier<T> has T get() with no parameters. Consumer is the opposite: it takes a value and returns nothing.",
        },
        {
          q: "What is printed?\n```java\nFunction<String, Integer> len = s -> s.length();\nSystem.out.println(len.apply(\"Chennai\"));\n```",
          options: ["Chennai", "6", "8", "7"],
          answer: 3,
          level: 'easy',
          why: "Function<String, Integer> takes a String and returns an Integer. apply runs the lambda, and \"Chennai\" has 7 characters.",
        },
        {
          q: "Which is a valid lambda for BiFunction<Integer, Integer, Integer> that adds the two numbers?",
          options: ["(a, b) -> a + b", "a, b -> a + b", "(a, b) => a + b", "(a, b) -> { a + b }"],
          answer: 0,
          level: 'easy',
          why: "Two parameters need brackets, and Java uses ->, not =>. With braces you must write return a + b;, so { a + b } alone does not compile.",
        },
        {
          q: "What happens?\n```java\nint count = 0;\nRunnable r = () -> System.out.println(count);\ncount++;\nr.run();\n```",
          options: ["It prints 0", "It prints 1", "Compile error: count must be final or effectively final", "It fails at run time"],
          answer: 2,
          level: 'medium',
          why: "A lambda can use a local variable only if it is never changed after it is set (effectively final). count++ changes it, so the compiler rejects the lambda.",
        },
        {
          q: "What happens when this is compiled?\n```java\n@FunctionalInterface\ninterface Calc {\n  int apply(int a, int b);\n  int undo(int a);\n}\n```",
          options: ["It compiles; lambdas will implement apply only", "Compile error: Calc is not a functional interface, it has two abstract methods", "It compiles, but every lambda fails at run time", "Compile error: @FunctionalInterface needs a default method"],
          answer: 1,
          level: 'medium',
          why: "@FunctionalInterface asks the compiler to check that there is exactly one abstract method. Calc has two, so compilation fails.",
        },
        {
          q: "What is printed?\n```java\nUnaryOperator<Integer> twice = x -> x * 2;\nFunction<Integer, Integer> plus3 = x -> x + 3;\nSystem.out.println(twice.andThen(plus3).apply(5));\n```",
          options: ["16", "13", "10", "8"],
          answer: 1,
          level: 'medium',
          why: "andThen runs twice first and then plus3: 5 * 2 = 10, then 10 + 3 = 13. 16 would be the order the other way round (compose).",
        },
        {
          q: "In this code, which lambda does System.out::println stand for?\n```java\nList<String> names = Arrays.asList(\"ravi\", \"asha\");\nnames.forEach(System.out::println);\n```",
          options: ["n -> System.out.println(n)", "() -> System.out.println()", "(a, b) -> System.out.println(a + b)", "n -> System.out.println(names)"],
          answer: 0,
          level: 'medium',
          why: "forEach needs a Consumer<String>, which takes one value. The method reference passes that value to println, so it is the same as n -> System.out.println(n).",
        },
        {
          q: "What is printed?\n```java\nList<String> cities = new ArrayList<>(List.of(\"Pune\", \"Goa\", \"Delhi\"));\ncities.sort((a, b) -> a.length() - b.length());\nSystem.out.println(cities);\n```",
          options: ["[Delhi, Goa, Pune]", "[Pune, Goa, Delhi]", "[Delhi, Pune, Goa]", "[Goa, Pune, Delhi]"],
          answer: 3,
          level: 'medium',
          why: "The lambda is a Comparator that orders by length, shortest first: Goa (3), Pune (4), Delhi (5). [Delhi, Goa, Pune] would be alphabetical order.",
        },
        {
          q: "What is printed?\n```java\nSupplier<String> s = () -> \"Hi\";\nConsumer<String> c = x -> System.out.print(x + \"!\");\nc.accept(s.get());\n```",
          options: ["Hi", "!Hi", "Hi!", "Compile error: a Consumer must return a value"],
          answer: 2,
          level: 'medium',
          why: "s.get() supplies \"Hi\", and the Consumer prints it with ! after it. A Consumer returns nothing (void), which is allowed.",
        },
        {
          q: "What is printed?\n```java\nPredicate<Integer> pos = n -> n > 0;\nPredicate<Integer> small = n -> n < 10;\nSystem.out.println(pos.and(small).test(15) + \" \" + pos.negate().test(-3));\n```",
          options: ["true true", "false false", "true false", "false true"],
          answer: 3,
          level: 'medium',
          why: "15 is positive but not below 10, so and gives false. negate flips pos: -3 is not positive, so the flipped result is true.",
        },
        {
          q: "What happens?\n```java\nList<Runnable> tasks = new ArrayList<>();\nfor (int i = 0; i < 3; i++) {\n  tasks.add(() -> System.out.print(i));\n}\n```",
          options: ["Each task prints 0, 1 and 2 when run", "Each task prints 3 when run", "Compile error: i is not effectively final", "It compiles, and every task prints 0"],
          answer: 2,
          level: 'hard',
          why: "The loop variable i changes on every pass (i++), so a lambda cannot capture it. Copying it first, int j = i; and using j in the lambda, fixes it.",
        },
        {
          q: "What is printed?\n```java\nFunction<String, Integer> f = Integer::parseInt;\nBiFunction<String, String, Boolean> g = String::equalsIgnoreCase;\nSystem.out.println(f.apply(\"41\") + 1 + \" \" + g.apply(\"Java\", \"JAVA\"));\n```",
          options: ["411 true", "42 true", "42 false", "Compile error: equalsIgnoreCase takes only one argument"],
          answer: 1,
          level: 'hard',
          why: "f.apply(\"41\") gives the number 41, and 41 + 1 is 42 before any String appears. For String::equalsIgnoreCase the first argument becomes the object, so it is \"Java\".equalsIgnoreCase(\"JAVA\"), which is true.",
        },
        {
          q: "Which line does NOT compile? (All needed imports are present.)",
          options: ["Runnable r = () -> {};", "Supplier<Integer> s = () -> 5;", "Object o = () -> 5;", "Callable<Integer> c = () -> 5;"],
          answer: 2,
          level: 'hard',
          why: "A lambda needs a functional interface as its target type. Object is not an interface, so the compiler does not know which method the lambda is. Callable and Supplier both fit () -> 5.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Discount Engine with Lambdas',
      difficulty: 'medium',
      points: 100,
      description: "A shop wants its discount rules written as lambdas, so new rules can be swapped in easily. Read the products, work out each final price, and list the costly items.\n\nRules, applied in this order:\n1. Category ELECTRONICS gets 10% off. Category GROCERY gets 5% off. Any other category gets no category discount.\n2. Then, if the price after step 1 is 2000 or more, a further flat 100 is taken off.\n\nYou must use: a Predicate<Product> to test the category, a Function (for example Function<Product, Double>) for the step-1 price, a UnaryOperator<Double> or Function for step 2 joined with andThen, a Consumer<Product> passed to forEach to print each product, and a Predicate<Product> to pick the costly items.\n\nInput:\nLine 1: N, the number of products.\nNext N lines: name category price, for example Laptop ELECTRONICS 50000 (name and category are single words, price is a whole number).\nLast line: LIMIT, a whole number.\n\nOutput:\nOne line per product, in input order: name: price -> final (both with 2 decimals).\nThen: Costly items (>= LIMIT): the names whose final price is LIMIT or more, in input order, joined by \", \". If there are none, print none after the colon.\n\nExample input:\n4\nLaptop ELECTRONICS 50000\nRice GROCERY 1200\nPen STATIONERY 20\nHeadphones ELECTRONICS 2000\n1500\n\nExample output:\nLaptop: 50000.00 -> 44900.00\nRice: 1200.00 -> 1140.00\nPen: 20.00 -> 20.00\nHeadphones: 2000.00 -> 1800.00\nCostly items (>= 1500): Laptop, Headphones",
      hints: [
        "Function<Product, Double> stepOne = p -> ...; and UnaryOperator<Double> stepTwo = x -> x >= 2000 ? x - 100 : x; then stepOne.andThen(stepTwo) gives the full rule.",
        "A lambda can use LIMIT only if that variable is never changed after it is read (effectively final).",
        "Collect the costly names in a List<String> and print them with String.join(\", \", list).",
      ],
      starter: `import java.util.*;
import java.util.function.*;

class Product {
    String name;
    String category;
    double price;

    Product(String name, String category, double price) {
        this.name = name;
        this.category = category;
        this.price = price;
    }
}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.next());
        List<Product> products = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            products.add(new Product(sc.next(), sc.next(), Double.parseDouble(sc.next())));
        }
        int limit = Integer.parseInt(sc.next());

        // TODO: Predicate for the category, Function for step 1, UnaryOperator for step 2 (andThen)
        // TODO: a Consumer<Product> that prints "name: price -> final", used with forEach
        // TODO: a Predicate<Product> for costly items, then print the Costly items line
    }
}
`,
      solution: `import java.util.*;
import java.util.function.*;

class Product {
    String name;
    String category;
    double price;

    Product(String name, String category, double price) {
        this.name = name;
        this.category = category;
        this.price = price;
    }
}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.next());
        List<Product> products = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            products.add(new Product(sc.next(), sc.next(), Double.parseDouble(sc.next())));
        }
        int limit = Integer.parseInt(sc.next());

        Predicate<Product> isElectronics = p -> p.category.equals("ELECTRONICS");
        Predicate<Product> isGrocery = p -> p.category.equals("GROCERY");
        Function<Product, Double> stepOne = p -> {
            if (isElectronics.test(p)) return p.price * 0.90;
            if (isGrocery.test(p)) return p.price * 0.95;
            return p.price;
        };
        UnaryOperator<Double> stepTwo = x -> x >= 2000 ? x - 100 : x;
        Function<Product, Double> finalPrice = stepOne.andThen(stepTwo);

        Consumer<Product> printer = p -> System.out.println(p.name + ": "
                + String.format("%.2f", p.price) + " -> " + String.format("%.2f", finalPrice.apply(p)));
        products.forEach(printer);

        Predicate<Product> costly = p -> finalPrice.apply(p) >= limit;
        List<String> names = new ArrayList<>();
        for (Product p : products) {
            if (costly.test(p)) names.add(p.name);
        }
        System.out.println("Costly items (>= " + limit + "): " + (names.isEmpty() ? "none" : String.join(", ", names)));
    }
}
`,
      tests: [
        { input: "4\nLaptop ELECTRONICS 50000\nRice GROCERY 1200\nPen STATIONERY 20\nHeadphones ELECTRONICS 2000\n1500", output: "Laptop: 50000.00 -> 44900.00\nRice: 1200.00 -> 1140.00\nPen: 20.00 -> 20.00\nHeadphones: 2000.00 -> 1800.00\nCostly items (>= 1500): Laptop, Headphones" },
        { input: "1\nNotebook STATIONERY 2000\n1000", output: "Notebook: 2000.00 -> 1900.00\nCostly items (>= 1000): Notebook" },
        { input: "2\nSoap GROCERY 40\nCable ELECTRONICS 300\n5000", output: "Soap: 40.00 -> 38.00\nCable: 300.00 -> 270.00\nCostly items (>= 5000): none" },
        { input: "3\nTV ELECTRONICS 2222\nOil GROCERY 2100\nChair FURNITURE 1999\n1999", output: "TV: 2222.00 -> 1999.80\nOil: 2100.00 -> 1995.00\nChair: 1999.00 -> 1999.00\nCostly items (>= 1999): TV, Chair" },
        { input: "2\nPhone ELECTRONICS 2300\nDal GROCERY 3000\n2000", output: "Phone: 2300.00 -> 1970.00\nDal: 3000.00 -> 2750.00\nCostly items (>= 2000): Dal", hidden: true },
        { input: "4\nMouse ELECTRONICS 500\nSugar GROCERY 100\nBag TRAVEL 2000\nWatch ELECTRONICS 10000\n0", output: "Mouse: 500.00 -> 450.00\nSugar: 100.00 -> 95.00\nBag: 2000.00 -> 1900.00\nWatch: 10000.00 -> 8900.00\nCostly items (>= 0): Mouse, Sugar, Bag, Watch", hidden: true },
      ],
    },
  },

  // ───────────────────────────── EQUALITY_ORDERING ─────────────────────────────
  {
    code: 'EQUALITY_ORDERING',
    title: 'Equality & Ordering: equals, hashCode & compareTo',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "For two object references a and b, what does a == b check?",
          options: ["Whether the two objects have equal contents", "Whether a and b refer to the very same object", "Whether their hashCode values are equal", "Whether they belong to the same class"],
          answer: 1,
          level: 'easy',
          why: "For objects, == compares references, so it is true only when both point to the same object. Comparing contents is the job of equals().",
        },
        {
          q: "What is printed?\n```java\nString a = new String(\"java\");\nString b = new String(\"java\");\nSystem.out.println((a == b) + \" \" + a.equals(b));\n```",
          options: ["true true", "false false", "false true", "true false"],
          answer: 2,
          level: 'easy',
          why: "new String creates two separate objects, so == is false. String overrides equals to compare the characters, so equals is true.",
        },
        {
          q: "A class does not override equals(). How does equals() behave for its objects?",
          options: ["It compares every field one by one", "It compares the toString() text", "It always returns false", "It behaves like ==, true only for the same object"],
          answer: 3,
          level: 'easy',
          why: "The equals() inherited from Object simply checks this == obj. To compare contents you must override it yourself.",
        },
        {
          q: "According to the equals–hashCode contract, if a.equals(b) is true, then:",
          options: ["a.hashCode() must equal b.hashCode()", "a.hashCode() must be different from b.hashCode()", "a.compareTo(b) must return 1", "a == b must also be true"],
          answer: 0,
          level: 'easy',
          why: "Equal objects must have equal hash codes, because HashSet and HashMap use the hash code to find the right bucket first. The reverse is not required: unequal objects may share a hash code.",
        },
        {
          q: "When should a.compareTo(b) return a negative number?",
          options: ["When a should come after b", "When a and b are equal in order", "When a should come before b", "When the comparison failed"],
          answer: 2,
          level: 'easy',
          why: "compareTo returns a negative number if this object comes first, zero if they are equal in order, and a positive number if it comes after.",
        },
        {
          q: "What is printed?\n```java\nInteger a = 127, b = 127;\nInteger c = 128, d = 128;\nSystem.out.println((a == b) + \" \" + (c == d));\n```",
          options: ["true false", "true true", "false false", "false true"],
          answer: 0,
          level: 'medium',
          why: "Autoboxing reuses cached Integer objects for -128 to 127, so a and b are the same object. 128 is outside the cache, so c and d are two objects and == is false. Always compare Integer values with equals().",
        },
        {
          q: "This prints 2, not 1. Why?\n```java\nclass Student {\n  int roll;\n  Student(int roll) { this.roll = roll; }\n  @Override public boolean equals(Object o) {\n    if (!(o instanceof Student)) return false;\n    return roll == ((Student) o).roll;\n  }\n}\n// main:\nSet<Student> set = new HashSet<>();\nset.add(new Student(1));\nset.add(new Student(1));\nSystem.out.println(set.size());\n```",
          options: ["HashSet never calls equals, it only uses ==", "equals must be declared final to be used by HashSet", "instanceof does not work inside equals", "Student overrides equals but not hashCode, so the two equal objects get different hash codes and land in different buckets"],
          answer: 3,
          level: 'medium',
          why: "HashSet first uses hashCode to choose a bucket and only then calls equals inside that bucket. Without an overridden hashCode, the two objects usually get different hash codes, so equals is never even asked.",
        },
        {
          q: "What is printed?\n```java\nString a = \"java\";\nString b = new String(\"java\");\nString c = b.intern();\nSystem.out.println((a == b) + \" \" + (a == c));\n```",
          options: ["true true", "false true", "false false", "true false"],
          answer: 1,
          level: 'medium',
          why: "new String makes a separate object, so a == b is false. intern() returns the pooled copy of the same text, which is the very object the literal a refers to, so a == c is true.",
        },
        {
          q: "What is printed?\n```java\nInteger i = 10;\nLong l = 10L;\nSystem.out.println(i.equals(l) + \" \" + (i.intValue() == l));\n```",
          options: ["true true", "false true", "false false", "Compile error: cannot compare int and Long"],
          answer: 1,
          level: 'medium',
          why: "Integer.equals returns false for any object that is not an Integer, even with the same value. In i.intValue() == l, the Long is unboxed and the numbers are compared, so it is true.",
        },
        {
          q: "What is printed?\n```java\nSystem.out.println(\"apple\".compareTo(\"banana\") < 0);\nSystem.out.println(\"Zebra\".compareTo(\"apple\") < 0);\n```",
          options: ["true then true", "true then false", "false then true", "false then false"],
          answer: 0,
          level: 'medium',
          why: "String compareTo compares character codes. 'a' comes before 'b', and every uppercase letter (Z is 90) comes before every lowercase letter (a is 97), so both are negative.",
        },
        {
          q: "A class's equals() compares only the field id. Which hashCode() keeps the contract?",
          options: ["return Objects.hash(id, name);", "return (int) (Math.random() * 100);", "return Objects.hash(id);", "return super.hashCode();"],
          answer: 2,
          level: 'medium',
          why: "hashCode must use the same fields as equals (or fewer). Adding name would give two objects with the same id different hash codes; random values and Object's hashCode break the contract too.",
        },
        {
          q: "What is printed?\n```java\nList<String> list = new ArrayList<>();\nlist.add(new String(\"Kochi\"));\nSystem.out.println(list.contains(\"Kochi\"));\n```",
          options: ["true", "false", "Compile error", "NullPointerException"],
          answer: 0,
          level: 'medium',
          why: "contains() checks each element with equals(), not ==. The two Strings are different objects but have the same characters, so the result is true.",
        },
        {
          q: "What is printed?\n```java\nclass Key {\n  int id;\n  Key(int id) { this.id = id; }\n  @Override public boolean equals(Object o) {\n    return o instanceof Key && ((Key) o).id == id;\n  }\n  @Override public int hashCode() { return id; }\n}\n// main:\nMap<Key, String> map = new HashMap<>();\nKey k = new Key(1);\nmap.put(k, \"one\");\nk.id = 2;\nSystem.out.println(map.get(new Key(1)) + \" \" + map.get(new Key(2)));\n```",
          options: ["one null", "null one", "null null", "one one"],
          answer: 2,
          level: 'hard',
          why: "The entry was stored in the bucket for hash 1. Searching for Key(1) finds that bucket, but the stored key now has id 2, so equals fails. Searching for Key(2) looks in a different bucket. Never change a field used by hashCode while the object is a map key.",
        },
        {
          q: "What is printed?\n```java\nclass Point {\n  int x;\n  Point(int x) { this.x = x; }\n  public boolean equals(Point p) { return x == p.x; }\n}\n// main:\nObject a = new Point(3);\nObject b = new Point(3);\nSystem.out.println(a.equals(b));\n```",
          options: ["true", "false", "Compile error", "ClassCastException"],
          answer: 1,
          level: 'hard',
          why: "equals(Point p) overloads equals instead of overriding equals(Object). The variables are of type Object, so Object's equals(Object) is called, which checks ==. Adding @Override would have shown the mistake at compile time.",
        },
        {
          q: "What is printed?\n```java\nclass Emp implements Comparable<Emp> {\n  String name; int age;\n  Emp(String n, int a) { name = n; age = a; }\n  public int compareTo(Emp o) { return age - o.age; }\n}\n// main:\nSet<Emp> set = new TreeSet<>();\nset.add(new Emp(\"Ravi\", 25));\nset.add(new Emp(\"Asha\", 25));\nSystem.out.println(set.size());\n```",
          options: ["2", "0", "1", "ClassCastException"],
          answer: 2,
          level: 'hard',
          why: "TreeSet decides duplicates with compareTo, not equals. Both have age 25, so compareTo returns 0 and Asha is treated as a duplicate and not added. That is why compareTo should agree with equals.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Duplicate Registration Finder',
      difficulty: 'medium',
      points: 100,
      description: "Students register for a placement drive, and some register twice. The same student is the same roll number, but the roll number may be typed in any case (CB101 and cb101 are the same student). Find the duplicates using a HashSet.\n\nYou must write a class Student with roll and name, override equals() so two students are equal when their roll numbers match ignoring case, and override hashCode() so it agrees with equals (for example, use roll.toUpperCase().hashCode()). Store the students in a HashSet<Student> and use the boolean that add() returns to spot duplicates.\n\nInput:\nLine 1: N, the number of registrations.\nNext N lines: roll name. The roll is one word; the name is the rest of the line and may contain spaces.\n\nOutput:\nFor each registration, in input order: Registered: roll name if this roll is new, or Duplicate: roll name if it was seen before (print the roll and name exactly as typed on that line).\nThen: Total unique: K\nThen: Unique rolls: the unique roll numbers in UPPERCASE, sorted alphabetically as text, joined by \", \".\n\nExample input:\n5\nCB101 Asha\nCB102 Ravi\ncb101 Asha K\nCB103 Meena\nCB102 Ravi Kumar\n\nExample output:\nRegistered: CB101 Asha\nRegistered: CB102 Ravi\nDuplicate: cb101 Asha K\nRegistered: CB103 Meena\nDuplicate: CB102 Ravi Kumar\nTotal unique: 3\nUnique rolls: CB101, CB102, CB103",
      hints: [
        "Read each line with nextLine(), then split it at the first space with indexOf(' ') and substring.",
        "If equals ignores case but hashCode does not, CB101 and cb101 will usually land in different buckets and both get added.",
        "Do not print the set directly: its order is not fixed. Copy the rolls into a List, sort it, then join.",
      ],
      starter: `import java.util.*;

class Student {
    String roll;
    String name;

    Student(String roll, String name) {
        this.roll = roll;
        this.name = name;
    }

    // TODO: override equals (roll numbers equal, ignoring case)
    // TODO: override hashCode so it agrees with equals
}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
        Set<Student> students = new HashSet<>();
        for (int i = 0; i < n; i++) {
            String line = sc.nextLine().trim();
            // TODO: split into roll and name, add to the set, print Registered or Duplicate
        }
        // TODO: print Total unique and the sorted Unique rolls line
    }
}
`,
      solution: `import java.util.*;

class Student {
    String roll;
    String name;

    Student(String roll, String name) {
        this.roll = roll;
        this.name = name;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof Student)) return false;
        Student other = (Student) o;
        return roll.equalsIgnoreCase(other.roll);
    }

    @Override
    public int hashCode() {
        return roll.toUpperCase().hashCode();
    }
}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
        Set<Student> students = new HashSet<>();
        for (int i = 0; i < n; i++) {
            String line = sc.nextLine().trim();
            int space = line.indexOf(' ');
            String roll = line.substring(0, space);
            String name = line.substring(space + 1).trim();
            if (students.add(new Student(roll, name))) {
                System.out.println("Registered: " + roll + " " + name);
            } else {
                System.out.println("Duplicate: " + roll + " " + name);
            }
        }
        System.out.println("Total unique: " + students.size());
        List<String> rolls = new ArrayList<>();
        for (Student s : students) {
            rolls.add(s.roll.toUpperCase());
        }
        Collections.sort(rolls);
        System.out.println("Unique rolls: " + String.join(", ", rolls));
    }
}
`,
      tests: [
        { input: "5\nCB101 Asha\nCB102 Ravi\ncb101 Asha K\nCB103 Meena\nCB102 Ravi Kumar", output: "Registered: CB101 Asha\nRegistered: CB102 Ravi\nDuplicate: cb101 Asha K\nRegistered: CB103 Meena\nDuplicate: CB102 Ravi Kumar\nTotal unique: 3\nUnique rolls: CB101, CB102, CB103" },
        { input: "1\nCB200 Kiran", output: "Registered: CB200 Kiran\nTotal unique: 1\nUnique rolls: CB200" },
        { input: "3\ncb5 Arun\nCB5 Arun\nCb5 Arun Kumar", output: "Registered: cb5 Arun\nDuplicate: CB5 Arun\nDuplicate: Cb5 Arun Kumar\nTotal unique: 1\nUnique rolls: CB5" },
        { input: "4\nCB9 Zoya\nCB10 Anil\nCB1 Divya\nCB11 Ravi", output: "Registered: CB9 Zoya\nRegistered: CB10 Anil\nRegistered: CB1 Divya\nRegistered: CB11 Ravi\nTotal unique: 4\nUnique rolls: CB1, CB10, CB11, CB9" },
        { input: "6\nA1 Asha Rani\na1 Asha\nB2 Bala\nb2 Bala\nC3 Chitra\nA1 Asha Rani", output: "Registered: A1 Asha Rani\nDuplicate: a1 Asha\nRegistered: B2 Bala\nDuplicate: b2 Bala\nRegistered: C3 Chitra\nDuplicate: A1 Asha Rani\nTotal unique: 3\nUnique rolls: A1, B2, C3", hidden: true },
        { input: "5\nX7 Meena\nY8 Farhan\nZ9 Geeta\nx7 Meena S\nW1 Lata", output: "Registered: X7 Meena\nRegistered: Y8 Farhan\nRegistered: Z9 Geeta\nDuplicate: x7 Meena S\nRegistered: W1 Lata\nTotal unique: 4\nUnique rolls: W1, X7, Y8, Z9", hidden: true },
      ],
    },
  },

  // ───────────────────────────── ARRAYS ─────────────────────────────
  {
    code: 'ARRAYS',
    title: 'Arrays: 1D & 2D',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What is printed?\n```java\nint[] marks = new int[3];\nSystem.out.println(marks[1]);\n```",
          options: ["null", "0", "A random garbage value", "Compile error: marks[1] is not initialised"],
          answer: 1,
          level: 'easy',
          why: "When an array is created with new, every int element starts at 0. Java never leaves garbage values in an array.",
        },
        {
          q: "Which expression gives the index of the last element of an array arr?",
          options: ["arr.length", "arr.length()", "arr.size() - 1", "arr.length - 1"],
          answer: 3,
          level: 'easy',
          why: "Indexes start at 0, so the last one is length - 1. For arrays, length is a field (no brackets); length() is for Strings and size() is for collections.",
        },
        {
          q: "What happens?\n```java\nint[] a = {10, 20, 30};\nSystem.out.println(a[3]);\n```",
          options: ["It prints 30", "It prints 0", "ArrayIndexOutOfBoundsException at run time", "Compile error"],
          answer: 2,
          level: 'easy',
          why: "The valid indexes are 0, 1 and 2. The compiler does not check index values, so the program fails at run time with ArrayIndexOutOfBoundsException.",
        },
        {
          q: "Which line declares and fills an array correctly?",
          options: ["int[] a = {1, 2, 3};", "int a[3] = {1, 2, 3};", "int[] a = new int[3]{1, 2, 3};", "int a = [1, 2, 3];"],
          answer: 0,
          level: 'easy',
          why: "An array initialiser {1, 2, 3} sets the size for you. You cannot give a size in the declaration, and new int[3]{...} is not allowed (use new int[]{1, 2, 3}).",
        },
        {
          q: "What is printed?\n```java\nString[] names = new String[2];\nSystem.out.println(names[0]);\n```",
          options: ["0", "An empty line", "NullPointerException", "null"],
          answer: 3,
          level: 'easy',
          why: "Elements of an object array (like String[]) start as null. Printing null just prints the word null; the exception would come only if you call a method on it.",
        },
        {
          q: "What is printed?\n```java\nint[] a = {5, 2, 9, 1};\nArrays.sort(a);\nSystem.out.println(Arrays.toString(a));\n```",
          options: ["[5, 2, 9, 1]", "[1, 2, 5, 9]", "[9, 5, 2, 1]", "Text like [I@1b6d3586"],
          answer: 1,
          level: 'medium',
          why: "Arrays.sort sorts the array itself in ascending order, and Arrays.toString prints it in square brackets. Printing the array without toString would give the [I@... text.",
        },
        {
          q: "What is printed?\n```java\nint[] a = {1, 2, 3};\nint[] b = a;\nb[0] = 99;\nSystem.out.println(a[0]);\n```",
          options: ["1", "0", "99", "Compile error"],
          answer: 2,
          level: 'medium',
          why: "Arrays are objects, so b = a copies only the reference. a and b point to the same array, and the change through b is seen through a.",
        },
        {
          q: "What is printed?\n```java\nint[] a = {1, 2};\nSystem.out.println(a);\n```",
          options: ["Text like [I@1b6d3586 (type code and hash)", "[1, 2]", "{1, 2}", "Compile error: use Arrays.print"],
          answer: 0,
          level: 'medium',
          why: "Arrays do not override toString, so println shows the type code [I (int array) and a hash value. Use Arrays.toString(a) to see [1, 2].",
        },
        {
          q: "What is printed?\n```java\nint[] a = {4, 5, 6};\nint[] b = Arrays.copyOf(a, 5);\nb[0] = 0;\nSystem.out.println(Arrays.toString(a) + \" \" + Arrays.toString(b));\n```",
          options: ["[0, 5, 6] [0, 5, 6, 0, 0]", "[4, 5, 6] [0, 5, 6, 0, 0]", "[4, 5, 6] [0, 5, 6]", "ArrayIndexOutOfBoundsException"],
          answer: 1,
          level: 'medium',
          why: "Arrays.copyOf makes a new array; extra places get 0. Because it is a separate array, changing b[0] does not touch a.",
        },
        {
          q: "What is printed?\n```java\nint[][] m = new int[3][4];\nSystem.out.println(m.length + \" \" + m[0].length);\n```",
          options: ["4 3", "12 4", "3 4", "3 3"],
          answer: 2,
          level: 'medium',
          why: "A 2D array is an array of rows. m.length is the number of rows (3), and m[0].length is the number of columns in the first row (4).",
        },
        {
          q: "What is printed?\n```java\nint[][] j = { {1}, {2, 3}, {4, 5, 6} };\nint sum = 0;\nfor (int[] row : j) sum += row[row.length - 1];\nSystem.out.println(sum);\n```",
          options: ["21", "6", "ArrayIndexOutOfBoundsException", "10"],
          answer: 3,
          level: 'medium',
          why: "This is a jagged array: each row has its own length. The loop adds the last element of each row: 1 + 3 + 6 = 10. 21 would be the sum of every element.",
        },
        {
          q: "What is printed?\n```java\nint[] a = {1, 2, 3};\nfor (int x : a) x = x * 10;\nSystem.out.println(Arrays.toString(a));\n```",
          options: ["[1, 2, 3]", "[10, 20, 30]", "Compile error: cannot assign to the loop variable x", "[0, 0, 0]"],
          answer: 0,
          level: 'medium',
          why: "In an enhanced for loop, x is a copy of each element. Changing x does not change the array; use a normal for loop with a[i] = a[i] * 10 for that.",
        },
        {
          q: "What is printed?\n```java\nint[] a = {1, 2};\nint[] b = {1, 2};\nSystem.out.println((a == b) + \" \" + a.equals(b) + \" \" + Arrays.equals(a, b));\n```",
          options: ["true true true", "false true true", "false false true", "false false false"],
          answer: 2,
          level: 'hard',
          why: "a and b are two different array objects, so == is false. Arrays do not override equals, so a.equals(b) is also just ==. Arrays.equals compares the elements, so it is true.",
        },
        {
          q: "This loop was meant to reverse the array. What is printed?\n```java\nint[] a = {1, 2, 3, 4, 5};\nfor (int i = 0; i < a.length; i++) {\n  int t = a[i];\n  a[i] = a[a.length - 1 - i];\n  a[a.length - 1 - i] = t;\n}\nSystem.out.println(Arrays.toString(a));\n```",
          options: ["[5, 4, 3, 2, 1]", "[1, 2, 3, 4, 5]", "[5, 4, 3, 4, 5]", "ArrayIndexOutOfBoundsException"],
          answer: 1,
          level: 'hard',
          why: "The loop runs over the whole array, so every pair is swapped twice: once in the first half and back again in the second half. The condition should be i < a.length / 2.",
        },
        {
          q: "What happens?\n```java\nint[][] g = new int[2][];\ng[0] = new int[3];\nSystem.out.println(g[0].length);\nSystem.out.println(g[1].length);\n```",
          options: ["3, then a NullPointerException", "3, then 0", "3, then 3", "Compile error: the second size is missing"],
          answer: 0,
          level: 'hard',
          why: "new int[2][] creates only the outer array; each row starts as null until you create it. g[0] was created with length 3, but g[1] is still null, so reading its length throws NullPointerException.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Marks Matrix Report',
      difficulty: 'easy',
      points: 100,
      description: "A class teacher has the marks of R students in C subjects. Store them in a 2D array int[R][C] and print a report.\n\nYou must store the marks in a 2D int array and use loops over its rows and columns.\n\nInput:\nLine 1: R C (number of students and number of subjects).\nNext R lines: C whole numbers, the marks of one student (0 to 100).\n\nOutput:\nFor each student i (starting at 1): Student i: total T, average A (A with 2 decimals).\nThen for each subject j (starting at 1): Subject j: highest H\nLast line: Topper: Student k with T, the student with the highest total. If two students tie, the one who comes first wins.\n\nExample input:\n3 4\n80 70 90 60\n55 65 75 85\n90 88 72 95\n\nExample output:\nStudent 1: total 300, average 75.00\nStudent 2: total 280, average 70.00\nStudent 3: total 345, average 86.25\nSubject 1: highest 90\nSubject 2: highest 88\nSubject 3: highest 90\nSubject 4: highest 95\nTopper: Student 3 with 345",
      hints: [
        "Row i is one student and column j is one subject, so marks[i][j] is student i's marks in subject j.",
        "For a subject's highest, keep i in the inner loop: start with marks[0][j] and compare down the column.",
        "Divide with (double) total / c so the average is not cut to a whole number, then use String.format(\"%.2f\", ...).",
      ],
      starter: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int r = sc.nextInt();
        int c = sc.nextInt();
        int[][] marks = new int[r][c];
        // TODO: read the marks row by row into the 2D array

        // TODO: print each student's total and average
        // TODO: print each subject's highest marks
        // TODO: print the topper (first one wins a tie)
    }
}
`,
      solution: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int r = sc.nextInt();
        int c = sc.nextInt();
        int[][] marks = new int[r][c];
        for (int i = 0; i < r; i++) {
            for (int j = 0; j < c; j++) {
                marks[i][j] = sc.nextInt();
            }
        }

        int topper = 0;
        int best = -1;
        for (int i = 0; i < r; i++) {
            int total = 0;
            for (int j = 0; j < c; j++) {
                total += marks[i][j];
            }
            System.out.println("Student " + (i + 1) + ": total " + total + ", average "
                    + String.format("%.2f", (double) total / c));
            if (total > best) {
                best = total;
                topper = i;
            }
        }

        for (int j = 0; j < c; j++) {
            int high = marks[0][j];
            for (int i = 1; i < r; i++) {
                if (marks[i][j] > high) high = marks[i][j];
            }
            System.out.println("Subject " + (j + 1) + ": highest " + high);
        }

        System.out.println("Topper: Student " + (topper + 1) + " with " + best);
    }
}
`,
      tests: [
        { input: "3 4\n80 70 90 60\n55 65 75 85\n90 88 72 95", output: "Student 1: total 300, average 75.00\nStudent 2: total 280, average 70.00\nStudent 3: total 345, average 86.25\nSubject 1: highest 90\nSubject 2: highest 88\nSubject 3: highest 90\nSubject 4: highest 95\nTopper: Student 3 with 345" },
        { input: "1 1\n42", output: "Student 1: total 42, average 42.00\nSubject 1: highest 42\nTopper: Student 1 with 42" },
        { input: "2 3\n50 60 70\n70 60 50", output: "Student 1: total 180, average 60.00\nStudent 2: total 180, average 60.00\nSubject 1: highest 70\nSubject 2: highest 60\nSubject 3: highest 70\nTopper: Student 1 with 180" },
        { input: "3 2\n0 0\n100 99\n45 46", output: "Student 1: total 0, average 0.00\nStudent 2: total 199, average 99.50\nStudent 3: total 91, average 45.50\nSubject 1: highest 100\nSubject 2: highest 99\nTopper: Student 2 with 199" },
        { input: "2 3\n0 0 1\n0 0 0", output: "Student 1: total 1, average 0.33\nStudent 2: total 0, average 0.00\nSubject 1: highest 0\nSubject 2: highest 0\nSubject 3: highest 1\nTopper: Student 1 with 1", hidden: true },
        { input: "4 3\n67 68 70\n90 91 92\n90 92 91\n10 20 30", output: "Student 1: total 205, average 68.33\nStudent 2: total 273, average 91.00\nStudent 3: total 273, average 91.00\nStudent 4: total 60, average 20.00\nSubject 1: highest 90\nSubject 2: highest 92\nSubject 3: highest 92\nTopper: Student 2 with 273", hidden: true },
      ],
    },
  },

  // ───────────────────────────── COLLECTIONS_LISTS ─────────────────────────────
  {
    code: 'COLLECTIONS_LISTS',
    title: 'Generics, ArrayList, LinkedList & Iterator',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What is the main benefit of generics, as in List<String>?",
          options: ["They make the list faster", "They let you store primitives like int directly", "Wrong-type values are caught at compile time and no casts are needed", "They make the list safe to use from many threads"],
          answer: 2,
          level: 'easy',
          why: "With List<String>, adding an Integer is a compile error and get() already returns a String. Generics do not change speed, and they still need wrapper types like Integer.",
        },
        {
          q: "Which line does NOT compile?",
          options: ["List<Integer> a = new ArrayList<>();", "List<int> a = new ArrayList<>();", "ArrayList<String> a = new ArrayList<>();", "List<String> a = new LinkedList<>();"],
          answer: 1,
          level: 'easy',
          why: "Generic type arguments must be classes, not primitives. Use the wrapper class Integer instead of int.",
        },
        {
          q: "What is printed?\n```java\nList<String> list = new ArrayList<>();\nlist.add(\"A\");\nlist.add(\"B\");\nlist.add(1, \"C\");\nSystem.out.println(list);\n```",
          options: ["[A, B, C]", "[C, A, B]", "[A, C]", "[A, C, B]"],
          answer: 3,
          level: 'easy',
          why: "add(index, value) inserts at that index and shifts the rest to the right, so C goes between A and B. It does not replace B; that would be set(1, \"C\").",
        },
        {
          q: "Which ArrayList method replaces the element at a given index?",
          options: ["set(index, value)", "add(index, value)", "put(index, value)", "replace(index)"],
          answer: 0,
          level: 'easy',
          why: "set(index, value) overwrites the element and returns the old one. add(index, value) inserts a new element and shifts the others; put belongs to Map.",
        },
        {
          q: "What happens?\n```java\nList<String> list = new ArrayList<>();\nSystem.out.println(list.get(0));\n```",
          options: ["It prints null", "It prints an empty line", "IndexOutOfBoundsException at run time", "Compile error"],
          answer: 2,
          level: 'easy',
          why: "The list is empty, so index 0 does not exist. ArrayList.get throws IndexOutOfBoundsException; it does not return null for missing positions.",
        },
        {
          q: "What is printed?\n```java\nList<Integer> nums = new ArrayList<>(List.of(10, 20, 30));\nnums.remove(1);\nnums.remove(Integer.valueOf(30));\nSystem.out.println(nums);\n```",
          options: ["[20]", "[10]", "[10, 20]", "[30]"],
          answer: 1,
          level: 'medium',
          why: "remove(1) with an int removes the element at index 1, which is 20. remove(Integer.valueOf(30)) removes the object 30. Only 10 is left.",
        },
        {
          q: "What happens?\n```java\nList<String> list = List.of(\"x\", \"y\");\nlist.add(\"z\");\nSystem.out.println(list);\n```",
          options: ["It prints [x, y, z]", "Compile error: List.of returns a fixed type", "UnsupportedOperationException at run time", "It prints [x, y]; the add is ignored"],
          answer: 2,
          level: 'medium',
          why: "List.of creates an immutable list. The code compiles because add exists on List, but calling it throws UnsupportedOperationException. Wrap it in new ArrayList<>(...) to get a list you can change.",
        },
        {
          q: "What happens?\n```java\nList<String> list = new ArrayList<>(List.of(\"a\", \"b\", \"c\"));\nfor (String s : list) {\n  if (s.equals(\"a\")) list.remove(s);\n}\nSystem.out.println(list);\n```",
          options: ["It prints [b, c]", "ConcurrentModificationException", "Compile error", "It prints [a, b, c]"],
          answer: 1,
          level: 'medium',
          why: "A for-each loop uses a hidden iterator. Removing from the list directly changes it behind the iterator's back, so the next step throws ConcurrentModificationException. Use iterator.remove() or removeIf instead.",
        },
        {
          q: "What is printed?\n```java\nList<Integer> list = new ArrayList<>(List.of(1, 2, 3, 4));\nIterator<Integer> it = list.iterator();\nwhile (it.hasNext()) {\n  if (it.next() % 2 == 0) it.remove();\n}\nSystem.out.println(list);\n```",
          options: ["[2, 4]", "ConcurrentModificationException", "[1, 2, 3, 4]", "[1, 3]"],
          answer: 3,
          level: 'medium',
          why: "iterator.remove() is the safe way to delete while looping: it removes the element just returned by next(). The even numbers are removed, leaving [1, 3].",
        },
        {
          q: "Which operation is usually much faster on a large ArrayList than on a large LinkedList?",
          options: ["get(i) by index", "Adding at the front", "Removing the first element", "addFirst()"],
          answer: 0,
          level: 'medium',
          why: "ArrayList keeps elements in an array, so get(i) jumps straight to the place. LinkedList must walk node by node. Adding or removing at the front is where LinkedList wins.",
        },
        {
          q: "What is printed?\n```java\nLinkedList<String> q = new LinkedList<>();\nq.add(\"B\");\nq.addFirst(\"A\");\nq.addLast(\"C\");\nSystem.out.println(q.removeFirst() + q.peekLast() + q.size());\n```",
          options: ["AC2", "AC3", "BC2", "AB2"],
          answer: 0,
          level: 'medium',
          why: "The list becomes A, B, C. removeFirst returns A and removes it; peekLast only looks at C without removing it; two elements remain.",
        },
        {
          q: "Which line fails to compile?\n```java\nList<String> names = new ArrayList<>();  // line 1\nnames.add(\"Ravi\");                      // line 2\nnames.add(25);                          // line 3\n```",
          options: ["Line 1, because the type on the right is missing", "Line 2", "Line 3, because 25 is not a String", "None; it compiles and fails at run time"],
          answer: 2,
          level: 'medium',
          why: "The list is declared as List<String>, so the compiler rejects adding an int. The empty <> on line 1 is the diamond operator; Java fills in String for you.",
        },
        {
          q: "What is printed?\n```java\nList<Integer> list = new ArrayList<>(List.of(2, 2, 3, 2));\nfor (int i = 0; i < list.size(); i++) {\n  if (list.get(i) == 2) list.remove(i);\n}\nSystem.out.println(list);\n```",
          options: ["[3]", "[2, 3]", "ConcurrentModificationException", "[2, 3, 2]"],
          answer: 1,
          level: 'hard',
          why: "After remove(0) the next 2 slides into index 0, but i moves on to 1, so that 2 is skipped. The last 2 is removed later. An index loop does not throw, but it can skip elements.",
        },
        {
          q: "What happens?\n```java\nList<String> list = Arrays.asList(\"a\", \"b\");\nlist.set(0, \"z\");\nSystem.out.println(list);\nlist.add(\"c\");\n```",
          options: ["[z, b] is printed, then UnsupportedOperationException", "[z, b] is printed, and the list becomes [z, b, c]", "UnsupportedOperationException on set", "Compile error"],
          answer: 0,
          level: 'hard',
          why: "Arrays.asList gives a fixed-size list backed by the array: you can replace elements with set, but you cannot change its size. So set works and add throws.",
        },
        {
          q: "What is printed?\n```java\nList<Integer> a = new ArrayList<>(List.of(1000));\nList<Integer> b = new ArrayList<>(List.of(1000));\nSystem.out.println(a.equals(b) + \" \" + (a.get(0) == b.get(0)));\n```",
          options: ["true true", "false false", "false true", "true false"],
          answer: 3,
          level: 'hard',
          why: "List.equals compares elements with equals, so the lists are equal. But get returns Integer objects, and 1000 is outside the Integer cache, so == compares two different objects.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Shopping Cart Commands',
      difficulty: 'easy',
      points: 100,
      description: "Build a shopping cart that keeps items in the order they were added. The same item can be in the cart more than once.\n\nYou must keep the cart in an ArrayList<String>, and REMOVEALL must be done with an Iterator and iterator.remove() (not with a for-each loop).\n\nInput:\nLine 1: N, the number of commands.\nNext N lines: one command each. Item names are single words and are case-sensitive.\n- ADD item: add the item at the end. Prints nothing.\n- REMOVE item: remove the first copy of the item. Prints nothing, or Not in cart: item if it is not there.\n- REMOVEAT p: remove the item at position p, where the first item is position 1. Prints Removed item, or Invalid position: p if there is no such position.\n- REMOVEALL item: remove every copy of the item. Prints Removed K x item (K may be 0).\n- SHOW: prints Cart: [a, b, ...] or Cart is empty.\n- COUNT: prints Items: N\n\nExample input:\n10\nADD Milk\nADD Bread\nADD Milk\nADD Eggs\nSHOW\nREMOVE Milk\nREMOVEAT 1\nREMOVEALL Milk\nREMOVE Butter\nSHOW\n\nExample output:\nCart: [Milk, Bread, Milk, Eggs]\nRemoved Bread\nRemoved 1 x Milk\nNot in cart: Butter\nCart: [Eggs]",
      hints: [
        "list.remove(\"Milk\") removes by object and returns true or false; list.remove(0) removes by index and returns the removed item.",
        "Printing an ArrayList directly gives the [a, b] format you need.",
        "Inside the while (it.hasNext()) loop, compare it.next() with the item and call it.remove() when they match.",
      ],
      starter: `import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
        List<String> cart = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            String[] parts = sc.nextLine().trim().split(" ");
            String command = parts[0];
            // TODO: handle ADD, REMOVE, REMOVEAT, REMOVEALL (with an Iterator), SHOW and COUNT
        }
    }
}
`,
      solution: `import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
        List<String> cart = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            String[] parts = sc.nextLine().trim().split(" ");
            String command = parts[0];
            switch (command) {
                case "ADD":
                    cart.add(parts[1]);
                    break;
                case "REMOVE":
                    if (!cart.remove(parts[1])) {
                        System.out.println("Not in cart: " + parts[1]);
                    }
                    break;
                case "REMOVEAT": {
                    int pos = Integer.parseInt(parts[1]);
                    if (pos < 1 || pos > cart.size()) {
                        System.out.println("Invalid position: " + pos);
                    } else {
                        System.out.println("Removed " + cart.remove(pos - 1));
                    }
                    break;
                }
                case "REMOVEALL": {
                    int count = 0;
                    Iterator<String> it = cart.iterator();
                    while (it.hasNext()) {
                        if (it.next().equals(parts[1])) {
                            it.remove();
                            count++;
                        }
                    }
                    System.out.println("Removed " + count + " x " + parts[1]);
                    break;
                }
                case "SHOW":
                    System.out.println(cart.isEmpty() ? "Cart is empty" : "Cart: " + cart);
                    break;
                case "COUNT":
                    System.out.println("Items: " + cart.size());
                    break;
                default:
                    break;
            }
        }
    }
}
`,
      tests: [
        { input: "10\nADD Milk\nADD Bread\nADD Milk\nADD Eggs\nSHOW\nREMOVE Milk\nREMOVEAT 1\nREMOVEALL Milk\nREMOVE Butter\nSHOW", output: "Cart: [Milk, Bread, Milk, Eggs]\nRemoved Bread\nRemoved 1 x Milk\nNot in cart: Butter\nCart: [Eggs]" },
        { input: "2\nSHOW\nCOUNT", output: "Cart is empty\nItems: 0" },
        { input: "6\nADD Pen\nADD Pen\nADD Pen\nREMOVEALL Pen\nSHOW\nREMOVEAT 1", output: "Removed 3 x Pen\nCart is empty\nInvalid position: 1" },
        { input: "5\nADD Soap\nADD Oil\nREMOVEAT 0\nREMOVEAT 2\nSHOW", output: "Invalid position: 0\nRemoved Oil\nCart: [Soap]" },
        { input: "7\nADD Rice\nADD Dal\nADD Rice\nADD Dal\nREMOVEALL Dal\nCOUNT\nSHOW", output: "Removed 2 x Dal\nItems: 2\nCart: [Rice, Rice]", hidden: true },
        { input: "6\nADD tea\nADD Tea\nREMOVE TEA\nREMOVE Tea\nSHOW\nREMOVEALL tea", output: "Not in cart: TEA\nCart: [tea]\nRemoved 1 x tea", hidden: true },
      ],
    },
  },

  // ───────────────────────────── SORTING ─────────────────────────────
  {
    code: 'SORTING',
    title: 'Comparable & Comparator',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "Which interface gives a class its natural ordering?",
          options: ["Comparator", "Comparable", "Iterable", "Sortable"],
          answer: 1,
          level: 'easy',
          why: "A class implements Comparable and its compareTo method to define its own natural order. Comparator is a separate object for other orders; Sortable does not exist in Java.",
        },
        {
          q: "What is printed?\n```java\nList<Integer> nums = new ArrayList<>(List.of(5, 3, 8, 1));\nCollections.sort(nums);\nSystem.out.println(nums);\n```",
          options: ["[8, 5, 3, 1]", "[5, 3, 8, 1]", "[1, 3, 5, 8]", "[1, 3, 8, 5]"],
          answer: 2,
          level: 'easy',
          why: "Collections.sort sorts the list itself using natural order, which for Integer is smallest first.",
        },
        {
          q: "What are the methods of Comparable and Comparator called?",
          options: ["Comparable has compare(a, b); Comparator has compareTo(o)", "Both have equals(o)", "Comparable has sort(); Comparator has compare(a, b)", "Comparable has compareTo(o); Comparator has compare(a, b)"],
          answer: 3,
          level: 'easy',
          why: "Comparable's compareTo compares this object with one other. Comparator's compare takes the two objects to compare, because it lives outside the class.",
        },
        {
          q: "What is printed?\n```java\nList<Integer> n = new ArrayList<>(List.of(2, 9, 4));\nn.sort(Comparator.reverseOrder());\nSystem.out.println(n);\n```",
          options: ["[2, 4, 9]", "[9, 4, 2]", "[4, 9, 2]", "[2, 9, 4]"],
          answer: 1,
          level: 'easy',
          why: "Comparator.reverseOrder() is the natural order turned around, so the biggest number comes first.",
        },
        {
          q: "When should you write a Comparator instead of using Comparable?",
          options: ["When you need an order other than the natural one, or you cannot change the class", "When the class has no fields", "When the list has fewer than ten elements", "Never; Comparator is only for arrays"],
          answer: 0,
          level: 'easy',
          why: "A class can have only one natural order (compareTo), but you can write as many Comparators as you like, for example by salary or by age, without touching the class.",
        },
        {
          q: "What is printed?\n```java\nList<String> s = new ArrayList<>(List.of(\"banana\", \"Cherry\", \"apple\"));\nCollections.sort(s);\nSystem.out.println(s);\n```",
          options: ["[apple, banana, Cherry]", "[banana, Cherry, apple]", "[apple, Cherry, banana]", "[Cherry, apple, banana]"],
          answer: 3,
          level: 'medium',
          why: "String's natural order compares character codes, and all uppercase letters come before lowercase ones. So Cherry comes first. Use String.CASE_INSENSITIVE_ORDER to ignore case.",
        },
        {
          q: "What happens when this is compiled?\n```java\nclass Book {\n  String title;\n  Book(String t) { title = t; }\n}\n// main:\nList<Book> books = new ArrayList<>();\nbooks.add(new Book(\"B\"));\nbooks.add(new Book(\"A\"));\nCollections.sort(books);\n```",
          options: ["It sorts the books by title", "It compiles, then throws ClassCastException", "It compiles, and the order does not change", "Compile error: Book does not implement Comparable"],
          answer: 3,
          level: 'medium',
          why: "Collections.sort(list) needs elements that are Comparable, and the compiler checks that. Book has no natural order, so either implement Comparable<Book> or pass a Comparator.",
        },
        {
          q: "What is printed?\n```java\nList<String> words = new ArrayList<>(List.of(\"kiwi\", \"fig\", \"apple\", \"pear\"));\nwords.sort(Comparator.comparing(String::length));\nSystem.out.println(words);\n```",
          options: ["[fig, pear, kiwi, apple]", "[fig, kiwi, pear, apple]", "[apple, kiwi, pear, fig]", "[apple, fig, kiwi, pear]"],
          answer: 1,
          level: 'medium',
          why: "The words are ordered by length. kiwi and pear are both 4 letters, and Java's sort for objects is stable, so they keep their original order: kiwi stays before pear.",
        },
        {
          q: "What is printed?\n```java\nclass Item implements Comparable<Item> {\n  String name; int price;\n  Item(String n, int p) { name = n; price = p; }\n  public int compareTo(Item o) { return o.price - this.price; }\n  public String toString() { return name; }\n}\n// main:\nList<Item> items = new ArrayList<>(List.of(new Item(\"Pen\", 10), new Item(\"Bag\", 500), new Item(\"Cup\", 80)));\nCollections.sort(items);\nSystem.out.println(items);\n```",
          options: ["[Bag, Cup, Pen]", "[Pen, Cup, Bag]", "[Bag, Pen, Cup]", "[Cup, Bag, Pen]"],
          answer: 0,
          level: 'medium',
          why: "compareTo returns o.price - this.price, the opposite of the usual this - other. So a higher price counts as coming first, and the list is sorted from costliest to cheapest.",
        },
        {
          q: "Which Comparator<String> sorts by length, and words of the same length alphabetically?",
          options: ["Comparator.comparing(String::length).reversed()", "Comparator.comparing((String s) -> s).thenComparing(String::length)", "Comparator.comparing(String::length).thenComparing(Comparator.naturalOrder())", "Comparator.comparing(String::length, Comparator.reverseOrder())"],
          answer: 2,
          level: 'medium',
          why: "The first key is length, and thenComparing is only used when the lengths are equal. The second option sorts alphabetically first, so length would almost never matter.",
        },
        {
          q: "Why is return Integer.compare(this.salary, o.salary); safer than return this.salary - o.salary; in compareTo?",
          options: ["The subtraction can overflow for very large or very negative values and give the wrong sign", "Subtraction does not compile inside compareTo", "Integer.compare sorts in descending order", "Subtraction makes the sort unstable"],
          answer: 0,
          level: 'medium',
          why: "If the difference is bigger than the int range, a - b wraps around and the sign flips, which gives a wrong order. Integer.compare only compares and never overflows.",
        },
        {
          q: "What happens?\n```java\nList<Integer> n = List.of(3, 1, 2);\nCollections.sort(n);\nSystem.out.println(n);\n```",
          options: ["It prints [1, 2, 3]", "It prints [3, 1, 2]", "UnsupportedOperationException at run time", "Compile error: List.of cannot be sorted"],
          answer: 2,
          level: 'medium',
          why: "Sorting changes the list in place, and a list from List.of is immutable, so it throws at run time. Copy it first: new ArrayList<>(List.of(3, 1, 2)).",
        },
        {
          q: "What is printed?\n```java\nclass Emp {\n  String name; int age;\n  Emp(String n, int a) { name = n; age = a; }\n  public String toString() { return name; }\n}\n// main:\nList<Emp> list = new ArrayList<>(List.of(new Emp(\"Ravi\", 30), new Emp(\"Asha\", 25), new Emp(\"Kiran\", 30), new Emp(\"Bala\", 25)));\nlist.sort(Comparator.comparingInt((Emp e) -> e.age).reversed().thenComparing(e -> e.name));\nSystem.out.println(list);\n```",
          options: ["[Asha, Bala, Kiran, Ravi]", "[Ravi, Kiran, Bala, Asha]", "[Kiran, Ravi, Asha, Bala]", "[Bala, Asha, Ravi, Kiran]"],
          answer: 2,
          level: 'hard',
          why: "reversed() here turns around only the age part, so older people come first. thenComparing is added after it, so equal ages are still in A to Z order by name.",
        },
        {
          q: "What is printed?\n```java\nclass Stu {\n  String name; int marks;\n  Stu(String n, int m) { name = n; marks = m; }\n  public String toString() { return name; }\n}\n// main:\nList<Stu> list = new ArrayList<>(List.of(new Stu(\"Neha\", 80), new Stu(\"Arun\", 90), new Stu(\"Divya\", 80), new Stu(\"Zaid\", 90)));\nlist.sort(Comparator.comparingInt((Stu s) -> s.marks).thenComparing(s -> s.name).reversed());\nSystem.out.println(list);\n```",
          options: ["[Arun, Zaid, Divya, Neha]", "[Divya, Neha, Arun, Zaid]", "[Zaid, Arun, Divya, Neha]", "[Zaid, Arun, Neha, Divya]"],
          answer: 3,
          level: 'hard',
          why: "reversed() is called on the whole chain (marks, then name), so both keys are reversed: highest marks first, and names Z to A within the same marks.",
        },
        {
          q: "What is printed?\n```java\nString[] arr = {\"dan\", \"Carl\", \"ed\", \"bob\", \"Al\"};\nArrays.sort(arr, Comparator.comparing(String::length).thenComparing(String.CASE_INSENSITIVE_ORDER));\nSystem.out.println(Arrays.toString(arr));\n```",
          options: ["[Al, Carl, bob, dan, ed]", "[Al, ed, bob, dan, Carl]", "[ed, Al, dan, bob, Carl]", "[Carl, bob, dan, Al, ed]"],
          answer: 1,
          level: 'hard',
          why: "Length is the first key (2, then 3, then 4 letters); only words of the same length are compared ignoring case: Al before ed, bob before dan. [Al, Carl, bob, dan, ed] is plain natural order, where uppercase comes first.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Employee Ranking with Comparators',
      difficulty: 'medium',
      points: 100,
      description: "HR wants the employee list sorted in different ways. Read the employees and one sort mode, then print the list in that order.\n\nYou must write a class Employee that implements Comparable<Employee> (natural order: by name, A to Z), and use Comparator.comparing / comparingInt, thenComparing and reversed() for the other modes.\n\nSort modes:\n- NAME: natural order (by name). Use Collections.sort(list).\n- SALARY: highest salary first; equal salaries by name A to Z.\n- DEPT: department A to Z; inside a department, highest salary first; then by name A to Z.\n- AGE: youngest first; equal ages by name A to Z.\nAny other mode: print Unknown sort: MODE and nothing else.\n\nInput:\nLine 1: N, the number of employees.\nNext N lines: name dept salary age (name and dept are single words, salary and age are whole numbers). Names are unique.\nLast line: the sort mode.\n\nOutput:\nOne line per employee in sorted order: name dept salary age\n\nExample input:\n5\nRavi IT 50000 30\nAsha HR 45000 28\nKiran IT 65000 35\nMeena HR 45000 26\nBala SALES 50000 28\nSALARY\n\nExample output:\nKiran IT 65000 35\nBala SALES 50000 28\nRavi IT 50000 30\nAsha HR 45000 28\nMeena HR 45000 26",
      hints: [
        "Comparator.comparingInt((Employee e) -> e.salary).reversed() puts the highest salary first; add .thenComparing(...) after reversed() so only the salary part is reversed.",
        "Write the name comparator once, Comparator<Employee> byName = Comparator.comparing(e -> e.name);, and reuse it as the tie-breaker.",
        "A toString() that returns name + \" \" + dept + \" \" + salary + \" \" + age makes printing easy.",
      ],
      starter: `import java.util.*;

class Employee {
    String name;
    String dept;
    int salary;
    int age;

    Employee(String name, String dept, int salary, int age) {
        this.name = name;
        this.dept = dept;
        this.salary = salary;
        this.age = age;
    }

    // TODO: implement Comparable<Employee> (natural order by name) and toString()
}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        List<Employee> list = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            list.add(new Employee(sc.next(), sc.next(), sc.nextInt(), sc.nextInt()));
        }
        String mode = sc.next();
        // TODO: sort by the mode (NAME, SALARY, DEPT, AGE) or print Unknown sort: MODE
        // TODO: print every employee as: name dept salary age
    }
}
`,
      solution: `import java.util.*;

class Employee implements Comparable<Employee> {
    String name;
    String dept;
    int salary;
    int age;

    Employee(String name, String dept, int salary, int age) {
        this.name = name;
        this.dept = dept;
        this.salary = salary;
        this.age = age;
    }

    @Override
    public int compareTo(Employee other) {
        return name.compareTo(other.name);
    }

    @Override
    public String toString() {
        return name + " " + dept + " " + salary + " " + age;
    }
}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        List<Employee> list = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            list.add(new Employee(sc.next(), sc.next(), sc.nextInt(), sc.nextInt()));
        }
        String mode = sc.next();

        Comparator<Employee> byName = Comparator.comparing(e -> e.name);
        Comparator<Employee> bySalaryHighFirst = Comparator.comparingInt((Employee e) -> e.salary).reversed();

        switch (mode) {
            case "NAME":
                Collections.sort(list);
                break;
            case "SALARY":
                list.sort(bySalaryHighFirst.thenComparing(byName));
                break;
            case "DEPT":
                list.sort(Comparator.comparing((Employee e) -> e.dept).thenComparing(bySalaryHighFirst).thenComparing(byName));
                break;
            case "AGE":
                list.sort(Comparator.comparingInt((Employee e) -> e.age).thenComparing(byName));
                break;
            default:
                System.out.println("Unknown sort: " + mode);
                return;
        }

        for (Employee e : list) {
            System.out.println(e);
        }
    }
}
`,
      tests: [
        { input: "5\nRavi IT 50000 30\nAsha HR 45000 28\nKiran IT 65000 35\nMeena HR 45000 26\nBala SALES 50000 28\nSALARY", output: "Kiran IT 65000 35\nBala SALES 50000 28\nRavi IT 50000 30\nAsha HR 45000 28\nMeena HR 45000 26" },
        { input: "5\nRavi IT 50000 30\nAsha HR 45000 28\nKiran IT 65000 35\nMeena HR 45000 26\nBala SALES 50000 28\nNAME", output: "Asha HR 45000 28\nBala SALES 50000 28\nKiran IT 65000 35\nMeena HR 45000 26\nRavi IT 50000 30" },
        { input: "5\nRavi IT 50000 30\nAsha HR 45000 28\nKiran IT 65000 35\nMeena HR 45000 26\nBala SALES 50000 28\nDEPT", output: "Asha HR 45000 28\nMeena HR 45000 26\nKiran IT 65000 35\nRavi IT 50000 30\nBala SALES 50000 28" },
        { input: "5\nRavi IT 50000 30\nAsha HR 45000 28\nKiran IT 65000 35\nMeena HR 45000 26\nBala SALES 50000 28\nAGE", output: "Meena HR 45000 26\nAsha HR 45000 28\nBala SALES 50000 28\nRavi IT 50000 30\nKiran IT 65000 35" },
        { input: "2\nAnu QA 30000 22\nBen QA 32000 24\nBONUS", output: "Unknown sort: BONUS", hidden: true },
        { input: "4\nNeha DEV 70000 31\nAnil DEV 70000 29\nDivya DEV 90000 27\nSuresh OPS 70000 40\nDEPT", output: "Divya DEV 90000 27\nAnil DEV 70000 29\nNeha DEV 70000 31\nSuresh OPS 70000 40", hidden: true },
      ],
    },
  },
];
