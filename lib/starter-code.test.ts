import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { transpileTypeScript } from '@/lib/js-runner/transpile'
import { getStarterCode, isStarterCode, LISTED_SLUGS, typeIn, type TypedLanguage } from './starter-code'
import { legacyStarterCode } from './starter-code-legacy'

const LANG_CODES = ['python', 'javascript', 'typescript', 'java', 'cpp', 'go', 'rust', 'ruby'] as const

// Runs code the way the browser sandbox does: as a function body with an injected console.
function run(js: string): unknown {
  return new Function('console', js)({ log: () => {} })
}

// Real problem slugs that have no hand-written template (`minimum-stack` is listed, but without a signature).
const UNKNOWN_SLUGS = ['two-sum', 'valid-anagram', 'lru-cache', '4sum', 'merge-k-sorted-lists', 'binary-tree-maximum-path-sum', 'minimum-stack']

describe('getStarterCode for a slug without a hand-written template', () => {
  it.each(UNKNOWN_SLUGS)('gives JavaScript for %s that runs', (slug) => {
    expect(() => run(getStarterCode(slug, 'javascript'))).not.toThrow()
  })

  it.each(UNKNOWN_SLUGS)('gives TypeScript for %s that transpiles and runs', (slug) => {
    const result = transpileTypeScript(getStarterCode(slug, 'typescript'))
    if (!result.ok) throw new Error(result.error)
    expect(() => run(result.code)).not.toThrow()
  })

  it.each([
    ['two-sum', 'twoSum'],
    ['lru-cache', 'lruCache'],
    ['4sum', '_4sum'],
  ])('names the JavaScript function for %s %s, ready to call', (slug, name) => {
    expect(run(`${getStarterCode(slug, 'javascript')}\nreturn ${name}()`)).toBeUndefined()
  })
})

describe('typeIn', () => {
  const cases: [string, Record<TypedLanguage, string>][] = [
    ['int', { python: 'int', typescript: 'number', java: 'int', cpp: 'int', go: 'int', rust: 'i32' }],
    ['float', { python: 'float', typescript: 'number', java: 'double', cpp: 'double', go: 'float64', rust: 'f64' }],
    ['str', { python: 'str', typescript: 'string', java: 'String', cpp: 'string', go: 'string', rust: 'String' }],
    ['bool', { python: 'bool', typescript: 'boolean', java: 'boolean', cpp: 'bool', go: 'bool', rust: 'bool' }],
    ['None', { python: 'None', typescript: 'void', java: 'void', cpp: 'void', go: '', rust: '()' }],
    ['List[int]', { python: 'List[int]', typescript: 'number[]', java: 'int[]', cpp: 'vector<int>', go: '[]int', rust: 'Vec<i32>' }],
    ['List[List[str]]', { python: 'List[List[str]]', typescript: 'string[][]', java: 'String[][]', cpp: 'vector<vector<string>>', go: '[][]string', rust: 'Vec<Vec<String>>' }],
    ['Optional[int]', { python: 'Optional[int]', typescript: 'number | null', java: 'Integer', cpp: 'int', go: '*int', rust: 'Option<i32>' }],
    ['ListNode', { python: 'ListNode', typescript: 'ListNode', java: 'ListNode', cpp: 'ListNode*', go: '*ListNode', rust: 'Box<ListNode>' }],
    ['Optional[ListNode]', { python: 'Optional[ListNode]', typescript: 'ListNode | null', java: 'ListNode', cpp: 'ListNode*', go: '*ListNode', rust: 'Option<Box<ListNode>>' }],
    ['Optional[TreeNode]', { python: 'Optional[TreeNode]', typescript: 'TreeNode | null', java: 'TreeNode', cpp: 'TreeNode*', go: '*TreeNode', rust: 'Option<Rc<RefCell<TreeNode>>>' }],
    ['Optional[Node]', { python: 'Optional[Node]', typescript: 'Node | null', java: 'Node', cpp: 'Node*', go: '*Node', rust: 'Option<Rc<RefCell<Node>>>' }],
    ['List[Optional[TreeNode]]', { python: 'List[Optional[TreeNode]]', typescript: '(TreeNode | null)[]', java: 'TreeNode[]', cpp: 'vector<TreeNode*>', go: '[]*TreeNode', rust: 'Vec<Option<Rc<RefCell<TreeNode>>>>' }],
  ]
  it.each(cases)('maps %s in every language', (pyType, expected) => {
    for (const language of Object.keys(expected) as TypedLanguage[]) {
      expect([language, typeIn(pyType, language)]).toEqual([language, expected[language]])
    }
  })

  const ANYTHING: Omit<Record<TypedLanguage, string>, 'python'> = {
    typescript: 'any',
    java: 'Object',
    cpp: 'void*',
    go: 'interface{}',
    rust: 'Box<dyn std::any::Any>',
  }
  it.each(['Dict[str, int]', 'Interval', 'List', 'List[int', 'Set[int]'])(
    'gives the unmapped type %s the language\'s "anything" type',
    (pyType) => {
      for (const [language, anything] of Object.entries(ANYTHING)) {
        expect([language, typeIn(pyType, language as TypedLanguage)]).toEqual([language, anything])
      }
    },
  )

  it('maps known types inside an unmapped one away, and unmapped types inside known ones', () => {
    expect(typeIn('List[Dict[str, int]]', 'typescript')).toBe('any[]')
    expect(typeIn('Optional[Interval]', 'java')).toBe('Object')
    expect(typeIn('List[Interval]', 'go')).toBe('[]interface{}')
  })
})

