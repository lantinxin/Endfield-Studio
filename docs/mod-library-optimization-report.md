# 模组管理优化与 eff-switcher 白名单合并 — 实施交接文档

- 日期：2026-12-26
- 对象：本机运行的 Endfield Studio（工作区 `F:\Steam\game\Mods\tool\Endfield-Studio-main`）及其 EFF 游戏内插件 `eff_mod_switcher`
- 目标：解决 EFF 模组库的重命名、删除、忽略名单、选择性封面、自定义分组、角色分组管理与列表重叠问题，并把本机 1.5 修改版 `eff-switcher` 的扫描排除名单功能定向移植到 1.6 仓库插件。
- 当前版本：`APP_VERSION = 1.6.7`，`SWITCHER_VERSION = 1.2.0`

---

## 1. 需求来源与确认决策

### 1.1 最初定位到的 5 个问题

| # | 问题 | 原实现 | 最终方案 |
| --- | --- | --- | --- |
| 1 | 无法重命名 mod 文件夹 | 没有 rename RPC；“编辑模组信息”只改 IndexedDB 显示名 | 新增 `library.rename`，同步插件状态/方案预设/分组引用 |
| 2 | 删除 mod 永久删除 | `delete_eff_mod` 直接 `shutil.rmtree` | `library.delete` 默认移入 `data/trash` 回收站，`permanent: true` 才彻底删除 |
| 3 | 目录接管全部 mod、无白名单 | 扫描 `plugin/mods` 与 `plugin/mod_library` 全部含 `mod.ini(.off)` 目录 | 新增 EFF 忽略名单（`library-prefs.json`），扫描与所有变更接口跳过/拒绝命中目录 |
| 4 | 封面只能全量生成 | 只有“全部缺封面 / 重截全部”两种模式 | 卡片/列表菜单单条“生成封面” + 工具栏多选“生成所选封面” |
| 5 | 不支持自定义分组 | 分组只来自角色识别 | 自定义分组 + 角色分组管理 + 归属覆盖自动角色分组 |

### 1.2 用户确认的关键决策

- 回收站放在 `<data_root>/trash/`（实现为 `<data_root>/trash/library/eff/`）。
- 忽略名单先只做 EFF；EFMI/BEM 不纳入本期。
- `EndfieldKatsu-Live`、`.Katsu-Live*` 属于本机独有插件，**不内置**，写入本机忽略配置。
- 自定义分组需要融入现有分组群（不是独立模块），排在角色分组末尾。
- 自定义分组创建使用提示输入名称的创建对话框，管理分组窗口支持成员管理与删除分组。
- 自定义分组归属**覆盖**自动角色分组：加入自定义分组的 mod 从原角色分组/「未分组」中移除；删除分组或移出成员后恢复。
- 角色分组也纳入管理分组面板：
  - 可把未分组的模组移入角色分组；
  - 可在角色分组中取消勾选，把模组移出到「未分组」；
  - 可在自定义分组中取消成员，模组恢复原自动识别角色分组/「未分组」。

---

## 2. 最终功能清单

### 2.1 EFF 忽略名单 / “不再管理”

- 持久化：`<data_root>/library-prefs.json`，按解析后的 `plugin` 绝对路径分组（`os.path.normcase` + `/` 分隔）。
- 字段：`plugins.<plugin_key>.ignoredFolders: string[]`，大小写不敏感 glob（`*`、`?`）。
- 规则校验：禁止路径分隔符、`.`、`..`。
- 扫描：`scan_eff_library(..., data_root=...)` 跳过命中目录，返回 `ignored_folders`。
- 保护：激活、停用、归档、删除、重命名、同角色互斥循环、`library.profiles.apply` 等路径都拒绝或跳过忽略目录。
- UI：卡片/列表菜单「不再管理（忽略）」；顶栏「忽略名单」管理对话框（添加/移除规则）。
- 本机初始化写入：`EndfieldKatsu-Live`、`.Katsu-Live*`（属于配置，不是代码内置）。

