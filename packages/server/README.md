# DOM Pointer CLI

`@dom-pointer-mcp/server` is the compatibility package name for the DOM Pointer CLI and local daemon. Install it with Node.js 21+:

```bash
npm install -g @dom-pointer-mcp/server --registry https://registry.npmjs.org
dom-pointer init
```

`dom-pointer-mcp` remains a compatible binary name. New documentation and scripts should use `dom-pointer`.

`init` migrates local state from `~/.dom-pointer-mcp` to `~/.dom-pointer`, deploys the unpacked Chrome extension to the stable `~/.dom-pointer/extension` path, installs selected Agent Skills, writes usage guidance and shell completion, then starts the daemon. Use `dom-pointer init --all` to target every supported agent.

The daemon listens on local port `17007` by default. `init` and the browser CLI can start or upgrade an unavailable daemon. The extension only reconnects to the local daemon and can tell you to run a daemon command when it cannot connect. Manage it with `dom-pointer daemon start|status|stop|restart|logs`. The former `7007` value is only recognized during migration.

Use `dom-pointer agents init` to write integration guidance, and `dom-pointer pointed execute|get|list|use|clear|install` to work with browser selections. Add `--json` for stable English JSON keys and `--lang zh|en` for human output. `dom-pointer browser --help` lists browser automation actions and their detailed syntax, including `dom-pointer browser navigate https://example.com`.

The extension is also distributed independently as a GitHub Release zip. Its version is independent from this package. Load either the deployed directory or the extracted zip as an unpacked extension in Chrome. Its stable unpacked ID is `gkafbfllhjnheodjmlalkcdlgdghdkoa`; the Chrome Web Store ID remains `jfhgaembhafbffidedhpkmnaajdfeiok`.

For full instructions, see the [repository README](../../README.en.md). DOM Pointer retains attribution to [MCP Pointer](https://github.com/etsd-tech/mcp-pointer), the project from which it originated.
