# Developer Documentation

Developer guide for setting up, configuring, and deploying this project.

Built on [Cloudflare Workers](https://workers.cloudflare.com/) with [Wrangler](https://developers.cloudflare.com/workers/wrangler/).

## Getting started with GitHub Codespaces

The repository includes a pre-configured [Dev Container](https://containers.dev/) for [GitHub Codespaces](https://github.com/features/codespaces). It installs Node.js 24 and runs `npm install`, writes `IP_HASH_SALT` from the Codespaces environment to `.dev.vars`, and generates Wrangler types. The authoritative setup is [`.devcontainer.json`](../.devcontainer.json).

### 1. Fork the repository

Create a fork using [GitHub's guide](https://docs.github.com/en/pull-requests/how-tos/work-with-forks/fork-a-repo) if you plan to contribute through a pull request.

### 2. Configure the local secret

Set `IP_HASH_SALT` in your Codespaces secrets before creating the Codespace. For local development outside Codespaces, put the value in `.dev.vars` at the repository root. This secret is required by the Worker to hash client IP addresses for rate limiting. Keep `.dev.vars` out of version control; it is listed in [`.gitignore`](../.gitignore).

### 3. Open and initialize the Codespace

Open the repository on GitHub and create a Codespace from the **Code → Codespaces** menu. The Dev Container setup runs automatically. Wrangler is installed as a local npm dependency, so use the project's npm scripts rather than a global Wrangler installation.

### 4. Authenticate with Cloudflare

For deployment, authenticate Wrangler with your Cloudflare account:

```bash
npm run cf:login
```

Local development does not require Cloudflare account authentication.

## Configuration

The current Worker settings are maintained in [`wrangler.jsonc`](../wrangler.jsonc), and the application limits are maintained in [`config.ts`](../config.ts). Refer to those files for their current values instead of copying configuration into this guide.

The Worker requires `IP_HASH_SALT`. Locally, provide it through `.dev.vars`; for a deployed Worker, set it as a Cloudflare secret before deployment. Use a strong, randomly generated secret and do not expose or log it. The local and deployed values may differ.

## Development

### TypeScript definitions

Generate Worker types with:

```bash
npm run cf:types
```

The Codespaces setup and CI workflow run this command. Run it again after changing Wrangler configuration, then check application and test types with:

```bash
npm run ts:check
```

`npm run ts:check` checks the application, unit tests, and integration tests in sequence. Use `npm run ts:check:app`, `npm run ts:check:unit`, or `npm run ts:check:integration` to check a single configuration.

### Run, format, and test

Start the local Worker:

```bash
npm run cf:dev
```

Format files or check formatting without changing them:

```bash
npm run fmt
npm run fmt:check
```

Run both suites with `npm run test`, or run them individually with `npm run test:unit` and `npm run test:integration`. The integration suite uses the Cloudflare Vitest plugin and requires `IP_HASH_SALT` in the local test environment.

Use `npm run test:unit:coverage` to collect unit coverage and enforce the configured thresholds. Use `npm run test:watch:unit` or `npm run test:watch:integration` for continuous testing.

Run `npm run check` for formatting, TypeScript checks, and both test suites in sequence. See [`CONTRIBUTING.md`](../CONTRIBUTING.md) for the full command list and CI details.

### Deploy

Set `IP_HASH_SALT` as a Cloudflare Worker secret, then deploy:

```bash
npx wrangler secret put IP_HASH_SALT
npm run cf:deploy
```

## Support

For issues or questions, open an [issue on GitHub](https://github.com/Nde-Code/MeteoritesAPI/issues).
