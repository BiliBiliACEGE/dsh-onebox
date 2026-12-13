# DSH 万宝箱

[English](README.md) · **简体中文**

**一个 DeepSeek Harness 插件，五样增强，每样一个开关。**

装一次，然后在 **设置 → DSH 万宝箱** 里勾选你需要的功能。关掉的功能根本不会被挂载，因此不占开销。

| 功能 | 在哪用 | 它解决什么 |
|---|---|---|
| **工作区目录切换** | 会话标题栏 + 侧栏面板 | 在同一个窗口里给任务换工作目录，不用另开窗口。记录的目录被移动或删除时，弹窗说明原因；脱离 Workspace 分组掉出来的任务可以一键认领回去。 |
| **打开方式与发送到** | 文件右键菜单 | 给某个扩展名的文件加一条「打开方式」，或直接把文件发送到「发送到」目标。改动可撤销，不用手写注册表（仅 Windows）。 |
| **对话回收站** | 侧栏面板 + 会话行删除按钮 | 删除先移进回收站，可以恢复；只有清空回收站才是真的抹掉。 |
| **任务消耗预估** | 输入框下方 | 运行中显示当前任务的已用时间与 token 消耗，并按本会话每轮平均值给出预估。 |
| **MCP 服务器管理** | 左侧栏 | 在一个页面里添加、启停、排查外部 MCP 服务器，实时连接状态与工具列表，不用手写 YAML。 |

![功能开关面板，左侧栏是回收站与未分配任务两个入口](assets/screenshots/screenshot-3-switches.png)

## 为什么合成一个

这五样原本是五个独立插件，各自注册自己的路由、样式和 locale 命名空间。合成一个之后：

- **一处开关**。想只留两样，关掉其余三样即可，不必卸载五个包、再记住哪几个装过。
- **一次安装**。一个 `install_bundle` 搞定，profile 里只多一行。
- **主题与语言自动跟随**。面板读取当前主题与配色，界面全部走主题 token；中英文案跟随全局语言切换。

![主界面，左侧栏是「回收站」与「未分配任务」两个入口](assets/screenshots/screenshot-1-main.png)

![回收站：删除的对话先放在这里，清空才真正抹掉](assets/screenshots/screenshot-2-recycle-bin.png)

## 安装

把本目录作为一个 bundle 装上即可（目录名就是包名 `dsh-onebox`）：

```
插件 → 添加插件 → 选择本目录
```

或者在会话里让 agent 调用 `plugin_manager` 的 `install_bundle`，目标填本目录的绝对路径，再 `set_plugin` 启用。

装好后请**停用**这些功能各自的独立包 —— `@local/cwd-switcher`、`@local/open-with-manager`、`@local/session-recycle-bin`、`@local/task-estimate`、`dsh-mcp-manager`，否则同名 slot 会重复渲染。

## 开关存在哪

`<profile>/plugin-data/dsh-onebox/features.json`，按 profile 记录，随包升级保留：

```json
{
  "features": { "directory": true, "openWith": true, "recycleBin": true, "estimates": true, "mcp": true },
  "theme": "light"
}
```

文件缺失或损坏时回落到全开，不会把插件卡死。

## 主题适配

面板不写死颜色，全部使用主题 token，所以明暗切换自动跟随。开关页顶部还会**显示当前跟随的主题**（例如「正在跟随当前主题：Claude Style · 深色」），来源是：

1. `theme` 服务（动态 Client 半能取到时）；
2. 壳层写在 DOM 上的标记 —— `<html data-ds-theme-source>` 是偏好，`<body data-ds-dark-theme>` 是解析后的明暗。

有一处需要特判：像 **Claude Code Style** 这类皮肤会自己在输入框下方画上下文占比与耗时。此时「任务消耗预估」**不会被禁用，而是移到会话标题栏**，功能照常可用，只是不与皮肤的读数并排，避免出现两套数字。判定用两条独立信号（主题 id 与皮肤在 `<body>` 上声明的属性），任一命中即生效，切换主题后自动重挂到新位置。

## MCP 服务器管理

这是第五个单元，也是唯一依赖宿主服务的：

