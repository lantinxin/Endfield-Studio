# 模组管理优化与 eff-switcher 白名单合并任务报告

- 日期：2026-12-26
- 对象：本机运行的 Endfield Studio 1.6.2（工作区 `F:\Steam\game\Mods\tool\Endfield-Studio-main`）及其 EFF 游戏内插件 `eff_mod_switcher`
- 本报告只做现状核查与方案拆分，**未改动任何源码**；确认优先级后按阶段实施。

## 1. 结论摘要

截图中的模组库（`apps/studio-desktop/src/pages/library/`）存在 5 类体验问题，均已在源码中定位：

| # | 问题 | 结论 | 主要位置 |
| --- | --- | --- | --- |
| 1 | 无法重命名 mod 文件夹 | 没有 rename RPC；"编辑模组信息"只改 IndexedDB 里的显示名/链接/封面 | `libraryModInfo.ts`、`ModInfoDialog.tsx`、`studio/server/methods/library.py` |
| 2 | 删除 mod 会永久删除 | `library.delete` 直接 `shutil.rmtree`，无回收站/恢复 | `studio/core/mod_library/activation.py::delete_eff_mod` |
| 3 | 选择 mod 目录后接管全部 mod，无白名单/不再管理 | 扫描 `plugin/mods` 与 `plugin/mod_library` 全部含 `mod.ini(.off)` 的子目录，无忽略名单；`managed` 标记不参与过滤 | `studio/core/mod_library/scanner.py::scan_eff_library` |
| 4 | 封面只能"全部缺封面一键生成"或"重截全部" | 对话框与入口只有 `missing` / `all` 两种模式；底层批量管线本身支持任意 items 列表 | `useLibraryController.ts::startCoverGeneration`、`LibraryDialogs.tsx`、`useCoverBatch.ts` |
| 5 | 不支持自定义分组 | 左侧分组完全来自角色识别结果，`other` 回退为"其他 / 未分组"；无分组数据模型/RPC/UI | `useLibraryController.ts::charStats`、`locales/studio/zh-CN.json` |

插件方面：本机 1.5 修改版源码（`F:\Steam\game\Mods\tool\eff-switcher-src`，`bin/switcher_version.h` 为 `1.1.6`）已实现"游戏内面板扫描排除白名单"（内置排除 + `eff_mod_switcher.ini` 的 `exclude=` glob 列表，覆盖扫描、激活、ini 改名、目录移动）；当前 1.6 仓库内插件（`plugins/eff-mod-switcher/`，`SWITCHER_VERSION = 1.2.0`）**完全没有该功能**。需要按功能点定向移植，不能整目录覆盖（1.6 多了 `switcher_panel.*`、`switcher_ui_panel.cpp`、`preview_main.cpp`、`test_core.cpp` 等文件，其余文件也有版本差异）。

---

## 2. 现状核查

### 2.1 无法重命名 mod 文件夹

- 前端列表项的名称直接取自文件夹名：`normalizeEffEntry` 中 `name: entry.folder_name`（`apps/studio-desktop/src/pages/library/libraryTypes.ts:80-104`）。
- "编辑模组信息"对话框只保存 `name/url/cover` 到 WebView 的 IndexedDB（`libraryModInfo.ts:4-9, 78-99`，`ModInfoDialog.tsx:67-76`），键是路径 `infoKey(item)`，**不触碰磁盘目录**。
- 后端 `library.*` 方法只有 `scan/activate/deactivate/archive/delete/import/getSwitches/saveSwitches/textureDiagnostics/optimizeTextures/drop/efmiBatch/profiles.*`（`studio/server/methods/library.py:119-204` 及后续），没有 rename。
- 重命名的连带引用：
  - 插件状态 `eff_mod_switcher_state.ini` 的 `mod=<folder>`、`sel_<char>=<folder>`（`plugins/eff-mod-switcher/src/switcher_manager_control.cpp:35`、`switcher_manager_scan.cpp` 状态读写）；
  - Studio 的 `.eff_managed` 标记（`scanner.py:282`）、Mod Profiles 中按文件夹记录的成员；
  - 前端 IndexedDB 的 ModInfo 键（路径变化后需要 re-key，否则显示名/封面"丢失"）。