### 2.2 回收站式删除（EFF）

- 目录：`<data_root>/trash/library/eff/<YYYYMMDD-HHMMSS>-<6hex>/`。
- 结构：`meta.json` + 原模组文件夹（保留原文件夹名）。
- `meta.json` 字段：`id`、`ecosystem`、`folder_name`、`in_mods`、`original_path`、`deleted_at`、`deleted_at_iso`、`size_mb`、`char_id`、`char_display`。
- RPC：
  - `library.delete`：`confirm: true` 默认移入回收站；`permanent: true` 时调用 `delete_eff_mod` 永久删除；返回 `{deleted, trashed, scan}`。
  - `library.trash.list`：返回 `{items}`，含 `available` 与 `trash_path`。
  - `library.restore`：按 `id` 恢复到原 `mods` / `mod_library` 位置；原位置已存在同名文件夹时报错（`library.errors.trash_conflict`），条目保留在回收站。
  - `library.purge`：传 `id` 删除单条，不传则清空整个 EFF 回收站。
- UI：删除确认框默认「移入回收站」，提供「彻底删除」二次确认；顶栏「回收站」对话框支持恢复/彻底删除/清空。

### 2.3 重命名模组文件夹（EFF）

- RPC：`library.rename`，参数 `{ folder, inMods, newName }`，返回 `{old, new, path, in_mods, state_synced, scan}`。
- 校验：非法字符 `<>:"/\|?*`、控制字符、`.`/`..`、以 `.` 开头、以 `.`/空格结尾、Windows 保留名（`CON/PRN/AUX/NUL/COM1-9/LPT1-9`）、长度 > 200 均拒绝；目标已存在拒绝；忽略目录拒绝。
- 同目录内重命名，保留 `mod.ini` / `mod.ini.off` 状态与 `.eff_managed`。
- 同步引用：
  - `plugin/eff_mod_switcher_state.ini` 的 `mod=` 与 `sel_<char>=` 值；
  - `library-prefs.json` 中自定义分组成员键、`charAssignments.overrides` 键、`charAssignments.ungrouped` 键；
  - `work/mod-loadouts.json` 中方案预设的 `activeMods` 与 `stateIni` 键。
- 前端：菜单「重命名文件夹」对话框；成功后把 IndexedDB 的 ModInfo key 迁移到新路径，避免显示名/封面丢失。

### 2.4 选择性生成封面

- 卡片/列表菜单「生成封面」：只把该模组放入 `coverBatchRequest.items`，跳转 3D 查看器复用 `useCoverBatch`。
- 工具栏「多选」进入选择模式；勾选卡片/列表行后出现「生成所选封面 (n)」与「清除选择」。
- 原有「生成封面」批量入口仍保留（missing / all 模式）。
- 完成后返回原页面。

### 2.5 自定义分组

- 数据：`library-prefs.json` 的 `groups: [{id, name, order, color?, members: string[]}]`。
- 成员键：`modLogicalKey`（逻辑路径键），例如 `eff:f:/steam/game/.../mods/foo` 去掉 `mods`/`mod_library` 后的归一化路径；归档/激活移动后仍能匹配。
- UI：
  - 左栏头像网格与列表模式中，自定义分组瓦片排在所有角色瓦片（含「其他 / 未分组」）之后，随后是「＋ 新建分组」瓦片；
  - 「＋ 新建分组」打开 `LibraryNewGroupDialog`，提示「请输入新分组名称」，输入后直接「创建」；
  - 顶栏「管理分组」打开 `LibraryGroupsDialog`；
  - 自定义分组行：改名、显示成员数、「成员」展开勾选（含未分组模组，支持搜索）、「删除分组」；
  - 删除分组后成员自动解除归属；若当前正筛选该分组，controller 清空 `groupFilter`。
- 归属覆盖：自定义分组成员优先于自动角色分组，不再显示在原角色分组/「其他 / 未分组」下。

### 2.6 角色分组管理（管理分组面板）

