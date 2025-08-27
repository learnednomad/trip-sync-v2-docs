## 📋 Description

<!-- Provide a brief description of the changes in this PR -->

## 🎯 Type of Change

<!-- Mark the relevant option with an "x" -->

- [ ] 🐛 Bug fix (non-breaking change fixing an issue)
- [ ] ✨ New feature (non-breaking change adding functionality)
- [ ] 💥 Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [ ] ♻️ Refactoring (code change that neither fixes a bug nor adds a feature)
- [ ] 📚 Documentation update
- [ ] 🎨 Style update (formatting, naming, etc.)
- [ ] ⚡ Performance improvement
- [ ] ✅ Test update
- [ ] 🔧 Configuration change
- [ ] 🔐 Security fix

## 🔗 Related Issues

<!-- Link to related issues, e.g., "Fixes #123" or "Related to #456" -->

Fixes #

## 📸 Screenshots/Recordings

<!-- If applicable, add screenshots or screen recordings to help explain your changes -->

<details>
<summary>Screenshots</summary>

<!-- Add screenshots here -->

</details>

## 🧪 Testing

### Test Coverage

- [ ] Unit tests added/updated
- [ ] Integration tests added/updated
- [ ] E2E tests added/updated
- [ ] Manual testing completed

### Testing Instructions

<!-- Provide step-by-step instructions for testing your changes -->

1. 
2. 
3. 

### Devices Tested

- [ ] iOS Simulator (version: )
- [ ] Android Emulator (version: )
- [ ] Physical iOS Device (model: )
- [ ] Physical Android Device (model: )
- [ ] Web Browser (browser: )

## ✅ Checklist

### Code Quality

- [ ] My code follows the project's coding standards
- [ ] I have performed a self-review of my code
- [ ] I have commented my code, particularly in hard-to-understand areas
- [ ] My changes generate no new warnings or errors
- [ ] I have removed all `console.log` statements
- [ ] I have checked for any hardcoded values that should be configurable

### TypeScript

- [ ] No TypeScript errors (`pnpm type-check` passes)
- [ ] No use of `any` type
- [ ] All functions have explicit return types
- [ ] Type imports use `import type` syntax

### React Native

- [ ] Components follow functional component patterns
- [ ] Proper memoization applied where needed
- [ ] NativeWind classes used for styling
- [ ] Dark mode support implemented
- [ ] No inline styles used

### Testing

- [ ] All tests pass (`pnpm test` passes)
- [ ] Test coverage ≥80% for new code
- [ ] Edge cases covered in tests
- [ ] Mocks properly implemented

### Performance

- [ ] No unnecessary re-renders
- [ ] Large lists use FlashList
- [ ] Images optimized and properly sized
- [ ] Bundle size impact assessed

### Accessibility

- [ ] All interactive elements have accessibility labels
- [ ] Accessibility hints provided for complex interactions
- [ ] Screen reader tested
- [ ] Color contrast meets WCAG AA standards

### Security

- [ ] No sensitive data in code or logs
- [ ] Input validation implemented
- [ ] API keys/secrets not committed
- [ ] Secure storage used for sensitive data

### Documentation

- [ ] README updated if needed
- [ ] API documentation updated if applicable
- [ ] Inline documentation added for complex logic
- [ ] CHANGELOG updated

### Git

- [ ] Branch is up-to-date with main
- [ ] Commits follow conventional commit format
- [ ] No merge commits (rebased)
- [ ] PR title follows conventional format

## 📊 Performance Impact

<!-- Describe any performance implications of your changes -->

- **Bundle Size Change**: +/- X KB
- **Load Time Impact**: +/- X ms
- **Memory Usage**: +/- X MB

## 🔄 Migration Guide

<!-- If this is a breaking change, provide a migration guide -->

<details>
<summary>Migration steps (if applicable)</summary>

1. 
2. 
3. 

</details>

## 📝 Additional Notes

<!-- Any additional information that reviewers should know -->

## 👥 Reviewers

<!-- Tag relevant team members for review -->

- Code Review: @
- Design Review: @
- QA Review: @

---

### Reviewer Checklist

- [ ] Code logic is correct and efficient
- [ ] Code is readable and maintainable
- [ ] Edge cases are handled
- [ ] Error handling is appropriate
- [ ] No security vulnerabilities
- [ ] Performance impact is acceptable
- [ ] Tests are adequate and meaningful
- [ ] Documentation is clear and complete