# Contributing

Thank you for your interest in contributing to MeteoritesAPI. Contributions are welcome, whether they involve improving existing functionality, fixing bugs, or introducing new features.

Before submitting a contribution, please take the time to read the following guidelines.

## Understanding the project

MeteoritesAPI is a relatively small personal project built around NASA's Meteorite Landings dataset. Its codebase is intentionally kept simple, without unnecessary architectural complexity or excessive documentation.

The technical documentation is available in [`docs/documentation.md`](docs/documentation.md). It covers the development environment, configuration, and deployment process.

However, documentation alone is not enough to understand the project. Before making any changes, you are expected to explore the repository and familiarize yourself with its implementation.

In particular:

- Read the existing source code and understand its structure.
- Familiarize yourself with how the different modules and utilities interact.
- Pay attention to existing naming conventions, formatting, coding patterns, and architectural choices.
- Understand how existing functionality works before attempting to modify or extend it.
- Take the time to understand the dataset structure and how it is processed.

The existing codebase should be your main reference when working on the project.

The goal is not to introduce new conventions or restructure the project unnecessarily, but to produce code that fits naturally into the existing implementation.

## Code contributions

All submitted code must follow the conventions and patterns already used throughout the project.

Please make sure that:

- Your code follows the existing naming and formatting conventions.
- New functionality is implemented consistently with the existing architecture.
- Changes remain focused and avoid unnecessary complexity.
- Existing functionality is not broken by unrelated modifications.
- TypeScript types are properly defined and used.

Avoid introducing additional dependencies, abstractions, or architectural changes unless they are genuinely necessary.

The project uses TypeScript for type checking, Vitest for testing and code coverage, Prettier for code formatting, and the Cloudflare Vitest plugin for testing in the Cloudflare Workers runtime. Wrangler is used for Cloudflare Workers development and deployment. There is no need to introduce additional tools or configuration without a clear reason.

### Comments

Please avoid adding unnecessary comments.

Code should be understandable through its structure, naming, and implementation rather than relying on comments to explain what it does.

Comments should only be added when a particular implementation detail or decision genuinely requires clarification.

## Available commands

The project uses npm scripts to provide the following commands:

| Command                          | Description                                           |
| -------------------------------- | ----------------------------------------------------- |
| `npm run cf:dev`                 | Start the local development server using Wrangler.    |
| `npm run cf:deploy`              | Deploy the Worker.                                    |
| `npm run cf:types`               | Generate Cloudflare Workers TypeScript definitions.   |
| `npm run cf:login`               | Authenticate with Cloudflare through Wrangler.        |
| `npm run ts:check`               | Check application, unit, and integration types.       |
| `npm run ts:check:app`           | Check application types using the root configuration. |
| `npm run ts:check:unit`          | Check types using the unit test configuration.        |
| `npm run ts:check:integration`   | Check types using the Worker test configuration.      |
| `npm run fmt`                    | Format project files using Prettier.                  |
| `npm run fmt:check`              | Check formatting without modifying files.             |
| `npm run check`                  | Check formatting, types, and both test suites.        |
| `npm run test`                   | Run both unit and integration suites in sequence.     |
| `npm run test:unit`              | Run the unit test suite once.                         |
| `npm run test:unit:coverage`     | Run unit tests and generate the coverage report.      |
| `npm run test:integration`       | Run integration tests against the Worker.             |
| `npm run test:watch:unit`        | Run unit tests in watch mode.                         |
| `npm run test:watch:integration` | Run integration tests in watch mode.                  |

## Testing

The project maintains two separate test suites:

- **Unit tests:** Located in `tests/unit/`, these tests isolate individual source functions and use mocks where external dependencies are involved.
- **Integration tests:** Located in `tests/integration/`, these tests use the Cloudflare Vitest plugin to execute the actual Worker.

Run the complete test suite with `npm run test`.

You can also execute each suite individually using `npm run test:unit` or `npm run test:integration`.

Use `npm run test:unit:coverage` to generate coverage reports in `coverage/` and enforce the configured 100% thresholds for statements, branches, functions, and lines. Use `npm run test:watch:unit` or `npm run test:watch:integration` for continuous testing.

Generate Worker types with `npm run cf:types` before checking TypeScript. Run `npm run ts:check` to check all three configurations, or use `npm run ts:check:app`, `npm run ts:check:unit`, and `npm run ts:check:integration` individually. Each check emits no files.

Run `npm run check` for formatting, TypeScript checks, and both test suites in sequence.

## Commit messages

This project follows the [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) specification.

Please use this convention for all commit messages to keep the project history consistent and readable.

## Continuous integration

The project uses GitHub Actions to automatically validate changes and maintain the integrity of the codebase.