- `LibraryGroupsDialog` 在没有 `targetKey`（即从「管理分组」打开）时显示「角色分组」区。
- 角色分组列表由 `mods` 的 `charId/charDisplay` 聚合得到（排除 `other`）。
- 每个角色分组显示当前成员数，点击「成员」展开：
  - 当前成员（checked）：取消勾选 → 写入 `charAssignments.ungrouped`，模组移到「未分组」；
  - 未分组模组（unchecked）：勾选 → 写入 `charAssignments.overrides[key] = charId`，从 `ungrouped` 移除；
  - 自定义分组成员不出现在角色分组候选中。
- 自定义分组「成员」取消勾选时，会清除该 key 的 `overrides` 与 `ungrouped`，模组恢复原自动识别角色分组/「未分组」。
- 卡片「分组…」入口仍走同一对话框的 `targetKey` 模式：只显示自定义分组勾选（“包含此模组”），不显示角色分组管理区。

### 2.7 分组归属解析规则（前端 controller）

`useLibraryController.ts` 的显示/筛选优先级：

1. 在某个自定义分组 `groups[].members` 中 → 显示该自定义分组名，`charStats` 与 `charFilter` 均排除；
2. 在 `charAssignments.overrides[key]` 中 → 显示目标角色 `charDisplay`；
3. 在 `charAssignments.ungrouped` 中 → 显示「其他 / 未分组」；
4. 否则使用 `item.charDisplay`（后端自动角色识别结果）。

`charStats` 的 `charId` 同步使用 effective char id，以便角色头像正确解析。

---

## 3. 持久化数据模型

文件：`<data_root>/library-prefs.json`（由 `studio/core/mod_library/prefs.py` 读写）。

```json
{
  "version": 1,
  "plugins": {
    "f:/steam/game/arknights endfield/plugin": {
      "ignoredFolders": ["EndfieldKatsu-Live", ".Katsu-Live*"],
      "groups": [
        {
          "id": "g-...",
          "name": "katsu",
          "order": 0,
          "members": ["eff:f:/steam/game/arknights endfield/plugin/mods/foo"]
        }
      ],
      "charAssignments": {
        "overrides": {
          "eff:f:/.../mods/foo": "zhuangfangyi"
        },
        "ungrouped": ["eff:f:/.../mods/bar"]
      }
    }
  }
}
```

- `plugin_key`：`Path(plugin_dir).resolve()` → `os.path.normcase` → `/` 分隔。
- `members` / `overrides` / `ungrouped` 的键都是前端 `modLogicalKey` 生成的逻辑路径键。
- `charAssignments.overrides` 的 value 是角色 `charId`；`'other'` 不允许写入 overrides。
- `_clean_char_assignments` 会去重、忽略空值、忽略 `'other'` override，并把同时出现在 overrides 与 ungrouped 的 key 从 ungrouped 中剔除。
- 重命名文件夹时 `rename_folder_references` 同步替换所有键末尾的旧文件夹名。

---

## 4. 后端实现细节

### 4.1 新增文件

| 文件 | 职责 |
| --- | --- |
| `studio/core/mod_library/prefs.py` | `library-prefs.json`：忽略名单、自定义分组、角色分组覆盖、重命名引用同步 |
| `studio/core/mod_library/trash.py` | EFF 回收站：移入/列表/恢复/彻底删除 |
| `studio/core/mod_library/rename.py` | 文件夹名校验、安全重命名、插件状态同步 |

### 4.2 修改文件

- `studio/core/mod_library/scanner.py`：`scan_eff_library(..., data_root=)`；跳过忽略目录；返回 `ignored_folders`。
- `studio/core/mod_library/activation.py`：激活/停用/归档/删除/互斥循环加入忽略目录保护；新增可选 `data_root` 参数。
- `studio/core/mod_library/service.py`：把 `ctx.data_root` 传给扫描。
- `studio/core/mod_library/manager.py`：导出新模块函数。
- `studio/ecosystems/eff/adapter.py`：传递 `ctx.data_root`。
- `studio/server/methods/library.py`：新增/扩展 RPC：
  - `library.rename`
  - `library.trash.list`
  - `library.restore`
  - `library.purge`
  - `library.ignore`
  - `library.unignore`
  - `library.groups.list`（返回 `groups` + `char_assignments`）
  - `library.groups.save`（接收 `groups` + 可选 `char_assignments`）
  - `library.delete` 默认走回收站，支持 `permanent: true`
