# Contributing to Trip Sync v2

Thank you for your interest in contributing to Trip Sync! This guide will help you get started with contributing to our project.

## 📋 Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
- [How to Contribute](#how-to-contribute)
- [Development Process](#development-process)
- [Pull Request Process](#pull-request-process)
- [Coding Standards](#coding-standards)
- [Community](#community)

## 📜 Code of Conduct

### Our Pledge

We are committed to providing a friendly, safe, and welcoming environment for all contributors.

### Expected Behavior

- **Be Respectful**: Value each other's ideas, styles, and viewpoints
- **Be Direct but Professional**: Honest and clear communication
- **Be Inclusive**: Welcome and support people of all backgrounds
- **Be Collaborative**: Work together to resolve conflicts
- **Be Thoughtful**: Consider how your contributions affect others

### Unacceptable Behavior

- Harassment, discrimination, or offensive comments
- Personal attacks or derogatory language
- Publishing others' private information
- Other conduct deemed inappropriate in a professional setting

## 🚀 Getting Started

### Prerequisites

- Node.js 18+
- pnpm 8+
- Git
- iOS development: Xcode (macOS only)
- Android development: Android Studio

### Setup

1. **Fork the Repository**
   ```bash
   # Click 'Fork' on GitHub
   ```

2. **Clone Your Fork**
   ```bash
   git clone https://github.com/YOUR_USERNAME/tripV2.git
   cd tripV2/trip-sync-mobile-v2
   ```

3. **Add Upstream Remote**
   ```bash
   git remote add upstream https://github.com/ORIGINAL_OWNER/tripV2.git
   ```

4. **Install Dependencies**
   ```bash
   pnpm install
   ```

5. **Set Up Environment**
   ```bash
   cp .env.example .env.development
   # Edit .env.development with your configuration
   ```

6. **Run the App**
   ```bash
   pnpm start
   ```

## 🤝 How to Contribute

### Types of Contributions

#### 🐛 Bug Reports

**Before reporting a bug:**
- Check existing issues to avoid duplicates
- Try to reproduce on latest version
- Collect relevant information

**Bug report should include:**
- Clear, descriptive title
- Steps to reproduce
- Expected vs actual behavior
- Screenshots/videos if applicable
- Device/OS/Browser information
- Error messages and logs

**Template:**
```markdown
## Bug Description
Brief description of the bug

## Steps to Reproduce
1. Go to '...'
2. Click on '...'
3. Scroll to '...'
4. See error

## Expected Behavior
What should happen

## Actual Behavior
What actually happens

## Environment
- Device: [e.g., iPhone 14]
- OS: [e.g., iOS 16.5]
- App Version: [e.g., 1.2.0]

## Additional Context
Any other relevant information
```

#### ✨ Feature Requests

**Before requesting a feature:**
- Check if it's already requested
- Consider if it aligns with project goals
- Think about implementation complexity

**Feature request should include:**
- Clear use case
- Proposed solution
- Alternative solutions considered
- Mockups/diagrams if applicable

**Template:**
```markdown
## Feature Description
What feature would you like to see?

## Use Case
Why is this feature needed?

## Proposed Solution
How should it work?

## Alternatives Considered
Other ways to solve this

## Additional Context
Mockups, examples, etc.
```

#### 📚 Documentation

- Fix typos and grammar
- Improve unclear sections
- Add missing information
- Translate documentation
- Create tutorials or guides

#### 💻 Code Contributions

- Fix bugs
- Implement features
- Improve performance
- Refactor code
- Add tests

## 🔄 Development Process

### 1. Find or Create an Issue

```bash
# Check existing issues
# If none exists, create one
# Comment "I'll take this" to claim it
```

### 2. Create a Branch

```bash
# Update main branch
git checkout main
git pull upstream main

# Create feature branch
git checkout -b feature/your-feature-name
# or
git checkout -b fix/issue-description
```

### Branch Naming Convention:
- `feature/` - New features
- `fix/` - Bug fixes
- `docs/` - Documentation
- `refactor/` - Code refactoring
- `test/` - Test improvements
- `chore/` - Maintenance tasks

### 3. Make Your Changes

Follow our coding standards:

```typescript
// Example component structure
import React from 'react';
import { View, Text } from 'react-native';

import { useAuth } from '@/hooks/use-auth';
import type { User } from '@/types/user';

interface ProfileProps {
  user: User;
}

export function Profile({ user }: ProfileProps) {
  const { signOut } = useAuth();
  
  return (
    <View className="flex-1 p-4">
      <Text className="text-lg font-bold">{user.name}</Text>
    </View>
  );
}
```

### 4. Write Tests

```typescript
// Every feature needs tests
describe('Profile', () => {
  it('should display user name', () => {
    const user = { name: 'John Doe' };
    const { getByText } = render(<Profile user={user} />);
    expect(getByText('John Doe')).toBeTruthy();
  });
});
```

### 5. Commit Your Changes

```bash
# Use conventional commits
git commit -m "feat(profile): add user avatar support"
git commit -m "fix(sync): resolve offline sync race condition"
git commit -m "docs(readme): update setup instructions"
```

Commit Message Format:
```
<type>(<scope>): <subject>

<body>

<footer>
```

Types:
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation
- `style`: Code style changes
- `refactor`: Code refactoring
- `perf`: Performance improvements
- `test`: Test changes
- `chore`: Build/tooling changes

### 6. Push Your Changes

```bash
git push origin feature/your-feature-name
```

## 🎯 Pull Request Process

### Before Creating a PR

1. **Update from upstream**
   ```bash
   git fetch upstream
   git rebase upstream/main
   ```

2. **Run all checks**
   ```bash
   pnpm check-all
   ```

3. **Test thoroughly**
   - Test on iOS Simulator
   - Test on Android Emulator
   - Test edge cases
   - Test offline mode

### Creating the PR

1. **Use PR Template**: Fill out completely
2. **Link Issues**: Reference related issues
3. **Add Screenshots**: For UI changes
4. **Describe Changes**: Be clear and thorough
5. **Request Reviews**: Tag relevant reviewers

### PR Title Format

```
<type>(<scope>): <description>

Examples:
feat(trips): add trip sharing functionality
fix(auth): resolve token refresh race condition
docs(api): document new endpoints
```

### After Creating PR

1. **Address Feedback**: Respond to all comments
2. **Update as Needed**: Make requested changes
3. **Keep Updated**: Rebase if main changes
4. **Be Patient**: Reviews take time

### Review Process

Your PR will be reviewed for:
- **Code Quality**: Follows standards
- **Tests**: Adequate coverage
- **Documentation**: Updated as needed
- **Performance**: No regressions
- **Security**: No vulnerabilities
- **UX**: Good user experience

## 📏 Coding Standards

### Quick Reference

```typescript
// TypeScript
- Strict mode enabled
- No 'any' types
- Explicit return types

// React Native
- Functional components only
- Hooks for state management
- NativeWind for styling

// Testing
- 80% coverage minimum
- Test behavior, not implementation
- Use React Native Testing Library

// Git
- Conventional commits
- Small, focused PRs
- Rebase, don't merge
```

### File Structure

```
feature-name/
├── index.ts           # Public exports
├── types.ts          # TypeScript types
├── ComponentName.tsx # Component file
├── use-hook-name.ts  # Custom hook
└── __tests__/        # Test files
```

## 🎨 Style Guide

### Component Example

```tsx
// Good component example
import React, { useCallback, useState } from 'react';
import { View, Text, Pressable } from 'react-native';

import type { Trip } from '@/types/trip';

interface TripCardProps {
  trip: Trip;
  onPress?: (id: string) => void;
}

export function TripCard({ trip, onPress }: TripCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  
  const handlePress = useCallback(() => {
    onPress?.(trip.id);
  }, [onPress, trip.id]);
  
  return (
    <Pressable onPress={handlePress}>
      <View className="p-4 bg-white dark:bg-gray-800 rounded-lg">
        <Text className="text-lg font-semibold">
          {trip.title}
        </Text>
      </View>
    </Pressable>
  );
}
```

## 🧪 Testing Guidelines

### Test Structure

```typescript
describe('Component/Feature', () => {
  // Setup
  beforeEach(() => {
    jest.clearAllMocks();
  });
  
  describe('specific functionality', () => {
    it('should do something specific', () => {
      // Arrange
      const input = 'test';
      
      // Act
      const result = functionUnderTest(input);
      
      // Assert
      expect(result).toBe('expected');
    });
  });
});
```

## 📱 Platform-Specific Code

```typescript
import { Platform } from 'react-native';

// Platform-specific styling
const styles = {
  shadow: Platform.select({
    ios: {
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.25,
      shadowRadius: 3.84,
    },
    android: {
      elevation: 5,
    },
  }),
};

// Platform-specific logic
if (Platform.OS === 'ios') {
  // iOS-specific code
} else {
  // Android-specific code
}
```

## 🔐 Security Considerations

When contributing:
- Never commit secrets or API keys
- Validate all user inputs
- Use secure storage for sensitive data
- Follow OWASP mobile security guidelines
- Report security issues privately

## 📦 Dependencies

### Adding Dependencies

```bash
# Only add if necessary
pnpm add package-name

# Add dev dependency
pnpm add -D package-name
```

Before adding:
- Check if functionality exists
- Evaluate bundle size impact
- Check security vulnerabilities
- Ensure active maintenance
- Consider alternatives

## 🌍 Internationalization

When adding user-facing text:

```typescript
import { useTranslation } from 'react-i18next';

export function MyComponent() {
  const { t } = useTranslation();
  
  return (
    <Text>{t('welcome.message')}</Text>
  );
}
```

Add translations to `src/translations/*.json`:
```json
{
  "welcome": {
    "message": "Welcome to Trip Sync!"
  }
}
```

## 🚢 Release Process

We use semantic versioning (MAJOR.MINOR.PATCH):

- **MAJOR**: Breaking changes
- **MINOR**: New features (backwards compatible)
- **PATCH**: Bug fixes

Release cycle:
1. Features merged to `develop`
2. Weekly release to `staging`
3. Bi-weekly release to `main`
4. Tagged release with notes

## 🤔 Getting Help

### Resources

- [Documentation](./docs)
- [Architecture Guide](./docs/architecture)
- [API Reference](./docs/api)
- [Troubleshooting](./docs/TROUBLESHOOTING.md)

### Communication

- **GitHub Issues**: Bug reports and features
- **Discussions**: General questions
- **Slack**: Real-time chat (#trip-sync-dev)
- **Email**: support@tripsync.app

### For Beginners

Look for issues labeled:
- `good-first-issue`
- `beginner-friendly`
- `help-wanted`
- `documentation`

## 🏆 Recognition

Contributors are recognized in:
- CONTRIBUTORS.md file
- Release notes
- Project README
- Annual contributor spotlight

## 📄 License

By contributing, you agree that your contributions will be licensed under the project's license.

## 🙏 Thank You!

Every contribution makes Trip Sync better. Whether it's:
- Reporting a bug
- Suggesting a feature
- Improving documentation
- Writing code
- Helping others

**Your contribution matters!**

---

*Happy coding! 🚀*

*The Trip Sync Team*