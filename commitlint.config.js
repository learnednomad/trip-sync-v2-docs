module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    // Type enum
    'type-enum': [
      2,
      'always',
      [
        'feat',     // New feature
        'fix',      // Bug fix
        'docs',     // Documentation only changes
        'style',    // Code style changes (formatting, missing semicolons, etc.)
        'refactor', // Code change that neither fixes a bug nor adds a feature
        'perf',     // Performance improvements
        'test',     // Adding missing tests or correcting existing tests
        'build',    // Changes that affect the build system or external dependencies
        'ci',       // Changes to CI configuration files and scripts
        'chore',    // Other changes that don't modify src or test files
        'revert',   // Reverts a previous commit
      ],
    ],
    // Type case
    'type-case': [2, 'always', 'lower-case'],
    // Type empty
    'type-empty': [2, 'never'],
    // Scope case
    'scope-case': [2, 'always', 'lower-case'],
    // Subject empty
    'subject-empty': [2, 'never'],
    // Subject case
    'subject-case': [
      2,
      'never',
      ['sentence-case', 'start-case', 'pascal-case', 'upper-case'],
    ],
    // Subject full stop
    'subject-full-stop': [2, 'never', '.'],
    // Subject max length
    'subject-max-length': [2, 'always', 100],
    // Body max line length
    'body-max-line-length': [2, 'always', 100],
    // Footer max line length
    'footer-max-line-length': [2, 'always', 100],
  },
  parserPreset: {
    parserOpts: {
      headerPattern: /^(\w+)(?:\(([^)]+)\))?: (.+)$/,
      headerCorrespondence: ['type', 'scope', 'subject'],
    },
  },
  // Custom prompt messages
  prompt: {
    questions: {
      type: {
        description: "Select the type of change you're committing",
        enum: {
          feat: {
            description: '✨ A new feature',
            title: 'Features',
            emoji: '✨',
          },
          fix: {
            description: '🐛 A bug fix',
            title: 'Bug Fixes',
            emoji: '🐛',
          },
          docs: {
            description: '📚 Documentation only changes',
            title: 'Documentation',
            emoji: '📚',
          },
          style: {
            description: '💎 Code style changes',
            title: 'Styles',
            emoji: '💎',
          },
          refactor: {
            description: '♻️ Code refactoring',
            title: 'Code Refactoring',
            emoji: '♻️',
          },
          perf: {
            description: '🚀 Performance improvements',
            title: 'Performance Improvements',
            emoji: '🚀',
          },
          test: {
            description: '✅ Adding or updating tests',
            title: 'Tests',
            emoji: '✅',
          },
          build: {
            description: '🛠 Build system or dependency changes',
            title: 'Builds',
            emoji: '🛠',
          },
          ci: {
            description: '⚙️ CI configuration changes',
            title: 'Continuous Integrations',
            emoji: '⚙️',
          },
          chore: {
            description: '🔧 Other changes that don't affect code',
            title: 'Chores',
            emoji: '🔧',
          },
          revert: {
            description: '⏪ Reverts a previous commit',
            title: 'Reverts',
            emoji: '⏪',
          },
        },
      },
    },
  },
};