- `locales/studio/zh-CN.json` / `en-US.json`：新增 `library.errors.ignored_mod/ignored_target/rename_exists/rename_failed/rename_invalid/trash_conflict/trash_not_found`。
- `tests/test_mod_library.py`：新增忽略名单、回收站、重命名/分组、charAssignments 测试，共 9 个用例。
- `tests/test_rpc_contract.py`：`EXPECTED_METHODS` 加入 8 个新 RPC。

---

## 5. 前端实现细节

### 5.1 主要文件

| 文件 | 改动 |
| --- | --- |
| `apps/studio-desktop/src/rpc/schema.ts` | 新 RPC 类型、`LibraryGroup`、`LibraryCharAssignments`、`LibraryTrashItem`、`EffLibraryScanResult.ignored_folders` |
| `pages/library/libraryTypes.ts` | `NormalizedLibraryScan.ignoredFolders` |
| `pages/library/libraryModInfo.ts` | 新增 `modLogicalKey(item)` 导出 |
| `pages/library/useLibraryController.ts` | 忽略/回收站/重命名/封面/分组/角色覆盖状态与动作；`displayCharOf` 优先级；`charStats` 排除自定义分组成员；`handleSaveGroups(next, charAssignments?)` |
| `pages/library/LibraryPage.tsx` | 新对话框接线、`modRowKey` 唯一行 key、列表/网格虚拟化重新 measure、`selectMode` 多选封面 |
| `pages/library/LibraryGridCard.tsx` | 卡片菜单新增 生成封面 / 重命名文件夹 / 分组… / 不再管理（忽略）；多选勾选状态 |
| `pages/library/LibraryListRow.tsx` | 列表行同样新增菜单项与多选 checkbox |
| `pages/library/LibraryToolbar.tsx` | 多选/生成所选封面按钮；角色栏中自定义分组瓦片与新建分组瓦片排在末尾 |
| `pages/library/LibraryDialogs.tsx` | 回收站/忽略名单/重命名/新建分组/管理分组（角色+自定义）/删除确认/封面批量对话框 |
| `pages/library/library.css` | 选择模式、分组瓦片、新建分组瓦片、列表行等样式 |
| `apps/studio-desktop/src/i18n/locales/{zh-CN,en}.json` | 全部新增 UI 文案与错误文案 |

### 5.2 列表重叠修复

- 原因 1：同一文件夹名可能同时存在于 `mods/` 与 `mod_library/`，原列表行 `key={item.id}` 重复；新增 `modRowKey(item) = [ecosystem, id, inActiveDir ? 'mods' : 'library', path].join('|')`，卡片与列表行均使用。
- 原因 2：筛选切换后虚拟列表缓存测量前缀可能过期；列表 `useVirtualizer` 增加 `getItemKey`，并在 `ctl.filtered` 变化时调用 `measure()` 且把 `listScrollTop` 重置为 0；网格虚拟化也在 `ctl.filtered` 变化时 `measure()`。

### 5.3 关键 UI 交互

- 左侧角色栏：
  - 头像模式：`全部` → 角色头像 → 自定义分组瓦片 → `＋ 新建分组` 瓦片；
  - 列表模式：`全部干员` → 角色列表 → 自定义分组项 → `新建分组 ＋`；
  - 选择自定义分组时清空角色筛选，选择角色时清空自定义分组筛选。
