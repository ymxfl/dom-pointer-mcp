<img width="1774" height="887" alt="DOM Pointer banner" src="https://github.com/user-attachments/assets/e948b838-7ee5-4a24-90d7-a2b733d82f75" />

[![CI](https://github.com/ymxfl/dom-pointer-mcp/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ymxfl/dom-pointer-mcp/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/@dom-pointer-mcp/server?label=npm)](https://www.npmjs.com/package/@dom-pointer-mcp/server) [![License: MIT](https://img.shields.io/github/license/ymxfl/dom-pointer-mcp)](./LICENSE)

**Languages:** [简体中文](./README.md) · **English**

# DOM Pointer

Point at browser elements and pass page context straight to your coding agent. DOM Pointer consists of a Chrome extension, a local daemon, and a CLI.

1. Hold `Option`, or `Alt` on Windows, and click one or more elements on a page.
2. Write a note and send it.
3. Run `/pointed` in your agent. It reads the selection and follows the note.

## Install

Node.js 21+ is required. Install from the public npm registry:

```bash
npm install -g @dom-pointer-mcp/server --registry https://registry.npmjs.org
dom-pointer init
```

The visible product name and primary command are `DOM Pointer` and `dom-pointer`. The npm package name `@dom-pointer-mcp/server` and compatible `dom-pointer-mcp` binary remain available for existing installs and links.

`init` migrates data from the old `~/.dom-pointer-mcp` directory to `~/.dom-pointer`, deploys the extension to the stable `~/.dom-pointer/extension` path, writes local usage guidance, installs the `pointed` Skill for selected agents and shell completion, then starts the daemon. Add `--all` to install Skills for every supported agent:

```bash
dom-pointer init --all
dom-pointer --lang en init
```

You can also download the extension zip from [GitHub Releases](https://github.com/ymxfl/dom-pointer-mcp/releases), enable Developer mode on Chrome's Extensions page, and load the extracted directory. The CLI deployment and Release zip are both unpacked extensions with the stable ID `gkafbfllhjnheodjmlalkcdlgdghdkoa`. The Chrome Web Store extension keeps its separate ID, `jfhgaembhafbffidedhpkmnaajdfeiok`.

The server package and Chrome extension release independently. Their version numbers do not need to match. Read the release notes when a protocol compatibility requirement applies.

## Daily use

The extension sends selections to the local daemon. After selecting, use `/pointed` in a coding agent. `agents init` rewrites integration guidance for Claude, Cursor, Windsurf, OpenCode, Codex, and the generic `~/.agents` location:

```bash
dom-pointer agents init
dom-pointer pointed execute --json
dom-pointer pointed get --json
```

`execute` reads the latest selection, `get` is a read-only preview, `list` shows history, `use <selectionId>` reads one history item, and `clear [selectionId]` clears one item or all history. `pointed install` installs the `pointed` Skill by itself. Every `--json` response uses stable English JSON keys for agents and scripts.

The floating panel supports multi-selection, notes, screenshots, and reference images. Arrow keys adjust the last selected element: `↑` parent, `↓` child, and `←` or `→` siblings. Component extraction for React 18 and earlier, Vue 2, and Vue 3 is experimental.

## Daemon and browser CLI

The daemon listens locally on `17007` by default. You normally do not need to start it manually. `init` and the browser CLI can start or upgrade an unavailable daemon. The extension only reconnects to the local daemon and can tell you to run a daemon command when it cannot connect. Use these commands to inspect or control its lifecycle:

```bash
dom-pointer daemon status
dom-pointer daemon restart
dom-pointer daemon logs --lines 100
dom-pointer daemon stop
```

`browser` runs browser actions through a connected extension. The full action list is: `attach`, `detach`, `status`, `navigate`, `reload`, `back`, `forward`, `content`, `snapshot`, `screenshot`, `evaluate`, `run`, `play`, `record-start`, `record-stop`, `click`, `hover`, `type`, `insert`, `paste`, `press`, `scroll`, `waitfor`, `upload`, `emulate`, `tabs`, `newtab`, `closetab`, `dialog`, `network`, and `network-get`.

```bash
dom-pointer browser status
dom-pointer browser navigate https://example.com
dom-pointer completion zsh
```

Run `dom-pointer --help` or `dom-pointer browser --help` for the installed version's syntax. Browser help includes detailed syntax for each browser action. `--lang zh|en` sets the human-readable output language.

## Migration and troubleshooting

On its first `init`, an older installation is migrated from `~/.dom-pointer-mcp` to `~/.dom-pointer`. The old `7007` port is only considered during migration discovery. The current default is `17007`. When older port settings conflict, `init` chooses one by precedence and reports it.

If the extension shows that it is disconnected, run `dom-pointer daemon status`, then `dom-pointer daemon restart`. Confirm that the extension was loaded from `~/.dom-pointer/extension` or a Release zip, then reload the page. Pages that prohibit content scripts, including `chrome://` pages, cannot be pointed at.

## Development

The repository has three workspaces: `@dom-pointer-mcp/server`, `@dom-pointer-mcp/chrome-extension`, and `@dom-pointer-mcp/shared`.

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm build
pnpm test
```

For extension development, run `pnpm -C packages/chrome-extension dev` and load its `dev/` directory. After building, verify the local CLI with `node packages/server/dist/cli.cjs init` and `node packages/server/dist/cli.cjs daemon status`.

See [CONTRIBUTING.md](./CONTRIBUTING.md), [RELEASING.md](./RELEASING.md), [PRIVACY_POLICY.md](./PRIVACY_POLICY.md), and [USAGE.md](./USAGE.md) for details.

## Credits

DOM Pointer originated as a fork of [MCP Pointer](https://github.com/etsd-tech/mcp-pointer). Thank you to its author, [Elie](https://github.com/Eliethesaiyan), for the foundational work. It is also inspired by [Click-to-Component](https://github.com/ericclemmons/click-to-component).

MIT License. See [LICENSE](./LICENSE).
