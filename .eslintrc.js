module.exports = {
  root: true,
  extends: [
    'universe/native',
    'universe/shared/typescript-analysis',
    'plugin:react-hooks/recommended',
    'plugin:@tanstack/eslint-plugin-query/recommended',
  ],
  plugins: [
    'react-hooks',
    'simple-import-sort',
    '@tanstack/query',
    'unused-imports',
    'jsdoc',
  ],
  overrides: [
    {
      files: ['*.ts', '*.tsx', '*.d.ts'],
      parserOptions: {
        project: './tsconfig.json',
      },
    },
    {
      files: ['*.test.ts', '*.test.tsx'],
      plugins: ['jest'],
      extends: ['plugin:jest/recommended'],
      rules: {
        'jest/expect-expect': 'error',
        'jest/no-disabled-tests': 'warn',
        'jest/no-focused-tests': 'error',
        'jest/no-identical-title': 'error',
        'jest/valid-expect': 'error',
      },
    },
  ],
  rules: {
    // TypeScript Standards
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/explicit-function-return-type': [
      'error',
      {
        allowExpressions: true,
        allowTypedFunctionExpressions: true,
      },
    ],
    '@typescript-eslint/consistent-type-imports': [
      'error',
      {
        prefer: 'type-imports',
        fixStyle: 'inline-type-imports',
      },
    ],
    '@typescript-eslint/naming-convention': [
      'error',
      {
        selector: 'variable',
        format: ['camelCase', 'UPPER_CASE', 'PascalCase'],
      },
      {
        selector: 'function',
        format: ['camelCase', 'PascalCase'],
      },
      {
        selector: 'typeLike',
        format: ['PascalCase'],
      },
      {
        selector: 'enum',
        format: ['PascalCase'],
      },
      {
        selector: 'enumMember',
        format: ['UPPER_CASE'],
      },
    ],
    
    // React/React Native Standards
    'react/function-component-definition': [
      'error',
      {
        namedComponents: 'function-declaration',
        unnamedComponents: 'arrow-function',
      },
    ],
    'react/jsx-no-useless-fragment': 'error',
    'react/jsx-boolean-value': ['error', 'never'],
    'react/self-closing-comp': 'error',
    'react-hooks/rules-of-hooks': 'error',
    'react-hooks/exhaustive-deps': 'warn',
    
    // Import Organization
    'simple-import-sort/imports': [
      'error',
      {
        groups: [
          // React/React Native imports
          ['^react', '^react-native'],
          // Third-party libraries
          ['^@?\\w'],
          // Internal imports with @ alias
          ['^@/'],
          // Parent imports
          ['^\\.\\.(?!/?$)', '^\\.\\./?$'],
          // Other relative imports
          ['^\\./(?=.*/)(?!/?$)', '^\\.(?!/?$)', '^\\./?$'],
          // Style imports
          ['^.+\\.s?css$'],
        ],
      },
    ],
    'simple-import-sort/exports': 'error',
    'unused-imports/no-unused-imports': 'error',
    'unused-imports/no-unused-vars': [
      'warn',
      {
        vars: 'all',
        varsIgnorePattern: '^_',
        args: 'after-used',
        argsIgnorePattern: '^_',
      },
    ],
    
    // General Code Quality
    'no-console': ['error', { allow: ['warn', 'error'] }],
    'no-debugger': 'error',
    'no-alert': 'error',
    'no-nested-ternary': 'error',
    'prefer-const': 'error',
    'no-var': 'error',
    'object-shorthand': 'error',
    'prefer-template': 'error',
    
    // Accessibility
    'react-native/no-unused-styles': 'error',
    'react-native/split-platform-components': 'error',
    
    // TanStack Query
    '@tanstack/query/exhaustive-deps': 'error',
    '@tanstack/query/prefer-query-object-syntax': 'error',
    
    // JSDoc Documentation Standards
    'jsdoc/check-access': 'error',
    'jsdoc/check-alignment': 'error',
    'jsdoc/check-examples': ['error', {
      exampleCodeRegex: '^```(?:typescript|tsx?)\\n([\\s\\S]*?)\\n```$',
      rejectExampleCodeRegex: '^```\\n[\\s\\S]*?\\n```$',
    }],
    'jsdoc/check-indentation': 'error',
    'jsdoc/check-line-alignment': 'error',
    'jsdoc/check-param-names': 'error',
    'jsdoc/check-property-names': 'error',
    'jsdoc/check-tag-names': 'error',
    'jsdoc/check-types': 'error',
    'jsdoc/check-values': 'error',
    'jsdoc/empty-tags': 'error',
    'jsdoc/implements-on-classes': 'error',
    'jsdoc/multiline-blocks': 'error',
    'jsdoc/no-defaults': 'error',
    'jsdoc/no-undefined-types': 'error',
    'jsdoc/require-description': ['error', {
      contexts: ['FunctionDeclaration', 'ClassDeclaration', 'MethodDefinition'],
    }],
    'jsdoc/require-description-complete-sentence': 'error',
    'jsdoc/require-example': ['error', {
      contexts: [
        'FunctionDeclaration:not([async=true])',
        'FunctionExpression:not([async=true])',
      ],
      exemptedBy: ['type', 'private', 'internal'],
    }],
    'jsdoc/require-jsdoc': ['error', {
      require: {
        FunctionDeclaration: true,
        MethodDefinition: true,
        ClassDeclaration: true,
        ArrowFunctionExpression: false,
        FunctionExpression: false,
      },
      contexts: [
        'TSInterfaceDeclaration',
        'TSTypeAliasDeclaration',
        'TSEnumDeclaration',
      ],
      checkConstructors: true,
      checkGetters: true,
      checkSetters: true,
      enableFixer: true,
    }],
    'jsdoc/require-param': 'error',
    'jsdoc/require-param-description': 'error',
    'jsdoc/require-param-name': 'error',
    'jsdoc/require-param-type': 'off', // TypeScript handles this
    'jsdoc/require-property': 'error',
    'jsdoc/require-property-description': 'error',
    'jsdoc/require-property-name': 'error',
    'jsdoc/require-property-type': 'off', // TypeScript handles this
    'jsdoc/require-returns': 'error',
    'jsdoc/require-returns-check': 'error',
    'jsdoc/require-returns-description': 'error',
    'jsdoc/require-returns-type': 'off', // TypeScript handles this
    'jsdoc/require-throws': 'error',
    'jsdoc/require-yields': 'error',
    'jsdoc/require-yields-check': 'error',
    'jsdoc/sort-tags': ['error', {
      tagSequence: [
        { tags: ['description', 'desc'] },
        { tags: ['async'] },
        { tags: ['function', 'func', 'method'] },
        { tags: ['class', 'constructor'] },
        { tags: ['type'] },
        { tags: ['typedef'] },
        { tags: ['callback'] },
        { tags: ['event'] },
        { tags: ['param', 'arg', 'argument'] },
        { tags: ['property', 'prop'] },
        { tags: ['returns', 'return'] },
        { tags: ['throws', 'exception'] },
        { tags: ['yields', 'yield'] },
        { tags: ['example'] },
        { tags: ['since'] },
        { tags: ['deprecated'] },
        { tags: ['todo'] },
        { tags: ['see'] },
        { tags: ['link'] },
        { tags: ['author'] },
      ],
    }],
    'jsdoc/tag-lines': ['error', 'never', {
      startLines: 1,
    }],
    'jsdoc/valid-types': 'error',
  },
  settings: {
    'import/resolver': {
      typescript: {
        project: './tsconfig.json',
      },
    },
  },
  env: {
    node: true,
    jest: true,
  },
  ignorePatterns: [
    'node_modules/',
    'dist/',
    'build/',
    '.expo/',
    'coverage/',
    '*.config.js',
  ],
};