- 管理分组对话框：
  - 顶部标题「管理分组」；
  - 角色分组区（仅无 `targetKey` 时）；
  - 自定义分组区；
  - 成员搜索框复用一个 `memberSearch` 状态，展开新分组时清空；
  - 保存时同时提交 `groups` 与 `charAssignments`，并过滤掉已属于自定义分组的 override/ungrouped 键。

---

## 6. eff-switcher 1.6 扫描排除名单移植

### 6.1 与 1.5 修改版的关系

- 1.5 修改版源码：`F:\Steam\game\Mods\tool\eff-switcher-src`（版本头 `1.1.6`），含内置 `EndfieldKatsu-Live` / `.Katsu-Live*` 排除 + `exclude=` 配置。
- 1.6 仓库插件：`plugins/eff-mod-switcher/`（`SWITCHER_VERSION = 1.2.0`），原无排除功能。
- 采用按功能点定向移植，不整目录覆盖（1.6 多出 `switcher_panel.*`、`switcher_ui_panel.cpp`、`preview_main.cpp`、`test_core.cpp` 等）。

### 6.2 移植内容

- `src/switcher_core.h`：声明 `IsExcludedFolderName(const std::wstring&)`、`SetScanExclusions(std::vector<std::wstring>)`。
- `src/switcher_manager_scan.cpp`：
  - 大小写不敏感 glob（`*` / `?`）；
  - `SetScanExclusions` 清理首尾空白并写入；
  - `ScanLocked()` 与 `ReconcileLibraryPlacementLocked()` 跳过命中目录；
  - **没有**硬编码第三方目录名。
- `src/eff_mod_switcher.cpp`：`LoadConfig` 解析多行 `exclude=`（逗号/分号/竖线分隔），调用 `SetScanExclusions`；生成默认 ini 时附注释示例。
- `src/switcher_manager_activation.cpp`：`SelectMod` 拒绝命中目录；全局停用/恢复循环跳过命中目录（恢复时写日志）。
- `src/switcher_manager_files.cpp`：`SetInisLiveLocked`、`MoveFolderLocked`、`SetManagedMarkerLocked` 对命中目录直接返回，保证不修改其 `mod.ini`、不移动、不写 `.eff_managed`。
- `src/test_core.cpp`：新增 `RunExclusionTests`，覆盖无内置默认、大小写、`*`/`?`、扫描跳过、`.eff_managed` 不写入、全局停用不触碰、`SelectMod` 拒绝、清空后恢复。
- `plugins/eff-mod-switcher/README.md`：新增「扫描排除名单（`exclude=`）」说明。

### 6.3 本机构建方式

本机没有 Visual Studio `vcvars64.bat`，使用 1.5 目录附带 MinGW 工具链（`F:\Steam\game\Mods\tool\eff-switcher-src\toolchain\winlibs\mingw64\bin`）按 `build_mingw.sh` 的源文件列表手工编译/链接：

- 产物：`plugins/eff-mod-switcher/bin/eff_mod_switcher.dll`、`preview.exe`、`test_core.exe`、`test_manifest.exe`
- 结果：`test_core.exe` **111 passed, 0 failed**；`test_manifest.exe` 通过
- 正式发布仍走 `plugins/eff-mod-switcher/build.bat`（MSVC，GitHub Actions Windows runner 会执行）。

---

## 7. 本机配置变更

- 游戏插件目录：`F:\Steam\game\Arknights Endfield\plugin`
- `eff_mod_switcher.ini`：
  - 注释更新为“本机忽略名单配置，非内建”；
  - `exclude=EndfieldKatsu-Live,.Katsu-Live*`
- Studio 数据目录：`F:\Steam\game\Endfield-Studio\data`（由 `%APPDATA%\Endfield-Studio\data-root.json` 指向）
  - `library-prefs.json` 写入 plugin key `f:/steam/game/arknights endfield/plugin`，`ignoredFolders` 初始为 `["EndfieldKatsu-Live", ".Katsu-Live*"]`；后续用户可在 UI「忽略名单」继续增删。

---

## 8. 版本与 Release 记录

所有版本提交/标签位于 fork `lantinxin/Endfield-Studio`（`main`）。

