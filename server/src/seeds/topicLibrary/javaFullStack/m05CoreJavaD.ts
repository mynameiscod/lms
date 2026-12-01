import { LibTopic } from '../types';

export const coreJavaD: LibTopic[] = [
  // ───────────────────────────── SETS ─────────────────────────────
  {
    code: 'SETS',
    title: 'Set Collections: HashSet, LinkedHashSet & TreeSet',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What is printed?\n```java\nSet<String> s = new HashSet<>();\ns.add(\"A\");\nSystem.out.println(s.add(\"A\"));\n```",
          options: ["true", "false", "A", "It throws an exception because A is already there"],
          answer: 1,
          level: 'easy',
          why: "add() returns false when the element is already in the set, because a set never keeps duplicates. It does not throw; it simply refuses to add the copy.",
        },
        {
          q: "You want a set that keeps the elements in the same order you added them. Which class do you pick?",
          options: ["HashSet", "TreeSet", "LinkedHashSet", "PriorityQueue"],
          answer: 2,
          level: 'easy',
          why: "LinkedHashSet remembers insertion order. HashSet gives no order guarantee, and TreeSet keeps elements in sorted order, not insertion order.",
        },
        {
          q: "What is printed?\n```java\nTreeSet<Integer> t = new TreeSet<>(Arrays.asList(5, 1, 3, 1));\nSystem.out.println(t);\n```",
          options: ["[1, 3, 5]", "[5, 1, 3, 1]", "[1, 1, 3, 5]", "[5, 3, 1]"],
          answer: 0,
          level: 'easy',
          why: "A TreeSet drops the duplicate 1 and keeps the rest in ascending (natural) order. [1, 1, 3, 5] is wrong because a set never holds the same value twice.",
        },
        {
          q: "What is printed?\n```java\nSet<String> s = new HashSet<>();\ns.add(\"java\");\ns.add(\"Java\");\ns.add(\"java\");\nSystem.out.println(s.size());\n```",
          options: ["1", "3", "0", "2"],
          answer: 3,
          level: 'easy',
          why: "String comparison is case-sensitive, so \"java\" and \"Java\" are different elements. The second \"java\" is a duplicate and is not added, so the size is 2.",
        },
        {
          q: "Which method tells you whether a set already holds a given element?",
          options: ["has()", "contains()", "exists()", "indexOf()"],
          answer: 1,
          level: 'easy',
          why: "contains(element) returns true or false. Sets have no indexOf() because elements have no index, and has()/exists() are not methods of Set.",
        },
        {
          q: "What is printed?\n```java\nSet<Integer> a = new TreeSet<>(List.of(1, 2, 3, 4));\nSet<Integer> b = new TreeSet<>(List.of(3, 4, 5));\na.retainAll(b);\nSystem.out.println(a);\n```",
          options: ["[1, 2, 3, 4, 5]", "[1, 2]", "[3, 4]", "[5]"],
          answer: 2,
          level: 'medium',
          why: "retainAll keeps only the elements that are also in b, which is the intersection: [3, 4]. addAll would give the union [1, 2, 3, 4, 5].",
        },
        {
          q: "What is printed?\n```java\nSet<Integer> a = new TreeSet<>(List.of(1, 2, 3, 4));\na.removeAll(List.of(2, 4, 6));\nSystem.out.println(a);\n```",
          options: ["[1, 3]", "[2, 4]", "[6]", "[1, 3, 6]"],
          answer: 0,
          level: 'medium',
          why: "removeAll takes away every element that appears in the other collection, giving the difference a minus b. 6 was never in a, so nothing is added.",
        },
        {
          q: "What is printed?\n```java\nSet<String> cities = new LinkedHashSet<>();\ncities.add(\"Pune\");\ncities.add(\"Delhi\");\ncities.add(\"Agra\");\ncities.add(\"Delhi\");\nSystem.out.println(cities);\n```",
          options: ["[Agra, Delhi, Pune]", "[Pune, Delhi, Agra, Delhi]", "[Pune, Agra, Delhi]", "[Pune, Delhi, Agra]"],
          answer: 3,
          level: 'medium',
          why: "LinkedHashSet keeps insertion order and ignores the second \"Delhi\", so Delhi stays in its first position. Sorted order [Agra, Delhi, Pune] would come from a TreeSet.",
        },
        {
          q: "Which statement about null in sets is true?",
          options: ["Both HashSet and TreeSet accept any number of null elements", "HashSet accepts one null, but adding null to a TreeSet<String> throws NullPointerException", "Neither accepts null; adding null does not compile", "TreeSet accepts null and always keeps it first"],
          answer: 1,
          level: 'medium',
          why: "HashSet allows a single null element. TreeSet must compare elements to sort them, and comparing null with natural ordering throws NullPointerException at runtime (it still compiles).",
        },
        {
          q: "What is printed?\n```java\nTreeSet<Integer> t = new TreeSet<>(Comparator.reverseOrder());\nt.add(10);\nt.add(30);\nt.add(20);\nSystem.out.println(t.first());\n```",
          options: ["10", "20", "30", "[30, 20, 10]"],
          answer: 2,
          level: 'medium',
          why: "With Comparator.reverseOrder() the TreeSet is sorted from largest to smallest, so first() is 30. first() returns one element, not the whole set.",
        },
        {
          q: "You must check 1,00,000 times whether a roll number is present in a big collection. Why is a HashSet much faster than an ArrayList for this?",
          options: ["HashSet uses the hashCode to jump straight to a bucket, so contains() is about O(1); ArrayList checks elements one by one, O(n)", "HashSet keeps elements sorted and uses binary search", "ArrayList.contains() always copies the list before searching", "HashSet stores each element in fewer bytes"],
          answer: 0,
          level: 'medium',
          why: "contains() on a HashSet computes the hash and looks in one bucket, which takes about constant time. ArrayList has to scan from the start. HashSet is not sorted; that is TreeSet, which is O(log n).",
        },
        {
          q: "What is printed?\n```java\nclass P {\n    String name;\n    P(String name) { this.name = name; }\n}\n\n// in main:\nSet<P> s = new HashSet<>();\ns.add(new P(\"A\"));\ns.add(new P(\"A\"));\nSystem.out.println(s.size());\n```",
          options: ["1", "0", "Compile error: P has no equals method", "2"],
          answer: 3,
          level: 'medium',
          why: "P does not override equals() and hashCode(), so two P objects are equal only if they are the same object. The two new P(\"A\") objects are different, so both are kept. Override both methods to make them duplicates.",
        },
        {
          q: "What is printed?\n```java\nTreeSet<String> t = new TreeSet<>(Comparator.comparing(String::length));\nt.add(\"cat\");\nt.add(\"dog\");\nt.add(\"lion\");\nSystem.out.println(t);\n```",
          options: ["[cat, dog, lion]", "[cat, lion]", "[dog, lion]", "[lion, cat, dog]"],
          answer: 1,
          level: 'hard',
          why: "A TreeSet decides duplicates with its comparator, not equals(). \"dog\" has the same length as \"cat\", so compare returns 0 and \"dog\" is treated as a duplicate and not added.",
        },
        {
          q: "What is printed?\n```java\nSet<Integer> a = new TreeSet<>(List.of(1, 2));\nboolean c1 = a.addAll(List.of(2, 3));\nboolean c2 = a.addAll(List.of(1, 3));\nSystem.out.println(a + \" \" + c1 + \" \" + c2);\n```",
          options: ["[1, 2, 2, 3] true true", "[1, 2, 3] true true", "[1, 2, 3] true false", "[1, 2, 3] false false"],
          answer: 2,
          level: 'hard',
          why: "addAll returns true if the set changed. The first call adds 3, so c1 is true. The second call finds 1 and 3 already present, nothing changes, so c2 is false.",
        },
        {
          q: "What happens when this runs?\n```java\nSet<Integer> set = new TreeSet<>(List.of(1, 2, 3));\nfor (Integer x : set) {\n    if (x == 2) {\n        set.remove(x);\n    }\n}\nSystem.out.println(set);\n```",
          options: ["It throws ConcurrentModificationException", "It prints [1, 3]", "It does not compile", "It runs forever"],
          answer: 0,
          level: 'hard',
          why: "Changing a set directly while a for-each loop is iterating over it makes the iterator fail on its next step with ConcurrentModificationException. Use iterator.remove() or set.removeIf(x -> x == 2) instead.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Library Visitors: Common and Unique',
      difficulty: 'easy',
      points: 100,
      description: `The college library writes down the name of every person who enters, one name per entry. Some people enter more than once a day. Use Sets to compare the visitors of Monday and Tuesday.

You must use Set collections (TreeSet is the easiest, because the output has to be sorted) and the set operations retainAll (both days), removeAll (only one day) and addAll (all visitors). Count repeat entries using the fact that add() returns false for a duplicate.

Input:
Line 1: the names of Monday's entries, separated by one or more spaces.
Line 2: the names of Tuesday's entries, separated by one or more spaces.
Each line has at least one name. Names are case-sensitive: Ravi and ravi are different people.

Output (exactly 7 lines):
Monday visitors: M          (number of different people on Monday)
Tuesday visitors: T         (number of different people on Tuesday)
Repeat entries: R           (entries where add() returned false, both days together)
Both days: names            (people who came on both days)
Only Monday: names
Only Tuesday: names
Total unique visitors: U

Each names list is in sorted (natural String) order, joined with a comma and a space. If a list is empty, print none.

Example input:
Asha Ravi Kiran Asha
Ravi Meena Ravi

Example output:
Monday visitors: 3
Tuesday visitors: 2
Repeat entries: 2
Both days: Ravi
Only Monday: Asha, Kiran
Only Tuesday: Meena
Total unique visitors: 4`,
      hints: [
        "Split a line with line.trim().split(\" +\") so extra spaces do not create empty names.",
        "Never change the original sets: copy first, for example Set<String> both = new TreeSet<>(monday); both.retainAll(tuesday);",
        "String.join(\", \", set) joins the elements of a TreeSet in sorted order.",
      ],
      starter: `import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String[] mondayNames = sc.nextLine().trim().split(" +");
        String[] tuesdayNames = sc.nextLine().trim().split(" +");

        // TODO: add the names into two TreeSets, counting how many times add() returns false
        // TODO: use retainAll, removeAll and addAll on copies to find both / only Monday / only Tuesday / all
        // TODO: print the 7 lines (print none for an empty list)
    }
}
`,
      solution: `import java.util.*;

public class Main {
    static String show(Set<String> names) {
        return names.isEmpty() ? "none" : String.join(", ", names);
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String[] mondayNames = sc.nextLine().trim().split(" +");
        String[] tuesdayNames = sc.nextLine().trim().split(" +");

        int repeats = 0;
        Set<String> monday = new TreeSet<>();
        for (String name : mondayNames) {
            if (!monday.add(name)) repeats++;
        }
        Set<String> tuesday = new TreeSet<>();
        for (String name : tuesdayNames) {
            if (!tuesday.add(name)) repeats++;
        }

        Set<String> both = new TreeSet<>(monday);
        both.retainAll(tuesday);
        Set<String> onlyMonday = new TreeSet<>(monday);
        onlyMonday.removeAll(tuesday);
        Set<String> onlyTuesday = new TreeSet<>(tuesday);
        onlyTuesday.removeAll(monday);
        Set<String> all = new TreeSet<>(monday);
        all.addAll(tuesday);

        System.out.println("Monday visitors: " + monday.size());
        System.out.println("Tuesday visitors: " + tuesday.size());
        System.out.println("Repeat entries: " + repeats);
        System.out.println("Both days: " + show(both));
        System.out.println("Only Monday: " + show(onlyMonday));
        System.out.println("Only Tuesday: " + show(onlyTuesday));
        System.out.println("Total unique visitors: " + all.size());
    }
}
`,
      tests: [
        { input: "Asha Ravi Kiran Asha\nRavi Meena Ravi", output: "Monday visitors: 3\nTuesday visitors: 2\nRepeat entries: 2\nBoth days: Ravi\nOnly Monday: Asha, Kiran\nOnly Tuesday: Meena\nTotal unique visitors: 4" },
        { input: "Zoya Bala\nChitra", output: "Monday visitors: 2\nTuesday visitors: 1\nRepeat entries: 0\nBoth days: none\nOnly Monday: Bala, Zoya\nOnly Tuesday: Chitra\nTotal unique visitors: 3" },
        { input: "Anil Divya\nDivya Anil Anil", output: "Monday visitors: 2\nTuesday visitors: 2\nRepeat entries: 1\nBoth days: Anil, Divya\nOnly Monday: none\nOnly Tuesday: none\nTotal unique visitors: 2" },
        { input: "ravi Ravi\nRavi", output: "Monday visitors: 2\nTuesday visitors: 1\nRepeat entries: 0\nBoth days: Ravi\nOnly Monday: ravi\nOnly Tuesday: none\nTotal unique visitors: 2" },
        { input: "Kavya Kavya Kavya\nKavya", output: "Monday visitors: 1\nTuesday visitors: 1\nRepeat entries: 2\nBoth days: Kavya\nOnly Monday: none\nOnly Tuesday: none\nTotal unique visitors: 1", hidden: true },
        { input: "  Neha   Amit Neha\nAmit Farhan  Geeta Farhan  ", output: "Monday visitors: 2\nTuesday visitors: 3\nRepeat entries: 2\nBoth days: Amit\nOnly Monday: Neha\nOnly Tuesday: Farhan, Geeta\nTotal unique visitors: 4", hidden: true },
      ],
    },
  },

  // ───────────────────────────── MAPS ─────────────────────────────
  {
    code: 'MAPS',
    title: 'Maps: HashMap, LinkedHashMap & TreeMap',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "What is printed?\n```java\nMap<String, Integer> m = new HashMap<>();\nm.put(\"a\", 1);\nSystem.out.println(m.put(\"a\", 5));\n```",
          options: ["5", "1", "null", "true"],
          answer: 1,
          level: 'easy',
          why: "put() returns the value that was stored for the key before, here 1, and replaces it with 5. It returns null only when the key was not there yet.",
        },
        {
          q: "What is printed?\n```java\nMap<String, Integer> m = new HashMap<>();\nm.put(\"a\", 1);\nSystem.out.println(m.get(\"z\"));\n```",
          options: ["0", "Throws NoSuchElementException", "null", "false"],
          answer: 2,
          level: 'easy',
          why: "get() returns null when the key is not in the map. It does not throw and does not return 0; use getOrDefault if you want a default value.",
        },
        {
          q: "What is printed?\n```java\nMap<String, Integer> m = new HashMap<>();\nm.put(\"pen\", 10);\nSystem.out.println(m.getOrDefault(\"book\", 0) + m.getOrDefault(\"pen\", 0));\n```",
          options: ["10", "0", "20", "Throws NullPointerException"],
          answer: 0,
          level: 'easy',
          why: "\"book\" is missing, so getOrDefault gives the default 0; \"pen\" is present, so it gives 10. 0 + 10 is 10. There is no null to cause an exception.",
        },
        {
          q: "What is printed?\n```java\nMap<String, Integer> m = new TreeMap<>();\nm.put(\"banana\", 2);\nm.put(\"apple\", 5);\nm.put(\"cherry\", 1);\nSystem.out.println(m);\n```",
          options: ["{banana=2, apple=5, cherry=1}", "{cherry=1, banana=2, apple=5}", "{apple=5, cherry=1, banana=2}", "{apple=5, banana=2, cherry=1}"],
          answer: 3,
          level: 'easy',
          why: "A TreeMap keeps its keys in sorted order, so the keys come out alphabetically. It sorts by key, not by value, and does not remember insertion order.",
        },
        {
          q: "What happens when you put a key that is already in a HashMap?",
          options: ["The map now holds two entries with that key", "The old value is replaced by the new value", "The put is ignored and the old value stays", "It throws IllegalArgumentException"],
          answer: 1,
          level: 'easy',
          why: "Keys in a map are unique. put() with an existing key overwrites the value. If you want to keep the old value, use putIfAbsent instead.",
        },
        {
          q: "What is printed?\n```java\nString[] words = {\"a\", \"b\", \"a\", \"c\", \"a\"};\nMap<String, Integer> freq = new TreeMap<>();\nfor (String w : words) {\n    freq.merge(w, 1, Integer::sum);\n}\nSystem.out.println(freq);\n```",
          options: ["{a=1, b=1, c=1}", "{c=1, b=1, a=3}", "{a=3, b=1, c=1}", "{a=3, b=1, c=1, a=2}"],
          answer: 2,
          level: 'medium',
          why: "merge puts 1 for a new key and otherwise adds 1 to the old value with Integer::sum, so a reaches 3. The TreeMap prints keys in sorted order and never holds a key twice.",
        },
        {
          q: "What is printed?\n```java\nMap<String, Integer> m = new TreeMap<>();\nm.put(\"x\", 1);\nm.putIfAbsent(\"x\", 9);\nm.putIfAbsent(\"y\", 2);\nSystem.out.println(m);\n```",
          options: ["{x=1, y=2}", "{x=9, y=2}", "{x=1}", "{x=9}"],
          answer: 0,
          level: 'medium',
          why: "putIfAbsent only puts when the key is missing. x already has 1, so 9 is ignored; y is missing, so y=2 is added.",
        },
        {
          q: "What is printed?\n```java\nMap<Character, List<String>> groups = new TreeMap<>();\nfor (String n : List.of(\"Asha\", \"Arun\", \"Bala\")) {\n    groups.computeIfAbsent(n.charAt(0), k -> new ArrayList<>()).add(n);\n}\nSystem.out.println(groups);\n```",
          options: ["{A=[Arun, Asha], B=[Bala]}", "{A=Arun, B=Bala}", "{A=[Asha], B=[Bala]}", "{A=[Asha, Arun], B=[Bala]}"],
          answer: 3,
          level: 'medium',
          why: "computeIfAbsent creates a new list the first time a letter is seen and returns the existing list after that, so both A names go into the same list in the order they were added. The lists themselves are not sorted.",
        },
        {
          q: "What is printed?\n```java\nMap<String, Integer> m = new LinkedHashMap<>();\nm.put(\"z\", 1);\nm.put(\"a\", 2);\nm.put(\"m\", 3);\nfor (Map.Entry<String, Integer> e : m.entrySet()) {\n    System.out.print(e.getKey() + \"=\" + e.getValue() + \" \");\n}\n```",
          options: ["a=2 m=3 z=1", "z=1 a=2 m=3", "z a m", "1 2 3"],
          answer: 1,
          level: 'medium',
          why: "LinkedHashMap keeps insertion order, and entrySet gives both the key and the value of each entry. Sorted order a, m, z would come from a TreeMap.",
        },
        {
          q: "Two different keys land in the same bucket of a HashMap. How does get() find the right one?",
          options: ["It keeps only the first key and drops the second", "It throws an exception because two keys have the same hash", "It looks inside that bucket and uses equals() to find the matching key", "It compares the keys with == only"],
          answer: 2,
          level: 'medium',
          why: "hashCode() picks the bucket, and equals() picks the exact key inside the bucket. A collision is normal and safe; nothing is dropped. That is why both methods must be overridden together.",
        },
        {
          q: "What is printed?\n```java\nTreeMap<Integer, String> grade = new TreeMap<>();\ngrade.put(0, \"F\");\ngrade.put(40, \"C\");\ngrade.put(60, \"B\");\ngrade.put(80, \"A\");\nSystem.out.println(grade.firstKey() + \" \" + grade.get(grade.floorKey(75)));\n```",
          options: ["0 B", "0 A", "80 B", "60 B"],
          answer: 0,
          level: 'medium',
          why: "firstKey() is the smallest key, 0. floorKey(75) is the largest key that is less than or equal to 75, which is 60, and its value is B. 80 is bigger than 75, so it is not the floor.",
        },
        {
          q: "What is printed?\n```java\nMap<String, Integer> m = new HashMap<>();\nm.put(\"a\", 1);\nInteger r1 = m.remove(\"a\");\nInteger r2 = m.remove(\"zz\");\nSystem.out.println(r1 + \" \" + r2);\n```",
          options: ["1 1", "null null", "1 0", "1 null"],
          answer: 3,
          level: 'medium',
          why: "remove() returns the value that was removed, so r1 is 1. Removing a key that is not there returns null; it does not throw and does not return 0.",
        },
        {
          q: "What is printed?\n```java\nclass K {\n    int id;\n    K(int id) { this.id = id; }\n}\n\n// in main:\nMap<K, String> m = new HashMap<>();\nm.put(new K(1), \"x\");\nSystem.out.println(m.get(new K(1)));\n```",
          options: ["x", "null", "Compile error: K must override hashCode", "Throws ClassCastException"],
          answer: 1,
          level: 'hard',
          why: "K does not override hashCode() and equals(), so the second new K(1) is a different key from the first one and get() finds nothing. It compiles fine; overriding both methods would make it print x.",
        },
        {
          q: "What is printed?\n```java\nMap<String, Integer> m = new TreeMap<>();\nm.put(\"a\", 1);\nm.put(\"b\", 2);\nm.put(\"c\", 3);\nm.keySet().remove(\"b\");\nm.values().remove(3);\nSystem.out.println(m);\n```",
          options: ["{a=1, b=2, c=3}", "Throws UnsupportedOperationException", "{a=1}", "{a=1, c=3}"],
          answer: 2,
          level: 'hard',
          why: "keySet() and values() are live views of the map, not copies. Removing \"b\" from the key set removes the entry b=2, and removing the value 3 removes the entry c=3.",
        },
        {
          q: "What is printed?\n```java\nTreeMap<String, Integer> m = new TreeMap<>();\nm.put(\"9\", 1);\nm.put(\"100\", 2);\nm.put(\"10\", 3);\nSystem.out.println(m.keySet());\n```",
          options: ["[10, 100, 9]", "[9, 10, 100]", "[100, 10, 9]", "[10, 9, 100]"],
          answer: 0,
          level: 'hard',
          why: "The keys are Strings, so they are sorted character by character, not as numbers. \"10\" comes before \"100\" (it is a prefix), and both come before \"9\" because '1' is less than '9'.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Word Frequency Counter',
      difficulty: 'easy',
      points: 100,
      description: `A content team wants to know which words appear most in a short article. Count every word using a TreeMap<String, Integer>, so the report comes out in alphabetical order.

You must store the counts in a TreeMap and update them with merge() or getOrDefault(). Iterate with entrySet() to print the report.

Input:
Line 1: N, the number of text lines.
Next N lines: text made of words separated by one or more spaces. Words contain only letters. There is at least one word in total.

Treat words without caring about case: convert every word to lowercase before counting.

Output:
One line per distinct word in alphabetical order, in the form word: count
Then: Total words: T
Then: Distinct words: D
Then: Most frequent: word (count) — if several words share the highest count, print the one that comes first alphabetically.

Example input:
2
Java is fun
java is everywhere

Example output:
everywhere: 1
fun: 1
is: 2
java: 2
Total words: 6
Distinct words: 4
Most frequent: is (2)`,
      hints: [
        "freq.merge(word, 1, Integer::sum) adds a new word with count 1 or adds 1 to an existing count.",
        "A TreeMap is already sorted by key, so while looping over entrySet() keep the first entry with the highest count (use > not >=).",
        "Use line.trim().split(\" +\") so extra spaces do not create empty words.",
      ],
      starter: `import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
        Map<String, Integer> freq = new TreeMap<>();

        for (int i = 0; i < n; i++) {
            String line = sc.nextLine();
            // TODO: split the line into words, lowercase each word and count it in freq
        }

        // TODO: print every word: count, then Total words, Distinct words and Most frequent
    }
}
`,
      solution: `import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
        Map<String, Integer> freq = new TreeMap<>();
        int total = 0;

        for (int i = 0; i < n; i++) {
            String line = sc.nextLine().trim();
            if (line.isEmpty()) continue;
            for (String word : line.split(" +")) {
                freq.merge(word.toLowerCase(), 1, Integer::sum);
                total++;
            }
        }

        String best = "";
        int bestCount = 0;
        for (Map.Entry<String, Integer> e : freq.entrySet()) {
            System.out.println(e.getKey() + ": " + e.getValue());
            if (e.getValue() > bestCount) {
                best = e.getKey();
                bestCount = e.getValue();
            }
        }

        System.out.println("Total words: " + total);
        System.out.println("Distinct words: " + freq.size());
        System.out.println("Most frequent: " + best + " (" + bestCount + ")");
    }
}
`,
      tests: [
        { input: "2\nJava is fun\njava is everywhere", output: "everywhere: 1\nfun: 1\nis: 2\njava: 2\nTotal words: 6\nDistinct words: 4\nMost frequent: is (2)" },
        { input: "1\nHello", output: "hello: 1\nTotal words: 1\nDistinct words: 1\nMost frequent: hello (1)" },
        { input: "3\nthe cat and the dog\nThe END\nand THE cat", output: "and: 2\ncat: 2\ndog: 1\nend: 1\nthe: 4\nTotal words: 10\nDistinct words: 5\nMost frequent: the (4)" },
        { input: "1\nzebra apple mango", output: "apple: 1\nmango: 1\nzebra: 1\nTotal words: 3\nDistinct words: 3\nMost frequent: apple (1)" },
        { input: "2\n  Go   go  GO\nstop Stop", output: "go: 3\nstop: 2\nTotal words: 5\nDistinct words: 2\nMost frequent: go (3)", hidden: true },
        { input: "2\nyes no yes no\nmaybe", output: "maybe: 1\nno: 2\nyes: 2\nTotal words: 5\nDistinct words: 3\nMost frequent: no (2)", hidden: true },
      ],
    },
  },

  // ───────────────────────────── STACK_QUEUE ─────────────────────────────
  {
    code: 'STACK_QUEUE',
    title: 'Stack, Queue & Deque',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "A stack works on which principle?",
          options: ["FIFO: first in, first out", "LIFO: last in, first out", "Sorted: smallest comes out first", "Random: any element can come out"],
          answer: 1,
          level: 'easy',
          why: "A stack is like a pile of plates: the last plate put on top is the first one taken off (LIFO). FIFO describes a queue.",
        },
        {
          q: "What is printed?\n```java\nStack<Integer> s = new Stack<>();\ns.push(1);\ns.push(2);\ns.push(3);\ns.pop();\nSystem.out.println(s.peek());\n```",
          options: ["3", "1", "2", "[1, 2]"],
          answer: 2,
          level: 'easy',
          why: "pop() removes the top element 3. peek() then looks at the new top, 2, without removing it.",
        },
        {
          q: "What is printed?\n```java\nQueue<Integer> q = new LinkedList<>();\nq.offer(1);\nq.offer(2);\nq.offer(3);\nq.poll();\nSystem.out.println(q);\n```",
          options: ["[2, 3]", "[1, 2]", "[3, 2]", "[1, 2, 3]"],
          answer: 0,
          level: 'easy',
          why: "A queue is FIFO: poll() removes the element that came first, 1. The rest stay in arrival order, [2, 3].",
        },
        {
          q: "What does poll() return when the queue is empty?",
          options: ["0", "It throws NoSuchElementException", "It throws EmptyStackException", "null"],
          answer: 3,
          level: 'easy',
          why: "poll() returns null for an empty queue. Its partner remove() is the one that throws NoSuchElementException.",
        },
        {
          q: "Which class does the Java documentation recommend for a stack in new code?",
          options: ["Stack", "ArrayDeque", "Vector", "TreeSet"],
          answer: 1,
          level: 'easy',
          why: "ArrayDeque (through the Deque interface, with push/pop/peek) is the recommended stack. Stack is an old class built on Vector.",
        },
        {
          q: "What happens when this runs?\n```java\nStack<Integer> s = new Stack<>();\nSystem.out.println(s.pop());\n```",
          options: ["It prints null", "It prints 0", "It throws EmptyStackException", "It throws NoSuchElementException"],
          answer: 2,
          level: 'medium',
          why: "Stack.pop() on an empty stack throws EmptyStackException. NoSuchElementException is what an empty ArrayDeque throws from pop().",
        },
        {
          q: "Which line throws an exception?\n```java\nQueue<String> q = new ArrayDeque<>();\nString a = q.poll();     // line 1\nString b = q.peek();     // line 2\nString c = q.element();  // line 3\n```",
          options: ["Line 3 (element), with NoSuchElementException", "Line 1 (poll), with NoSuchElementException", "Line 2 (peek), with NullPointerException", "No line throws; all three give null"],
          answer: 0,
          level: 'medium',
          why: "poll() and peek() return null on an empty queue. element() and remove() are the strict versions that throw NoSuchElementException.",
        },
        {
          q: "What is printed?\n```java\nPriorityQueue<Integer> pq = new PriorityQueue<>();\npq.offer(5);\npq.offer(1);\npq.offer(4);\npq.offer(2);\nSystem.out.println(pq.poll() + \" \" + pq.poll());\n```",
          options: ["5 1", "5 4", "1 5", "1 2"],
          answer: 3,
          level: 'medium',
          why: "A PriorityQueue always gives out the smallest element first (natural order), not the first one added. So the two polls return 1 and then 2.",
        },
        {
          q: "What is printed?\n```java\nDeque<Integer> d = new ArrayDeque<>();\nd.addFirst(1);\nd.addLast(2);\nd.addFirst(3);\nSystem.out.println(d);\n```",
          options: ["[1, 2, 3]", "[3, 1, 2]", "[3, 2, 1]", "[2, 1, 3]"],
          answer: 1,
          level: 'medium',
          why: "After addFirst(1) and addLast(2) the deque is [1, 2]. addFirst(3) puts 3 in front, giving [3, 1, 2].",
        },
        {
          q: "Why is ArrayDeque preferred over Stack?",
          options: ["Stack cannot store objects, only int values", "ArrayDeque keeps elements sorted, which a stack needs", "Stack extends Vector, so it is synchronized (slower) and also allows index access like get(0); ArrayDeque is faster and cleaner", "Stack was removed in Java 9"],
          answer: 2,
          level: 'medium',
          why: "Stack inherits from Vector, which locks on every call and exposes index methods that break the LIFO idea. Stack still exists and stores objects; ArrayDeque is simply the better choice.",
        },
        {
          q: "What is printed?\n```java\nDeque<Integer> d = new ArrayDeque<>();\nd.push(1);\nd.push(2);\nd.push(3);\nSystem.out.println(d);\n```",
          options: ["[3, 2, 1]", "[1, 2, 3]", "[3]", "[1, 3, 2]"],
          answer: 0,
          level: 'medium',
          why: "push() on a Deque adds to the front (the top of the stack), so the most recent element is printed first. java.util.Stack would print [1, 2, 3] because it adds at the end.",
        },
        {
          q: "What is printed?\n```java\nPriorityQueue<Integer> pq = new PriorityQueue<>(Comparator.reverseOrder());\npq.offer(3);\npq.offer(9);\npq.offer(5);\nSystem.out.println(pq.peek());\n```",
          options: ["3", "5", "[9, 5, 3]", "9"],
          answer: 3,
          level: 'medium',
          why: "Comparator.reverseOrder() makes the PriorityQueue keep the largest element at the head, so peek() returns 9. peek() returns one element, not the whole queue.",
        },
        {
          q: "You print a PriorityQueue with System.out.println(pq). Which statement is true?",
          options: ["It always prints the elements in sorted order", "Only the head (what peek() returns) is guaranteed to be the smallest; the printed order of the rest is not sorted", "It cannot be printed; it shows only a memory address", "It prints the elements in the order they were offered"],
          answer: 1,
          level: 'hard',
          why: "A PriorityQueue is a heap: it only promises that the head is the smallest. toString() walks the internal array, which is not fully sorted. To get sorted output, poll() repeatedly.",
        },
        {
          q: "For which input does this method return true?\n```java\nstatic boolean ok(String s) {\n    Deque<Character> st = new ArrayDeque<>();\n    for (char c : s.toCharArray()) {\n        if (c == '(' || c == '[' || c == '{') st.push(c);\n        else {\n            if (st.isEmpty()) return false;\n            char o = st.pop();\n            if ((c == ')' && o != '(') || (c == ']' && o != '[') || (c == '}' && o != '{')) return false;\n        }\n    }\n    return st.isEmpty();\n}\n```",
          options: ["([)]", "(()", "{[()()]}", "())("],
          answer: 2,
          level: 'hard',
          why: "In {[()()]} every closing bracket matches the most recent open one, and the stack is empty at the end. ([)] closes ( while [ is on top, and (() leaves one ( on the stack.",
        },
        {
          q: "What happens when this runs?\n```java\nDeque<String> d = new ArrayDeque<>();\nd.offer(null);\nSystem.out.println(d.size());\n```",
          options: ["It throws NullPointerException at runtime", "It adds null and prints 1", "It does not compile", "offer returns false and it prints 0"],
          answer: 0,
          level: 'hard',
          why: "ArrayDeque does not allow null elements, because poll() uses null to mean empty, so it throws NullPointerException. A LinkedList used as a queue would accept null.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Bracket Validator',
      difficulty: 'medium',
      points: 100,
      description: `A code editor shows a red mark when the brackets in a line do not match. Write that check using a stack.

You must use a Deque<Character> backed by ArrayDeque as the stack (push, pop, isEmpty). Do not use java.util.Stack.

Rules: the brackets are ( ) [ ] { }. Every closing bracket must match the most recent unmatched opening bracket of the same kind, and no opening bracket may be left unmatched at the end. All other characters (letters, digits, spaces, + - * / ;) are ignored. A line with no brackets at all is balanced.

Input:
Line 1: N, the number of lines to check.
Next N lines: one line of code each (never empty).

Output:
For each line, in order: Line i: Balanced  or  Line i: Not balanced  (i starts at 1)
Then a final line: Balanced lines: B/N

Example input:
3
a[i] = (b + c) * d;
if (x > 0 { y++; }
{[()]}

Example output:
Line 1: Balanced
Line 2: Not balanced
Line 3: Balanced
Balanced lines: 2/3`,
      hints: [
        "Push every opening bracket. For a closing bracket, the stack must not be empty and the popped bracket must be its matching opener.",
        "After the loop the line is balanced only if the stack is empty, so (( is not balanced.",
        "Write a helper static boolean isBalanced(String line) and call it for each line.",
      ],
      starter: `import java.util.*;

public class Main {
    static boolean isBalanced(String line) {
        Deque<Character> stack = new ArrayDeque<>();
        // TODO: push opening brackets, pop and match on closing brackets
        return false;
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
        for (int i = 1; i <= n; i++) {
            String line = sc.nextLine();
            // TODO: print Line i: Balanced / Not balanced and count the balanced lines
        }
        // TODO: print Balanced lines: B/N
    }
}
`,
      solution: `import java.util.*;

public class Main {
    static boolean isBalanced(String line) {
        Deque<Character> stack = new ArrayDeque<>();
        for (char c : line.toCharArray()) {
            if (c == '(' || c == '[' || c == '{') {
                stack.push(c);
            } else if (c == ')' || c == ']' || c == '}') {
                if (stack.isEmpty()) return false;
                char open = stack.pop();
                if ((c == ')' && open != '(') || (c == ']' && open != '[') || (c == '}' && open != '{')) {
                    return false;
                }
            }
        }
        return stack.isEmpty();
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
        int balanced = 0;
        for (int i = 1; i <= n; i++) {
            String line = sc.nextLine();
            if (isBalanced(line)) {
                balanced++;
                System.out.println("Line " + i + ": Balanced");
            } else {
                System.out.println("Line " + i + ": Not balanced");
            }
        }
        System.out.println("Balanced lines: " + balanced + "/" + n);
    }
}
`,
      tests: [
        { input: "3\na[i] = (b + c) * d;\nif (x > 0 { y++; }\n{[()]}", output: "Line 1: Balanced\nLine 2: Not balanced\nLine 3: Balanced\nBalanced lines: 2/3" },
        { input: "2\n([)]\nint x = 5;", output: "Line 1: Not balanced\nLine 2: Balanced\nBalanced lines: 1/2" },
        { input: "4\n)(\n((\n()[]{}\n{ a(b[c]) }", output: "Line 1: Not balanced\nLine 2: Not balanced\nLine 3: Balanced\nLine 4: Balanced\nBalanced lines: 2/4" },
        { input: "1\n}", output: "Line 1: Not balanced\nBalanced lines: 0/1" },
        { input: "3\n{[(((x)))]}\n[(])\nfor (int i = 0; i < n; i++) { sum += a[i]; }", output: "Line 1: Balanced\nLine 2: Not balanced\nLine 3: Balanced\nBalanced lines: 2/3", hidden: true },
        { input: "2\n(()))\n[[[]]]", output: "Line 1: Not balanced\nLine 2: Balanced\nBalanced lines: 1/2", hidden: true },
      ],
    },
  },

  // ───────────────────────────── STREAMS ─────────────────────────────
  {
    code: 'STREAMS',
    title: 'Stream API, Method References & Optional',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "Which of these is a terminal operation in a stream pipeline?",
          options: ["filter", "collect", "map", "sorted"],
          answer: 1,
          level: 'easy',
          why: "collect ends the pipeline and produces a result. filter, map and sorted are intermediate operations that return another stream.",
        },
        {
          q: "What is printed?\n```java\nlong c = List.of(1, 2, 3, 4, 5).stream()\n        .filter(n -> n % 2 == 0)\n        .count();\nSystem.out.println(c);\n```",
          options: ["5", "3", "2", "[2, 4]"],
          answer: 2,
          level: 'easy',
          why: "filter keeps only the even numbers 2 and 4, and count() returns how many there are, 2. count() returns a number, not the list.",
        },
        {
          q: "What kind of method reference is ArrayList::new?",
          options: ["A constructor reference", "A static method reference", "A reference to an instance method of a particular object", "A lambda that creates an array"],
          answer: 0,
          level: 'easy',
          why: "ClassName::new refers to a constructor; it is the same as () -> new ArrayList<>(). Math::max would be a static method reference.",
        },
        {
          q: "What is printed?\n```java\nString name = null;\nSystem.out.println(Optional.ofNullable(name).orElse(\"Guest\"));\n```",
          options: ["null", "Optional.empty", "Throws NullPointerException", "Guest"],
          answer: 3,
          level: 'easy',
          why: "ofNullable(null) gives an empty Optional, and orElse returns the fallback value \"Guest\". Optional.of(null) is the one that would throw.",
        },
        {
          q: "What is printed?\n```java\nSystem.out.println(IntStream.range(1, 5).sum());\n```",
          options: ["15", "10", "5", "14"],
          answer: 1,
          level: 'easy',
          why: "range(1, 5) gives 1, 2, 3, 4; the end value 5 is not included. Their sum is 10. rangeClosed(1, 5) would include 5 and give 15.",
        },
        {
          q: "What is printed?\n```java\nList<String> r = List.of(\"ravi\", \"asha\", \"kiran\").stream()\n        .map(String::toUpperCase)\n        .sorted()\n        .collect(Collectors.toList());\nSystem.out.println(r);\n```",
          options: ["[RAVI, KIRAN, ASHA]", "[RAVI, ASHA, KIRAN]", "[ASHA, KIRAN, RAVI]", "[KIRAN, ASHA, RAVI]"],
          answer: 2,
          level: 'medium',
          why: "map turns each name to upper case, sorted puts them in alphabetical order, and collect gathers them into a list. [RAVI, ASHA, KIRAN] forgets the sorted step.",
        },
        {
          q: "What is printed?\n```java\nList<Integer> r = Stream.of(5, 3, 5, 1, 3, 8)\n        .distinct()\n        .skip(1)\n        .limit(2)\n        .collect(Collectors.toList());\nSystem.out.println(r);\n```",
          options: ["[3, 1]", "[5, 3]", "[1, 3]", "[3, 1, 8]"],
          answer: 0,
          level: 'medium',
          why: "distinct keeps the first copy of each value in order: 5, 3, 1, 8. skip(1) drops 5, and limit(2) keeps the next two: 3 and 1. distinct does not sort.",
        },
        {
          q: "What is printed?\n```java\nint r = Stream.of(1, 2, 3, 4).reduce(1, (a, b) -> a * b);\nSystem.out.println(r);\n```",
          options: ["10", "0", "1", "24"],
          answer: 3,
          level: 'medium',
          why: "reduce starts from the identity 1 and multiplies each element in: 1*1*2*3*4 = 24. Starting from 0 would give 0, which is why 1 is the identity for multiplication.",
        },
        {
          q: "What is printed?\n```java\nStream.of(\"a\", \"b\", \"c\").filter(s -> {\n    System.out.print(s);\n    return true;\n});\nSystem.out.println(\"done\");\n```",
          options: ["abcdone", "done", "abc, then done on a new line", "Compile error: filter needs a terminal operation"],
          answer: 1,
          level: 'medium',
          why: "Intermediate operations are lazy: without a terminal operation like collect or count, filter never runs, so nothing but \"done\" is printed. It still compiles.",
        },
        {
          q: "What happens when this runs?\n```java\nStream<String> s = Stream.of(\"x\");\nSystem.out.println(s.count());\nSystem.out.println(s.count());\n```",
          options: ["It prints 1 twice", "Compile error on the second count()", "It prints 1, then throws IllegalStateException on the second count()", "It prints 1, then 0"],
          answer: 2,
          level: 'medium',
          why: "A stream can be used only once. After the first terminal operation it is closed, so the second count() throws IllegalStateException at runtime. The compiler cannot detect this.",
        },
        {
          q: "What is printed?\n```java\nMap<Character, Long> m = Stream.of(\"apple\", \"avocado\", \"banana\")\n        .collect(Collectors.groupingBy(w -> w.charAt(0), TreeMap::new, Collectors.counting()));\nSystem.out.println(m);\n```",
          options: ["{a=2, b=1}", "{a=[apple, avocado], b=[banana]}", "{a=1, b=1}", "{apple=1, avocado=1, banana=1}"],
          answer: 0,
          level: 'medium',
          why: "groupingBy groups the words by first letter, and counting() replaces each group with its size. Without counting(), you would get the lists of words instead.",
        },
        {
          q: "What is printed?\n```java\nint len = Optional.of(\"java\").map(String::length).orElse(0);\nSystem.out.println(len);\n```",
          options: ["java", "Optional[4]", "0", "4"],
          answer: 3,
          level: 'medium',
          why: "map applies String::length to the value inside the Optional, giving Optional[4], and orElse unwraps it to 4. The 0 is used only when the Optional is empty.",
        },
        {
          q: "What is printed?\n```java\npublic class Main {\n    static String fallback() {\n        System.out.print(\"F \");\n        return \"x\";\n    }\n    public static void main(String[] args) {\n        System.out.println(Optional.of(\"A\").orElse(fallback()));\n        System.out.println(Optional.of(\"B\").orElseGet(Main::fallback));\n    }\n}\n```",
          options: ["A, then B", "F A, then B", "F A, then F B", "A, then F B"],
          answer: 1,
          level: 'hard',
          why: "The argument of orElse is always evaluated first, so fallback() runs and prints F even though the Optional has a value. orElseGet takes a Supplier and calls it only when the Optional is empty, so nothing extra is printed for B.",
        },
        {
          q: "What is printed?\n```java\nboolean found = Stream.of(1, 2, 3, 4)\n        .peek(n -> System.out.print(n + \" \"))\n        .anyMatch(n -> n > 1);\nSystem.out.println(found);\n```",
          options: ["1 2 3 4 true", "true", "1 2 true", "1 true"],
          answer: 2,
          level: 'hard',
          why: "Streams process one element at a time, and anyMatch stops as soon as it finds a match. 1 fails the test, 2 passes, so only 1 and 2 go through peek before true is printed.",
        },
        {
          q: "Which line throws an exception?\n```java\nOptional<String> a = Optional.ofNullable(null); // line 1\nOptional<String> b = Optional.empty();         // line 2\nOptional<String> c = Optional.of(null);        // line 3\n```",
          options: ["Line 3: Optional.of(null) throws NullPointerException", "Line 1: Optional.ofNullable(null) throws NullPointerException", "Line 2: Optional.empty() throws NoSuchElementException", "No line throws; all three give an empty Optional"],
          answer: 0,
          level: 'hard',
          why: "Optional.of() requires a non-null value and throws NullPointerException for null. ofNullable() and empty() both safely give an empty Optional; NoSuchElementException comes only from calling get() on an empty one.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Regional Sales Report with Streams',
      difficulty: 'medium',
      points: 100,
      description: `A mobile-shop chain sends in its sales records at the end of the day. Build the daily report using the Stream API.

You must store the records in a List of Sale objects (a small class with region, product and amount) and produce the report with streams: mapToInt(...).sum() for the total, Collectors.groupingBy for the region totals, sorted for the top region, and Collectors.joining for the product list. Do not use Stream.toList(); use collect(Collectors.toList()) if you need a list.

Input:
Line 1: N, the number of sales (at least 1).
Next N lines: region product amount, separated by single spaces. Region and product are single words; amount is a whole number from 1 to 100000.

Output:
Total sales: T
Then one line per region in alphabetical order: region: total
Then: Top region: name   (the region with the highest total; on a tie, the one that comes first alphabetically)
Then: Big-ticket products: list   (the distinct products that have at least one single sale of 1000 or more, sorted alphabetically, joined with a comma and a space; print none if there are none)

Example input:
5
North Phone 1200
South Charger 300
North Cover 150
South Laptop 2500
North Phone 900

Example output:
Total sales: 5050
North: 2250
South: 2800
Top region: South
Big-ticket products: Laptop, Phone`,
      hints: [
        "Collectors.groupingBy(s -> s.region, TreeMap::new, Collectors.summingInt(s -> s.amount)) gives the region totals already in alphabetical order.",
        "For the top region, stream the entrySet of that TreeMap and sort by value descending; a stable sort keeps alphabetical order on ties. Then take findFirst().",
        "For the products: filter(amount >= 1000), map to product, distinct(), sorted(), collect(Collectors.joining(\", \")). An empty result is an empty String.",
      ],
      starter: `import java.util.*;
import java.util.stream.*;

class Sale {
    String region;
    String product;
    int amount;

    Sale(String region, String product, int amount) {
        this.region = region;
        this.product = product;
        this.amount = amount;
    }
}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
        List<Sale> sales = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            String[] p = sc.nextLine().trim().split(" +");
            sales.add(new Sale(p[0], p[1], Integer.parseInt(p[2])));
        }

        // TODO: total with mapToInt(...).sum()
        // TODO: region totals with Collectors.groupingBy (alphabetical order)
        // TODO: top region, then big-ticket products with filter, map, distinct, sorted, joining
    }
}
`,
      solution: `import java.util.*;
import java.util.stream.*;

class Sale {
    String region;
    String product;
    int amount;

    Sale(String region, String product, int amount) {
        this.region = region;
        this.product = product;
        this.amount = amount;
    }
}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
        List<Sale> sales = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            String[] p = sc.nextLine().trim().split(" +");
            sales.add(new Sale(p[0], p[1], Integer.parseInt(p[2])));
        }

        int total = sales.stream().mapToInt(s -> s.amount).sum();
        System.out.println("Total sales: " + total);

        Map<String, Integer> byRegion = sales.stream()
                .collect(Collectors.groupingBy(s -> s.region, TreeMap::new, Collectors.summingInt(s -> s.amount)));
        byRegion.forEach((region, sum) -> System.out.println(region + ": " + sum));

        String top = byRegion.entrySet().stream()
                .sorted((a, b) -> b.getValue() - a.getValue())
                .map(Map.Entry::getKey)
                .findFirst()
                .orElse("none");
        System.out.println("Top region: " + top);

        String big = sales.stream()
                .filter(s -> s.amount >= 1000)
                .map(s -> s.product)
                .distinct()
                .sorted()
                .collect(Collectors.joining(", "));
        System.out.println("Big-ticket products: " + (big.isEmpty() ? "none" : big));
    }
}
`,
      tests: [
        { input: "5\nNorth Phone 1200\nSouth Charger 300\nNorth Cover 150\nSouth Laptop 2500\nNorth Phone 900", output: "Total sales: 5050\nNorth: 2250\nSouth: 2800\nTop region: South\nBig-ticket products: Laptop, Phone" },
        { input: "1\nWest Cable 99", output: "Total sales: 99\nWest: 99\nTop region: West\nBig-ticket products: none" },
        { input: "4\nEast Tablet 1000\nWest Tablet 1500\nEast Earbuds 500\nCentral Watch 999", output: "Total sales: 3999\nCentral: 999\nEast: 1500\nWest: 1500\nTop region: East\nBig-ticket products: Tablet" },
        { input: "3\nSouth TV 40000\nSouth AC 35000\nNorth Fridge 25000", output: "Total sales: 100000\nNorth: 25000\nSouth: 75000\nTop region: South\nBig-ticket products: AC, Fridge, TV" },
        { input: "4\nZone2 Mouse 300\nZone1 Mouse 200\nZone2 Keyboard 100\nZone1 Pen 200", output: "Total sales: 800\nZone1: 400\nZone2: 400\nTop region: Zone1\nBig-ticket products: none", hidden: true },
        { input: "6\nPune Laptop 55000\nDelhi Laptop 60000\nPune Bag 800\nAgra Phone 15000\nDelhi Cover 200\nAgra Phone 14000", output: "Total sales: 145000\nAgra: 29000\nDelhi: 60200\nPune: 55800\nTop region: Delhi\nBig-ticket products: Laptop, Phone", hidden: true },
      ],
    },
  },

  // ───────────────────────────── EXCEPTIONS ─────────────────────────────
  {
    code: 'EXCEPTIONS',
    title: 'Exception Handling: try, catch & finally',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "Which class is the parent of every exception and error in Java?",
          options: ["Exception", "Throwable", "Error", "RuntimeException"],
          answer: 1,
          level: 'easy',
          why: "Throwable is at the top; Error and Exception both extend it, and RuntimeException extends Exception. Only Throwable objects can be thrown or caught.",
        },
        {
          q: "What happens when this runs?\n```java\nint a = 10, b = 0;\nSystem.out.println(a / b);\n```",
          options: ["It prints Infinity", "It prints 0", "It throws ArithmeticException", "It does not compile"],
          answer: 2,
          level: 'easy',
          why: "Integer division by zero throws ArithmeticException at runtime. Infinity is printed only for floating-point division, like 10.0 / 0.",
        },
        {
          q: "Which exception does Integer.parseInt(\"12a\") throw?",
          options: ["NumberFormatException", "ArithmeticException", "NullPointerException", "ClassCastException"],
          answer: 0,
          level: 'easy',
          why: "parseInt throws NumberFormatException when the text is not a valid whole number. ArithmeticException is for maths problems like dividing by zero.",
        },
        {
          q: "What is printed?\n```java\ntry {\n    System.out.print(\"A\");\n} catch (Exception e) {\n    System.out.print(\"B\");\n} finally {\n    System.out.print(\"C\");\n}\n```",
          options: ["ABC", "A", "AB", "AC"],
          answer: 3,
          level: 'easy',
          why: "Nothing in try throws, so catch is skipped. finally always runs, so the output is AC.",
        },
        {
          q: "Which block runs whether or not an exception happens?",
          options: ["catch", "finally", "throw", "The last line of try"],
          answer: 1,
          level: 'easy',
          why: "finally runs in both cases, which makes it the right place for clean-up like closing files. catch runs only when a matching exception is thrown.",
        },
        {
          q: "What is printed?\n```java\nint[] arr = {1, 2, 3};\ntry {\n    System.out.print(arr[3] + \" \");\n} catch (ArrayIndexOutOfBoundsException e) {\n    System.out.print(\"Index \");\n}\nSystem.out.println(\"End\");\n```",
          options: ["3 End", "0 End", "Index End", "Index"],
          answer: 2,
          level: 'medium',
          why: "Valid indexes are 0 to 2, so arr[3] throws ArrayIndexOutOfBoundsException and the catch prints Index. The exception is handled, so the program carries on and prints End.",
        },
        {
          q: "Does this compile?\n```java\ntry {\n    int x = 5 / 0;\n} catch (Exception e) {\n    System.out.println(\"General error\");\n} catch (ArithmeticException e) {\n    System.out.println(\"Math error\");\n}\n```",
          options: ["No; the second catch is unreachable because Exception already catches ArithmeticException", "Yes; it prints Math error", "Yes; it prints General error", "No; a try can have only one catch block"],
          answer: 0,
          level: 'medium',
          why: "Catch blocks are checked from top to bottom, so a subclass must come before its parent. Here ArithmeticException can never reach the second catch, and javac reports that it has already been caught. Many catch blocks are fine in the right order.",
        },
        {
          q: "Which multi-catch line compiles?",
          options: ["catch (ArithmeticException | RuntimeException e)", "catch (ArithmeticException, NullPointerException e)", "catch (ArithmeticException e | NullPointerException e)", "catch (ArithmeticException | NullPointerException e)"],
          answer: 3,
          level: 'medium',
          why: "Multi-catch uses | between unrelated types and one variable name. ArithmeticException | RuntimeException fails because ArithmeticException is already a subclass of RuntimeException.",
        },
        {
          q: "What is printed?\n```java\npublic class Main {\n    static int f() {\n        try {\n            System.out.print(\"T \");\n            return 1;\n        } finally {\n            System.out.print(\"F \");\n        }\n    }\n    public static void main(String[] args) {\n        System.out.println(f());\n    }\n}\n```",
          options: ["T 1", "T F 1", "T 1 F", "F T 1"],
          answer: 1,
          level: 'medium',
          why: "return 1 does not skip finally: the value 1 is kept, finally runs and prints F, and only then f() returns. So main prints 1 after T and F.",
        },
        {
          q: "What is printed?\n```java\nString s = null;\nSystem.out.println(s + \"!\");\n```",
          options: ["NullPointerException", "!", "null!", "Compile error: s might be null"],
          answer: 2,
          level: 'medium',
          why: "String concatenation turns a null reference into the text \"null\", so no exception happens. Calling a method on it, like s.length(), would throw NullPointerException.",
        },
        {
          q: "ArithmeticException, NullPointerException and NumberFormatException all extend which class?",
          options: ["RuntimeException", "Error", "Throwable directly", "IOException"],
          answer: 0,
          level: 'medium',
          why: "They are all unchecked exceptions, which means they extend RuntimeException (NumberFormatException through IllegalArgumentException). IOException is a checked exception and Error is for serious JVM problems.",
        },
        {
          q: "What is printed?\n```java\ntry {\n    System.out.print(\"1\");\n    int x = 5 / 0;\n    System.out.print(\"2\");\n} catch (ArithmeticException e) {\n    System.out.print(\"3\");\n}\nSystem.out.print(\"4\");\n```",
          options: ["1234", "13", "14", "134"],
          answer: 3,
          level: 'medium',
          why: "The division throws, so the rest of the try block (printing 2) is skipped and control jumps to catch. After the catch, the program continues normally and prints 4.",
        },
        {
          q: "What is printed?\n```java\npublic class Main {\n    static int f() {\n        try {\n            return 1;\n        } finally {\n            return 2;\n        }\n    }\n    public static void main(String[] args) {\n        System.out.println(f());\n    }\n}\n```",
          options: ["1", "2", "Compile error: two return statements", "12"],
          answer: 1,
          level: 'hard',
          why: "finally runs after try's return 1 has been prepared, and its own return 2 replaces it. It compiles, but returning from finally is bad practice because it also hides exceptions.",
        },
        {
          q: "What happens when this runs?\n```java\ntry {\n    int x = 1 / 0;\n} catch (ArithmeticException e) {\n    System.out.print(\"A\");\n    throw new RuntimeException(\"again\");\n} catch (RuntimeException e) {\n    System.out.print(\"B\");\n} finally {\n    System.out.print(\"C\");\n}\n```",
          options: ["ABC", "A, then the program stops", "AC, and then the program stops with the RuntimeException", "AC, and the program ends normally"],
          answer: 2,
          level: 'hard',
          why: "The other catch blocks of the same try only handle exceptions from the try block, not from a catch block. So B is never printed; finally still runs (C), and then the new RuntimeException ends the program.",
        },
        {
          q: "A program crashes with this stack trace. On which line of Main.java was the exception actually thrown?\n```text\nException in thread \"main\" java.lang.ArithmeticException: / by zero\n    at Main.divide(Main.java:3)\n    at Main.calc(Main.java:7)\n    at Main.main(Main.java:11)\n```",
          options: ["Line 3, inside divide", "Line 11, inside main", "Line 7, inside calc", "The trace does not say"],
          answer: 0,
          level: 'hard',
          why: "The first \"at\" line is where the exception was thrown; each line below it is the method that called the one above. So main (line 11) called calc (line 7), which called divide, where line 3 failed.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Safe Calculator',
      difficulty: 'easy',
      points: 100,
      description: `A billing counter uses a small calculator program, and one bad entry must never crash it. Calculate each line, catch the errors, and keep going.

You must use try/catch to handle NumberFormatException (from Integer.parseInt) and ArithmeticException (from dividing by zero), and throw an IllegalArgumentException yourself for an unknown operator. Use a finally block to count how many lines were processed. Be careful with the order of your catch blocks: NumberFormatException is a subclass of IllegalArgumentException.

Input:
Line 1: N, the number of calculations.
Next N lines: a op b, three parts separated by spaces. a and b should be whole numbers (int); op should be one of + - * / %. Division is integer division.

Output:
For each line, one of:
a op b = result     (written with a, op and b exactly as they appear in the input)
Error: not a number
Error: cannot divide by zero
Error: unknown operator
At the end: Processed N lines: S ok, F failed

Example input:
4
12 / 4
7 / 0
ten + 2
5 ^ 2

Example output:
12 / 4 = 3
Error: cannot divide by zero
Error: not a number
Error: unknown operator
Processed 4 lines: 1 ok, 3 failed`,
      hints: [
        "Put the parsing and the calculation in one method, for example static int calculate(String a, String op, String b), and use a switch on op with a default that throws new IllegalArgumentException().",
        "Catch NumberFormatException before IllegalArgumentException, or the compiler will refuse your code.",
        "Use x % y for the % operator; it also throws ArithmeticException when y is 0.",
      ],
      starter: `import java.util.*;

public class Main {
    static int calculate(String a, String op, String b) {
        // TODO: parse a and b with Integer.parseInt, apply op, throw IllegalArgumentException for an unknown op
        return 0;
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
        for (int i = 0; i < n; i++) {
            String[] parts = sc.nextLine().trim().split(" +");
            // TODO: call calculate inside try, catch each exception, count lines in finally
        }
        // TODO: print the summary line
    }
}
`,
      solution: `import java.util.*;

public class Main {
    static int calculate(String a, String op, String b) {
        int x = Integer.parseInt(a);
        int y = Integer.parseInt(b);
        switch (op) {
            case "+": return x + y;
            case "-": return x - y;
            case "*": return x * y;
            case "/": return x / y;
            case "%": return x % y;
            default: throw new IllegalArgumentException("unknown operator");
        }
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
        int ok = 0, failed = 0, processed = 0;
        for (int i = 0; i < n; i++) {
            String[] parts = sc.nextLine().trim().split(" +");
            try {
                int result = calculate(parts[0], parts[1], parts[2]);
                System.out.println(parts[0] + " " + parts[1] + " " + parts[2] + " = " + result);
                ok++;
            } catch (NumberFormatException e) {
                System.out.println("Error: not a number");
                failed++;
            } catch (ArithmeticException e) {
                System.out.println("Error: cannot divide by zero");
                failed++;
            } catch (IllegalArgumentException e) {
                System.out.println("Error: unknown operator");
                failed++;
            } finally {
                processed++;
            }
        }
        System.out.println("Processed " + processed + " lines: " + ok + " ok, " + failed + " failed");
    }
}
`,
      tests: [
        { input: "4\n12 / 4\n7 / 0\nten + 2\n5 ^ 2", output: "12 / 4 = 3\nError: cannot divide by zero\nError: not a number\nError: unknown operator\nProcessed 4 lines: 1 ok, 3 failed" },
        { input: "3\n2 + 3\n10 - 15\n6 * 7", output: "2 + 3 = 5\n10 - 15 = -5\n6 * 7 = 42\nProcessed 3 lines: 3 ok, 0 failed" },
        { input: "3\n17 % 5\n9 % 0\n-7 / 2", output: "17 % 5 = 2\nError: cannot divide by zero\n-7 / 2 = -3\nProcessed 3 lines: 2 ok, 1 failed" },
        { input: "2\n3.5 + 1\n4 + 99999999999", output: "Error: not a number\nError: not a number\nProcessed 2 lines: 0 ok, 2 failed" },
        { input: "3\nabc ^ 2\n8 x 2\n0 / 5", output: "Error: not a number\nError: unknown operator\n0 / 5 = 0\nProcessed 3 lines: 1 ok, 2 failed", hidden: true },
        { input: "1\n100 / 0", output: "Error: cannot divide by zero\nProcessed 1 lines: 0 ok, 1 failed", hidden: true },
      ],
    },
  },

  // ───────────────────────────── EXCEPTIONS_ADVANCED ─────────────────────────────
  {
    code: 'EXCEPTIONS_ADVANCED',
    title: 'throw, throws, Checked vs Unchecked & Custom Exceptions',
    tech: 'java',
    quiz: {
      questions: [
        {
          q: "Which keyword in a method header says that the method may pass an exception on to its caller?",
          options: ["throw", "throws", "try", "final"],
          answer: 1,
          level: 'easy',
          why: "throws goes in the method header, as in void read() throws IOException. throw is the statement that actually throws one exception object inside the body.",
        },
        {
          q: "Which of these is a checked exception?",
          options: ["NullPointerException", "ArithmeticException", "IOException", "ArrayIndexOutOfBoundsException"],
          answer: 2,
          level: 'easy',
          why: "IOException extends Exception but not RuntimeException, so the compiler forces you to catch or declare it. The other three extend RuntimeException and are unchecked.",
        },
        {
          q: "To create your own checked exception, which class should it extend?",
          options: ["Exception", "RuntimeException", "Error", "Object"],
          answer: 0,
          level: 'easy',
          why: "A class that extends Exception (but not RuntimeException) is checked. Extending RuntimeException gives an unchecked exception, and Error is meant for serious JVM problems.",
        },
        {
          q: "A class can be used in try-with-resources, as in try (MyFile f = new MyFile()), only if it implements which interface?",
          options: ["Serializable", "Comparable", "Runnable", "AutoCloseable"],
          answer: 3,
          level: 'easy',
          why: "try-with-resources calls close() automatically, so the resource must implement AutoCloseable (Closeable extends it). The other interfaces have nothing to do with closing.",
        },
        {
          q: "Does this method compile?\n```java\nvoid read() {\n    throw new IOException(\"file missing\");\n}\n```",
          options: ["Yes, it compiles and throws at runtime", "No; IOException is checked, so read() must catch it or declare throws IOException", "No; you cannot use throw inside a method", "Yes, but only if read() is static"],
          answer: 1,
          level: 'easy',
          why: "For a checked exception the compiler insists on handle-or-declare. Adding throws IOException to the header, or a try/catch, fixes it. An unchecked exception would have compiled.",
        },
        {
          q: "Which method fails to compile?\n```java\nvoid a() { throw new IllegalArgumentException(\"bad\"); }\nvoid b() throws Exception { throw new Exception(\"bad\"); }\nvoid c() { throw new Exception(\"bad\"); }\nvoid d() { throw new NullPointerException(\"bad\"); }\n```",
          options: ["a()", "b()", "c()", "d()"],
          answer: 2,
          level: 'medium',
          why: "Exception is checked, and c() neither catches it nor declares throws Exception. b() declares it, and a() and d() throw unchecked exceptions, which need no declaration.",
        },
        {
          q: "What is printed?\n```java\nclass R implements AutoCloseable {\n    String n;\n    R(String n) { this.n = n; System.out.print(\"open \" + n + \" \"); }\n    public void close() { System.out.print(\"close \" + n + \" \"); }\n}\n\n// in main:\ntry (R a = new R(\"A\"); R b = new R(\"B\")) {\n    System.out.print(\"body \");\n}\n```",
          options: ["open A open B body close B close A", "open A open B body close A close B", "open A body close A open B close B", "open B open A body close A close B"],
          answer: 0,
          level: 'medium',
          why: "Resources are opened in the order they are written and closed in the reverse order, like a stack. So B, opened last, is closed first.",
        },
        {
          q: "What is printed?\n```java\nclass R implements AutoCloseable {\n    String n;\n    R(String n) { this.n = n; System.out.print(\"open \" + n + \" \"); }\n    public void close() { System.out.print(\"close \" + n + \" \"); }\n}\n\n// in main:\ntry (R a = new R(\"A\")) {\n    throw new RuntimeException(\"fail\");\n} catch (RuntimeException e) {\n    System.out.print(\"catch\");\n}\n```",
          options: ["open A catch close A", "open A catch", "catch open A close A", "open A close A catch"],
          answer: 3,
          level: 'medium',
          why: "In try-with-resources the resource is closed as soon as the try block ends, before any catch block runs. So close A comes before catch.",
        },
        {
          q: "What is printed?\n```java\ntry {\n    try {\n        Integer.parseInt(\"x\");\n    } catch (NumberFormatException e) {\n        throw new IllegalStateException(\"Bad config\", e);\n    }\n} catch (IllegalStateException ex) {\n    System.out.println(ex.getMessage() + \" / \" + ex.getCause().getClass().getSimpleName());\n}\n```",
          options: ["Bad config / IllegalStateException", "Bad config / NumberFormatException", "For input string: \"x\" / NumberFormatException", "Bad config / null"],
          answer: 1,
          level: 'medium',
          why: "The new exception is built with the original as its cause (exception chaining). getMessage() is the new message, and getCause() returns the NumberFormatException that started it.",
        },
        {
          q: "Which override of run() compiles?\n```java\nclass A {\n    void run() throws IOException { }\n}\nclass B extends A {\n    // which one?\n}\n```",
          options: ["void run() throws Exception {}", "void run() throws Throwable {}", "void run() throws FileNotFoundException {}", "void run() throws java.sql.SQLException {}"],
          answer: 2,
          level: 'medium',
          why: "An overriding method may throw the same checked exception, a narrower one, or none, but never a broader or unrelated checked one. FileNotFoundException is a subclass of IOException; Exception and Throwable are broader, and SQLException is unrelated.",
        },
        {
          q: "Why does check() need no throws clause here?\n```java\nclass AgeException extends RuntimeException {\n    AgeException(String m) { super(m); }\n}\n\nstatic void check(int age) {\n    if (age < 18) throw new AgeException(\"Too young\");\n}\n```",
          options: ["Because AgeException extends RuntimeException, so it is unchecked", "Because the method is static", "Because the message is a String literal", "Because the caller will catch it, so the compiler skips the check"],
          answer: 0,
          level: 'medium',
          why: "Unchecked exceptions (subclasses of RuntimeException) never need to be declared or caught. If AgeException extended Exception, check() would have to declare throws AgeException.",
        },
        {
          q: "Does this compile?\n```java\ntry {\n    int x = 1;\n} catch (IOException e) {\n    System.out.println(\"io problem\");\n}\n```",
          options: ["Yes, the catch block simply never runs", "Yes, but only if main declares throws IOException", "No; you must also add a finally block", "No; the compiler reports that IOException is never thrown in the try body"],
          answer: 3,
          level: 'medium',
          why: "You may not catch a checked exception that the try block can never throw; javac calls the catch unreachable. Catching Exception or an unchecked exception here would be allowed.",
        },
        {
          q: "Does this compile on Java 15?\n```java\nstatic void load() throws IOException {\n    try {\n        throw new IOException(\"disk\");\n    } catch (Exception e) {\n        System.out.println(\"logging\");\n        throw e;\n    }\n}\n```",
          options: ["No; e is declared as Exception, so load() must say throws Exception", "Yes; Java sees that only an IOException can reach this catch, so rethrowing e fits throws IOException", "No; you cannot throw a caught exception again", "Yes, but only because IOException is unchecked"],
          answer: 1,
          level: 'hard',
          why: "Since Java 7, rethrowing a catch parameter that is not reassigned is checked precisely: the compiler knows the try block can only throw IOException. IOException is checked, which is why throws IOException is still needed.",
        },
        {
          q: "What is printed?\n```java\nclass R implements AutoCloseable {\n    public void close() { throw new IllegalStateException(\"close\"); }\n}\n\n// in main:\ntry (R r = new R()) {\n    throw new RuntimeException(\"body\");\n} catch (Exception e) {\n    System.out.println(e.getMessage() + \" \" + e.getSuppressed().length);\n}\n```",
          options: ["close 0", "body 0", "body 1", "close 1"],
          answer: 2,
          level: 'hard',
          why: "The exception from the body is the main one. The exception thrown by close() is not lost: it is attached to it as a suppressed exception, so getSuppressed() has one element.",
        },
        {
          q: "Which line fails to compile?\n```java\nclass LowBalanceException extends Exception {\n    LowBalanceException(String m) { super(m); }\n}\n\npublic class Main {\n    static void withdraw(int amt) throws LowBalanceException {\n        if (amt > 100) throw new LowBalanceException(\"Low\");\n    }\n    public static void main(String[] args) {\n        withdraw(50);\n    }\n}\n```",
          options: ["The call withdraw(50) in main: a checked exception must be caught or declared, even though 50 would never trigger it", "The throw line inside withdraw", "The class LowBalanceException line, because it must extend RuntimeException", "None; it compiles and prints nothing"],
          answer: 0,
          level: 'hard',
          why: "The compiler looks only at the throws clause, not at the value 50. Since withdraw declares a checked exception, main must wrap the call in try/catch or declare throws LowBalanceException.",
        },
      ],
    },
    assignment: {
      type: 'coding',
      language: 'java',
      title: 'Bank Withdrawal with a Custom Exception',
      difficulty: 'medium',
      points: 100,
      description: `A small bank app keeps one account and processes a list of deposits and withdrawals. A withdrawal that is more than the balance must be refused with your own checked exception.

You must write:
- class InsufficientBalanceException extends Exception, which stores how much money is short and passes its message to super(message).
- class BankAccount with deposit(int amount) and withdraw(int amount) throws InsufficientBalanceException.
- Both methods throw new IllegalArgumentException("Amount must be positive") when the amount is 0 or less (checked before anything else).
- main catches InsufficientBalanceException and IllegalArgumentException and continues with the next command.

Input:
Line 1: the starting balance (a whole number, 0 or more).
Line 2: N, the number of commands.
Next N lines: a command and an amount separated by a space. The command is W (withdraw) or D (deposit); the amount is a whole number and may be 0 or negative. Any other command letter is unknown.

Output, one line per command:
Withdrew X, balance B
Deposited X, balance B
Failed: Insufficient balance, short by S       (S = amount minus the current balance)
Failed: Amount must be positive
Failed: Unknown command                        (throw an IllegalArgumentException with this message)
At the end: Final balance: B

Example input:
1000
4
W 300
W 900
D 500
W -50

Example output:
Withdrew 300, balance 700
Failed: Insufficient balance, short by 200
Deposited 500, balance 1200
Failed: Amount must be positive
Final balance: 1200`,
      hints: [
        "In InsufficientBalanceException keep a field shortBy, set it in the constructor and add a getter; call super(\"Insufficient balance\") for the message.",
        "Because withdraw declares a checked exception, the compiler will make main handle it. Put each command inside its own try so one failure does not stop the rest.",
        "Withdrawing exactly the whole balance is allowed; only amount > balance fails.",
      ],
      starter: `import java.util.*;

// TODO: class InsufficientBalanceException extends Exception (store how much is short)

class BankAccount {
    private int balance;

    BankAccount(int balance) {
        this.balance = balance;
    }

    int getBalance() {
        return balance;
    }

    // TODO: void deposit(int amount)
    // TODO: void withdraw(int amount) throws InsufficientBalanceException
}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        BankAccount account = new BankAccount(Integer.parseInt(sc.nextLine().trim()));
        int n = Integer.parseInt(sc.nextLine().trim());
        for (int i = 0; i < n; i++) {
            String[] p = sc.nextLine().trim().split(" +");
            String command = p[0];
            int amount = Integer.parseInt(p[1]);
            // TODO: run the command inside try, catch your exceptions and print the result line
        }
        // TODO: print Final balance
    }
}
`,
      solution: `import java.util.*;

class InsufficientBalanceException extends Exception {
    private final int shortBy;

    InsufficientBalanceException(String message, int shortBy) {
        super(message);
        this.shortBy = shortBy;
    }

    int getShortBy() {
        return shortBy;
    }
}

class BankAccount {
    private int balance;

    BankAccount(int balance) {
        this.balance = balance;
    }

    int getBalance() {
        return balance;
    }

    void deposit(int amount) {
        if (amount <= 0) throw new IllegalArgumentException("Amount must be positive");
        balance += amount;
    }

    void withdraw(int amount) throws InsufficientBalanceException {
        if (amount <= 0) throw new IllegalArgumentException("Amount must be positive");
        if (amount > balance) {
            throw new InsufficientBalanceException("Insufficient balance", amount - balance);
        }
        balance -= amount;
    }
}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        BankAccount account = new BankAccount(Integer.parseInt(sc.nextLine().trim()));
        int n = Integer.parseInt(sc.nextLine().trim());
        for (int i = 0; i < n; i++) {
            String[] p = sc.nextLine().trim().split(" +");
            String command = p[0];
            int amount = Integer.parseInt(p[1]);
            try {
                if (command.equals("W")) {
                    account.withdraw(amount);
                    System.out.println("Withdrew " + amount + ", balance " + account.getBalance());
                } else if (command.equals("D")) {
                    account.deposit(amount);
                    System.out.println("Deposited " + amount + ", balance " + account.getBalance());
                } else {
                    throw new IllegalArgumentException("Unknown command");
                }
            } catch (InsufficientBalanceException e) {
                System.out.println("Failed: " + e.getMessage() + ", short by " + e.getShortBy());
            } catch (IllegalArgumentException e) {
                System.out.println("Failed: " + e.getMessage());
            }
        }
        System.out.println("Final balance: " + account.getBalance());
    }
}
`,
      tests: [
        { input: "1000\n4\nW 300\nW 900\nD 500\nW -50", output: "Withdrew 300, balance 700\nFailed: Insufficient balance, short by 200\nDeposited 500, balance 1200\nFailed: Amount must be positive\nFinal balance: 1200" },
        { input: "500\n2\nW 500\nW 1", output: "Withdrew 500, balance 0\nFailed: Insufficient balance, short by 1\nFinal balance: 0" },
        { input: "0\n3\nD 0\nX 100\nD 250", output: "Failed: Amount must be positive\nFailed: Unknown command\nDeposited 250, balance 250\nFinal balance: 250" },
        { input: "2000\n3\nD 1000\nW 2500\nW 600", output: "Deposited 1000, balance 3000\nWithdrew 2500, balance 500\nFailed: Insufficient balance, short by 100\nFinal balance: 500" },
        { input: "100\n1\nW 0", output: "Failed: Amount must be positive\nFinal balance: 100", hidden: true },
        { input: "50\n5\nW 80\nD -10\nd 20\nD 30\nW 80", output: "Failed: Insufficient balance, short by 30\nFailed: Amount must be positive\nFailed: Unknown command\nDeposited 30, balance 80\nWithdrew 80, balance 0\nFinal balance: 0", hidden: true },
      ],
    },
  },
];
