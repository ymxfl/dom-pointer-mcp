# DOM Pointer 本地编译产物使用指南

运行 `pnpm install` 与 `pnpm build` 后，使用以下产物：

| 包 | 产物 |
| --- | --- |
| `@dom-pointer-mcp/server` | `packages/server/dist/cli.cjs` |
| `@dom-pointer-mcp/chrome-extension` | `packages/chrome-extension/dist/` |

本地 CLI 的主命令是 `dom-pointer`。`dom-pointer-mcp` 仅保留为兼容命令名。

```bash
node packages/server/dist/cli.cjs init
node packages/server/dist/cli.cjs daemon status
node packages/server/dist/cli.cjs agents init
node packages/server/dist/cli.cjs pointed list --json
```

`init` 会将旧目录 `~/.dom-pointer-mcp` 的数据迁移到 `~/.dom-pointer`、部署扩展到稳定路径 `~/.dom-pointer/extension`、安装 Agent Skill 与补全，并启动守护进程。守护进程默认使用本机 `17007`。`init` 和浏览器 CLI 可启动或升级不可用的守护进程，扩展只会重连并在失败时提示运行守护进程命令。旧端口 `7007` 只在迁移时探测。

在 Chrome 的 `chrome://extensions/` 开启开发者模式，选择“加载已解压的扩展程序”，再选 `packages/chrome-extension/dist/` 或稳定路径 `~/.dom-pointer/extension`。部署后的 unpacked 扩展 ID 固定为 `gkafbfllhjnheodjmlalkcdlgdghdkoa`，Chrome Web Store ID 为 `jfhgaembhafbffidedhpkmnaajdfeiok`。刷新网页后，使用 `Option+Click`，Windows 使用 `Alt+Click`，圈选元素并发送说明。

使用 `/pointed` 让 Agent 读取选区，也可直接运行 `pointed execute|get|list|use|clear|install`。`--json` 输出稳定的英文 JSON 键，`--lang zh|en` 切换人类可读输出。用 `node packages/server/dist/cli.cjs browser --help` 查看完整浏览器动作及每个动作的详细语法，例如 `node packages/server/dist/cli.cjs browser navigate https://example.com`。

扩展和 server 独立发布，Release zip 可从 GitHub Releases 下载。版本不必相同，以 Release Notes 中的兼容要求为准。
