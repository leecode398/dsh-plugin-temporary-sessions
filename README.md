# DSH 临时会话工作区分组

一个 Host-only 的 [DeepSeek Harness](https://github.com/deepseek-ai)（DSH）插件：在工作区列表里注册一个原生的「临时会话」分组，让你不建项目、不离开工作区区域，就能直接开一段草稿对话。

分组行、`+` 新建、空白会话复用、折叠、搜索、置顶、归档、恢复、重命名、分叉和拖动排序全部由 DSH 自带的工作区浏览器负责。插件本身只准备草稿目录并维护 Workspace 注册，没有自定义侧栏按钮、管理面板或第二套会话界面。

> 当前仓库版本：`0.2.0`。已在 DSH Desktop `0.3.0-rc.2` 上实际安装验证。
>
> English overview is available at the bottom of this README. 详细英文说明见 [docs/DETAIL.en.md](docs/DETAIL.en.md)。

## 效果预览

安装并启用后，左侧栏的「工作区」列表顶部会多出一行「临时会话」，行为与普通工作区一致：

```text
工作区                         [搜索] [视图] [添加工作区]
├─ 临时会话                    [⋯] [+]
│  ├─ 修复登录超时草稿
│  └─ 新会话
├─ airvj                       [⋯] [+]
│  └─ ...
├─ 其他项目
└─ 未分组
```

把鼠标移到「临时会话」行上，点右侧的 `+`，DSH 会像在项目里新建会话一样直接打开空白对话。输入第一条消息后，会话出现在这个分组下。

## 功能特性

- **原生位置**：在「工作区」列表里，不是顶部导航里的另一个二级页面。
- **原生新建**：点分组行上的 `+` 直接进入对话输入，没有中间管理页、额外表单或二次跳转。
- **原生操作**：折叠/展开、会话置顶、重命名、归档、恢复、分叉、删除、分组拖动排序、重命名分组全部沿用 DSH。
- **空白复用**：同组再次新建会按 DSH 原生规则复用空白草稿。
- **持久保存**：会话、标题、模型选择、工具记录和草稿都由 DSH 自己的会话存储管理。
- **零运行时依赖**：纯 ESM Host 插件，只用 Node.js 内置模块和 DSH 的 `workspaceRegistry`。
- **幂等加载**：重复加载、禁用后重新启用或重启 DSH 只保留一个分组，不覆盖用户改过的标题与位置。
- **双语资料**：插件管理页提供中英文标题、描述和独立详情文档。

## 环境要求

| 项目 | 要求 |
|---|---|
| DSH | 满足 `engines.dsh: ^0.3.0-rc.2`，实测版本 `0.3.0-rc.2` |
| DSH profile | 提供 `workspaceRegistry` 服务（Web / Desktop profile 默认具备） |
| 运行环境 | 插件运行在 DSH Host 中，无额外浏览器或 Node 依赖 |
| 安装来源 | GitHub 仓库或本地克隆目录 |

插件是 **Host-only**：它只需要出现在 DSH Host 的插件图谱中，不需要加载浏览器模块。`workspaceRegistry` 在本地 Host 中运行，因此本插件管理当前本机 Host 的分组。

## 安装

### 方式一：从 GitHub 克隆后在 DSH 界面安装（推荐）

1. 克隆仓库到本机任意稳定目录：

   ```powershell
   git clone https://github.com/leecode398/dsh-plugin-temporary-sessions.git
   ```

2. 打开 DSH Desktop。
3. 进入左侧栏的 **插件**（Plugins）页面。
4. 点击 **添加插件 / Add plugin**，选择刚克隆的 `dsh-plugin-temporary-sessions` 目录。
5. 确认插件行已经启用。如果界面没有立即刷新，重新打开一次 DSH 或重新启用插件。
6. 回到左侧栏查看「工作区」列表，顶部应出现「临时会话」。

本目录已经是可直接安装的插件包，不需要先运行 `npm install` 或构建命令。

### 方式二：由支持 `plugin_manager` 的 DSH 会话安装

在能调用 `plugin_manager` 的 DSH 会话里，对本地目录执行 `install_bundle`，目标传入克隆目录的绝对路径。安装结果中的 `application` 应为 `applied`。

### 更新

在插件目录执行：

```powershell
git pull
```

随后在 DSH 插件页面重新启用插件，或让 DSH 重新组合 profile。更新 Host 文件后，已有的 Workspace 注册、会话和分组顺序都会保留。

## 快速开始

1. 打开 DSH，看左侧栏的「工作区」列表。
2. 找到列表顶部的 **临时会话** 分组。
3. 鼠标移到该分组行上，点击右侧的 `+`。
4. DSH 打开一个空白临时会话，底部消息输入框保持可用。
5. 输入第一条消息并发送，例如「帮我列一个发布检查清单」。
6. 发送后，这个会话会带着自动生成的标题出现在「临时会话」分组下。
7. 之后点这个会话行即可回到对话；继续发消息、使用工具、切换模型、停止生成等操作与普通项目会话一致。

## 详细使用说明

### 1. 新建临时会话

有两种原生入口：

| 场景 | 操作 | 结果 |
|---|---|---|
| 明确要开临时会话 | 悬停「临时会话」分组行，点右侧 `+` | 直接打开该分组的空白会话并聚焦到对话输入 |
| 当前已经在临时会话里 | 点顶部或侧栏的原生「新会话」 | 按 DSH 规则回到当前或最近活跃 Workspace 的空白会话，也就是临时分组 |

- 如果当前/最近活跃的是普通项目，全局「新会话」仍会创建到那个项目里；这是 DSH 原生规则。要明确开临时会话，请用临时分组的 `+`。
- 连续点临时分组的 `+`，或当前已有一个空白的临时会话时再次新建，DSH 会复用这个空白草稿。
- 如果已有会话发过消息，再次点 `+` 才会创建新的空白会话。
- 会话标题、空白状态和草稿恢复都由 DSH 管理，没有插件私有数据库。

### 2. 展开、收起与查找会话

- 点击「临时会话」分组行展开或收起该分组。
- 展开后，会话按 DSH 原生方式显示标题、时间、状态点和置顶标记。
- 在侧栏搜索框搜索标题、路径或会话内容时，临时会话和其他 Workspace 会话一同参与搜索。
- 「视图选项」中的分组方式、排序方式、归档显示过滤对临时分组同样生效。
- 在「工作区」和「工作区树」等原生视图之间切换时，临时分组继续按普通 Workspace 的规则呈现。

### 3. 管理某一条临时会话

把鼠标移到临时会话行上，就能使用 DSH 自带的会话操作：

- **打开**：点击会话行进入完整对话页。
- **置顶 / 取消置顶**：在会话行的 `⋯` 菜单里操作。
- **重命名**：在菜单里设置固定标题。
- **标为未读 / 已读**：使用原生阅读状态。
- **分叉会话**：从指定历史位置创建独立分支。
- **归档会话**：从当前列表移走。
- **恢复归档**：在归档视图中找到它，使用原生恢复操作。
- **删除会话**：由 DSH 当前 profile 中可用的会话管理能力决定。
- **复制会话 ID、在应用中打开**：沿用 DSH 原生入口。

因为临时会话是普通 DSH 会话，这些功能不需要插件单独适配。

### 4. 重命名、排序或删除整个「临时会话」分组

「临时会话」在 DSH 眼里是一个真正的 Workspace，因此分组行上会出现原生 Workspace 操作。

#### 重命名分组

1. 悬停「临时会话」分组行。
2. 打开该行的 `⋯` 菜单。
3. 选择重命名，输入新的分组名称。
4. 后续插件重载不会覆盖新名字，因为插件只按目录路径识别已有 Workspace。

#### 调整分组顺序

直接拖动「临时会话」分组行即可。第一次创建时 DSH 会把新 Workspace 放到列表最前；之后的位置由你拖动排序的结果决定，插件不会再次调整。

#### 删除分组

使用分组行原生菜单删除 Workspace。DSH 的规则是：

- 分组行从工作区列表消失；
- 草稿目录和文件保留在磁盘上；
- 会话日志和聊天记录保留；
- 相关会话转到「未分组」，历史仍可打开。

下次插件被重新启用、重载或 DSH 重启时，它会再次注册同一目录。按 DSH 对“删除后重新添加同一目录”的原生规则，新注册是一个空归属的分组；旧会话继续留在「未分组」。

### 5. 文件放在哪里

临时分组关联的草稿目录是：

```text
<DSH_HOME>/tmp/temporary-chat
```

`DSH_HOME` 的默认位置通常是：

| 系统 | 默认目录 |
|---|---|
| Windows | `%USERPROFILE%\.dsh\tmp\temporary-chat` |
| macOS / Linux | `~/.dsh/tmp/temporary-chat` |

如果 DSH 设置了 `DSH_HOME` 环境变量，则以该变量为准。

几个重要事实：

- **同一个临时分组里的会话共享这个目录。** 像同一个项目里的不同会话一样，会话 A 让工具创建的文件，会话 B 也能看到。
- 临时会话只是“不属于业务项目”的草稿工作区，并没有独立的文件沙箱；工具权限仍由 DSH 的当前权限预设和沙箱决定。
- 归档、禁用插件或卸载插件都不会自动删除草稿目录或文件。
- 需要清理草稿文件时，按你的正常文件管理或会话数据处理流程处理；不要删除正在使用或有保留价值的会话文件。
- 会话聊天记录不由这个目录保存；DSH 把会话日志放在自己的 `sessions` 存储中。

### 6. 卸载插件

1. 在 DSH 的插件管理页禁用或卸载「临时会话」。
2. 禁用本身不会删除已注册的「临时会话」Workspace，分组仍会保留。
3. 如果也想移除分组，到工作区列表使用该分组的原生菜单删除 Workspace；会话会进入「未分组」。
4. 需要回收草稿目录空间时，再手动清理 `<DSH_HOME>/tmp/temporary-chat`。

## 配置

0.2.0 没有额外的插件配置项：

- 草稿目录固定为 `<DSH_HOME>/tmp/temporary-chat`。
- 初始标题固定为「临时会话」，安装后可用原生 Workspace 菜单改名。
- 端口、模型、工具权限、归档策略等都使用 DSH 自身设置，本插件不增加配置或权限面板。

## 工作原理

插件入口在 [index.js](index.js)，逻辑很短：

1. 从 `DSH_HOME`（缺省时使用 `~/.dsh`）计算 `<DSH_HOME>/tmp/temporary-chat`。
2. 递归执行 `mkdir`，确保目录存在。
3. 调用 `ctx.workspaceRegistry.resolveByPath(root)` 查找该目录对应的 Workspace。
4. 已有注册时直接复用；没有注册时调用 `ctx.workspaceRegistry.create(root, '临时会话')`。

由此得到以下保证：

- **首次登记即用**：Workspace 一注册，DSH 自带的工作区浏览器就自动提供分组行、分组 `+`、会话列表、折叠与全部原生操作。
- **空白复用由 DSH 处理**：新建走官方 `session.create({ workspaceId })`，插件不旁路会话创建。
- **权限由 DSH 处理**：会话创建、归档、重命名、拖动等权限继续由 DSH 的 Workspace / Session 访问控制判断。
- **重载幂等**：已有的路径注册会直接复用，不重复建组，不重命名，也不重排。
- **没有额外网络面**：插件不注册 HTTP 路由、RPC、MCP 或浏览器模块，不转发消息。
- **失败可见**：草稿目录准备失败或 Workspace 注册失败时，Host 激活报错，插件管理页显示诊断；修正存储/权限问题后重新启用即可重试。

## 从 0.1.0 升级

0.1.0 是“顶部入口 + 独立管理面板 + 每个会话一个子目录”的实现；0.2.0 改为原生 Workspace 分组。

| 项目 | 0.1.0 | 0.2.0 |
|---|---|---|
| 入口 | 左侧栏顶部「临时会话」导航项 | 工作区列表里的「临时会话」Workspace 分组 |
| 新建 | 打开管理面板，填写首条消息表单 | 直接点分组 `+`，使用原生对话输入 |
| 草稿目录 | `tmp/temporary-sessions/<sessionId>`，每会话一个 | `tmp/temporary-chat`，整个分组共享 |
| 浏览器端 | 有 `client.js` 和自定义 React 面板 | 纯 Host，无浏览器运行时 |
| HTTP 路由 | `/api/temporary-sessions/*` | 无 |

升级不会迁移或改写已经存在的 0.1.0 会话：

- 旧会话及其日志全部保留，继续出现在自带侧栏的「未分组」中。
- DSH 在会话创建时写入不可变的 `cwd`，所以本插件不会自动把它们改成新目录或复制成另一组会话。
- 旧草稿目录 `tmp/temporary-sessions` 按原样保留；确认其中的文件不再需要后，可手动清理。

## 故障排查

| 现象 | 检查与处理 |
|---|---|
| 工作区列表没有「临时会话」 | 确认插件行已启用且没有错误诊断；确认当前 DSH 满足 `^0.3.0-rc.2` 并提供 `workspaceRegistry`；尝试禁用再启用插件或重载 DSH。 |
| 插件行显示激活失败，提示草稿目录 | 检查 `<DSH_HOME>/tmp/temporary-chat` 的父目录权限，以及该路径是否被普通文件占用；修复后重新启用插件。 |
| 删除分组后它又出现 | 这是重新启用/重载插件时的登记行为。插件重新登记同一目录；旧会话仍在「未分组」，新分组从空归属开始。 |
| 重命名分组后重载，名字没有变回「临时会话」 | 正常行为：已有 Workspace 注册原样复用，插件仅按路径识别它。 |
| 已经有同名或同路径 Workspace | 插件直接沿用现有 Workspace 的标题、顺序和成员，不会重命名或重排它。 |
| 点全局「新会话」跑到了项目里 | DSH 的全局新会话跟随当前或最近活跃 Workspace。要开临时会话，请点「临时会话」行上的 `+`。 |
| 两个临时会话互相看到文件 | 正常行为：它们属于同一 Workspace，共享 `<DSH_HOME>/tmp/temporary-chat`。 |
| 归档后找不到会话 | 在 DSH 视图选项中显示归档会话，或切到归档列表/全局搜索；归档只隐藏，不删除记录。 |
| 全新 DSH 数据目录只有临时分组 | 插件先登记了临时 Workspace，使 DSH 的首次默认工作区初始化条件不再成立；需要项目时通过原生「添加工作区」添加即可。 |

## 开发与验证

仓库不需要构建。要求 Node.js 20 或更高版本。

```powershell
# 静态校验：清单、导出、语法、Host 仅用内置模块、无自定义路由、SVG、双语资料
node scripts/check.mjs

# Host 单元测试：首次登记、已有注册复用、幂等、标题/顺序保留、失败传播
node test/host.test.mjs

# 一条命令运行以上两项
npm run check
```

项目结构：

| 文件 | 说明 |
|---|---|
| `index.js` | Host 入口：准备草稿目录并幂等注册 Workspace |
| `cordis.patch.yml` | DSH bundle 补丁，插入一个 Host 插件行 |
| `package.json` | Host-only 包清单、导出、文件列表、版本兼容范围 |
| `locale/zh.json`、`locale/en.json` | 插件管理页标题、简介与详情文档路径 |
| `icon.svg` | 插件管理页使用的原创对话气泡时钟图标 |
| `docs/DETAIL.md` | 中文详细说明与边界 |
| `docs/DETAIL.en.md` | 英文详细说明与边界 |
| `scripts/check.mjs` | 无依赖静态检查 |
| `test/host.test.mjs` | 无依赖 Host 单元测试（临时目录 + 模拟 `workspaceRegistry`） |
| `LICENSE` | MIT 许可证 |

## 已知边界

- 一个临时分组只有一个共享草稿目录。若需要每个会话有独立目录，0.2.0 的原生工作区模型不提供这种隔离。
- 初始化标题固定为中文「临时会话」；可手动重命名。
- 插件只负责登记本地 Workspace。远程 Workspace、会话云端同步等仍由 DSH 自身能力决定。
- 删除分组、重新加回同目录、无子目录自动迁移均遵循 DSH 的 Workspace 规则，不做破坏性数据搬迁。
- 当前验证环境是 DSH `0.3.0-rc.2`；其他版本是否可用取决于 `workspaceRegistry` 接口和 `engines.dsh` 兼容范围。

## Contributing

欢迎提交 Issue 和 Pull Request：

- 问题反馈：<https://github.com/leecode398/dsh-plugin-temporary-sessions/issues>
- 提交改动前请运行 `npm run check`
- 涉及原生 Workspace 行为的改动，请说明测试使用的 DSH 版本，并尽量附上可复现步骤

## License

[MIT](LICENSE) © 2026 leecode398

---

## English overview

**DSH Temporary Sessions Workspace** is a Host-only plugin for DeepSeek Harness. On activation it prepares `<DSH_HOME>/tmp/temporary-chat` and registers that directory as a normal Workspace titled `临时会话` (Temporary sessions).

Because it is a real Workspace, the built-in sidebar provides everything:

1. Find **临时会话** at the top of the Workspaces list.
2. Hover the row and click `+` to open a blank temporary conversation immediately.
3. Send messages, use tools, stop turns, rename, pin, archive, restore, fork, or reorder conversations exactly as in a project.
4. Click `+` again to reuse a blank draft; rename or drag the group like any Workspace.
5. All conversations in the group share the scratch directory and normal DSH session storage.

Install by cloning this repository and adding the directory from DSH's Plugins page. No dependencies or build step are required. Read the full English guide in [docs/DETAIL.en.md](docs/DETAIL.en.md).

The plugin has no custom HTTP routes or browser code. It only ensures the Workspace registration is present and preserves existing titles and ordering. Version `0.1.0` conversations remain under **Ungrouped**; this release does not rewrite or bulk-migrate them. Licensed under MIT.
