# DSH 临时会话工作区分组

一个 Host-only 的 [DeepSeek Harness](https://github.com/deepseek-ai)（DSH）插件：在工作区列表里注册一个原生的「临时会话」分组，让你不建项目、不离开工作区区域，就能直接开一段草稿对话。从 `0.4.0` 起，**「临时会话」分组始终固定在 Workspace 列表最上面**；从 `0.3.0` 起，每个新建的临时会话拥有自己独立的工作目录，不同会话不再共用同一个文件夹。

分组行、`+` 新建、空白会话复用、折叠、搜索、置顶、归档、恢复、重命名和分叉全部由 DSH 自带的工作区浏览器负责。插件准备草稿目录、维护 Workspace 注册、在顺序变化后把临时分组移回第一位，并在新会话创建时通过 DSH 官方接口把它切到专属目录。

> 当前仓库版本：`0.4.0`。适配 DSH Desktop `0.3.0-rc.3`（`engines.dsh: ^0.3.0-rc.3`）。
>
> English overview is available at the bottom of this README. 详细英文说明见 [docs/DETAIL.en.md](docs/DETAIL.en.md)。

## 效果预览

安装并启用后，左侧栏的「工作区」列表第一行始终是原生的「临时会话」分组；每个新会话有自己的目录：

```text
工作区                         [搜索] [视图] [添加工作区]
├─ 临时会话                    [⋯] [+]
│  ├─ 修复登录超时草稿          → <DSH_HOME>/tmp/temporary-chat-sessions/session-4b86…
│  └─ 新会话                   → <DSH_HOME>/tmp/temporary-chat-sessions/session-c631…
├─ airvj                       [⋯] [+]
│  └─ ...
├─ 其他项目
└─ 未分组
```

把鼠标移到「临时会话」行上，点右侧的 `+`，DSH 会像在项目里新建会话一样直接打开空白对话，插件已经为它准备好专属工作目录。输入第一条消息后，会话出现在这个分组下，后续所有文件和命令都以它自己的目录为工作目录。

## 功能特性

- **原生位置，永远置顶**：在「工作区」列表里，不是顶部导航里的另一个二级页面；分组排在第一行，新工作区创建或手动拖动后会自动回到最上面。
- **原生新建 / 原生操作**：点分组 `+` 新建；折叠、置顶、重命名、归档、恢复、分叉、删除、其他工作区之间的拖动排序全部沿用 DSH。
- **会话目录隔离**：每个新创建的临时会话独占 `<DSH_HOME>/tmp/temporary-chat-sessions/<sessionId>`；相对路径、文件工具、shell、终端、文件面板和变更记录都跟随各自目录。
- **同一个分组不变**：会话的 `SessionHeader.cwd` 保持为临时 Workspace 根目录，侧栏仍只显示一个「临时会话」分组；实际工作目录通过 `workingDirectory.set` 切换，DSH 在会话日志中记录 `workspace-root/change`。
- **兼容旧会话**：升级前已在共享目录的会话继续照常打开和使用，不搬迁、不丢文件；隔离从新建的下一个会话开始。
- **空白复用仍是原生规则**：连续点 `+` 复用的是同一条空白草稿（同一个会话、同一个目录）；发出内容后再新建才会得到下一条会话和下一个目录。
- **子代理不拆家**：`origin === 'subagent'` 的内部子代理跟随父会话目录，不单独分配。
- **零运行时依赖**：纯 ESM Host 插件，只用 Node.js 内置模块和 DSH 的 `workspaceRegistry`、`workingDirectory` 服务，以及 DSH 已公开的 `domain/changed` 事件。
- **幂等加载**：重复加载、禁用后重新启用或重启 DSH 只保留一个分组，不覆盖用户改过的标题，也不移动已有会话；已经排第一时不会重复写顺序。
- **双语资料**：插件管理页提供中英文标题、描述和独立详情文档。

## 环境要求

| 项目 | 要求 |
|---|---|
| DSH | 满足 `engines.dsh: ^0.3.0-rc.3`，当前构建面向 DSH Desktop `0.3.0-rc.3` |
| DSH profile | 提供 `workspaceRegistry` 与 `workingDirectory` 服务（Web / Desktop profile 默认具备） |
| 运行环境 | Node.js 20+（仅测试脚本使用；插件运行在 DSH Host 中） |
| 安装来源 | GitHub 仓库或本地克隆目录 |

插件是 **Host-only**：只需要出现在 DSH Host 的插件图谱中，不加载浏览器模块。`workspaceRegistry` 和 `workingDirectory` 在本机 Host 中运行，因此本插件管理当前本机 Host 的分组和会话目录。

## 安装

### 方式一：从 GitHub 克隆后在 DSH 界面安装（推荐）

1. 克隆仓库到本机任意稳定目录：

   ```powershell
   git clone https://github.com/leecode398/dsh-plugin-temporary-sessions.git
   ```

2. 打开 DSH Desktop，进入左侧栏的 **插件**（Plugins）页面。
3. 点击 **添加插件 / Add plugin**，选择刚克隆的 `dsh-plugin-temporary-sessions` 目录。
4. 确认插件行已经启用。如果界面没有立即刷新，重新打开一次 DSH 或重新启用插件。
5. 回到左侧栏查看「工作区」列表，应该能看到「临时会话」。

本目录已经是可直接安装的插件包，不需要先运行 `npm install` 或构建命令。

### 方式二：由支持 `plugin_manager` 的 DSH 会话安装

在能调用 `plugin_manager` 的 DSH 会话里，对本地目录执行 `install_bundle`，目标传入克隆目录的绝对路径。安装结果中的 `application` 应为 `applied`。

### 更新

本地目录安装会以链接方式装入 profile。修改源码并跑完检查后，让 DSH 重新加载该插件：

- 在 DSH 插件管理页禁用再启用插件；或
- 对已安装的插件行执行 `set_plugin`（`enabled: true`），DSH 会重新组合 profile 并重载修改后的 Host 文件（见 `references/host-plugin.md` 的 HMR 说明）。

`install_bundle` 对已安装的同一来源会返回 `already-installed` 且不重新加载，所以更新后需要上面的重新启用/重载步骤。更新或重载不会移动当前正在运行的会话，也不会改动已有 Workspace 注册。

## 快速开始

1. 打开 DSH，在左侧栏「工作区」列表找到 **临时会话** 分组。
2. 鼠标移到该分组行，点右侧 `+`。
3. DSH 打开一个空白临时会话；插件已经为它创建并绑定专属目录。
4. 输入并发送第一条消息，例如「帮我列一个发布检查清单」。会话会带着自动生成的标题出现在分组下，之后所有文件操作都在它自己的目录中。
5. 再点一次 `+` 开始另一段互不影响的临时对话；它的目录和上一个会话不同。

## 会话目录在哪里、怎样隔离

| 用途 | 路径 |
|---|---|
| Workspace 注册目录（分组身份、历史兼容） | `<DSH_HOME>/tmp/temporary-chat` |
| 每个新会话的工作目录 | `<DSH_HOME>/tmp/temporary-chat-sessions/<sessionId>` |
| 旧版 `0.1.0` 会话目录（保留不动） | `<DSH_HOME>/tmp/temporary-sessions/<sessionId>` |

`<DSH_HOME>` 默认是 `~/.dsh`（Windows 为 `%USERPROFILE%\.dsh`）；本机若设置了 `DSH_HOME` 环境变量，以该变量为准。

- **目录名**：正常生成的 `session-<uuid>` 原样使用；任何不符合 `session-[A-Za-z0-9_-]` 的异常 ID 会映射成 `session-<sha256>`，保证只是一个安全的单级目录名，不会发生路径穿越。
- **隔离范围**：专属目录是共享根目录的兄弟目录，不在它里面。所以旧会话在共享根里列目录、搜索时不会递归看到新会话的文件；新会话的相对路径也只落在自己的目录里。
- **不是权限沙箱**：这是 cwd 隔离。拥有权限的模型/工具仍可用绝对路径访问磁盘其他位置，权限边界继续由 DSH 的沙箱与权限预设决定。
- **怎么切换的**：插件监听 Host 的 `agent/created`，仅在 `source === 'startup'` 且会话不是子代理、`header.cwd` 等于临时根目录时，创建专属目录并调用 `ctx.workingDirectory.set(agent, dir, signal)`。DSH 追加 `workspace-root/change` 后，工作目录投影、文件工具、shell、终端、文件面板、`@` 文件引用都指向新目录。
- **分组归属**：`SessionHeader.cwd` 不可变，仍为 `<DSH_HOME>/tmp/temporary-chat`，所以原生工作区仍将它们归到同一个「临时会话」分组。

各种情况的规则：

| 场景 | 结果 |
|---|---|
| 在临时分组点 `+` 新建会话 | 分配自己的目录 |
| 空白草稿再次被 `+` 复用 | 同一个会话，保持它已有的目录（`source === 'resume'`，插件不移动） |
| 分叉出新会话 / side 旁路会话 | 有自己的 sessionId，获得自己的目录；即使 fork 前缀带着父会话的目录记录，也会指向自己的目录 |
| 新建子代理（`origin === 'subagent'`） | 不分配，跟随父会话目录 |
| 普通项目会话 | 完全不动，只处理 `header.cwd` 等于临时根的会话 |
| 恢复已有会话（`resume` / `clear` / `compact`） | 不移动、不重建、不重复写入 |
| 旧版共享目录里的旧会话 | 不分配，继续使用共享根 |

### 升级后的旧会话与现有文件

`0.2.0` 及更早版本让所有临时会话共用 `<DSH_HOME>/tmp/temporary-chat`。升级到 `0.3.0` 后：

- 升级前已经存在的会话（包括升级时正在使用的那个）**不会被移动**，也没有专属目录。它们恢复时仍然使用共享根目录，历史、上下文和文件原样保留。
- 旧版没有记录共享根里每个文件属于哪个会话，无法可靠自动拆分，所以插件不自动搬迁、复制或改写旧会话。
- 想要互相独立的新对话，直接新建临时会话即可。旧会话里仍然需要的文件，可以手动复制到新会话的专属目录。
- 插件不会删除任何旧目录或文件；归档、禁用、卸载、删除分组都不会。

## 详细使用说明

### 新建、切换与空白复用

- 悬停「临时会话」分组行，点 `+`：新建或复用临时分组里的空白会话。
- 如果当前已经在临时会话里，全局「新会话」也会回到临时分组（DSH 原生规则）；新建的会话同样会获得独立目录。如果当前/最近活跃的是普通项目，全局「新会话」仍然进那个项目。
- 连续点 `+` 或已有空白草稿时，DSH 原生复用同一个空白会话，因此不会多出一个目录；草稿真正发过消息后再次 `+`，才创建新的会话与目录。
- 会话标题、空白状态、模型选择和草稿恢复全部由 DSH 管理，没有插件私有数据库。

### 查看、管理某条临时会话

- 点到会话行进入完整对话；标题、置顶、重命名、未读/已读、分叉、归档/恢复、删除、复制会话 ID 等全部是 DSH 原生操作。
- 侧栏的文件/工作区变更面板会显示该会话自己目录里的内容（`workspaceFiles` 跟随 `workingDirectory` 投影）。
- 想让两个会话都执行命令验证隔离：在各自的 shell 里运行 `pwd` / `Get-Location`，会分别得到 `.../temporary-chat-sessions/session-<各自ID>`；在会话 A 创建 `hello.txt`，会话 B 的相对路径读不到它。

### 重命名、置顶排序或删除整个分组

- **重命名**：分组在 DSH 眼里是真正的 Workspace。悬停分组行，用原生 `⋯` 菜单即可改名；插件按 Workspace id/路径识别它，重载不会覆盖名字。
- **永远在最上面**：`0.4.0` 把临时分组固定在 Workspace 列表第一位。
  - 新创建一个 Workspace 时，DSH 原生的规则是把它插到最前，这会短暂把临时分组挤到第二位；插件监听到这次顺序写入后立刻调用 `workspaceRegistry.insertBefore(临时分组id, 当前第一名id)` 把它移回第一位，新工作区顺位变成第二。
  - 把临时分组拖到别的位置也会触发同样的纠正，它会自动弹回第一位。这是固定置顶的设计行为，不是拖动失效。其他 Workspace 之间的相对顺序不会被插件打乱，仍可正常拖动排序。
  - 这是把排序结果持续纠正到第一位，而不是拦截 DSH 的写入：在新建 Workspace 或拖动的那个极短暂瞬间，原生列表可能先显示一次非置顶顺序，下一帧就会被纠正。
- **删除分组**：删除用的是原生 Workspace 菜单，只删除 Workspace 注册并让会话转到「未分组」，草稿目录、专属目录、会话日志和文件都保留。删除后正在运行的插件不会自动重建分组；下次启用/重载/重启时会重新注册共享根目录并按 DSH 原生规则得到空归属的新分组，同时再次置顶。旧会话仍可从「未分组」打开，日志中的 `workspace-root/change` 仍指向它们各自的目录。
- 禁用或卸载插件不会删除已有 Workspace 注册；需要移除分组时用原生菜单。需要回收文件时手动清理对应目录。

## 配置

`0.4.0` 没有额外的插件配置项：

- 共享 Workspace 目录固定为 `<DSH_HOME>/tmp/temporary-chat`，专属目录集合固定为 `<DSH_HOME>/tmp/temporary-chat-sessions`。
- 初始分组标题固定为「临时会话」，安装后可用原生 Workspace 菜单改名。
- 排序固定为「临时会话始终第一」，不提供关闭开关；其他 Workspace 的相对顺序仍由原生排序维护。
- 端口、模型、工具权限、归档策略等都使用 DSH 自身设置，本插件不增加配置或权限面板。

## 工作原理

入口在 [index.js](index.js)：

1. `apply(ctx)` 从 `DSH_HOME`（缺省 `~/.dsh`）计算并递归创建 `<DSH_HOME>/tmp/temporary-chat`。
2. 调用 `ctx.workspaceRegistry.resolveByPath(root)` 查找已有 Workspace；已有则原样复用，没有才调用 `ctx.workspaceRegistry.create(root, '临时会话')`。同时读取其规范 `path` 作为归属判断基准。
3. 注册 `ctx.on('agent/created', handler)` 用于会话目录隔离；插件注入 `['workspaceRegistry', 'workingDirectory']`。
4. **始终置顶**：`pinTemporaryWorkspaceFirst(registry, workspaceId)` 用 `workspaceRegistry.list()` 取权威显示顺序：
   - 临时 Workspace 已经在 `list()[0]`：直接返回，不写任何东西；
   - 临时 Workspace 已不存在（用户删除分组）：也直接返回，不擅自重建；
   - 否则 `await registry.insertBefore(workspaceId, list()[0].id)`，把它插到当前第一名之前。这个写入按 DSH 原生日志/领域模型持久化，`WorkspaceFeed` 会广播 `order` 帧刷新所有客户端。

   运行时监听 `domain/changed`：Workspace 注册表把显示顺序存在 `workspace` 存储域的全局单例里，每次顺序变化（新建、删除、`insertBefore` 等）都会在持久化完成后发出 `domain/changed`。插件只处理 `domain === 'workspace' && table === '' && operation === 'put'` 的全局写入，把通知合并成一个异步 drain（`pendingOrderSignals` + 单飞 `draining`）。由于该事件在注册表发布新的内存顺序之前发出，drain 会先让出一轮事件循环（`setImmediate`）再调用 `list()`，确保读到已提交的新顺序。插件自己的纠正写入也会触发一次通知，新一轮检查发现已经在第一位后不写任何东西，循环自然结束。卸载时用 `ctx.effect` 停掉后续调度并等待正在进行的 drain。
5. 新 Agent 准备好并被 DSH 公告时（`source === 'startup'` 表示新建；`resume`/`clear`/`compact` 表示复用已有会话）：
   - 跳过 `header.origin === 'subagent'` 的子代理；
   - 跳过 `header.cwd` 不是临时根目录的会话（普通项目完全不受影响）；
   - 计算该会话的专属目录 `temporarySessionRoot(session.id)`，如果 `workingDirectory.get(session)` 已经是它则直接返回；
   - `mkdir(target, { recursive: true })` 创建目录；
   - `await ctx.workingDirectory.set(agent, target, signal)`。由 DSH 持久化 `workspace-root/change`、更新投影并通知模型工作目录已变化。
6. 完成后才返回 `agent/created`，所以能在新建接口返回到前端之前保证目录已就绪。目录或 `set` 失败会让本次创建失败并带上插件上下文错误。

由此得到：

- **首次登记即用**：Workspace 一注册，DSH 自带工作区浏览器提供分组行、`+`、会话列表和全部原生操作；紧接着插件就把它排到第一位。
- **排序是官方写入**：置顶复用原生 `workspaceRegistry.insertBefore`，不直接改存储文件、不注入客户端脚本，不替换原生排序服务；已经第一时不写，保证幂等。
- **只在创建时分配**：恢复旧会话或继续已有会话时不改变目录；重载幂等。
- **权限与日志归 DSH**：没有自定义 HTTP 路由、RPC、MCP、浏览器模块或自建日志格式；工作目录变更是 DSH 官方 `workspace-root/change` 事件。
- **失败可见**：根目录/专属目录准备失败或 Workspace 注册/`set` 失败时，插件激活或会话创建报错并显示在 Host 日志/界面中；修正后重试即可。

## 从旧版本升级

| 项目 | `0.1.0` | `0.2.0` | `0.3.0` | `0.4.0` |
|---|---|---|---|---|
| 入口 | 顶部导航项 + 独立管理面板 | 工作区列表里的原生「临时会话」分组 | 同 `0.2.0` | 同 `0.2.0`，且始终固定在 Workspace 列表第一位 |
| 草稿目录 | `tmp/temporary-sessions/<sessionId>`，每会话一个 | `tmp/temporary-chat`，整个分组共享 | Workspace 根不变；每个新会话实际工作目录为 `tmp/temporary-chat-sessions/<sessionId>` | 同 `0.3.0` |
| 子代理 | 自带面板 | 跟随父会话共享根 | 跟随父会话专属目录，不单独分配 | 同 `0.3.0` |
| 旧会话 | — | 0.1.0 会话归「未分组」，不迁移 | 0.2.0/更早的临时会话保留在共享根，不迁移 | 同 `0.3.0`，旧会话目录与内容不变 |

- 从 `0.3.0` 升级到 `0.4.0`：只新增「临时会话」分组始终置顶的排序策略；Workspace 注册、标题、会话目录、旧会话全部不变。重载后当前不在第一位的临时分组会立刻被移回第一位。
- 从 `0.2.0` 升级：旧会话继续以共享根为工作目录，插件不动它们；升级后新建的临时会话进入各自的 `temporary-chat-sessions/<sessionId>`。
- 从 `0.1.0` 升级：旧会话和日志仍在原位并显示在「未分组」；旧的 `temporary-sessions/<sessionId>` 目录保留且不混入新集合。

## 故障排查

| 现象 | 检查与处理 |
|---|---|
| 工作区列表没有「临时会话」 | 确认插件行已启用且没有错误诊断；确认当前 DSH 提供 `workspaceRegistry` 与 `workingDirectory` 且版本满足 `^0.3.0-rc.3`；尝试重新启用或重载 DSH。 |
| 新建 Workspace 后「临时会话」短暂到第二行又自动回来 | 正常：那是固定置顶的纠正过程；新 Workspace 随后排在临时分组下面。 |
| 把「临时会话」拖到别处后它立刻弹回第一行 | 正常：固定置顶会把它移回第一位；其他 Workspace 之间的拖动排序照常可用。 |
| 「临时会话」一直不在第一位 | 确认已安装/加载 `0.4.0`；查看 Host 日志是否出现 `[temporary-sessions] failed to keep the temporary Workspace at the top`（写入顺序失败时只警告、不会热循环重试）。修复存储/权限问题后重新加载插件，或触发下一次 Workspace 变化再重试。 |
| 删除「临时会话」后它没有立刻回来 | 正常：运行中的插件不会与删除操作对抗；重新启用/重载/重启后会重新注册并置顶。 |
| 插件行显示激活失败，提示 scratch directory | 检查 `<DSH_HOME>/tmp/temporary-chat` 的父目录权限，以及该路径是否被普通文件占用；修复后重新启用插件。 |
| 插件行显示激活失败，置顶顺序写入失败 | 启用时首次 `insertBefore` 失败会向上报错；检查 workspace 存储是否可写，修复后重新启用插件。 |
| 新建临时会话时报错 `failed to prepare session directory` | 检查 `<DSH_HOME>/tmp/temporary-chat-sessions` 是否被普通文件占用或没有写权限；修复后重新新建。 |
| 新建会话时报 `workingDirectory` 相关错误 | 说明目录已创建但 `workingDirectory.set` 失败（例如目录被并发删除/权限不足或插件被卸载）；查看 Host 日志，修正后重新新建。 |
| 重命名分组后重载，名字没有变回「临时会话」 | 正常：已有 Workspace 注册原样复用，插件只按路径识别它。 |
| 两个旧临时会话仍然共用 `<DSH_HOME>/tmp/temporary-chat` | 正常：它们是升级前已存在的会话，按升级策略保留原样。新开的临时会话才会各自隔离。 |
| 新会话的目录不在共享根目录里 | 正常：专属目录在 `<DSH_HOME>/tmp/temporary-chat-sessions/<sessionId>`，这是为了不让旧会话在共享根的文件搜索里递归看到新会话文件。 |
| 连续点 `+` 没有看到新目录 | 正常：DSH 原生复用空白草稿，复用的是同一个会话与同一个目录；发送首条消息后再 `+` 才创建新会话和新目录。 |
| 手动删除了某会话目录后它回到了共享根 | DSH 原生 `workingDirectory.ensure` 回退到 `header.cwd`；插件不会在恢复时再次移动它。请重建或新建会话，不要删除正在使用的目录。 |
| 分叉/子代理后目录怎样 | 分叉出的新对话、side 对话有自己的 sessionId，会各自获得自己的目录；`subagent` 内部子代理跟随父会话目录。 |
| 归档后找不到会话 | 在 DSH 视图选项中显示归档会话，或切到归档列表/全局搜索；归档只隐藏，不删除记录和目录。 |

## 开发与验证

仓库不需要构建。要求 Node.js 20 或更高版本。

```powershell
# 静态校验：清单、导出、版本范围、语法、Host 仅用内置模块、分配逻辑、SVG、双语资料
node scripts/check.mjs

# Host 单元测试：目录准备、首次置顶、新工作区/拖动后纠正、并发通知合并、失败重试、卸载清理、会话目录隔离
node test/host.test.mjs

# 一条命令运行以上两项
npm run check
```

项目结构：

| 文件 | 说明 |
|---|---|
| `index.js` | Host 入口：准备共享 Workspace 根目录并幂等注册；始终置顶临时 Workspace；为新临时会话分配并切换专属目录 |
| `cordis.patch.yml` | DSH bundle 补丁，插入一个 Host 插件行 |
| `package.json` | Host-only 包清单、导出、文件列表、版本兼容范围 |
| `locale/zh.json`、`locale/en.json` | 插件管理页标题、简介与详情文档路径 |
| `icon.svg` | 插件管理页使用的原创对话气泡时钟图标 |
| `docs/DETAIL.md` | 中文详细说明与边界 |
| `docs/DETAIL.en.md` | 英文详细说明与边界 |
| `scripts/check.mjs` | 无依赖静态检查 |
| `test/host.test.mjs` | 无依赖 Host 单元测试（临时目录 + 模拟 `workspaceRegistry` / `workingDirectory`） |
| `LICENSE` | MIT 许可证 |

## 已知边界

- 升级前的旧会话继续共享 `<DSH_HOME>/tmp/temporary-chat`；不自动迁移/拆分旧文件。隔离只对新创建的临时会话自动生效。
- 「永远在最上面」是固定置顶排序策略：临时分组拖到别处会被移回第一；其他 Workspace 之间的顺序正常维护。DSH 的写入先提交、插件随后纠正，极短暂瞬间可能看到一次非置顶顺序。
- 若运行时顺序写入持续失败，插件只在 Host 日志记录警告，不阻塞正常对话；修复存储后重载插件即可恢复置顶。运行中删除分组不会自动重建，重载后才会重新注册。
- 隔离是工作目录（cwd）层面的，不是安全沙箱或多租户隔离；绝对路径与 DSH 权限预设照旧。
- 划分依据是创建时的 `header.cwd` 与会话 ID；会话目录名由 session ID 确定性生成，不随会话标题变化。
- 手动删除正在使用的目录后，DSH 会回退到 `header.cwd`（共享根）；插件不会在恢复时重新分配。归档/禁用/卸载不会自动删除目录。
- 初始标题固定为中文「临时会话」；可手动重命名。远程 Workspace、会话云端同步等仍由 DSH 自身能力决定。
- 当前验证目标为 DSH `0.3.0-rc.3`；其他版本取决于 `workspaceRegistry`、`workingDirectory` 接口以及 `engines.dsh` 兼容范围。

## Contributing

欢迎提交 Issue 和 Pull Request：

- 问题反馈：<https://github.com/leecode398/dsh-plugin-temporary-sessions/issues>
- 提交改动前请运行 `npm run check`
- 涉及原生 Workspace / workingDirectory 行为的改动，请说明测试使用的 DSH 版本，并尽量附上可复现步骤

## License

[MIT](LICENSE) © 2026 leecode398

---

## English overview

**DSH Temporary Sessions Workspace** is a Host-only plugin for DeepSeek Harness. On activation it prepares `<DSH_HOME>/tmp/temporary-chat` and registers that directory as a normal Workspace titled `临时会话` (Temporary sessions). Since `0.4.0`, that Workspace is pinned to the very top of the Workspace list whenever the durable order changes: new Workspaces are created in front by DSH, or the user drags rows, and the plugin immediately moves `临时会话` back to the head through `workspaceRegistry.insertBefore`, keeping every other Workspace's relative order. Since `0.3.0`, every newly created temporary Session also receives its own working directory at `<DSH_HOME>/tmp/temporary-chat-sessions/<sessionId>`; the plugin sets it through DSH's `workingDirectory.set` while the immutable Session header keeps the shared Workspace root, so the native sidebar still shows a single **临时会话** group.

Everything else is the built-in Workspace experience:

1. Find **临时会话** at the very top of the Workspaces list. Creating a new Workspace or dragging the temporary group away triggers a prompt correction back to the first row (a very short intermediate order can be rendered because DSH commits its write before the plugin's corrective `insertBefore`).
2. Hover the row and click `+` to open a blank temporary conversation immediately. Its private directory is ready before creation returns.
3. Send messages, use tools, stop turns, rename, pin, archive, restore, fork, or reorder conversations as in a project.
4. Click `+` again to reuse a blank draft (the same Session keeps its directory); after content, the next new conversation gets its own new directory.
5. Forked conversations and `side` conversations get their own directories; internal `subagent` Sessions follow their parent. Existing project Sessions are never touched.
6. Resumed Sessions (`resume`, `clear`, `compact`) are never moved. Legacy conversations that were already using the shared root before upgrading keep working there; files from `0.2.0` and earlier are not migrated or split automatically. Create a new temporary conversation for clean isolation.
7. A deleted private directory makes DSH fall back to the Session's original `header.cwd` (the shared root); the plugin does not re-isolate on resume.

Sticky-top details: activation pins immediately when another Workspace precedes the temporary one; an already-first order and a deleted registration are never written. The plugin subscribes to DSH's committed `domain/changed` notifications for the `workspace` domain global singleton, coalesces bursts into one asynchronous drain, waits one turn for the registry to publish its new in-memory order before reading `list()`, and logs a warning (without a hot retry loop) if a runtime correction write fails; the next Workspace change or a reload retries. Deleting the group from the native menu is respected until the next activation. Unloading stops scheduling and awaits any in-flight drain. No private order storage or client code is used.

Install by cloning this repository and adding the directory from DSH's Plugins page, or with `plugin_manager` `install_bundle` on the local checkout. After editing a linked checkout, reload with `set_plugin` (`enabled: true`) or disable/re-enable the row; `install_bundle` alone reports `already-installed` for an installed source. No runtime dependencies or build step are required. Read the full English guide in [docs/DETAIL.en.md](docs/DETAIL.en.md).

The plugin has no custom HTTP routes or browser code. It ensures the Workspace registration is present, preserves existing titles, pins the temporary Workspace to the front through public Host APIs, and allocates per-session directories through public Host services. Licensed under MIT.
