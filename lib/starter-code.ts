import { legacyStarterCode } from './starter-code-legacy'

const LANG_CODES = ['python', 'javascript', 'typescript', 'java', 'cpp', 'go', 'rust', 'ruby'] as const
export type LangCode = (typeof LANG_CODES)[number]

interface StarterTemplates {
  python: string
  javascript: string
  typescript: string
  java: string
  cpp: string
  go: string
  rust: string
  ruby: string
}

const DEFAULT: StarterTemplates = {
  python: `from typing import List, Optional

class Solution:
    def solve(self) -> None:
        pass`,
  javascript: `/**
 * @return {*}
 */
var solution = function() {
    
};`,
  typescript: `function solution(): any {
    
}`,
  java: `class Solution {
    public Object solve() {
        return null;
    }
}`,
  cpp: `#include <vector>
#include <string>
using namespace std;

class Solution {
public:
    void solve() {
        
    }
};`,
  go: `package main

func solution() interface{} {
    return nil
}`,
  rust: `fn solution() -> Option<i32> {
    None
}`,
  ruby: `def solution()
  
end`,
}

function slugToCamel(slug: string): string {
  return slug
    .split('-')
    .map((w, i) => i === 0 ? w : w[0].toUpperCase() + w.slice(1))
    .join('')
}

/**
 * Signatures of the problems we know, written in Python: the parameter list and the return type.
 * Each language's starter code maps these types with `typeIn`.
 * `minimum-stack` is not listed: it is a class-design problem, so it gets the generic fallback.
 */
const SIGNATURES: Record<string, { params: string; returns: string }> = {
  'two-integer-sum': { params: 'nums: List[int], target: int', returns: 'List[int]' },
  'duplicate-integer': { params: 'nums: List[int]', returns: 'bool' },
  'is-anagram': { params: 's: str, t: str', returns: 'bool' },
  'group-anagrams': { params: 'strs: List[str]', returns: 'List[List[str]]' },
  'top-k-frequent-elements': { params: 'nums: List[int], k: int', returns: 'List[int]' },
  'encode-and-decode-strings': { params: 'strs: List[str]', returns: 'str' },
  'products-of-array-discluding-self': { params: 'nums: List[int]', returns: 'List[int]' },
  'valid-sudoku': { params: 'board: List[List[str]]', returns: 'bool' },
  'longest-consecutive-sequence': { params: 'nums: List[int]', returns: 'int' },
  'valid-palindrome': { params: 's: str', returns: 'bool' },
  'two-sum-ii-input-array-is-sorted': { params: 'numbers: List[int], target: int', returns: 'List[int]' },
  'three-sum': { params: 'nums: List[int]', returns: 'List[List[int]]' },
  'container-with-most-water': { params: 'height: List[int]', returns: 'int' },
  'trapping-rain-water': { params: 'height: List[int]', returns: 'int' },
  'best-time-to-buy-and-sell-stock': { params: 'prices: List[int]', returns: 'int' },
  'longest-substring-without-repeating-characters': { params: 's: str', returns: 'int' },
  'longest-repeating-character-replacement': { params: 's: str, k: int', returns: 'int' },
  'minimum-window-substring': { params: 's: str, t: str', returns: 'str' },
  'valid-parentheses': { params: 's: str', returns: 'bool' },
  'evaluate-reverse-polish-notation': { params: 'tokens: List[str]', returns: 'int' },
  'generate-parentheses': { params: 'n: int', returns: 'List[str]' },
  'daily-temperatures': { params: 'temperatures: List[int]', returns: 'List[int]' },
  'car-fleet': { params: 'target: int, position: List[int], speed: List[int]', returns: 'int' },
  'binary-search': { params: 'nums: List[int], target: int', returns: 'int' },
  'search-a-2d-matrix': { params: 'matrix: List[List[int]], target: int', returns: 'bool' },
  'find-minimum-in-rotated-sorted-array': { params: 'nums: List[int]', returns: 'int' },
  'search-in-rotated-sorted-array': { params: 'nums: List[int], target: int', returns: 'int' },
  'reverse-linked-list': { params: 'head: Optional[ListNode]', returns: 'Optional[ListNode]' },
  'merge-two-sorted-lists': { params: 'list1: Optional[ListNode], list2: Optional[ListNode]', returns: 'Optional[ListNode]' },
  'linked-list-cycle-detection': { params: 'head: Optional[ListNode]', returns: 'bool' },
  'reorder-linked-list': { params: 'head: Optional[ListNode]', returns: 'None' },
  'remove-nth-node-from-end-of-list': { params: 'head: Optional[ListNode], n: int', returns: 'Optional[ListNode]' },
  'copy-linked-list-with-random-pointer': { params: 'head: Optional[Node]', returns: 'Optional[Node]' },
  'add-two-numbers': { params: 'l1: Optional[ListNode], l2: Optional[ListNode]', returns: 'Optional[ListNode]' },
  'invert-binary-tree': { params: 'root: Optional[TreeNode]', returns: 'Optional[TreeNode]' },
  'maximum-depth-of-binary-tree': { params: 'root: Optional[TreeNode]', returns: 'int' },
  'same-tree': { params: 'p: Optional[TreeNode], q: Optional[TreeNode]', returns: 'bool' },
  'subtree-of-another-tree': { params: 'root: Optional[TreeNode], subRoot: Optional[TreeNode]', returns: 'bool' },
  'lowest-common-ancestor-in-binary-search-tree': { params: 'root: Optional[TreeNode], p: Optional[TreeNode], q: Optional[TreeNode]', returns: 'Optional[TreeNode]' },
  'binary-tree-level-order-traversal': { params: 'root: Optional[TreeNode]', returns: 'List[List[int]]' },
  'validate-binary-search-tree': { params: 'root: Optional[TreeNode]', returns: 'bool' },
  'kth-smallest-element-in-a-bst': { params: 'root: Optional[TreeNode], k: int', returns: 'int' },
  'construct-binary-tree-from-preorder-and-inorder-traversal': { params: 'preorder: List[int], inorder: List[int]', returns: 'Optional[TreeNode]' },
  'serialize-and-deserialize-binary-tree': { params: 'root: Optional[TreeNode]', returns: 'str' },
}

