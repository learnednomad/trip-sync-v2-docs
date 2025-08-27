# Code Review Guidelines

## 🎯 Purpose

Code reviews are critical for maintaining code quality, sharing knowledge, and building a stronger team. This guide ensures consistent, constructive, and efficient reviews.

## 📋 For Authors

### Before Requesting Review

1. **Self-Review First**
   - Review your own diff
   - Check for debugging code
   - Verify all tests pass
   - Ensure documentation is updated
   - Run `pnpm check-all`

2. **PR Size**
   - Keep PRs under 500 lines changed
   - Split large features into multiple PRs
   - One concern per PR

3. **PR Description**
   - Use the PR template completely
   - Include screenshots for UI changes
   - Link related issues
   - Explain the "why" not just the "what"

4. **Testing Evidence**
   - Include test results
   - Show manual testing steps
   - Provide device/browser testing info

### During Review

- **Respond Promptly**: Address feedback within 24 hours
- **Ask Questions**: Clarify unclear feedback
- **Be Open**: Accept constructive criticism gracefully
- **Update Quickly**: Make requested changes promptly

## 👀 For Reviewers

### Review Priorities

1. **🚨 Critical** (Block merge)
   - Security vulnerabilities
   - Data loss risks
   - Breaking changes
   - Performance regressions

2. **⚠️ Important** (Should fix)
   - Logic errors
   - Missing error handling
   - Code duplication
   - Missing tests

3. **💡 Suggestions** (Consider)
   - Better patterns
   - Performance optimizations
   - Readability improvements
   - Refactoring opportunities

4. **💭 Nitpicks** (Optional)
   - Naming conventions
   - Comment grammar
   - Formatting (if not auto-fixed)

### Review Process

#### 1. Understand Context (5 min)
- Read PR description thoroughly
- Check linked issues/tickets
- Understand the problem being solved
- Review test plan

#### 2. High-Level Review (10 min)
- Architecture alignment
- Design patterns appropriateness
- Breaking changes impact
- Security implications

#### 3. Detailed Review (20-30 min)
- Line-by-line code review
- Logic correctness
- Error handling
- Performance considerations
- Test coverage

#### 4. Testing (10 min)
- Pull branch locally if needed
- Run tests
- Manual testing for critical changes
- Verify device compatibility

### Providing Feedback

#### Use Constructive Language

**✅ Good:**
```
"Consider using useMemo here to prevent unnecessary recalculations:
```suggestion
const expensiveValue = useMemo(() => calculateExpensive(data), [data]);
```
This would improve performance when the component re-renders."
```

**❌ Bad:**
```
"This is inefficient. Fix it."
```

#### Be Specific

**✅ Good:**
```
"This async function could throw an error. Consider wrapping in try-catch:
```suggestion
try {
  const result = await fetchData();
  return result;
} catch (error) {
  handleError(error);
  return null;
}
```"
```

**❌ Bad:**
```
"Handle errors properly."
```

#### Explain the Why

**✅ Good:**
```
"Using `any` type here bypasses TypeScript's type checking, which could lead to runtime errors. Consider using a specific type or `unknown` if the type is truly dynamic."
```

**❌ Bad:**
```
"Don't use any."
```

### Comment Prefixes

Use these prefixes to clarify intent:

- **`[MUST]`**: Critical issue, must be fixed
- **`[SHOULD]`**: Important issue, should be fixed
- **`[CONSIDER]`**: Suggestion for improvement
- **`[NITPICK]`**: Minor issue, optional fix
- **`[QUESTION]`**: Seeking clarification
- **`[PRAISE]`**: Positive feedback
- **`[LEARNING]`**: Educational comment

Examples:
```
[MUST] Add null check here to prevent crash
[SHOULD] Extract this into a reusable hook
[CONSIDER] Using FlashList for better performance
[NITPICK] Typo in comment: "retrive" → "retrieve"
[QUESTION] Why did we choose this approach over X?
[PRAISE] Excellent error handling! 
[LEARNING] TIL about this React Native API!
```

## ⏱ Review Timelines

### Response Times

- **Critical/Blocking**: Within 2 hours
- **Regular PRs**: Within 24 hours
- **Large PRs (>500 lines)**: Within 48 hours

### Review Rounds

- **Round 1**: Full review
- **Round 2**: Verify changes
- **Round 3+**: Should be minimal

## 📊 Review Checklist

