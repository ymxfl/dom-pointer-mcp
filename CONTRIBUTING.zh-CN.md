# 贡献 DOM Pointer

**语言：** [English](./CONTRIBUTING.md) · **简体中文**

## 环境要求

- Node.js 21+
- pnpm
- 用于扩展验证的 Chrome 或其他 Chromium 浏览器

所有 workspace 命令都使用 pnpm：

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm build
pnpm test
pnpm test:docs
```

## 仓库结构

该 monorepo 有三个 workspace：

- `packages/server`，DOM Pointer CLI 与本地守护进程，以兼容包名 `@dom-pointer-mcp/server` 发布
- `packages/chrome-extension`，可解压加载的 Chrome 扩展，以 zip 独立发布
- `packages/shared`，共享协议类型

DOM Pointer 使用本地 CLI 与守护进程架构。`init` 会将数据从 `~/.dom-pointer-mcp` 迁移到 `~/.dom-pointer`、将扩展部署到 `~/.dom-pointer/extension`、安装 Agent 指南并启动守护进程。默认端口为 `17007`，旧端口 `7007` 仅作为迁移输入保留。

## 开发

构建 CLI 并验证公开入口：

```bash
pnpm build
node packages/server/dist/cli.cjs --help
node packages/server/dist/cli.cjs init
node packages/server/dist/cli.cjs daemon status
```

扩展开发运行 `pnpm -C packages/chrome-extension dev`，在 Chrome 加载 `packages/chrome-extension/dev/`，修改后重新加载扩展。确认 Option 或 Alt 点击能圈选元素，Send 能到达守护进程，`pointed get --json` 能返回预期的本地选区。用 `daemon restart` 验证守护进程恢复，用 `browser status` 验证浏览器动作。

## PR

一个 PR 只处理一个主题，为变更行为添加测试，行为变化时同步更新文档。提交 PR 前运行环境要求中的四个命令，并手动验证受影响的 CLI 或扩展路径。

需要发布的变更添加 Changeset，见 [RELEASING.md](./RELEASING.md)。`pnpm release:prepare` 默认发布 server，扩展发布使用 `pnpm release:prepare --package extension --type patch --summary "说明"`。server 与扩展独立版本发布，只选择实际受影响的包。

## 求助

提交 issue 时附上复现步骤、操作系统、Node 版本、命令输出和相关守护进程日志。DOM Pointer 保留对其来源项目 [MCP Pointer](https://github.com/etsd-tech/mcp-pointer) 的致谢。贡献按 MIT License 授权。