/** The slugs with a listed signature. */
export const LISTED_SLUGS: readonly string[] = Object.keys(SIGNATURES)

/** A function name that is a valid identifier in every language: slugs like `4sum` start with a digit. */
function identifier(name: string): string {
  return /^[0-9]/.test(name) ? `_${name}` : name
}

/** The languages whose starter code spells out types. */
export type TypedLanguage = 'python' | 'typescript' | 'java' | 'cpp' | 'go' | 'rust'

/** A Python type, parsed: `List[int]` is `{ name: 'List', args: [{ name: 'int', args: [] }] }`. */
interface PyType {
  name: string
  args: PyType[]
}

/** Parses a Python type such as `List[Optional[TreeNode]]`. Anything it can't read becomes one unknown name. */
function parseType(source: string): PyType {
  const tokens = source.match(/\w+|[[\],]/g) ?? []
  let at = 0
  const read = (): PyType => {
    const name = tokens[at++]
    if (!name || !/^\w+$/.test(name)) throw new Error('bad type')
    const args: PyType[] = []
    if (tokens[at] === '[') {
      at++
      args.push(read())
      while (tokens[at] === ',') {
        at++
        args.push(read())
      }
      if (tokens[at++] !== ']') throw new Error('bad type')
    }
    return { name, args }
  }
  try {
    const type = read()
    if (at === tokens.length) return type
  } catch {
    // Fall through to an unknown name.
  }
  return { name: source, args: [] }
}

/** The node classes a listed signature can use; each language's starter code defines the ones it uses. */
const NODE_TYPES = ['ListNode', 'TreeNode', 'Node'] as const
type NodeType = (typeof NODE_TYPES)[number]