### Architecture & Design
- [ ] Follows established patterns
- [ ] Appropriate abstraction level
- [ ] No over-engineering
- [ ] Maintains consistency

### Code Quality
- [ ] Clear and readable
- [ ] Proper error handling
- [ ] No code duplication
- [ ] Appropriate comments

### Performance
- [ ] No obvious bottlenecks
- [ ] Proper memoization
- [ ] Efficient algorithms
- [ ] Bundle size impact

### Security
- [ ] Input validation
- [ ] No exposed secrets
- [ ] Secure data handling
- [ ] Authentication checks

### Testing
- [ ] Adequate test coverage
- [ ] Tests are meaningful
- [ ] Edge cases covered
- [ ] Tests pass

### React Native Specific
- [ ] Platform differences handled
- [ ] Accessibility implemented
- [ ] Performance on devices
- [ ] Memory leaks prevented

### Travel Logistics Specific
- [ ] API integration uses TanStack Query patterns
- [ ] Real-time updates properly implemented
- [ ] Form validation includes travel-specific rules (IATA codes, dates)
- [ ] Status change notifications working
- [ ] Error handling for booking failures and timeouts
- [ ] Offline storage for critical travel data
- [ ] Permission checks for trip access
- [ ] Toast notifications for travel updates
- [ ] Date/time handling for multiple timezones
- [ ] Currency formatting and validation

### Documentation
- [ ] Code is self-documenting
- [ ] Complex logic explained
- [ ] API changes documented
- [ ] README updated if needed

## 🚀 Best Practices

### Do's

1. **Review regularly**: Small, frequent reviews are better
2. **Be thorough**: But also be reasonable
3. **Praise good code**: Positive reinforcement matters
4. **Learn and teach**: Reviews are learning opportunities
5. **Focus on the code**: Not the person
6. **Suggest alternatives**: With examples
7. **Pick your battles**: Not everything needs fixing

### Don'ts

1. **Don't be harsh**: Be constructive, not destructive
2. **Don't nitpick excessively**: Focus on important issues
3. **Don't delay**: Review promptly
4. **Don't approve blindly**: Actually review the code
5. **Don't argue endlessly**: Escalate if needed
6. **Don't ignore tests**: They're part of the code
7. **Don't skip documentation**: It's important

## 🎨 Code Style Issues

Let tools handle style:
- ESLint for linting
- Prettier for formatting
- TypeScript for types
- Husky for pre-commit

Focus reviews on logic, not style.

## 🔄 Review Workflow

```mermaid
graph TD
    A[PR Created] --> B[Self-Review]
    B --> C[Request Review]
    C --> D[Reviewer Assigned]
    D --> E[Review in Progress]
    E --> F{Changes Needed?}
    F -->|Yes| G[Request Changes]
    F -->|No| H[Approve]
    G --> I[Author Updates]
    I --> E
    H --> J[Merge]
```

## 📈 Metrics We Track

- Average review time
- Number of review rounds
- PR size distribution
- Review participation
- Defect escape rate

## 🎯 Goals

- **Quality**: Catch issues before production
- **Knowledge**: Share understanding across team
- **Consistency**: Maintain coding standards
- **Growth**: Learn from each other
- **Efficiency**: Ship features quickly and safely

## 💬 Example Review Comments

### Excellent Review
```markdown
[PRAISE] Great job implementing the offline sync! The error handling is comprehensive.

[MUST] The token refresh could fail here, causing the user to be logged out unexpectedly:
```suggestion
if (isTokenExpired(token)) {
  try {
    token = await refreshToken();
  } catch (error) {
    // Don't logout immediately, try to recover
    return handleTokenRefreshError(error);
  }
}
```

[CONSIDER] For better performance with large trip lists, consider implementing virtualization:
```suggestion
import { FlashList } from '@shopify/flash-list';
// Use FlashList instead of FlatList for >50 items
```

[QUESTION] I notice we're fetching all trips at once. Have we considered pagination for users with many trips?

Overall, solid implementation! Just address the token refresh issue and we're good to merge. 🚀
```

### Travel Logistics Review Examples

