/**
 * The languages the editor offers, and where each one runs: in the browser sandbox
 * (JavaScript/TypeScript) or on the Piston server behind `POST /api/run`.
 * Shared by the editor and the run route, so it must stay safe to import on both
 * the client and the server.
 */

export interface Language {
  /** Editor id: Monaco's language id, and the `language` sent to `/api/run`. */
  id: string
  label: string
  /** Code for a fresh editor when no problem-specific starter code applies. */
  template: string
  /** `browser`: the in-browser sandbox runs it. Otherwise `/api/run` sends it to Piston under this name. */
  runsIn: 'browser' | { piston: string }
}

/** In picker order; the first is the default. */
export const LANGUAGES: readonly Language[] = [
  { id: 'javascript', label: 'JavaScript', runsIn: 'browser', template: `function solution() {\n  // Write your code here\n  return null;\n}\n\nconsole.log(solution());` },
  { id: 'python', label: 'Python', runsIn: { piston: 'python' }, template: `def solution():\n    # Write your code here\n    pass\n\nprint(solution())` },
  { id: 'java', label: 'Java', runsIn: { piston: 'java' }, template: `public class Main {\n    public static void main(String[] args) {\n        System.out.println(solution());\n    }\n    \n    public static Object solution() {\n        // Write your code here\n        return null;\n    }\n}` },
  { id: 'cpp', label: 'C++', runsIn: { piston: 'c++' }, template: `#include <iostream>\nusing namespace std;\n\nint main() {\n    cout << solution() << endl;\n    return 0;\n}\n\nauto solution() {\n    // Write your code here\n    return nullptr;\n}` },
  { id: 'typescript', label: 'TypeScript', runsIn: 'browser', template: `function solution(): any {\n  // Write your code here\n  return null;\n}\n\nconsole.log(solution());` },
  { id: 'go', label: 'Go', runsIn: { piston: 'go' }, template: `package main\n\nimport "fmt"\n\nfunc main() {\n    fmt.Println(solution())\n}\n\nfunc solution() interface{} {\n    // Write your code here\n    return nil\n}` },
  { id: 'rust', label: 'Rust', runsIn: { piston: 'rust' }, template: `fn main() {\n    println!("{:?}", solution());\n}\n\nfn solution() -> Option<i32> {\n    // Write your code here\n    None\n}` },
  { id: 'ruby', label: 'Ruby', runsIn: { piston: 'ruby' }, template: `def solution()\n  # Write your code here\n  nil\nend\n\nputs solution()` },
]

/** Editor language id → Piston language name, for every language `/api/run` accepts. */
export const PISTON_LANGUAGES: Readonly<Record<string, string>> = Object.fromEntries(
  LANGUAGES.flatMap(({ id, runsIn }) => (runsIn === 'browser' ? [] : [[id, runsIn.piston]])),
)
