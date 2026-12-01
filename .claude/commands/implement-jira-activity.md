# Implement JIRA Activity

Automate the full implementation lifecycle for a JIRA issue: branch creation, implementation, reviews, security checks, testing, documentation, and git push.

## Input
- **$ARGUMENTS** — JIRA issue key (e.g., `JL-72`) and optional description of what to implement

## Workflow

Execute the following steps sequentially. Do NOT skip any step.

### Step 1: Branch Creation
1. Fetch the JIRA issue details using `mcp__claude_ai_Atlassian__getJiraIssue` (Cloud ID: `5275dc2d-06f9-412a-891f-342b8dca4f4e`)
2. Extract the issue key and summary
3. Create a git branch named `feature/<issue-key>-<slugified-summary>` from the current branch
4. Transition the JIRA issue to "In Progress" using `mcp__claude_ai_Atlassian__transitionJiraIssue`

### Step 2: Implementation & Documentation
1. Read the JIRA issue description to understand requirements
2. Explore the relevant codebase files to understand the current architecture
3. Implement the changes following the project conventions in CLAUDE.md
4. After implementation, add a comment to the JIRA issue using `mcp__claude_ai_Atlassian__addCommentToJiraIssue` with:
   - Files modified/created
   - Implementation approach summary
   - Enhancements implemented (bulleted list)
5. Create a technical document in the Atlassian Confluence space "JIRA Lite" (space key: `JL`) using `mcp__claude_ai_Atlassian__createConfluencePage` with:
   - Title: `<Issue Key>: <Summary> — Technical Document`
   - Content: Overview, architecture decisions, files changed, implementation details
6. Add the Confluence page link as a comment on the JIRA issue
7. Update the JIRA issue status appropriately

### Step 3: Code Simplifier
1. Run the code-simplifier agent on all modified files
2. Review for: redundant code, duplicate CSS/logic, inconsistent token usage, simplification opportunities
3. Apply any fixes the simplifier recommends
4. If changes were made, note them for the commit message

### Step 4: Code Review
1. Launch a general-purpose agent to perform a thorough code review on all modified files
2. Check for: correctness, browser compatibility, accessibility (prefers-reduced-motion, ARIA), dark mode completeness, proper fallback values, animation performance (prefer transform/opacity)
3. Fix any HIGH or MEDIUM severity issues found
4. Document findings and fixes

### Step 5: Vercel React Best Practices
1. Launch a general-purpose agent to verify against Vercel React best practices
2. Read the skill at `.agents/skills/vercel-react-best-practices/` for rules
3. Check for: component composition, unnecessary re-renders, memoization, state management patterns, async waterfalls, bundle size
4. Fix any MEDIUM or higher severity issues
5. Document findings

### Step 6: Security Verification
1. Launch a general-purpose agent to perform security review on all modified files
2. Check for: XSS (dangerouslySetInnerHTML, unescaped input), CSS injection, OWASP top 10, event handler security, data exposure
3. Fix any issues found (HIGH priority fixes are mandatory)
4. Document security assessment

### Step 7: Test Cases
1. Write test cases covering both positive and negative scenarios
2. **Positive scenarios**: Happy path, expected inputs, correct rendering, proper state management, user interactions
3. **Negative scenarios**: Error handling, edge cases, missing data, invalid inputs, empty states, network failures
4. Run all tests to verify they pass: `npx vitest run`
5. If tests fail, fix and rerun until all pass
6. Add a comment to the JIRA issue with test results summary:
   - Total tests written (positive count + negative count)
   - All tests passing confirmation
   - Test file location

### Final: Commit & Push
1. Stage all relevant modified/created files (exclude `.env`, credentials, `node_modules`)
2. Create a git commit with message format:
   ```
   <Issue-Key>: <concise description of changes>

   - Bullet points of key changes
   - Include test count
   - Include review/security findings addressed

   Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
   ```
3. Push the branch to origin: `git push -u origin <branch-name>`
4. Report the branch URL and summary of all steps completed

## Constants
- **Atlassian Cloud ID**: `5275dc2d-06f9-412a-891f-342b8dca4f4e`
- **Confluence Space Key**: `JL`
- **JIRA Project Key**: `JL`