function isNode(type: PyType): boolean {
  return (NODE_TYPES as readonly string[]).includes(type.name) && type.args.length === 0
}

/** How a node is referred to in Rust: by `Box` for a singly linked list, by shared `Rc<RefCell>` otherwise. */
function rustNode(name: string): string {
  return name === 'ListNode' ? 'Box<ListNode>' : `Rc<RefCell<${name}>>`
}

const JAVA_BOXED: Record<string, string> = { int: 'Integer', double: 'Double', boolean: 'Boolean' }

/** `type` in `language`. Types without a mapping become the language's "anything" type. */
function render(type: PyType, language: TypedLanguage): string {
  const [arg] = type.args
  const hasArgs = (n: number) => type.args.length === n
  if (language === 'python') {
    return type.args.length ? `${type.name}[${type.args.map((a) => render(a, language)).join(', ')}]` : type.name
  }
  if (language === 'typescript') {
    if (hasArgs(0) && (type.name === 'int' || type.name === 'float')) return 'number'
    if (hasArgs(0) && type.name === 'str') return 'string'
    if (hasArgs(0) && type.name === 'bool') return 'boolean'
    if (hasArgs(0) && type.name === 'None') return 'void'
    if (isNode(type)) return type.name
    if (hasArgs(1) && type.name === 'List') {
      const inner = render(arg, language)
      return inner.includes(' ') ? `(${inner})[]` : `${inner}[]`
    }
    if (hasArgs(1) && type.name === 'Optional') return `${render(arg, language)} | null`
    return 'any'
  }
  if (language === 'java') {
    if (hasArgs(0) && type.name === 'int') return 'int'
    if (hasArgs(0) && type.name === 'float') return 'double'
    if (hasArgs(0) && type.name === 'str') return 'String'
    if (hasArgs(0) && type.name === 'bool') return 'boolean'
    if (hasArgs(0) && type.name === 'None') return 'void'
    if (isNode(type)) return type.name
    if (hasArgs(1) && type.name === 'List') return `${render(arg, language)}[]`
    if (hasArgs(1) && type.name === 'Optional') {
      const inner = render(arg, language)
      return JAVA_BOXED[inner] ?? inner
    }
    return 'Object'
  }
  if (language === 'cpp') {
    if (hasArgs(0) && type.name === 'int') return 'int'
    if (hasArgs(0) && type.name === 'float') return 'double'
    if (hasArgs(0) && type.name === 'str') return 'string'
    if (hasArgs(0) && type.name === 'bool') return 'bool'
    if (hasArgs(0) && type.name === 'None') return 'void'
    if (isNode(type)) return `${type.name}*`
    if (hasArgs(1) && type.name === 'List') return `vector<${render(arg, language)}>`
    // Nodes are already nullable pointers; other types stay as they are.
    if (hasArgs(1) && type.name === 'Optional') return render(arg, language)
    return 'void*'
  }
  if (language === 'go') {
    if (hasArgs(0) && type.name === 'int') return 'int'
    if (hasArgs(0) && type.name === 'float') return 'float64'
    if (hasArgs(0) && type.name === 'str') return 'string'
    if (hasArgs(0) && type.name === 'bool') return 'bool'
    if (hasArgs(0) && type.name === 'None') return ''
    if (isNode(type)) return `*${type.name}`
    if (hasArgs(1) && type.name === 'List') return `[]${render(arg, language)}`
    if (hasArgs(1) && type.name === 'Optional') {
      const inner = render(arg, language)
      return /^(\*|\[\]|interface\{\})/.test(inner) ? inner : `*${inner}`
    }
    return 'interface{}'
  }
  // Rust
  if (hasArgs(0) && type.name === 'int') return 'i32'
  if (hasArgs(0) && type.name === 'float') return 'f64'
  if (hasArgs(0) && type.name === 'str') return 'String'
  if (hasArgs(0) && type.name === 'bool') return 'bool'
  if (hasArgs(0) && type.name === 'None') return '()'
  if (isNode(type)) return rustNode(type.name)
  if (hasArgs(1) && type.name === 'List') return `Vec<${render(arg, language)}>`
  if (hasArgs(1) && type.name === 'Optional') return `Option<${render(arg, language)}>`
  return 'Box<dyn std::any::Any>'
}

