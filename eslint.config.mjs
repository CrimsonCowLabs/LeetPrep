import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // React Compiler rules from eslint-plugin-react-hooks v7. Existing code
    // predates them and fixing every hit means reworking effects and refs,
    // which risks behaviour changes. Keep them visible as warnings for now.
    rules: {
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/globals': 'warn',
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