```markdown
[PRAISE] Excellent implementation of flight status real-time updates! The WebSocket handling is clean and robust.

[MUST] Missing validation for IATA airport codes. This could cause issues with invalid airports:
```suggestion
const validateAirportCode = (code: string) => {
  if (!/^[A-Z]{3,4}$/.test(code)) {
    throw new ValidationError('Invalid IATA airport code');
  }
};
```

[SHOULD] Flight times should include timezone information to prevent confusion:
```suggestion
// Store times in UTC, display in local timezone
const departureTimeUTC = new Date(departureTime).toISOString();
const displayTime = formatInTimezone(departureTimeUTC, departureTimezone);
```

[CONSIDER] For better UX, consider adding optimistic updates for flight status changes:
```suggestion
const updateFlightStatus = useMutation({
  mutationFn: updateFlightStatusApi,
  onMutate: (variables) => {
    // Optimistically update UI immediately
    queryClient.setQueryData(['flights', tripId], (old) => 
      old?.map(f => f.id === variables.id ? { ...f, status: variables.status } : f)
    );
  },
  onError: (error, variables, context) => {
    // Rollback on error
    queryClient.setQueryData(['flights', tripId], context?.previousFlights);
  }
});
```

[QUESTION] I notice we're not handling flight delays that happen while the app is closed. Should we implement push notifications for status changes?

[LEARNING] Great use of Zod for travel form validation! The flight time cross-validation is particularly well done.

The travel data handling looks solid. Just add the airport code validation and consider the timezone handling improvement.
```

### Travel Logistics Code Review Focus Areas

**🛡️ Data Validation**
```typescript
// ✅ Good: Comprehensive travel data validation
const flightSchema = z.object({
  airline: z.string().min(1, 'Airline required'),
  flightNumber: z.string().regex(/^[A-Z0-9]{2,8}$/, 'Invalid flight number'),
  departureAirport: z.string().regex(/^[A-Z]{3,4}$/, 'Invalid IATA code'),
  arrivalAirport: z.string().regex(/^[A-Z]{3,4}$/, 'Invalid IATA code'),
  departureTime: z.string().datetime('Invalid departure time'),
  arrivalTime: z.string().datetime('Invalid arrival time'),
}).refine(data => new Date(data.arrivalTime) > new Date(data.departureTime), {
  message: 'Arrival must be after departure'
});

// ❌ Bad: Minimal validation
const createFlight = (data: any) => {
  // Missing validation could cause API errors
  return api.post('/flights', data);
};
```

**⚡ Real-time Integration**
```typescript
// ✅ Good: Proper cleanup and error handling
useEffect(() => {
  if (!tripId) return;

  const unsubscribe = realtimeService.subscribeTripUpdates(tripId, {
    onFlightStatusChanged: (update) => {
      queryClient.setQueryData(['flights', tripId], (old) => 
        old?.map(f => f.id === update.flightId ? { ...f, status: update.status } : f)
      );
      
      // Show appropriate notification
      if (update.status === 'DELAYED') {
        showToast({ type: 'warning', title: 'Flight Delayed' });
      }
    },
    onError: (error) => {
      console.error('Real-time error:', error);
      // Fallback to polling if WebSocket fails
    }
  });

  return () => {
    unsubscribe();
  };
}, [tripId]);

// ❌ Bad: No cleanup or error handling
useEffect(() => {
  realtimeService.subscribeTripUpdates(tripId, {
    onFlightStatusChanged: (update) => {
      // Missing error handling and cleanup
      updateFlights(update);
    }
  });
}, [tripId]);
```

**📱 Offline Support**
```typescript
// ✅ Good: Offline-first approach
const useCreateFlight = () => {
  return useMutation({
    mutationFn: async (data) => {
      // Store locally first for offline access
      await storage.storeFlight(data);
      
      try {
        const result = await api.post('/flights', data);
        await storage.updateFlight(result.id, { synced: true });
        return result;
      } catch (error) {
        // Keep local copy for later sync
        if (!isOnline()) {
          return { ...data, id: generateLocalId(), pending: true };
        }
        throw error;
      }
    }
  });
};

// ❌ Bad: No offline consideration
const useCreateFlight = () => {
  return useMutation({
    mutationFn: (data) => api.post('/flights', data)
    // Fails completely when offline
  });
};
```

## 🤝 Conflict Resolution

If reviewers disagree:

1. **Discuss**: In PR comments or Slack
2. **Compromise**: Find middle ground
3. **Escalate**: To tech lead if needed
4. **Document**: Record decision in ADR

Remember: The goal is shipping quality code, not being right.

---

*"The best code review is one where both the author and reviewer learn something new."*