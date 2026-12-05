# 提示词优化 · Prompt polish

> 一个 DeepSeek Harness（DSH）插件：把输入框里随口写的草稿，一键改写成结构清晰、模型可以直接执行的提示词。改写只替换输入框内容，不会替你发送消息。

[English](README.en.md) · [更新日志](CHANGELOG.md) · [贡献指南](CONTRIBUTING.md) · [安全策略](SECURITY.md)

![粗草稿经过优化按钮后变成结构化提示词](docs/preview.svg)

---

## 目录

- [它解决什么问题](#它解决什么问题)
- [功能](#功能)
- [安装](#安装)
- [配置](#配置)
- [使用](#使用)
- [工作原理](#工作原理)
- [数据与隐私](#数据与隐私)
- [常见问题](#常见问题)
- [开发](#开发)
- [发布与升级（维护者）](#发布与升级维护者)
- [许可证](#许可证)

---

## 它解决什么问题

随手打的草稿通常是这样的：

```text
帮我看看这个登录接口有啥问题 顺便写下测试 注意别改数据库
```

模型能看懂，但会自由发挥：不写验收标准、不约束改动范围、不说明输出格式。这个插件把同一段话改写成：

```markdown
## 任务目标
审查 `POST /api/login` 接口实现，并补充对应的单元测试。

## 已知条件
- 只审查该接口，不改动数据库 schema 与现有迁移。
- 现有测试框架沿用项目配置。

## 具体要求
1. 指出实现中的缺陷（鉴权、输入校验、错误码、时序），每条给出文件路径与行号。
2. 为列出的缺陷各补一条单元测试，覆盖正常路径与异常路径。
3. 需要数据库隔离时使用测试替身，不得触碰真实数据库。

## 输出形式
- 按“缺陷清单”“测试用例”两节组织。
- 每条缺陷：问题描述 → 影响 → 建议改法。
- 不输出与上述无关的重构建议。

## 验收标准
- 每条缺陷都能定位到具体代码位置。
- 新增测试可独立运行，且不依赖真实数据库。
```

改写发生在**你按下发送之前**——草稿留在输入框，你可以继续改、可以撤销、也可以直接不发。

## 功能

| 能力 | 说明 |
| --- | --- |
| **先问后写** | 点 ✦ 后模型先提出最多 3 个真正影响结果的问题（范围、输出形态、验收标准），你点选或自己填写，再据此改写。草稿已足够清楚时不会提问。 |
| **对比视图** | 改写结果**不会直接覆盖**草稿：弹出「改写前 / 改写后」并排面板，逐行标出删除（灰底）与新增（绿底）。点「应用」才写入。 |
| **一键改写** | 把草稿改写成“目标 / 条件 / 要求 / 输出 / 验收”结构。 |
| **可撤销** | 应用后出现 ↶ 还原按钮；只要你不动草稿，随时可还原上一次原文。 |
| **二次点击取消** | 模型慢的时候再点一次即可中止，不排队、不叠加请求。 |
| **模型自动兜底** | 默认用当前会话选中的模型；它不可用或请求失败时，自动改用官方 DeepSeek 账号模型重试。 |
| **`@` 引用不丢** | 草稿里的引用会被替换成占位符交给模型，改写后按位置还原；内容绝不会被模型改写或吞掉。 |
| **设置面板** | ✦ 旁的齿轮可直接改字符上限、输出 token、超时、是否先提问、provider/model，保存写回 profile 配置。 |
| **错误可展开** | 失败时点「详情」查看完整原因，不再只藏在悬停提示里。 |
| **Agent 工具** | 注册 `optimize_prompt` 工具，支持 `clarify`（先取问题）与 `answers`（带上答案再改写）。 |
| **中英双语 UI** | 跟随界面语言显示；文案在 `locale/` 与 `client.js` 中维护。 |
| **深色模式与键盘可达** | 全部使用 DSH 主题变量；按钮有 `aria-*` 状态、面板可 Esc 关闭、支持焦点环，尊重 `prefers-reduced-motion`。 |
| **零构建、零依赖** | 纯 ESM，没有打包步骤、没有运行时依赖，安装即用。 |

## 安装

### 前置条件

- DeepSeek Harness 桌面版（Web 界面）。
- 至少配置了一个可用模型：官方 DeepSeek 账号，或任意自定义 provider。
- 已打开一个会话（插件挂在会话输入框上）。

### 方式一：一条命令安装（推荐）

插件已发布到 npm：**`@ventus-cn/dsh-prompt-optimizer`**

**图形界面（最省事）**

1. 打开 DSH，进入 **插件 / Plugins**。
2. 点 **添加插件 / Add plugin**，在包名输入框填 `@ventus-cn/dsh-prompt-optimizer`，回车。
3. 安装完成后，确认 **提示词优化** 处于启用状态。
4. **新建一个会话**（旧会话不会自动挂载），输入框左侧应出现 ✦ 按钮。

**让 Agent 代劳**

直接对 DSH 说：

> 帮我安装 DSH 插件 `@ventus-cn/dsh-prompt-optimizer`

Agent 会调用 `plugin_manager` 完成安装与启用。

**命令行**

```bash
dsh plugin add @ventus-cn/dsh-prompt-optimizer
```

要求 `pnpm` 在 PATH 上；`dsh` 不在 PATH 时用上面的图形界面即可。

### 方式二：从 Git 仓库安装（跟踪最新代码）

想用 main 分支上尚未发布的改动：

```bash
dsh plugin add github:Ventus-cn/dsh-prompt-optimizer
```

或在**添加插件**里填 `github:Ventus-cn/dsh-prompt-optimizer`。

### 方式三：本地目录（开发者）

1. 克隆本仓库到本地。
2. **添加插件** → 选择**本地目录** → 选中仓库根目录（含 `package.json` 的那一层）。
3. 新会话验证。

> 本地目录是**链接安装**：改代码后重启 DSH 即生效，不会复制一份到别处。

### 方式四：手动 link（不推荐）

如果你更习惯直接改 profile 配置：

1. 找到 profile 目录，桌面版默认是 `%USERPROFILE%\.dsh\profiles\desktop`。
2. 在其 `package.json` 里把本仓库加为依赖：

   ```json
   {
     "dependencies": {
       "@ventus-cn/dsh-prompt-optimizer": "^1.0.0"
     },
     "dsh": {
       "profile": {
         "bundles": ["@ventus-cn/dsh-prompt-optimizer"]
       }
     }
   }
   ```

   > 用本地源码则写成 `"link:D:/path/to/dsh-prompt-optimizer"`。

3. 在 profile 目录执行 `pnpm install`。
4. 完全退出并重启 DSH。

> 手动改动 profile 属于进阶操作，插件管理器与 `plugin_manager` 工具会自动完成同样的步骤，出错概率更低。

### 安装后自检

- 悬停 ✦ 按钮，应看到「把草稿改写成 AI 更容易执行的提示词……」。这说明插件已激活。
- 在空输入框点按钮，应提示「先写点内容再优化。」——这同样说明前后端通路正常。

## 配置

配置写在 bundle 行的 `config` 里。默认值如下，**全部可选**：

| 键 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `clarify` | 布尔 | `true` | 是否先提问再改写。设为 `false` 就退化成「一次点击、直接改写」。 |
| `maxQuestions` | 正整数 | `3` | 最多问几个问题（上限 5）。 |
| `maxInputChars` | 正整数 | `6000` | 草稿字符上限（上限 200000）。超限直接报错，不发请求。 |
| `maxOutputTokens` | 正整数 | `1200` | 单次模型输出的最大 token（上限 8192）。结果像被截断时调大。 |
| `timeoutMs` | 正整数 | `90000` | **每一阶段**的超时（提问、改写各自计时，含该阶段的兜底，上限 600000）。 |
| `provider` | 字符串 | 会话当前模型 | 强制指定改写用的 provider。**必须与 `model` 同时给出**，否则插件激活时报错。 |
| `model` | 字符串 | 会话当前模型 | 强制指定改写用的模型。 |
| `fallbackProvider` | 字符串 | 自动选择官方账号 | 兜底用的 provider。给出后才会用下面的 `fallbackModel`。 |
| `fallbackModel` | 字符串 | 该 provider 的第一个模型 | 兜底用的模型。 |

以上都可以在界面上改：点 ✦ 旁的齿轮。保存会写进 profile 配置并重新加载插件；直接改 YAML 同样有效。

示例（覆盖默认配置）：

```yaml
- insert:
    - id: prompt-optimizer
      name: '@ventus-cn/dsh-prompt-optimizer'
      config:
        maxInputChars: 12000
        maxOutputTokens: 2000
        provider: deepseek-account
        model: deepseek-chat
        fallbackProvider: deepseek-account
        fallbackModel: deepseek-chat
```

**路由规则**

1. 配了 `provider` + `model` → 用它。
2. 否则用当前会话选中的模型。
3. 上面两个都拿不到、或调用失败 → 用 `fallbackProvider`（未配置时自动找官方 `deepseek-account` 账号的第一个模型）再试一次。
4. 全都失败 → 报错，并提示“备用模型也没成功”。

> 一个覆盖相同 `id` 的 patch 行会**整体替换**该行的 `config`，不是逐键合并，所以覆盖时请写全你要保留的键。更多加载器语法见 DSH 文档。

## 使用

### 输入框按钮

1. 在输入框写下草稿（一段话、几个要点都行）。
2. 点 ✦，先看到「正在分析草稿…」——模型判断这段草稿还缺哪些关键信息。
3. 需要澄清时弹出**提问面板**：每个问题有若干选项，也可以自己填写；留空即跳过该问题。
   - 点「按这些要求改写」带着答案继续；
   - 点「跳过，直接改写」不补充任何内容。
4. 改写完成后弹出**对比面板**：左边原文，右边改写结果（灰底是删除、绿底是新增）。
5. 点「应用」写入输入框；不满意直接「关闭」，草稿一个字都不会变。
6. 应用后出现 ↶，可还原上一次原文；一旦你再次编辑草稿，撤销机会自动失效。
7. 想中止：优化过程中再点一次 ✦。

**几种状态与对应操作**

| 你看到的 | 含义 | 你能做什么 |
| --- | --- | --- |
| ✦ | 空闲，可优化 | 直接点 |
| ✦ 转圈 + 「正在分析草稿…」 | 第一阶段：模型在提问题 | 再点一次 = 取消 |
| 提问面板 | 需要你补充关键信息 | 点选/填写后「按这些要求改写」，或「跳过」 |
| ✦ 转圈 + 「正在优化提示词…」 | 第二阶段：正在改写 | 再点一次 = 取消 |
| 对比面板 | 改写完成，等待确认 | 「应用」写入，或「关闭」放弃 |
| ✦ + ↶ + 绿字 | 已应用，可还原 | 点 ↶ 回到上一次原文 |
| 红字 + 「详情」 | 失败 | 点「详情」看完整原因 |

**按钮何时不可用（灰显，悬停说明原因）**

- 草稿为空；
- 消息正在发送中。

> 带 `@` 引用的草稿**仍然可以优化**：引用会被换成占位符交给模型，再原样还原。注意应用之后这些引用会变成普通文本（内容保留），对比面板顶部会提示数量。

**设置**

点 ✦ 旁的齿轮：字符上限、输出 token 上限、超时（毫秒）、是否先提问、provider/model。保存会写进 profile 配置并重新加载插件；`provider` 与 `model` 必须同时填写或同时留空。

### Agent 工具 `optimize_prompt`

插件同时向 Agent 注册了同名工具，用于“**帮我改好这段话，我要发给别的模型**”这类请求。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `text` | string | 是 | 待改写的草稿原文，保持用户原话。 |
| `session_id` | string | 否 | 指定用哪个会话的模型来改写；省略则用调用方会话或配置里的路由。 |
| `clarify` | boolean | 否 | 只返回值得先问用户的问题，不返回改写结果。问完后带上 `answers` 再调一次。 |
| `answers` | string | 否 | 用户确认的补充约束，会作为 `<answers>` 交给改写阶段。 |

调用示例（对话里说）：

> 把下面这段话优化成给 Claude 的提示词：`帮我总结这份财报，重点看现金流`

需要先澄清时，Agent 会先调 `clarify` 拿到问题、问你，再带上答案调用一次；不需要时直接返回改写后的提示词正文。

### 错误码与提示

前端会把错误码映射成简洁文案，详细原因在提示的悬停文本里。

| 错误码 | 界面提示 | 常见处置 |
| --- | --- | --- |
| `prompt-optimizer/empty` | 先写点内容再优化。 | 草稿为空。 |
| `prompt-optimizer/too-long` | 草稿太长，请先精简。 | 调大 `maxInputChars` 或删减草稿。 |
| `prompt-optimizer/no-model` | 请先在输入框上方选择模型。 | 选模型，或配置 `provider` + `model`。 |
| `prompt-optimizer/unavailable` | 优化服务暂不可用，请稍后重试。 | 模型/网络不可用，或页面线路未就绪。 |
| `prompt-optimizer/empty-result` | 模型没有返回内容，请重试。 | 偶发；调大 `maxOutputTokens` 或换模型。 |
| `prompt-optimizer/failed` | 优化失败，请重试。 | 其他模型错误，悬停看原文。 |
| `prompt-optimizer/cancelled` | 优化已取消。 | 你主动取消。 |
| `prompt-optimizer/no-llm` | 优化服务暂不可用，请稍后重试。 | 宿主未加载模型服务。 |
| `prompt-optimizer/config-pair` | （详情里说明） | `provider` 与 `model` 必须同时填写。 |
| `prompt-optimizer/config-unavailable` | （详情里说明） | 当前 profile 没有 config editor，请直接改 YAML。 |
| `prompt-optimizer/config-rejected` | （详情里说明） | 上层配置覆盖了该字段，或值不合法。 |

## 工作原理

```mermaid
flowchart LR
  A[输入框草稿] -->|点 ✦| B[Client: 输入框挂件]
  B -->|① clarify| C[Host: 路由处理]
  C --> D{主路由}
  D -->|当前会话模型| E[LLM]
  E -->|失败| F{兜底路由}
  F -->|官方 DeepSeek 账号| E
  C -->|问题列表| B
  B -->|② 用户作答| H[提问面板]
  H -->|③ rewrite + answers| C
  C -->|改写文本 + 引用还原| B
  B -->|对比面板 → 应用| A
  G[Agent 工具 optimize_prompt] --> C
```

一次优化分两阶段，两个入口共用同一套实现：输入框按钮走认证的 `/api` 通道，Agent 工具走工具注册表。

| 文件 | 职责 |
| --- | --- |
| `index.js` | Host 半部：两阶段流程、路由与兜底、引用占位与还原、输出清洗；注册 `optimize_prompt` 工具、`/api/prompt-optimizer/optimize` 与 `/api/prompt-optimizer/config` 两条路由。 |
| `lib/pure.js` | 无副作用的纯函数：清洗、问题校验、答案格式化、引用标记与还原、配置归一化。测试直接覆盖这里。 |
| `client.js` | Client 半部：输入框挂件（`conversation.input.left`）、提问面板、对比视图（含行级 diff）、错误详情、设置面板；门户渲染到 `document.body`。 |
| `cordis.patch.yml` | Bundle 补丁：把插件行插入 profile。 |
| `locale/zh.json`、`locale/en.json` | 插件市场与详情页展示用的标题、描述。 |
| `docs/` | 详情页配图与说明。 |
| `test/` | `node --test` 单元测试：纯函数与路由注册。 |
| `scripts/check.mjs` | 仓库自检：语法、清单一致性、详情页配图、密钥扫描。 |

设计要点：

- **两阶段而非一次**：提问只问真正改变结果的信息；模型判断草稿已足够明确时会返回空问题列表，直接进入改写，不会为提问而提问。
- **结果先审后用**：改写结果只进对比面板，用户点「应用」才写入草稿，因此不会悄悄改掉你正在打的内容。
- **引用不交给模型**：`@` 引用先替换成 `⟦n⟧` 占位符，模型只看到占位符；还原时按占位符回填。模型若弄丢占位符，缺失的引用会被追加到末尾并在面板中提示，绝不静默丢弃。
- **超时按阶段计**：提问与改写各有一次 deadline，配置的 `timeoutMs` 是每一阶段的上限。
- **兜底按需解析**：只有主路由失败后才去查可用 provider 与模型，正常点击不会为用不上的兜底付出额外请求。

## 数据与隐私

- 改写时，**草稿全文会发送给你选定的模型 provider**（也就是当前会话的模型，或配置里指定的模型）。这属于插件的基本功能，不是额外上报。
- 插件**不落盘**：不写历史、不写日志、不缓存草稿；关闭 DSH 后不留痕。
- 插件**不读取凭据**：不碰 API key、token、`.env`；模型调用由 DSH 的 LLM 服务完成。
- 插件**不向任何第三方**发送数据；除模型调用外没有其他网络请求。
- 本仓库**不含任何 API key 或个人信息**，且 `scripts/check.mjs` 会在提交前扫描常见密钥特征。
- 停用插件即恢复原状：按钮消失、工具移除，不影响 DSH 其他功能。
- 成本：每次优化**两次**模型请求（提问 + 改写），任一阶段失败会走兜底，最多四次；输出 token 由 `maxOutputTokens` 约束。把 `clarify` 设为 `false` 可回到一次请求。

## 常见问题

**Q：输入框左侧没有 ✦ 按钮。**
依次检查：插件是否启用 → 是否**新建**了会话 → DSH 是否在安装后重启过。以本地目录安装时，浏览器端代码需要重启 DSH 才会重新加载。

**Q：提示“请先在输入框上方选择模型”。**
当前会话没选模型，且插件也没配置 `provider` + `model`。选一个模型，或在配置里写死路由。

**Q：草稿里有 @ 引用还能优化吗？**
能。引用会被替换成 `⟦n⟧` 占位符交给模型，改写回来后再按位置还原，内容不会丢。但**应用之后引用会变成普通文本**（DSH 目前没有「替换文字但保留引用块」的接口），对比面板顶部会告诉你涉及几个引用。如果引用必须保持可点击，就别应用，或先删掉引用再优化。

**Q：不想每次都回答问题。**
点齿轮关掉「先提问再改写」，或在配置里写 `clarify: false`。也可以每次点面板里的「跳过，直接改写」。

**Q：结果看起来被截断了。**
调大 `maxOutputTokens`（默认 1200 对长草稿偏紧），可以在设置面板里直接改。

**Q：优化后我还能不能还原？**
能。只要没再编辑草稿，↶ 一直可用。再编辑一次后撤销机会失效，这是为了避免撤销掉你新写的字。

**Q：会不会自动帮我把消息发出去？**
不会。插件只改输入框内容，发送仍然由你按发送键。

**Q：会消耗我的额度吗？**
会。每次优化是两次真实的模型请求（提问 + 改写），兜底时最多四次，计入你的模型用量。

**Q：支持哪些界面语言？**
中文与英文。新增语言需要同时补 `locale/<lang>.json` 与 `client.js` 里的文案表。

## 开发

```text
.
├── index.js               # Host：两阶段流程 + 工具 + API 路由
├── client.js              # Client：挂件、提问面板、对比视图、设置
├── lib/
│   └── pure.js            # 纯函数（清洗/提问校验/引用还原/配置归一化）
├── test/                  # node --test 单元测试
│   ├── pure.test.mjs
│   └── plugin.test.mjs
├── cordis.patch.yml       # Bundle 补丁
├── package.json           # 清单（exports / files / dsh 元数据）
├── icon.svg               # 插件图标
├── locale/                # 展示用元数据
│   ├── zh.json
│   └── en.json
├── docs/                  # 详情页文档与配图
│   ├── DETAIL.md
│   ├── DETAIL.zh.md
│   └── preview.svg
├── examples/
│   └── cordis.patch.yml   # 带配置的示例
└── scripts/
    └── check.mjs          # 自检脚本
```

- 无构建步骤、无依赖；改完 JS 直接重启 DSH 观察效果。
- **只改源码请用编辑器，不要用 `Set-Content` 之类的 shell 写回**：这台机器的 PowerShell 会按本地代码页读写，一次往返就能把中文字符串变成乱码。

- 提交前跑测试与自检：

  ```bash
  npm test        # 16 项单元测试：纯函数 + 路由/工具注册
  npm run check   # 结构自检
  ```

  `check.mjs` 会检查：三个 JS 文件的语法、`package.json` 的 `exports` / `files` 是否指向真实文件、两个 locale 的 `meta` 字段、详情页是否“恰好一张图”且图片存在、图标体积、以及源码里有没有疑似密钥。
- CI（`.github/workflows/ci.yml`）在 Node 20 / 22 / 24 上跑同样的两条命令。

- 详情页文档只能是**一行图片**（DSH 的展示约定），功能与用法请写在本 README 与 `meta.description` 里。
- 新增可见文案时，请同时更新 `client.js` 里的 `zh` / `en` 表与错误码映射。

### 兼容性

- 在 DSH 桌面版（profile `desktop`）上开发与验证，未测试其他版本。
- Node.js ≥ 20（用到了 `AbortSignal.timeout` / `AbortSignal.any`；缺失时会自动降级为仅用调用方的取消信号）。

## 发布与升级（维护者）

### 发布新版本

1. 修改 `package.json` 的 `version`（语义化版本）。
2. 在 `CHANGELOG.md` 顶部补一条记录。
3. 运行 `npm run check`，确认全部通过。
4. 发布：`npm publish`

`publishConfig.access` 已是 `public`，不需要再加 `--access public`。

> **2FA 提示**：`@ventus-cn` 对写操作强制双因素认证，普通的 `npm login` 网页令牌**不能发布**（会报 `403 ... bypass 2fa enabled is required`）。需要在 npmjs.com 生成一个勾选 **Bypass 2FA** 的 Granular Access Token（权限 read and write），配置到 `.npmrc` 后再发布。

### 包名一致性（必须三处相同）

| 位置 | 字段 |
| --- | --- |
| `package.json` | `name` |
| `cordis.patch.yml` | 插件行的 `name` |
| `client.js` | 模块加载器的 `id` |

三者不一致时插件不会加载；`npm run check` 会自动校验。

## 许可证

[MIT](LICENSE) © 2026 Ventus-cn

本项目为个人作品，与 DeepSeek 官方无隶属关系。