| 版本 | 修复/功能提交 | release 提交 | GitHub Actions run | 结果 |
| --- | --- | --- | --- | --- |
| v1.6.3 | `19a0371` feat(mod-library) | `cc639ba` | [51932619639](https://github.com/lantinxin/Endfield-Studio/actions/runs/51932619639) | success，3 assets |
| v1.6.4 | `efd697d` fix 分组瓦片/列表重叠 | `ba7ab08` | [51938039214](https://github.com/lantinxin/Endfield-Studio/actions/runs/51938039214) | success，3 assets |
| v1.6.5 | `ac3d563` 末尾排序/新建分组/成员与删除 | `994b162` | [51945465102](https://github.com/lantinxin/Endfield-Studio/actions/runs/51945465102) | success，3 assets |
| v1.6.6 | `9bf4a95` 自定义分组覆盖自动分组 | `2bed118` | [51966581150](https://github.com/lantinxin/Endfield-Studio/actions/runs/51966581150) | success，3 assets |
| v1.6.7 | `1905493` 角色分组纳入管理/成员移入移出 | `fdbeed9` | [51970495987](https://github.com/lantinxin/Endfield-Studio/actions/runs/51970495987) | 文档编写时 in_progress；发布页见下 |

- Release 页面：https://github.com/lantinxin/Endfield-Studio/releases
- 每个 Release 资产：
  - `Endfield-Studio-Installer-v<ver>-win64.exe`
  - `Endfield-Studio-v<ver>-win64-tauri.zip`
  - `eff-mod-switcher-v<ver>-win64.zip`
- 工作流：`.github/workflows/release.yml`（`workflow_dispatch` 输入 `tag_name`，或 `v*` tag 触发）。
- 版本同步：`python scripts/sync_version.py --bump <ver>`，会同步 `studio/version.py`、桌面/安装器 package.json、Tauri conf、Cargo.toml/Cargo.lock；`--check` 用于校验。
- CHANGELOG.md 已按版本追加 1.6.3 ~ 1.6.7 章节，Release notes 由 `python -m studio.core.changelog <tag>` 提取。

---

## 9. 验证记录

### 9.1 已通过的定向验证

- `python -m unittest discover -s tests -p "test_mod_library.py"`：**9/9 通过**
- `tests/test_rpc_contract.py::MethodSurfaceTest::test_registry_matches_contract`：通过
- `python scripts/sync_version.py --check`：通过
- `python scripts/check_i18n.py`：通过（frontend_keys=1841）
- `python scripts/generate_switcher_i18n.py --check`：通过
- `python scripts/generate_blender_preview_i18n.py --check`：通过
- `py -3.13 -m compileall -q studio scripts tests tools`：通过（注意默认 `python` 是 3.10，项目部分 f-string 语法需要 3.13）
- `pnpm --dir apps/studio-desktop run typecheck`：通过
- `pnpm --dir apps/studio-desktop exec vitest run src/pages/library`：**5/5 通过**
- `pnpm --dir apps/studio-desktop run build`：通过
- 插件 MinGW 构建 + `test_core.exe`：**111 passed, 0 failed**；`test_manifest.exe` 通过
- `python scripts/smoke_backend.py` 由 Release workflow 执行通过（v1.6.3 起）

### 9.2 已知的环境/既有失败（与本改动无关）

- 全量 `python -m unittest discover -s tests` 在当前机器使用默认 Python 3.10 时有既有失败（约 9 failures / 70 errors，集中在缺可选依赖或平台相关测试，如 `test_texture_dedupe`、`test_ui_canvas_eval`、`test_ui_panel_extract`、`test_atlas_repack` 等）；定向相关测试均通过。
- `py -3.13` 环境缺少 numpy 等依赖，不适合跑全量单测；仅用于 compileall 门禁。
- 全量 `vitest` 有 1 个既有 `src/viewer/effmesh.test.ts` v7 畸形缓冲用例失败（Node 22 下另有 undici unhandled error），与模组库改动无关。

---

## 10. 已知限制与后续建议

1. 忽略名单、回收站、自定义分组/角色分组管理目前仅 EFF；EFMI/BEM 仍沿用原逻辑（`ecosystem.mods.delete` 仍为永久删除）。
2. 回收站为 Studio 自建目录 `<data_root>/trash/library/eff/`，不是 Windows 系统回收站；未实现清空策略/自动过期。
3. `library-prefs.json` 中 `charAssignments` 与自定义分组成员按逻辑路径 key 保存；重命名文件夹已同步，删除/移入回收站后会留下无害的过期 key（后续可加清理）。
4. 角色分组本身不支持重命名/隐藏/删除（按用户选择的范围：只做成员移入移出与自定义分组覆盖恢复）。
5. 自定义分组“成员”候选目前只列出“不在其他自定义分组中的模组 + 当前成员”；若要把模组从一个自定义分组直接移到另一个自定义分组，需要先在原分组取消勾选再在目标分组勾选（或后续扩展为跨组移动）。
6. 管理分组对话框中的角色分组列表只包含 `mods` 中已出现过的角色；没有任何模组的角色不会出现（无法作为目标，但也没有可移入对象）。
7. `docs/mod-library-optimization-report.md` 即本文档；后续维护请同步更新本文件的实现/版本/验证记录。

---

## 11. 关键文件索引

### 后端

- `studio/core/mod_library/prefs.py`
- `studio/core/mod_library/trash.py`
- `studio/core/mod_library/rename.py`
- `studio/core/mod_library/scanner.py`
- `studio/core/mod_library/activation.py`
- `studio/core/mod_library/service.py`
- `studio/core/mod_library/manager.py`
- `studio/ecosystems/eff/adapter.py`
- `studio/server/methods/library.py`

### 前端

- `apps/studio-desktop/src/rpc/schema.ts`
- `apps/studio-desktop/src/pages/library/useLibraryController.ts`
- `apps/studio-desktop/src/pages/library/LibraryPage.tsx`
- `apps/studio-desktop/src/pages/library/LibraryToolbar.tsx`
- `apps/studio-desktop/src/pages/library/LibraryGridCard.tsx`
- `apps/studio-desktop/src/pages/library/LibraryListRow.tsx`
- `apps/studio-desktop/src/pages/library/LibraryDialogs.tsx`
- `apps/studio-desktop/src/pages/library/libraryTypes.ts`
- `apps/studio-desktop/src/pages/library/libraryModInfo.ts`
- `apps/studio-desktop/src/pages/library/library.css`
- `apps/studio-desktop/src/i18n/locales/zh-CN.json`
- `apps/studio-desktop/src/i18n/locales/en.json`

### 插件

- `plugins/eff-mod-switcher/src/switcher_core.h`
- `plugins/eff-mod-switcher/src/switcher_manager_scan.cpp`
- `plugins/eff-mod-switcher/src/switcher_manager_activation.cpp`
- `plugins/eff-mod-switcher/src/switcher_manager_files.cpp`
- `plugins/eff-mod-switcher/src/eff_mod_switcher.cpp`
- `plugins/eff-mod-switcher/src/test_core.cpp`
- `plugins/eff-mod-switcher/README.md`

### 测试与本地化

- `tests/test_mod_library.py`
- `tests/test_rpc_contract.py`
- `locales/studio/zh-CN.json`
- `locales/studio/en-US.json`
- `CHANGELOG.md`

---

## 12. 交接说明

- 本机工作区：`F:\Steam\game\Mods\tool\Endfield-Studio-main`（非 git 仓库，用于开发/测试）。
- 推送用 git clone：`F:\Steam\game\Mods\tool\Endfield-Studio-git`（fork `lantinxin/Endfield-Studio` 的本地 clone，remote 指向 fork；push 时使用本机 User 环境变量 `GITHUB_TOKEN`）。
- 本机已安装版本位于 `F:\Steam\game\Endfield-Studio`（2026-12-26 文档编写时为旧版 1.6.1，需从 Releases 下载 v1.6.7 安装器覆盖升级）。
- 发布新版本步骤：
  1. 在 workspace 完成代码与测试；
  2. 把改动文件同步到 clone，`python scripts/sync_version.py --bump X.Y.Z`；
  3. 更新 `CHANGELOG.md`；
  4. `git add` + 分提交 + `git tag -a vX.Y.Z -m vX.Y.Z`；
  5. `git push <token-url> main` 与 tag；
  6. `POST /repos/lantinxin/Endfield-Studio/actions/workflows/release.yml/dispatches`，body `{ref:"main", inputs:{tag_name:"vX.Y.Z"}}`；
  7. 等待 run 成功，在 Releases 页面确认 3 个资产。

---

## 13. 上游 PR 记录（2026-12-27）

- **PR**：https://github.com/Arborsm/Endfield-Studio/pull/15
- **标题**：`feat(eff): EFF 模组库管理增强与 eff_mod_switcher 扫描排除名单`
- **状态**：open
- **分支**：`lantinxin:pr/mod-library-management` → `Arborsm/Endfield-Studio:main`
- **基线**：上游 `main` `83a5cf0`（v1.6.2）
- **PR 提交**：`f0e7d22`（单提交）
- **文件规模**：33 files changed，+3462 / -81

### 13.1 PR 内容（仅通用改动）

- EFF 忽略名单（`library-prefs.json`，不内置第三方目录名）
- `data/trash` 回收站式删除
- 模组文件夹重命名及引用同步
- 单条/多选生成封面
- 自定义分组 + 角色分组管理（成员移入移出、删除分组、自定义分组覆盖自动角色分组）
- 列表虚拟化重叠修复
- `eff_mod_switcher` 1.6 的 `exclude=` 扫描排除名单移植
- 相关 i18n、README、RPC 契约测试、单元测试

### 13.2 PR 中已排除 / 清理的内容

- 不包含本机交接报告 `docs/mod-library-optimization-report.md`（PR 文件列表中 0 个）。
- 不包含 v1.6.3–v1.6.7 的版本 bump / release 提交；`studio/version.py`、桌面/安装器版本文件保持上游 `1.6.2`。
- `CHANGELOG.md` 仅添加 `[Unreleased]` 条目（PR 描述与文件均未提版本 bump / release）。
- 测试 fixture 与 `plugins/eff-mod-switcher/README.md` 中的 `EndfieldKatsu*` 示例已替换为通用 `ExternalTool*` 名称。
- 审视时修复了重命名同步的一个大小写 bug：Windows 风格逻辑 key（`eff:f:/...`）在重命名后保持小写，POSIX 风格 key 保留新文件夹名大小写；`tests/test_mod_library.py` 已补对应断言。该修复在 PR 分支与当前 workspace 中，未包含在 fork `v1.6.7` release tag 中。

### 13.3 PR 分支验证

- `python -m unittest discover -s tests -p "test_mod_library.py"`：9/9
- `python -m unittest tests.test_rpc_contract.MethodSurfaceTest.test_registry_matches_contract`：通过
- `python scripts/sync_version.py --check`：通过
- `python scripts/check_i18n.py`：通过
- `py -3.13 -m compileall -q studio scripts tests tools`：通过
- `pnpm --dir apps/studio-desktop run typecheck`：通过
- `pnpm --dir apps/studio-desktop exec vitest run src/pages/library`：5/5
- `pnpm --dir apps/studio-desktop run build`：通过
- `plugins/eff-mod-switcher`（MinGW 构建）`test_core.exe`：111 passed, 0 failed；`test_manifest.exe`：通过

### 13.4 PR CI 状态

- 2026-12-27 检查时：CI Check run `51980756314` 状态为 `completed / action_required`（首次贡献需要上游维护者批准后才会实际运行）。
- 链接：https://github.com/Arborsm/Endfield-Studio/actions/runs/51980756314