- 风险：活跃目录改名时游戏/插件可能占用文件句柄，需要失败回滚与 `mods.changed` 刷新。

### 2.2 删除 mod 永久删除

- `library.delete` 要求 `confirm: true`，随后调用 `delete_eff_mod(plugin, path.name, in_mods)`（`library.py:178-188`）。
- `delete_eff_mod` 仅执行 `shutil.rmtree(target)`（`activation.py:146-150`），没有回收站、备份或撤销。
- 确认框文案本身就写明"永久删除该模组文件夹？此操作无法撤销。"（`LibraryDialogs.tsx:44-49`）。
- 现有"归档"（`library.archive`）只是把目录移到 `plugin/mod_library` 并把 `mod.ini` 改为 `mod.ini.off`，仍然留在库里，不等于删除回收站。
- 同一套统一库还包含 EFMI/BEM（`ecosystem.mods.delete`），本次可先做 EFF，后续复用回收站机制。

### 2.3 目录接管 / 无白名单 / 无"不再管理"

- Studio 扫描：`scan_eff_library` 遍历 `plugin/mods` 与 `plugin/mod_library` 下所有不以 `.` 开头、且递归包含 `mod.ini` 或 `mod.ini.off` 的子目录（`scanner.py:326-469`）。没有任何忽略/白名单配置。
- `managed` 字段只表示"带 `.eff_managed` 标记或在插件选中记录中"（`scanner.py:385-411`），仅用于统计 `unmanaged_in_mods_count`，**不会阻止扫描、删除、激活或归档**。
- 激活流程会主动接管：移动同角色其他 mod 到 `mod_library`、重命名 ini、写 `.eff_managed`（`activation.py:68-129`）。
- 截图中的 `EFF-Functions`、`EFF-Functions-v9-Chest`（0.0 MB、无预览）就是被扫进来的非角色模组/工具目录，归入 `other` 分组（`locales/studio/zh-CN.json:152` 的 `library.other_group = "其他 / 未分组"`）。
- 游戏内插件侧：1.6 的 `Manager::ScanLocked()` 同样遍历 `modsDir` / `libraryDir` 下所有非隐藏目录（`plugins/eff-mod-switcher/src/switcher_manager_scan.cpp:78-132`）；`ReconcileLibraryPlacementLocked` 也会移动所有 ini-off 的目录。1.5 修改版在这里增加了 `kBuiltinExclusions`（`EndfieldKatsu-Live`、`.Katsu-Live*`）与 `exclude=` glob 匹配（`eff-switcher-src/src/switcher_manager_scan.cpp:34-103`），并在激活恢复、ini 改名、目录移动处做了保护（见 2.6）。

### 2.4 封面只能全量生成

- 入口只有一个"生成封面"按钮（`LibraryPage.tsx:204-217`），点击后弹出 `LibraryCoverBatchDialog`，仅提供 `missing`（全部无封面）和 `all`（重截全部）两种确认（`LibraryDialogs.tsx:107-167`）。
- `startCoverGeneration(mode)` 按模式构造 `coverlessItems` 或 `allCoverItems` 整表（`useLibraryController.ts:471-512`）。
- 卡片菜单（`LibraryGridCard.tsx:220-263`）没有"生成封面/重新生成封面"。
- 底层 `coverBatchRequest` 接受任意 `items: CoverBatchItem[]`（`appStore.ts:76-88`），`useCoverBatch` 逐个加载、按 4:3 取景并调用 `viewer.savePreview` 写 `preview.jpg`（`useCoverBatch.ts`、`studio/server/methods/viewer.py:576-640`）。因此"单条生成"和"多选生成"只是入口与状态问题，不需要改渲染管线。

### 2.5 不支持自定义分组