describe('getStarterCode for a slug with a listed signature', () => {
  it('lists about 44 problems', () => {
    expect(LISTED_SLUGS.length).toBeGreaterThanOrEqual(44)
  })

  it('types the signature in each language', () => {
    expect(Object.fromEntries(LANG_CODES.map((language) => [language, getStarterCode('valid-palindrome', language)]))).toEqual({
      python: 'from typing import List, Optional\n\nclass Solution:\n    def validPalindrome(self, s: str) -> bool:\n        pass',
      javascript: '/**\n * @param {string} s\n * @return {boolean}\n */\nvar validPalindrome = function(s) {\n\n};',
      typescript: 'function validPalindrome(s: string): boolean {\n\n}',
      java: 'import java.util.*;\n\nclass Solution {\n    public boolean validPalindrome(String s) {\n        return false;\n    }\n}',
      cpp: '#include <vector>\n#include <string>\nusing namespace std;\n\nclass Solution {\npublic:\n    bool validPalindrome(string s) {\n        return false;\n    }\n};',
      go: 'package main\n\nfunc validPalindrome(s string) bool {\n    return false\n}',
      rust: 'fn valid_palindrome(s: String) -> bool {\n    false\n}',
      ruby: 'def valid_palindrome(s)\n\nend',
    })
  })

  it('passes vectors by reference in C++ and returns nothing for a None return type', () => {
    expect(getStarterCode('two-integer-sum', 'cpp')).toContain('    vector<int> twoIntegerSum(vector<int>& nums, int target) {\n        return {};\n    }')
    expect(getStarterCode('reorder-linked-list', 'java')).toContain('    public void reorderLinkedList(ListNode head) {\n\n    }')
    expect(getStarterCode('reorder-linked-list', 'go')).toContain('func reorderLinkedList(head *ListNode) {\n\n}')
    expect(getStarterCode('reorder-linked-list', 'rust')).toContain('fn reorder_linked_list(head: Option<Box<ListNode>>) {\n\n}')
  })

  it.each(LANG_CODES.filter((language) => language !== 'javascript' && language !== 'ruby'))(
    'defines each node class a %s signature uses',
    (language) => {
      const defines: Record<string, RegExp> = {
        ListNode: /\b(class|struct) ListNode\b|type ListNode struct/,
        TreeNode: /\b(class|struct) TreeNode\b|type TreeNode struct/,
        Node: /\b(class|struct) Node\b|type Node struct/,
      }
      for (const [slug, nodes] of [
        ['add-two-numbers', ['ListNode']],
        ['binary-tree-level-order-traversal', ['TreeNode']],
        ['copy-linked-list-with-random-pointer', ['Node']],
        ['two-integer-sum', []],
      ] as const) {
        const code = getStarterCode(slug, language)
        for (const [node, pattern] of Object.entries(defines)) {
          expect([slug, node, pattern.test(code)]).toEqual([slug, node, (nodes as readonly string[]).includes(node)])
        }
      }
      if (language === 'rust') expect(getStarterCode('invert-binary-tree', 'rust')).toMatch(/^use std::cell::RefCell;\nuse std::rc::Rc;\n/)
    },
  )

  // Python types that must not appear in another language's starter code.
  const PYTHON_ONLY: Record<Exclude<(typeof LANG_CODES)[number], 'python'>, RegExp> = {
    javascript: /\b(List|Optional)\[|\b(str|int|float|bool|None)\b|\w: \w/,
    typescript: /\b(List|Optional)\[|\b(str|int|float|bool|None)\b/,
    java: /\b(List|Optional)\[|\b(str|float|bool|None)\b|\w: \w/,
    cpp: /\b(List|Optional)\[|\b(str|float|None)\b|\w: \w/,
    go: /\b(List|Optional)\[|\b(str|float|None)\b|\w: \w/,
    rust: /\b(List|Optional)\[|\b(str|int|float)\b/,
    ruby: /\b(List|Optional)\[|\b(str|int|float|bool|None)\b|\w: \w/,
  }
  it.each(Object.entries(PYTHON_ONLY))('leaks no Python types into %s', (language, pattern) => {
    const leaks = LISTED_SLUGS.filter((slug) => pattern.test(getStarterCode(slug, language as (typeof LANG_CODES)[number])))
    expect(leaks).toEqual([])
  })

  it.each(LISTED_SLUGS)('gives JavaScript for %s that runs and defines the function', (slug) => {
    const name = slug.replace(/-(\w)/g, (_, c: string) => c.toUpperCase())
    expect(run(`${getStarterCode(slug, 'javascript')}\nreturn typeof ${name}`)).toBe('function')
  })

  it.each(LISTED_SLUGS)('gives TypeScript for %s that transpiles and runs', (slug) => {
    const result = transpileTypeScript(getStarterCode(slug, 'typescript'))
    if (!result.ok) throw new Error(result.error)
    expect(() => run(result.code)).not.toThrow()
  })
})

describe('getStarterCode for a slug without a listed signature', () => {
  it('is the parameterless fallback from #21', () => {
    expect(getStarterCode('two-sum', 'java')).toBe('import java.util.*;\n\nclass Solution {\n    public Object twoSum() {\n        return null;\n    }\n}')
    expect(getStarterCode('lru-cache', 'rust')).toBe('fn lru_cache() -> Option<i32> {\n    None\n}')
    expect(getStarterCode('merge-k-sorted-lists', 'python')).toBe(
      'from typing import List, Optional\n\nclass ListNode:\n    def __init__(self, val=0, next=None):\n        self.val = val\n        self.next = next\n\nclass Solution:\n    def mergeKSortedLists(self):\n        pass',
    )
  })
})

const SLUGS = ['two-integer-sum', 'two-sum', '4sum', 'search-a-2d-matrix', 'reverse-linked-list', 'invert-binary-tree', 'minimum-stack', 'word-search-ii']

describe('isStarterCode', () => {
  it.each(LANG_CODES.flatMap((language) => SLUGS.map((slug) => [slug, language] as const)))(
    'recognises the starter code for %s in %s',
    (slug, language) => {
      expect(isStarterCode(getStarterCode(slug, language), language)).toBe(true)
    },
  )

  // What the editor saved before #21, when slugs without a listed signature got `*args` parameters.
  it.each([
    ['python', 'from typing import List\n\nclass Solution:\n    def twoSum(self, *args):\n        pass'],
    ['javascript', '/**\n * @param {*args}\n * @return {number}\n */\nvar lruCache = function(*args) {\n    \n};'],
    ['go', 'package main\n\nfunc 4sum() interface{} {\n    return nil\n}'],
  ])('recognises the earlier %s starter code for a slug without a listed signature', (language, code) => {
    expect(isStarterCode(code, language)).toBe(true)
  })

  // What the editor saved before #25, when slugs with a listed signature got Python types in every language.
  it.each([
    ['javascript', '/**\n * @param {s: string}\n * @return {boolean}\n */\nvar validPalindrome = function(s) {\n    \n};'],
    ['java', '\n\nclass Solution {\n    public boolean validPalindrome(s: str) {\n        return false;\n    }\n}'],
    ['cpp', '\n\nclass Solution {\npublic:\n    int twoIntegerSum(nums: int[], target: int) {\n        return 0;\n    }\n};'],
    ['go', 'package main\n\nfunc reverseLinkedList() interface{} {\n    return nil\n}'],
    ['rust', 'fn searchA2dMatrix() -> Option<i32> {\n    None\n}'],
    ['ruby', 'def sameTree()\n  \nend'],
  ])('recognises the earlier %s starter code for a slug with a listed signature', (language, code) => {
    expect(isStarterCode(code, language)).toBe(true)
  })

  // The strings above pin the earlier code itself; this checks the function names in all of it lead back to the slug.
  it('finds the slug from the earlier starter code for every slug with a listed signature, in every language', () => {
    const missed = LISTED_SLUGS.flatMap((slug) =>
      LANG_CODES.filter((language) => !isStarterCode(legacyStarterCode(slug)[language], language)).map((language) => `${slug} ${language}`),
    )
    expect(missed).toEqual([])
  })

  it('recognises the starter code for every problem in the Blind 75/150/300 lists, in every language', () => {
    const slugs = new Set<string>()
    for (const list of ['blind75', 'blind150', 'blind300']) {
      const { questions } = JSON.parse(readFileSync(join(process.cwd(), 'public/Path', `${list}_scraped.json`), 'utf8'))
      for (const { problem_slug } of questions) if (problem_slug) slugs.add(problem_slug)
    }
    expect(slugs.size).toBeGreaterThan(200)
    const missed = [...slugs].flatMap((slug) =>
      LANG_CODES.filter((language) => !isStarterCode(getStarterCode(slug, language), language)).map((language) => `${slug} ${language}`),
    )
    expect(missed).toEqual([])
  })

  it('does not take starter code in one language for another', () => {
    expect(isStarterCode(getStarterCode('two-sum', 'typescript'), 'javascript')).toBe(false)
  })

  it.each([
    ['an edited body', (code: string) => code.replace('pass', 'return [0, 1]')],
    ['a trailing newline', (code: string) => `${code}\n`],
    ['changed indentation', (code: string) => code.replace('    pass', '  pass')],
  ])('does not recognise starter code with %s', (_, edit) => {
    expect(isStarterCode(edit(getStarterCode('two-integer-sum', 'python')), 'python')).toBe(false)
  })

  it('does not recognise code that is not starter code', () => {
    expect(isStarterCode('def solve(nums):\n    return sorted(nums)', 'python')).toBe(false)
    expect(isStarterCode('', 'python')).toBe(false)
    expect(isStarterCode(getStarterCode('two-sum', 'python'), 'kotlin')).toBe(false)
  })
})