/**
 * The Python type `pyType` (e.g. `List[int]`, `Optional[TreeNode]`) written in `language`.
 * A type without a mapping becomes the language's "anything" type (`any`, `Object`,
 * `void*`, `interface{}`, `Box<dyn std::any::Any>`), never Python syntax. `None` is
 * `void` where a language has a word for it, and empty in Go (no return type).
 */
export function typeIn(pyType: string, language: TypedLanguage): string {
  return render(parseType(pyType.trim()), language)
}

/** A value of `type` to return from the starter code, so it compiles; `undefined` for `None`. */
function zero(type: PyType, language: 'java' | 'cpp' | 'go' | 'rust'): string | undefined {
  const rendered = render(type, language)
  if (rendered === 'void' || rendered === '' || rendered === '()') return undefined
  const scalar = type.args.length === 0 ? type.name : ''
  if (scalar === 'int') return '0'
  if (scalar === 'float') return language === 'go' ? '0' : '0.0'
  if (scalar === 'bool') return 'false'
  if (scalar === 'str') return language === 'rust' ? 'String::new()' : '""'
  if (language === 'java') return 'null'
  if (language === 'cpp') return rendered.endsWith('*') ? 'nullptr' : '{}'
  if (language === 'go') return 'nil'
  if (rendered.startsWith('Vec<')) return 'vec![]'
  if (rendered.startsWith('Option<')) return 'None'
  if (rendered.startsWith('Box<dyn')) return 'Box::new(())'
  // A bare node: build an empty one.
  return type.name === 'ListNode' ? 'Box::new(ListNode::new(0))' : `Rc::new(RefCell::new(${type.name}::new(0)))`
}

/** The node classes in `types`, in the order `NODE_TYPES` lists them. */
function nodesIn(types: PyType[]): NodeType[] {
  const found = new Set<string>()
  const walk = (t: PyType) => {
    if (isNode(t)) found.add(t.name)
    t.args.forEach(walk)
  }
  types.forEach(walk)
  return NODE_TYPES.filter((n) => found.has(n))
}

