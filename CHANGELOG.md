# 更新日志

本项目的所有重要变更都记录在这里。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [1.0.0] - 2026-12-04

首次开源发布。

### 新增

- 输入框 ✦ 一键改写：把草稿改写成「目标 / 条件 / 要求 / 输出形式 / 验收标准」结构。
- 就地替换草稿，并提供 ↶ 撤销上一次改写。
- 改写期间继续输入时，结果暂存为「待应用」，由 ✓ 显式应用，不覆盖新输入。
- 优化中二次点击取消。
- 模型路由：优先当前会话模型，失败后自动兜底到官方 DeepSeek 账号模型。
- `@` 引用保护：草稿含引用时禁用按钮。
- Agent 工具 `optimize_prompt`（参数 `text`、`session_id`）。
- 中文 / 英文界面文案；深色模式；键盘可达；`prefers-reduced-motion` 支持。
- 插件市场元数据、图标与详情页配图。
- `npm run check` 自检脚本与 GitHub Actions CI。

### 说明

- 以本地目录方式安装，包名沿用 `@local/dsh-prompt-optimizer` 约定。
- 每次改写产生一次额外的模型请求（走兜底时两次），计入用户模型用量。