# 发布流程

本项目使用 [Changesets](https://github.com/changesets/changesets) 管理版本。三个 workspace 为 `@dom-pointer-mcp/server`、`@dom-pointer-mcp/chrome-extension` 和 `@dom-pointer-mcp/shared`。

| 包 | 发布方式 |
| --- | --- |
| `@dom-pointer-mcp/server` | 发布到 npm |
| `@dom-pointer-mcp/chrome-extension` | GitHub Release zip 附件 |
| `@dom-pointer-mcp/shared` | 随依赖关系发布 |

扩展是 `private: true`，与 server 独立版本发布。不要要求两者使用相同版本号。

1. 从 `origin/main` 创建分支。
2. 使用发布助手为需要发布的包创建 Changeset。默认目标是 server，例如 `pnpm release:prepare --type patch --summary "修复说明"`。发布扩展时显式指定包，例如 `pnpm release:prepare --package extension --type patch --summary "修复说明"`。可选值为 `server` 和 `extension`，类型为 `patch`、`minor` 或 `major`。
3. 提交 PR，CI 必须通过 `pnpm lint`、`pnpm typecheck`、`pnpm build` 和 `pnpm test`。
4. 合并 PR 后，审核并合并 Changesets 创建的 Version Packages PR。
5. server 版本变更会发布 npm 包。扩展版本变更会独立创建扩展 tag 并上传 zip，即使没有 npm 包发布。

发布前检查 README 是否需要更新。扩展 Release 同时使用其版本的纯数字 tag 和 `@dom-pointer-mcp/chrome-extension@<version>` tag；server 使用 npm 及 `@dom-pointer-mcp/server@<version>` tag。不要用某个包的版本或 tag 替代另一个包的版本或 tag。