/** Node class definitions, per language. Each starts with a blank line. */
const NODE_DEFINITIONS: Record<NodeType, Record<TypedLanguage, string>> = {
  ListNode: {
    python: `\n\nclass ListNode:\n    def __init__(self, val=0, next=None):\n        self.val = val\n        self.next = next`,
    typescript: `\n\nclass ListNode {\n  val: number\n  next: ListNode | null\n  constructor(val?: number, next?: ListNode | null) {\n    this.val = val ?? 0\n    this.next = next ?? null\n  }\n}`,
    java: `\n\nclass ListNode {\n    int val;\n    ListNode next;\n    ListNode() {}\n    ListNode(int val) { this.val = val; }\n    ListNode(int val, ListNode next) { this.val = val; this.next = next; }\n}`,
    cpp: `\n\nstruct ListNode {\n    int val;\n    ListNode *next;\n    ListNode() : val(0), next(nullptr) {}\n    ListNode(int x) : val(x), next(nullptr) {}\n    ListNode(int x, ListNode *next) : val(x), next(next) {}\n};`,
    go: `\n\ntype ListNode struct {\n    Val  int\n    Next *ListNode\n}`,
    rust: `\n\n#[derive(PartialEq, Eq, Clone, Debug)]\npub struct ListNode {\n    pub val: i32,\n    pub next: Option<Box<ListNode>>,\n}\n\nimpl ListNode {\n    pub fn new(val: i32) -> Self {\n        ListNode { val, next: None }\n    }\n}`,
  },
  TreeNode: {
    python: `\n\nclass TreeNode:\n    def __init__(self, val=0, left=None, right=None):\n        self.val = val\n        self.left = left\n        self.right = right`,
    typescript: `\n\nclass TreeNode {\n  val: number\n  left: TreeNode | null\n  right: TreeNode | null\n  constructor(val?: number, left?: TreeNode | null, right?: TreeNode | null) {\n    this.val = val ?? 0\n    this.left = left ?? null\n    this.right = right ?? null\n  }\n}`,
    java: `\n\nclass TreeNode {\n    int val;\n    TreeNode left;\n    TreeNode right;\n    TreeNode() {}\n    TreeNode(int val) { this.val = val; }\n    TreeNode(int val, TreeNode left, TreeNode right) {\n        this.val = val;\n        this.left = left;\n        this.right = right;\n    }\n}`,
    cpp: `\n\nstruct TreeNode {\n    int val;\n    TreeNode *left;\n    TreeNode *right;\n    TreeNode() : val(0), left(nullptr), right(nullptr) {}\n    TreeNode(int x) : val(x), left(nullptr), right(nullptr) {}\n    TreeNode(int x, TreeNode *left, TreeNode *right) : val(x), left(left), right(right) {}\n};`,
    go: `\n\ntype TreeNode struct {\n    Val   int\n    Left  *TreeNode\n    Right *TreeNode\n}`,
    rust: `\n\n#[derive(Debug, PartialEq, Eq)]\npub struct TreeNode {\n    pub val: i32,\n    pub left: Option<Rc<RefCell<TreeNode>>>,\n    pub right: Option<Rc<RefCell<TreeNode>>>,\n}\n\nimpl TreeNode {\n    pub fn new(val: i32) -> Self {\n        TreeNode { val, left: None, right: None }\n    }\n}`,
  },
  // A linked-list node with a `random` pointer to any node in the list (or none).
  Node: {
    python: `\n\nclass Node:\n    def __init__(self, x: int, next: 'Node' = None, random: 'Node' = None):\n        self.val = int(x)\n        self.next = next\n        self.random = random`,
    typescript: `\n\nclass Node {\n  val: number\n  next: Node | null\n  random: Node | null\n  constructor(val?: number, next?: Node | null, random?: Node | null) {\n    this.val = val ?? 0\n    this.next = next ?? null\n    this.random = random ?? null\n  }\n}`,
    java: `\n\nclass Node {\n    int val;\n    Node next;\n    Node random;\n    Node(int val) { this.val = val; }\n}`,
    cpp: `\n\nstruct Node {\n    int val;\n    Node *next;\n    Node *random;\n    Node(int x) : val(x), next(nullptr), random(nullptr) {}\n};`,
    go: `\n\ntype Node struct {\n    Val    int\n    Next   *Node\n    Random *Node\n}`,
    rust: `\n\n#[derive(Debug)]\npub struct Node {\n    pub val: i32,\n    pub next: Option<Rc<RefCell<Node>>>,\n    pub random: Option<Rc<RefCell<Node>>>,\n}\n\nimpl Node {\n    pub fn new(val: i32) -> Self {\n        Node { val, next: None, random: None }\n    }\n}`,
  },
}

/** Splits a Python parameter list at its top-level commas: `Dict[str, int]` stays whole. */
function splitParams(params: string): { name: string; type: PyType }[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const c of params) {
    if (c === '[') depth++
    if (c === ']') depth--
    if (c === ',' && depth === 0) {
      parts.push(current)
      current = ''
    } else {
      current += c
    }
  }
  if (current.trim()) parts.push(current)
  return parts.map((p) => {
    const colon = p.indexOf(':')
    return colon < 0
      ? { name: p.trim(), type: { name: 'object', args: [] } }
      : { name: p.slice(0, colon).trim(), type: parseType(p.slice(colon + 1).trim()) }
  })
}

