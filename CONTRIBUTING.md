# Contributing to DOM Pointer

**Languages:** **English** · [简体中文](./CONTRIBUTING.zh-CN.md)

## Requirements

- Node.js 21+
- pnpm
- Chrome or another Chromium browser for extension checks

Use pnpm for every workspace command:

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm build
pnpm test
pnpm test:docs
```

## Repository layout

The monorepo contains three workspaces:

- `packages/server`, the DOM Pointer CLI and local daemon, published under the compatibility package name `@dom-pointer-mcp/server`
- `packages/chrome-extension`, the unpacked Chrome extension, released independently as a zip
- `packages/shared`, shared protocol types

DOM Pointer is a local CLI and daemon architecture. `init` migrates data from `~/.dom-pointer-mcp` to `~/.dom-pointer`, deploys the extension to `~/.dom-pointer/extension`, installs agent guidance, and starts the daemon. The daemon listens on `17007` by default. The old `7007` port exists only as a migration input.

## Development

Build the CLI and verify its public surface:

```bash
pnpm build
node packages/server/dist/cli.cjs --help
node packages/server/dist/cli.cjs init
node packages/server/dist/cli.cjs daemon status
```

For extension work, run `pnpm -C packages/chrome-extension dev`, load `packages/chrome-extension/dev/` in Chrome, and reload the extension after changes. Confirm that Option or Alt click selects elements, Send reaches the daemon, and `pointed get --json` returns the expected local selection. Test daemon recovery with `daemon restart` and browser actions with `browser status`.

## Pull requests

Keep a PR focused, add tests for changed behavior, and update documentation when behavior changes. Before opening a PR, run the four commands in the requirements section and test the affected CLI or extension path manually.

Use a Changeset for a releasable change. See [RELEASING.md](./RELEASING.md). `pnpm release:prepare` defaults to server; use `pnpm release:prepare --package extension --type patch --summary "Summary"` for an extension release. The server and extension have independent versions, so select only the packages affected by your change.

## Help

Open an issue with reproduction steps, your OS, Node version, command output, and relevant daemon logs. DOM Pointer preserves attribution to [MCP Pointer](https://github.com/etsd-tech/mcp-pointer), the project from which it originated. Contributions are licensed under MIT.