- 左侧栏与角色筛选来自 `charStats`（按 `charDisplay` 聚合，`useLibraryController.ts:182-197`），没有任何用户自定义分组的数据结构、持久化或界面。
- `other` 分组只是角色识别失败时的回退标签"其他 / 未分组"（`locales/studio/zh-CN.json:152`），不是可编辑的分组。
- 现有 Mod 元数据（显示名/链接/封面）只存在 IndexedDB（`libraryModInfo.ts:78-99`），清 WebView 数据或换机即丢失，也不适合作为分组/忽略名单的持久化载体。

### 2.6 eff-switcher 1.5 修改版与 1.6 仓库版差异

- 本地修改版（`eff-switcher-src`）相对 1.6 仓库版（`plugins/eff-mod-switcher`）的**白名单相关改动**：
  - `src/switcher_core.h`：新增 `IsExcludedFolderName(name)`、`SetScanExclusions(names)` 声明；
  - `src/switcher_manager_scan.cpp`：内置排除 `EndfieldKatsu-Live` / `.Katsu-Live*`、大小写不敏感 glob（`*`/`?`）、`SetScanExclusions` 清洗写入、`IsExcludedFolderName`、`ScanLocked` 跳过、`ReconcileLibraryPlacementLocked` 跳过；
  - `src/switcher_manager_activation.cpp`：全局恢复/停用循环跳过被排除目录并写日志；
  - `src/switcher_manager_files.cpp`：`SetInisLiveLocked` 与移动目录前检查排除，保证被排除目录字节不变（避免 EndfieldKatsu 等第三方工具因多出文件报错）；
  - `src/eff_mod_switcher.cpp`：`LoadConfig` 解析 `exclude=`（逗号/分号/竖线分隔）并调用 `SetScanExclusions`。
- 差异不止白名单：本地版缺 `switcher_panel.*`、`switcher_ui_panel.cpp`、`preview_main.cpp`、`test_core.cpp`；`eff_control_api.*`、`switcher_core.h`、`switcher_manager_ini.cpp`、UI 渲染等文件也不同（1.5→1.6 功能演进）。因此只能按上述功能点做定向移植，并以 1.6 的 `test_core.cpp` / `build.bat` 为回归基线。

---

## 3. 优化方案与阶段拆分

### P0-1 忽略名单 / "不再管理"（优先做，直接解决接管与误删风险）

- 后端：
  - 在 data root 增加持久化配置（建议 `library_prefs.json`，按 plugin 目录分组，保存 `ignored_folders` 列表）；
  - `scan_eff_library` 读取忽略名单，跳过对应目录（不统计、不返回为可操作条目），同时内置排除 `.` 开头目录、`EndfieldKatsu-Live`、`.Katsu-Live*` 等与插件一致的规则；
  - 新增 RPC：`library.ignore` / `library.unignore`（或 `library.setIgnored`），并让 `activate/deactivate/archive/delete/rename/getSwitches` 等变更接口拒绝已忽略目录；
  - `scan` 结果附带 `ignored` 条目列表（可选），供"已忽略"筛选与恢复。
- 前端：
  - 卡片"⋯"菜单增加"不再管理（忽略）"；"已忽略"筛选/管理面板中可恢复管理；
  - 被忽略的 mod 在列表中以低强调样式显示或默认隐藏，且不参与同角色互斥/激活冲突检测；
  - 工具栏/设置页提供忽略名单查看与移除入口。

### P0-2 回收站式删除（软删除，可恢复）

- 后端新增：
  - `library.trash`（或改造 `library.delete` 默认走回收站）：把目录移动到 `<data_root>/trash/library/<eco>/<timestamp>-<folder>/`，写 `meta.json`（原路径、`inMods`、删除时间、大小、角色、封面路径）；
  - `library.restore`：按回收站 id 恢复回原位置（原位置被占用时返回冲突并保留在回收站）；
  - `library.purge` / `library.trash.list`：彻底删除与列表；
  - 安全校验：目标必须位于库根内、拒绝库根目录、拒绝 symlink/junction 逃逸；被忽略目录禁止删除。
- 前端：
  - 删除确认框改为"移入回收站（可恢复）"，并保留"彻底删除"二次确认入口；
  - 工具栏或设置中增加"回收站"入口（列表、恢复、清空）。
- EFMI/BEM 的删除后续复用同一套回收站（第一阶段先 EFF）。