/** Starter code for a slug with a listed signature: its parameters and return type, typed in each language. */
function listed(slug: string, signature: { params: string; returns: string }): StarterTemplates {
  const fn = identifier(slugToCamel(slug))
  const snake = identifier(slug.replace(/-/g, '_'))
  const params = splitParams(signature.params)
  const returns = parseType(signature.returns)
  const nodes = nodesIn([...params.map((p) => p.type), returns])
  const defs = (language: TypedLanguage) => nodes.map((n) => NODE_DEFINITIONS[n][language]).join('')
  const typed = (language: TypedLanguage, write: (name: string, type: string) => string) =>
    params.map((p) => write(p.name, render(p.type, language))).join(', ')
  const names = params.map((p) => p.name).join(', ')
  const body = (language: 'java' | 'cpp' | 'go' | 'rust', indent: string) => {
    const value = zero(returns, language)
    if (value === undefined) return ''
    return language === 'rust' ? `${indent}${value}` : `${indent}return ${value}${language === 'go' ? '' : ';'}`
  }

  const tsReturn = render(returns, 'typescript')
  const goReturn = render(returns, 'go')
  const rustReturn = render(returns, 'rust')
  const rustUses = nodes.some((n) => n !== 'ListNode') ? 'use std::cell::RefCell;\nuse std::rc::Rc;' : ''
  const rustHead = `${rustUses}${defs('rust')}`.trimStart()

  return {
    python: `from typing import List, Optional${defs('python')}

class Solution:
    def ${fn}(self${params.length ? ', ' : ''}${typed('python', (n, t) => `${n}: ${t}`)}) -> ${render(returns, 'python')}:
        pass`,
    javascript: `/**
${params.map((p) => ` * @param {${render(p.type, 'typescript')}} ${p.name}\n`).join('')} * @return {${tsReturn}}
 */
var ${fn} = function(${names}) {

};`,
    typescript: `${defs('typescript').trimStart()}${nodes.length ? '\n\n' : ''}function ${fn}(${typed('typescript', (n, t) => `${n}: ${t}`)}): ${tsReturn} {

}`,
    java: `import java.util.*;${defs('java')}

class Solution {
    public ${render(returns, 'java')} ${fn}(${typed('java', (n, t) => `${t} ${n}`)}) {
${body('java', '        ')}
    }
}`,
    cpp: `#include <vector>
#include <string>
using namespace std;${defs('cpp')}

class Solution {
public:
    ${render(returns, 'cpp')} ${fn}(${typed('cpp', (n, t) => (t.startsWith('vector<') ? `${t}& ${n}` : `${t} ${n}`))}) {
${body('cpp', '        ')}
    }
};`,
    go: `package main${defs('go')}

func ${fn}(${typed('go', (n, t) => `${n} ${t}`)})${goReturn ? ` ${goReturn}` : ''} {
${body('go', '    ')}
}`,
    rust: `${rustHead}${rustHead ? '\n\n' : ''}fn ${snake}(${typed('rust', (n, t) => `${n}: ${t}`)})${rustReturn === '()' ? '' : ` -> ${rustReturn}`} {
${body('rust', '    ')}
}`,
    ruby: `def ${snake}(${names})

end`,
  }
}

/**
 * Starter code for a slug we know nothing about beyond its name: a parameterless function
 * named after the slug, valid in every language. Guessing parameters or return types
 * would only produce code that doesn't match the problem.
 * `extras` are ListNode/TreeNode definitions to put above it (each starts with a blank line).
 */
function fallback(slug: string, extras: { python: string; typescript: string; java: string; cpp: string }): StarterTemplates {
  const fn = identifier(slugToCamel(slug))
  const snake = identifier(slug.replace(/-/g, '_'))
  return {
    python: `from typing import List, Optional${extras.python}

class Solution:
    def ${fn}(self):
        pass`,
    javascript: `/**
 * @return {*}
 */
var ${fn} = function() {

};`,
    typescript: `${extras.typescript.trimStart()}${extras.typescript ? '\n\n' : ''}function ${fn}(): any {

}`,
    java: `import java.util.*;${extras.java}

class Solution {
    public Object ${fn}() {
        return null;
    }
}`,
    cpp: `#include <vector>
#include <string>
using namespace std;${extras.cpp}

class Solution {
public:
    void ${fn}() {

    }
};`,
    go: `package main

func ${fn}() interface{} {
    return nil
}`,
    rust: `fn ${snake}() -> Option<i32> {
    None
}`,
    ruby: `def ${snake}()

end`,
  }
}

