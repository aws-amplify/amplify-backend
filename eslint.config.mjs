import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import js from '@eslint/js';
import amplifyBackendRules from '@aws-amplify/eslint-plugin-amplify-backend-rules';
import shopify from '@shopify/eslint-plugin';
import tsEslint from '@typescript-eslint/eslint-plugin';
import tsParser from '@typescript-eslint/parser';
import prettier from 'eslint-config-prettier';
import checkFile from 'eslint-plugin-check-file';
import importPlugin from 'eslint-plugin-import';
import jsdoc from 'eslint-plugin-jsdoc';
import noOnlyTests from 'eslint-plugin-no-only-tests';
import promise from 'eslint-plugin-promise';
import spellcheck from 'eslint-plugin-spellcheck';
import unicorn from 'eslint-plugin-unicorn';
import globals from 'globals';

const require = createRequire(import.meta.url);
const dictionary = require('./.eslint_dictionary.json');
const rootDir = path.dirname(fileURLToPath(import.meta.url));

const namingConventionDefaults = [
  {
    selector: 'default',
    format: ['camelCase'],
    leadingUnderscore: 'allow',
    trailingUnderscore: 'allow',
  },
  {
    selector: 'variable',
    format: ['camelCase', 'UPPER_CASE'],
    leadingUnderscore: 'allow',
    trailingUnderscore: 'allow',
  },
  {
    selector: 'typeLike',
    format: ['PascalCase'],
  },
  {
    selector: 'enumMember',
    format: ['UPPER_CASE'],
  },
  {
    selector: 'objectLiteralProperty',
    format: null,
  },
];

const namingConventionConstGlobal = {
  selector: 'variable',
  modifiers: ['const', 'global'],
  format: ['camelCase', 'PascalCase', 'UPPER_CASE'],
};

/**
 * Rules that used to live in nested .eslintrc.json files.
 * Flat config has no cascading, so each one is scoped to its directory here.
 * Order matters: a deeper directory must come after its parent.
 */
