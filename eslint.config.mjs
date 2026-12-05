import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // React Compiler rules from eslint-plugin-react-hooks v7. They flag real
    // problems (extra renders, impure renders, refs read while rendering), so
    // they are errors.
    rules: {
      'react-hooks/set-state-in-effect': 'error',
      'react-hooks/immutability': 'error',
      'react-hooks/purity': 'error',
      'react-hooks/refs': 'error',
      'react-hooks/globals': 'error',
      // Unused imports, variables and parameters are dead code: delete them.
      '@typescript-eslint/no-unused-vars': 'error',
    },
  },
  {
    // Tests use probe components that copy hook results into module-level
    // variables so assertions can read them; that is the point of the probe.
    files: ['**/*.test.ts', '**/*.test.tsx'],
    rules: {
      'react-hooks/globals': 'off',
    },
  },
  globalIgnores([
    '.next/**', 'out/**', 'build/**', '.vercel/**', 'next-env.d.ts',
    'node_modules/**',
    '.claude/**', '.gemini/**',   // agent tooling / worktrees
    'data/**',                    // local-mode SQLite data
    'legacy/**',                  // pre-Next.js static site, not imported by the app
  ]),
])