const STARTER_CODE: Record<string, Partial<StarterTemplates>> = {}

function generate(slug: string): StarterTemplates {
  if (STARTER_CODE[slug]) {
    return { ...DEFAULT, ...STARTER_CODE[slug] }
  }

  // `hasOwn`: `isStarterCode` asks about names like `constructor`, which every object has.
  if (Object.hasOwn(SIGNATURES, slug)) return listed(slug, SIGNATURES[slug])

  // Without a signature, guess from the slug which node class the problem uses (a ListNode if both).
  const needsLinkedList = slug.includes('linked-list') || slug.includes('list')
  const needsTreeNode = slug.includes('tree') || slug.includes('bst') || slug.includes('binary')
  const node: NodeType | undefined = needsLinkedList ? 'ListNode' : needsTreeNode ? 'TreeNode' : undefined
  const extra = (language: 'python' | 'typescript' | 'java' | 'cpp') => (node ? NODE_DEFINITIONS[node][language] : '')
  return fallback(slug, { python: extra('python'), typescript: extra('typescript'), java: extra('java'), cpp: extra('cpp') })
}

export function getStarterCode(slug: string, language: LangCode, topic?: string): string {
  return generate(slug)[language]
}

/**
 * Names the starter code defines a function under: after `def`/`var`/`func`/`fn`, or before `(`.
 * Before #21 a slug like `4sum` gave a name starting with a digit.
 */
const DEFINED_NAME = /\b(?:def|var|func|fn)\s+(\w+)|(\w+)\s*\(/g

/**
 * The slugs whose starter code could name its function `name`: camelCase from `slugToCamel`
 * (behind `identifier`'s underscore for slugs like `4sum`), or snake_case in Rust and Ruby.
 * `slugToCamel` loses the hyphen before a word that starts with a digit (`search-a-2d-matrix`
 * gives `searchA2dMatrix`), so each letter-digit boundary is tried both ways (up to 16 slugs).
 */
function slugsNaming(name: string): string[] {
  const bare = name.replace(/^_(?=[0-9])/, '')
  const base = bare.includes('_') ? bare.replace(/_/g, '-') : bare.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
  let slugs = ['']
  for (let i = 0; i < base.length; i++) {
    const digitAfterLetter = /[0-9]/.test(base[i]) && /[a-z]/.test(base[i - 1] ?? '')
    slugs = slugs.flatMap((s) => (digitAfterLetter && slugs.length < 16 ? [s + base[i], `${s}-${base[i]}`] : [s + base[i]]))
  }
  return slugs.filter((s) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s))
}

/**
 * Whether `code` is exactly the per-problem starter code the editor gives some problem in
 * `language`: today's, or an earlier one (see `legacyStarterCode`: Python types in every
 * language for slugs with a listed signature before #25, `*args` parameters for slugs without
 * one before #21). The slug is worked out from the function name in the code, so this needs
 * no slug, only what is saved. Starter code that has been edited at all, even in whitespace,
 * is not starter code.
 */
export function isStarterCode(code: string, language: string): boolean {
  if (!(LANG_CODES as readonly string[]).includes(language)) return false
  const lang = language as LangCode
  const names = new Set(Array.from(code.matchAll(DEFINED_NAME), (m) => m[1] ?? m[2]))
  for (const name of names) {
    for (const slug of slugsNaming(name)) {
      if (generate(slug)[lang] === code) return true
      if (legacyStarterCode(slug)[lang] === code) return true
    }
  }
  return false
}
