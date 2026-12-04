# 贡献指南

感谢你愿意改进这个插件。下面是让改动顺利合并的最小约定。

## 开发环境

- Node.js ≥ 20。
- DeepSeek Harness 桌面版，用于实际验证界面行为。
- 无需安装依赖，仓库没有构建步骤。

## 本地调试

1. 把仓库以本地目录方式接入 DSH（见 README 的「安装」）。
2. 修改 `index.js` / `client.js`。
3. 完全重启 DSH，重新打开会话观察效果。
4. 提交前运行自检：

   ```bash
   npm run check
   ```

## 代码约定

- 纯 ESM，不引入运行时依赖。
- Host 侧所有注册都放在 `ctx.effect()` 内，保证可清理。
- 新增用户可见文案时，同步更新 `client.js` 中的 `zh` / `en` 表；新增错误码时同步 `FAILURE_COPY`。
- 界面样式只使用 DSH 主题变量（`--dsw-*`），不要写死颜色，确保深色模式可用。
- 交互必须保留三条不变式：不覆盖用户正在输入的内容、可撤销、可取消。
- `docs/DETAIL*.md` 只允许一行图片（DSH 详情页约定），功能与用法写在 README 和 `meta.description` 里。

## 提交信息

使用简洁的祈使句，说明「做了什么」：

```text
fix: keep the undo hint visible until the draft changes
feat: add a config option for the fallback provider
docs: clarify the manual link installation
```

## 提交 PR 前

- [ ] `npm run check` 通过。
- [ ] 在真实 DSH 会话里验证过改动的交互。
- [ ] 没有提交任何密钥、令牌、个人路径或 `.env` 文件。
- [ ] 更新了 `CHANGELOG.md` 的「未发布」段落。

## 安全问题

请勿通过公开 issue 报告安全问题，流程见 [SECURITY.md](SECURITY.md)。