The CI workflow is triggered by:

- Pushes to the `main` branch.
- Pull requests.
- Manual executions through GitHub Actions (`workflow_dispatch`).
- Two scheduled monthly executions.

The pipeline consists of the following jobs:

- **Format check (Prettier):** Installs npm dependencies and runs `npm run fmt:check` to verify that the code follows the project's formatting rules.
- **Type check (TypeScript):** Generates Cloudflare Workers TypeScript definitions using `npm run cf:types`, then runs `npm run ts:check` to verify that the code is correctly typed.
- **Integration tests:** Creates a temporary `.dev.vars` file with a randomly generated `IP_HASH_SALT` and runs `npm run test:integration` with the Cloudflare Vitest plugin.
- **Unit tests:** Runs `npm run test:unit` to validate individual functions independently of the Worker integration environment.
- **Dataset integrity check:** Runs `scripts/meteorites-diff.py` to compare the repository's meteorite CSV dataset with the remote dataset configured through the `METEORITES_REMOTE_CSV` GitHub Actions variable.

Scheduled executions are distributed as follows:

| Schedule                        | Execution               | Purpose                                                             |
| ------------------------------- | ----------------------- | ------------------------------------------------------------------- |
| 22nd of each month at 03:42 UTC | Integration tests       | Periodically validate the Worker integration environment.           |
| 14th of each month at 01:13 UTC | Dataset integrity check | Detect differences between the local and remote meteorite datasets. |

Formatting and TypeScript checks run on pushes, pull requests, and manual executions. Unit tests run on these same events but are excluded from scheduled executions.

Integration tests also run during the first scheduled execution, while dataset validation runs during the second one.

All checks are automatically triggered on every pull request. There is no separate `dev` branch requirement.

Automated checks are an important part of the review process. Contributions must not introduce unexplained failures or bypass existing validation mechanisms.

## Dataset contributions

MeteoritesAPI aims to keep its meteorite dataset up to date with the data published by NASA.

However, the update frequency and publication schedule of the original NASA dataset are not something I can reliably determine. The project therefore does not assume a fixed update schedule.

The source CSV file is located in the [`data/`](data/) directory and is used to generate the JSON datasets consumed by the API.

**If you notice missing records, incorrect information, or have suggestions for additions to the dataset, please open a GitHub Issue rather than submitting a pull request directly.**

This is particularly important because the `dataset-check` job runs on pull requests and on its monthly schedule. It compares the repository's local CSV dataset against the remote CSV configured in GitHub Actions; any differences can cause the job to fail.

Consequently, directly modifying the CSV file or adding records without coordinating the update beforehand can break the existing validation pipeline.

Opening an issue first gives me time to investigate the proposed changes, verify the source data, and determine how to update the dataset and its validation process without breaking the existing CI pipeline.

Please provide as much information as possible when suggesting a dataset change, including the affected records, relevant sources, and reasons for the proposed modification.

Dataset changes will be reviewed and coordinated separately before being integrated into the repository.

## Pull requests

Every pull request must include a clear and sufficiently detailed description of the proposed changes.

Please explain:

- **What:** What has been implemented or modified.
- **Why:** Why the change is necessary and what problem it addresses.
- **How:** How the implementation works and what approach was chosen.
- **Constraints:** Any relevant limitations, technical constraints, or design decisions.

The description should demonstrate that you understand the implementation and the reasons behind your choices.

Before submitting your pull request, please make sure that:

- You have taken the time to understand the existing codebase.
- Your changes follow the project's existing conventions.
- TypeScript checks pass successfully.
- Prettier formatting checks pass successfully.
- The unit test suite has been executed successfully.
- The integration test suite has been executed against your revision.
- You have not modified the meteorite CSV dataset without prior coordination.
- Your pull request clearly explains the purpose and implementation of your changes.

Pull requests containing unexplained changes, unnecessary complexity, or code that does not follow the project's conventions may be rejected.

## AI-assisted contributions

The use of AI tools is absolutely welcome.

However, **you must fully understand every line of code you submit, from beginning to end.**

Using AI to generate, modify, or review code does not remove your responsibility for understanding its behavior, implementation, and potential consequences.

You must be able to explain your changes, justify your technical decisions, and take responsibility for the submitted code.

Code that you cannot properly explain or maintain is not an acceptable contribution, regardless of how it was produced.

## Final notes

MeteoritesAPI is intentionally kept relatively lightweight. Maintaining its simplicity, consistency, reliability, and dataset integrity is more important than introducing unnecessary features or complexity.

Take the time to understand the project before contributing, and make sure your changes fit naturally into the existing codebase.

Thank you for taking the time to help improve MeteoritesAPI.