- Host 半需要 `tools`（注册 `mcp_manager` 与 `mcp_bridge_call` 两个 agent 工具）和 `profileContext`（写 profile 的 patch 块）；
- 页面走 `/api/mcp-manager/*`。

页面从左侧栏自己的入口打开，与回收站、未分配任务并列。同时它也注册成设置页的一个 section，宿主若仍有设置页，那里也能找到。

合并后的插件只有一个 `apply()`，无法为每个单元分别声明 inject 列表，所以依赖检查放在 `apply()` 里：缺服务时该单元跳过并写一条 warn 日志，其余四个功能照常工作。

### 一处必须改造的地方

MCP 单元原本把自己的 API 注册成 `webServer` 的 `/api/mcp-manager` 前缀。但在本宿主的组合里，**`/api` 这个前缀本身属于 `connection` 服务**，它按 pathname 精确匹配、用 Fetch 的 `Request`/`Response` 应答。比 `/api` 更长的 web-server 前缀因此永远不会被匹配 —— 页面只会读到 HTTP 404。

所以合并版加了一层适配（构建源里的 `src-onebox/host-mcp-api.js`）：把单元的 Node 风格 handler（`handle(req, res)`，通过 `sendJson` 的 `writeHead`/`end` 应答）桥接到 `connection` 通道的 Fetch 契约上，按页面实际使用的路径与 method 逐条注册。单元源码没有改动，只是「怎么到达它的 handler」换了。

服务器数据仍在 `<profile>/.mcp-manager/servers.json`，它生成的 profile patch managed 块也原样保留，所以已有的 MCP 服务器不会丢。

## 结构

```
dsh-onebox/
├─ package.json          # 包清单：dsh.bundle 指向补丁，dsh.client 声明 Web 半
├─ cordis.patch.yml      # 插入一行 dsh-onebox
├─ index.js              # Host 半：四个单元（目录/打开方式/回收站/MCP）+ 开关路由
├─ client.js             # Web 半：五个单元 + 开关界面
├─ powershell.js         # 打开方式单元使用的 PowerShell 载体
├─ locale/{en,zh}.json   # 插件标题、描述与详情页声明
├─ docs/                 # 详情页配图（含本地化变体）
└─ icon.svg
```

合并是**逐字保留**而不是重写：每个单元的函数体、路由路径、slot 键、locale 命名空间都与原插件一致，所以行为不变。Host 半每个单元是一个 `(() => { … return { apply } })()` 闭包，`createHandler` / `fail` / `ok` 这些同名函数互不冲突；Web 半每个单元是 factory 内的一个 IIFE，各自保留自己的 React 解构。

## 开关是怎么做到「真卸载」的

Cordis 公开的 `Context` 没有「销毁这个单元」的入口。所以每个单元拿到的是一个**记录型 scope**：它照常调用 `ctx.effect` / `ctx.slots.register`，这些调用被记下来，关闭该功能时倒序撤销。单元源码没有为「可开关」做任何改动。

两条踩坑记录，供改这块的人参考：

1. **动态 Client 半的 React 是受限的**，只保证 `createElement` / `useState` / `useEffect`。用 `useSyncExternalStore` 会让整个设置页渲染失败 —— 导航项还在，右侧一片空白。
2. **不要通过 Proxy 往 scope 上写属性**。`scope.__dispose = fn` 会被 set trap 转发到共享的 `ctx` 上，四个单元的句柄互相覆盖，只有最后一个生效。

## 已知限制

- **MCP 服务器管理**依赖宿主提供 `tools` 与 `profileContext`；缺任一项时该单元跳过并写一条 warn 日志，其余四个功能不受影响。
- **打开方式**依赖 Windows 文件关联（`HKCU\Software\Classes\Applications\<exe>`），非 Windows 主机上其 Host 路由不注册。
- MCP 数据仍在 `<profile>/.mcp-manager/servers.json`；打开方式的关联记录在 `plugin-data/open-with-manager/`。
- 主题自带读数时，任务消耗条会移到会话标题栏；标题栏空间有限，条目多时可能被折叠进溢出菜单。

## 许可

MIT