### P0-3 重命名 mod 文件夹

- 后端新增 `library.rename`：
  - 同目录内 rename，校验新名称合法（禁止路径分隔符、`.`/`..`、Windows 保留名），目标重名时自动加后缀或明确报错；
  - 保留 `mod.ini`/`mod.ini.off` 当前状态与 `.eff_managed` 标记；活跃目录改名失败时回滚并返回明确错误；
  - 若 `eff_mod_switcher_state.ini` 存在，原子改写其中的 `mod=` / `sel_<char>=` 旧文件夹名（保留其他行与顺序）；
  - 若 Mod Profiles 引用了旧文件夹名，同步更新；
  - 成功后触发 `mods.changed`。
- 前端：
  - 卡片"⋯"菜单新增"重命名文件夹"（与"编辑模组信息"的显示名区分），输入新文件夹名并显示目标路径预览；
  - 保存后把 IndexedDB 中旧路径 key 的 ModInfo 迁移到新 key，避免显示名/封面"消失"；
  - 忽略目录不允许重命名。

### P1-1 选择性生成封面

- 卡片"⋯"菜单增加"生成封面 / 重新生成封面"：直接构造只含该模组的 `coverBatchRequest`，跳转查看器走现有 `useCoverBatch` 流程；
- 可选多选模式（勾选若干卡片后"为所选生成封面"），复用 `coverBatchRequest.items`；
- 保留现有"全部无封面 / 重截全部"入口；增加"覆盖已有封面"的显式开关；
- 完成后返回来源页并刷新列表。

### P1-2 自定义分组

- 数据模型（持久化到 data root JSON，独立于 WebView IndexedDB）：
  - `groups: [{ id, name, color?, order, members: [modKey...] }]`；`modKey` 沿用 `ecosystem:logicalPath`（归档/停用移动后仍可匹配，参考 `libraryModInfo.ts` 的 `logicalPath`）。
- 后端 RPC：`library.groups.list / save / delete`（或合并为 `library.groups.set`），读写同一份 JSON，可被后端批量操作复用。
- 前端：
  - 左侧栏在角色列表之外增加"自定义分组"区：新建、重命名、删除、排序；
  - 卡片菜单增加"加入分组 / 移出分组"；
  - 工具栏支持按自定义分组筛选（与角色筛选组合）；
  - 可选多选批量分配；分组只影响展示/筛选，不改变激活与互斥逻辑。
- 建议顺带把 ModInfo（显示名/链接/封面）从 IndexedDB 迁移到同一份 data root JSON，避免清缓存丢数据；此项需确认是否纳入本期。

### P2 eff-switcher 1.5 → 1.6 白名单移植

定向移植到 `plugins/eff-mod-switcher/`（v1.2.0）：

1. `src/switcher_core.h`：新增 `IsExcludedFolderName` / `SetScanExclusions` 声明与注释；
2. `src/switcher_manager_scan.cpp`：引入 `kBuiltinExclusions`、大小写不敏感 glob、`SetScanExclusions`、`IsExcludedFolderName`；在 `ScanLocked` 与 `ReconcileLibraryPlacementLocked` 中跳过；
3. `src/switcher_manager_activation.cpp`：全局恢复/停用循环跳过被排除目录（`GlobalSuspend` 相关路径）；
4. `src/switcher_manager_files.cpp`：`SetInisLiveLocked`、移动目录前检查排除，保证被排除目录不被改写/移动；
5. `src/eff_mod_switcher.cpp`：`LoadConfig` 解析 `exclude=`（逗号/分号/竖线分隔，trim）并调用 `SetScanExclusions`，默认生成 ini 模板可附注释说明；
6. 测试：把本地 `test_excl.cpp` 的用例并入 1.6 的 `src/test_core.cpp`（内置排除大小写、glob、`SetScanExclusions` 替换/清空），`cmd /c plugins\eff-mod-switcher\build.bat` 全绿；
7. 可选：Studio 设置页增加插件 `exclude=` 的可视化编辑，并与 Studio 忽略名单联动（需确认是否要做）。

---

