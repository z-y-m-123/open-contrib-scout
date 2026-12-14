# Contributing

Thanks for helping improve OpenContrib Scout. Contributions are welcome for ranking quality, GitHub API reliability, accessibility, documentation, and safe read-only research.

## Before opening an issue

- Search existing issues and pull requests for the same report or proposal.
- Include reproducible steps, expected behavior, observed behavior, and the repository/issue URL when relevant.
- Never include GitHub tokens, provider keys, private repository content, or personal data in a public issue.

## Development setup

```bash
npm ci
npm run dev
```

Run the checks before submitting a change.

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Unit and HTTP integration tests use deterministic fixtures. Playwright tests run the local API and web app. E2E fixtures do not require a GitHub token or create remote GitHub content.

## Design boundaries

- Keep repository exploration read-only. Do not run code fetched from a repository.
- Treat issue text, repository files, and pull request content as untrusted input.
- Keep the GitHub token server-side and request only the permissions required for public read access.
- Explain ranking and PR-overlap signals. Avoid presenting heuristic results as verified facts.
- Include source links for repository research, and preserve useful warnings when an upstream check fails.
- Add a deterministic test for every new ranking rule, API tool, or state transition.

## Pull request notes

Describe the user problem, the approach, and any limitations. Include test results and screenshots for visible UI changes. Keep changes focused and do not include `.env`, `.data`, build output, or Playwright artifacts.