const directoryOverrides = [
  {
    files: [
      'packages/ai-constructs/src/conversation/runtime/**',
      'packages/backend-function/src/lambda-shims/**',
      'packages/backend-notifications/src/lambda/**',
      'packages/backend/src/engine/backend-secret/lambda/**',
      'packages/backend/src/engine/branch-linker/lambda/**',
      'packages/integration-tests/**',
      'scripts/**',
    ],
    rules: {
      'no-console': 'off',
    },
  },
  {
    files: ['packages/backend-auth/src/lambda/**'],
    rules: {
      'no-console': 'off',
      '@aws-amplify/amplify-backend-rules/prefer-amplify-errors': 'off',
    },
  },
  {
    files: ['packages/backend-deployer/src/test-assets/**'],
    rules: {
      'spellcheck/spell-checker': 'off',
      'no-console': 'off',
    },
  },
  {
    files: [
      'packages/cli-core/src/loggers/test-assets/**',
      'packages/model-generator/src/test-assets/**',
    ],
    rules: {
      'spellcheck/spell-checker': 'off',
    },
  },
  {
    files: ['packages/cli/src/test-utils/**'],
    rules: {
      'check-file/filename-blocklist': 'off',
    },
  },
  {
    files: ['packages/client-config/src/client-config-types/**'],
    rules: {
      '@typescript-eslint/naming-convention': [
        'error',
        ...namingConventionDefaults,
        {
          selector: 'typeProperty',
          format: null,
        },
        namingConventionConstGlobal,
      ],
    },
  },
  {
    files: ['packages/create-amplify/templates/**'],
    rules: {
      'import/no-extraneous-dependencies': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
    },
  },
  {
    files: ['packages/integration-tests/src/test-cdk-projects/**'],
    rules: {
      'check-file/filename-naming-convention': 'off',
      'jsdoc/require-jsdoc': 'off',
      'unicorn/filename-case': 'off',
    },
  },
  {
    files: ['packages/platform-core/src/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['aws-cdk-lib', 'aws-cdk-lib/*', 'constructs'],
              message:
                "Usage of CDK lib is not allowed in platform-core. Except /cdk entry point. This is to ensure that we don't load CDK eagerly from package root.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/platform-core/src/cdk/**'],
    rules: {
      'no-restricted-imports': 'off',
    },
  },
  {
    files: ['scripts/components/api-changes-validator/test-resources/**'],
    rules: {
      '@typescript-eslint/no-empty-function': 'off',
      '@typescript-eslint/no-inferrable-types': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      'jsdoc/require-jsdoc': 'off',
      'no-duplicate-imports': 'off',
    },
  },
];

export default [
  {
    // Replaces .eslintignore. Patterns without a slash matched at any depth
    // there, so they are prefixed with **/ here.
    ignores: [
      '**/build',
      '**/coverage',
      '**/bin',
      '**/lib',
      '**/docs',
      '**/temp',
      '**/API.md',
      '**/examples',
      '**/verdaccio-cache',
      '**/expected-cdk-out',
      '**/test-projects',
      // auto generated files
      'packages/client-config/src/client-config-schema',
      // Directory below is git-ignored. We create and delete test projects in e2e tests there.
      'packages/integration-tests/src/e2e-tests',
      // This causes OOM
      'packages/form-generator/bundle.js',
      // Was scripts/.eslintrc.json ignorePatterns
      'scripts/**/*.js',
      // ESLint 8 did not lint .mjs and .cjs files (this config file included).
      // Keep the same set of linted files.
      '**/*.mjs',
      '**/*.cjs',
    ],
  },
  {
    linterOptions: {
      // ESLint 9 reports unused disable directives as warnings by default.
      // ESLint 8 did not, and `--max-warnings 0` would turn them into failures.
      reportUnusedDisableDirectives: 'off',
    },
  },
  js.configs.recommended,
  ...tsEslint.configs['flat/recommended'],
  ...amplifyBackendRules.configs.recommended,
  jsdoc.configs['flat/recommended-typescript-error'],
  promise.configs['flat/recommended'],
  prettier,
  {
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.es2021,
        ...globals.node,
      },
      parser: tsParser,
      parserOptions: {
        project: [
          './tsconfig.json',
          './packages/*/tsconfig.json',
          './scripts/tsconfig.json',
        ],
        tsconfigRootDir: rootDir,
      },
    },
    plugins: {
      unicorn,
      import: importPlugin,
      'no-only-tests': noOnlyTests,
      'check-file': checkFile,
      spellcheck,
      '@shopify': shopify,
    },
    rules: {
      '@typescript-eslint/naming-convention': [
        'error',
        ...namingConventionDefaults,
        namingConventionConstGlobal,
      ],
      '@typescript-eslint/method-signature-style': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        {
          considerDefaultExhaustiveForUnions: true,
        },
      ],
      '@typescript-eslint/no-unused-expressions': [
        'error',
        {
          allowShortCircuit: true,
        },
      ],
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/parameter-properties': [
        'error',
        {
          prefer: 'parameter-property',
        },
      ],
      '@typescript-eslint/restrict-template-expressions': 'error',
      '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
      '@typescript-eslint/member-ordering': 'error',
      '@shopify/prefer-early-return': 'error',
      'check-file/filename-blocklist': [
        'error',
        {
          '**/*util*': '**/*(!util)*/*(!util)*',
          '**/*util*/**': '**/*(!util)*/*(!util)*',
          '**/*helper*': '**/*(!helper)*/*(!helper)*',
          '**/*helper*/**': '**/*(!helper)*/*(!helper)*',
        },
      ],
      'check-file/filename-naming-convention': [
        'error',
        {
          '**/*.{js,jsx,ts,tsx}': 'SNAKE_CASE',
          '**/*.{json}': 'KEBAB_CASE',
        },
        {
          ignoreMiddleExtensions: true,
        },
      ],
      'check-file/folder-naming-convention': [
        'error',
        {
          '**': 'KEBAB_CASE',
        },
      ],
      'no-console': 'error',
      'no-duplicate-imports': 'error',
      'no-else-return': 'error',
      'no-only-tests/no-only-tests': 'error',
      'no-tabs': 'error',
      'no-throw-literal': 'error',
      'no-useless-catch': 'error',
      'prefer-promise-reject-errors': 'error',
      'promise/prefer-await-to-then': 'error',
      'import/no-extraneous-dependencies': 'error',
      'sort-imports': [
        'error',
        {
          ignoreDeclarationSort: true,
        },
      ],
      'unicorn/filename-case': [
        'error',
        {
          cases: {
            snakeCase: true,
          },
        },
      ],
      'no-restricted-syntax': [
        'error',
        'MethodDefinition[kind!=/[constructor|get]/]',
        'FunctionDeclaration',
        'VariableDeclarator > FunctionExpression',
        {
          selector: 'MethodDefinition[static=true]',
          message: 'Static methods are not allowed in classes.',
        },
      ],
      'jsdoc/require-description': 'error',
      'jsdoc/require-jsdoc': [
        'error',
        {
          publicOnly: true,
          require: {
            FunctionDeclaration: true,
            MethodDefinition: true,
            ClassDeclaration: true,
            ArrowFunctionExpression: true,
          },
        },
      ],
      'jsdoc/require-param': 'off',
      'jsdoc/require-yields': 'off',
      'jsdoc/require-returns': 'off',
      'jsdoc/check-tag-names': ['error', { definedTags: ['experimental'] }],
      'spellcheck/spell-checker': [
        'warn',
        {
          lang: 'en_US',
          skipWords: dictionary,
          skipIfMatch: [
            'http://[^s]*',
            '^[-\\w]+/[-\\w\\.]+$', //For MIME Types
          ],
          minLength: 4,
        },
      ],
    },
  },
  ...directoryOverrides,
];