## 4. 实施顺序与验收

建议顺序：**P0-1 忽略名单 → P0-2 回收站删除 → P0-3 重命名 → P1-1 选择性封面 → P1-2 自定义分组 → P2 插件白名单移植**。

每一步的验证基线：

- Python：`python -m compileall -q studio scripts tests tools`；`python -m unittest discover -s tests -v`；`python scripts/check_i18n.py`；
- 前端：`pnpm --dir apps/studio-desktop run typecheck`、`pnpm --dir apps/studio-desktop test`、`pnpm --dir apps/studio-desktop run build`；
- 插件：`cmd /c plugins\eff-mod-switcher\build.bat`（编译 DLL / preview / `test_core.exe` 并跑离线回归）；
- 新增后端单测：忽略名单过滤与拒绝变更、回收站移入/恢复/彻底删除与路径逃逸校验、重命名与状态文件同步；前端组件/单测覆盖新入口。

## 5. 风险与待确认

1. 回收站存放位置：推荐 `<data_root>/trash/library/`（跨平台、可恢复、不引入系统回收站依赖）；若希望进 Windows 系统回收站，需要额外实现 Win32 调用。
2. 忽略名单作用域：先做 EFF；EFMI/BEM 是否统一纳入同一份忽略名单？
3. 重命名语义：是否只改文件夹名（推荐），显示名仍由"编辑模组信息"管理；活跃模组是否允许直接改名？
4. 自定义分组：是否允许一个 mod 属于多个分组、是否需要多选批量分配？
5. ModInfo 是否随自定义分组一起迁移到 data root JSON（避免 IndexedDB 丢失）？
6. 插件白名单是否只在 `eff_mod_switcher.ini` 的 `exclude=` 配置，还是同时在 Studio 设置页提供编辑入口？

---

报告完成，待确认上述问题后从 P0-1 开始实施。

## 6. 实施状态（2026-12-26 已完成）

- **P0-1 EFF 忽略名单**：`studio/core/mod_library/prefs.py` + `library-prefs.json`（按 plugin 路径）；`library.ignore/unignore` RPC；`scan_eff_library(..., data_root=)` 跳过命中目录；激活/停用/归档/删除/重命名与互斥循环全部跳过或拒绝忽略目录；`ignored_folders` 随 scan 返回。无内建第三方目录名；本机 `EndfieldKatsu-Live` / `.Katsu-Live*` 已写入本机 data root 的 `library-prefs.json`。
- **P0-2 回收站删除**：`studio/core/mod_library/trash.py`；`<data_root>/trash/library/eff/<id>/`（`meta.json` + 原目录）；`library.trash.list` / `library.restore` / `library.purge`；`library.delete` 默认移入回收站（`permanent: true` 才彻底删）。
- **P0-3 重命名**：`studio/core/mod_library/rename.py`；`library.rename`；同步 `eff_mod_switcher_state.ini`、自定义分组和 `work/mod-loadouts.json`；非法名/重名/忽略目录拒绝。
- **P1-1 选择性封面**：卡片/列表菜单「生成封面」+ 工具栏多选模式「生成所选封面」，复用 `coverBatchRequest`。
- **P1-2 自定义分组**：`library-prefs.json` 的 `groups`（逻辑路径成员键）+ `library.groups.list/save` RPC；左栏自定义分组区、卡片「分组…」、分组管理对话框。
- **P2 eff-switcher 1.5→1.6 白名单移植**：`switcher_core.h`/`switcher_manager_scan.cpp` 新增 `IsExcludedFolderName` / `SetScanExclusions` 与 glob；`eff_mod_switcher.cpp` 解析 `exclude=`；activation/files 路径加排除保护（不改名、不移动、不写 `.eff_managed`），无内建 Katsu 目录名；`test_core.cpp` 新增 `RunExclusionTests`（111 passed, 0 failed）。
- **验证**：`tests/test_mod_library.py` 8/8；`python -m compileall`；`check_i18n.py`；`pnpm typecheck` / `build`；library 定向 vitest 5/5（全量 vitest 有 1 个无关既有 `effmesh` 失败）。
