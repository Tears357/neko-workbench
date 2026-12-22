# 猫猫工作台 词库资源包 & 提示词预设包 制作与打包规范

本规范说明如何为 **猫猫工作台 (`neko-workbench`)** 制作可复用的 **SQLite 词库资源包 (`.db`)** 与 **JSON 提示词预设包 (`.json`)**，方便创作者与社区分享、挂载与维护。

## 1. 两种格式怎么选？

| 格式 | 适用场景 | 推荐条目数 | 挂载 / 导入入口 | 存放位置 |
| --- | --- | --- | --- | --- |
| **JSON 预设包 (`.json`)** | 轻量个人预设、模板、群友分享合集 | ≤ 2,000 条（单次上限） | `创作` → `词库·预设` → `预设/模板` → `导入文件` | 写入 `%APPDATA%\neko-workbench\user-prompt-library.json` |
| **SQLite 词库包 (`.db`)** | 大型角色库、画师库、标签库、海量预设/模板合集 | 任意规模（推荐 1,000 ～ 500,000+ 条） | `工坊` → `导入资源包 / 挂载词库`，或 `创作` → `词库·预设` → `挂载词库包 (.db)` | 只读外部挂载，不拷贝进工作台仓库 |

> **性能提示**：`user-prompt-library.json` 会在打开抽屉时整份读入前端内存，请勿往 JSON 中塞入几万条大包数据；单次导入超过 `2000` 条时，工作台会自动拦截并提示改用 `.db` 打包挂载。

---

## 2. SQLite 词库包 (`.db`) 表结构规范

工作台以 **只读模式 (`?mode=ro`, `PRAGMA query_only=ON`, `PRAGMA trusted_schema=OFF`)** 打开外部 SQLite 词库，支持标准 **Unified Library (`items` + `meta`)** 结构。

### 2.1 `items` 表 DDL

```sql
CREATE TABLE IF NOT EXISTS items (
  id          TEXT PRIMARY KEY,          -- 全局唯一条目 ID（建议 "<lib_type>:<slug>" 或序号）
  lib_type    TEXT NOT NULL,             -- 素材类型，见 2.3 节枚举
  category    TEXT NOT NULL DEFAULT '',  -- 二级分类名（界面左侧分类栏展示）
  name        TEXT NOT NULL,             -- 显示标题（中/日/英均可）
  value       TEXT NOT NULL,             -- 实际插入的正向提示词 / Tag
  alias       TEXT NOT NULL DEFAULT '',  -- 搜索别名、拼音首字母、简短说明
  series      TEXT NOT NULL DEFAULT '',  -- 角色所属作品 / 系列名（非角色可留空）
  rating      TEXT NOT NULL DEFAULT 'sfw', -- 分级：sfw / ecchi / r18 / r18g
  thumb_rel   TEXT,                      -- 可选缩略图相对路径（相对于媒体目录，禁止绝对路径）
  popularity  INTEGER NOT NULL DEFAULT 0, -- 排序权重（数值越大越靠前）
  source      TEXT NOT NULL DEFAULT ''   -- 来源署名 / 资源包名
);

CREATE INDEX IF NOT EXISTS idx_items_type_rating_pop
  ON items (lib_type, rating, popularity DESC);
CREATE INDEX IF NOT EXISTS idx_items_category
  ON items (category);
CREATE INDEX IF NOT EXISTS idx_items_rating
  ON items (rating);
```

### 2.2 `meta` 表 DDL（可选但强烈推荐）

提供 `meta` 表后，工作台打开时可 **O(1) 瞬时读取统计信息**，避免对几十万行执行全表 `GROUP BY`。

```sql
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
```

推荐写入以下键：

| `key` | 示例 `value` | 说明 |
| --- | --- | --- |
| `schema_version` | `"1"` | 规范版本号 |
| `pack_name` | `"示例资源包"` | 资源包显示名 |
| `total_items` | `"18"` | `items` 总行数 |
| `type_counts` | `{"character":2,"artist":2,...}` | JSON 对象，按 `lib_type` 统计 |
| `rating_counts` | `{"sfw":18}` | JSON 对象，按 `rating` 统计 |

### 2.3 `lib_type` 标准枚举（共 9 种）

| `lib_type` | 界面分类 | 说明 |
| --- | --- | --- |
| `character` | 角色库 | 角色英文名 + 常用外观特征词（如 `amiya (arknights), brown hair, ...`） |
| `artist` | 画师库 | 画师 Tag（如 `some_artist`） |
| `tag` | 标签库 | 通用画质、表情、天气、配饰、道具标签 |
| `pose` | 姿势库 | 动作与动态词 |
| `outfit` | 衣装库 | 服饰与穿搭词 |
| `stage` | 光影/舞台 | 背景场景、建筑、世界观舞台 |
| `lighting` | 光影/舞台 | 布光、色温、氛围光 |
| `style` | 画风库 | 艺术媒介、渲染风格、画面笔触 |
| `prompt_scene` | 工作台预设/模板 | 完整长文提示词或可叠加词组预设（同时在 `词库·预设` 外挂源中展示） |

### 2.4 `rating` 分级枚举

- `sfw`：全年龄日常、风景、插画内容（默认展示）。
- `ecchi`：微露/擦边时尚向内容（需切换到「擦边微露」或更高档位）。
- `r18`：成人向内容（需用户在隐私模式中主动解锁并切到「全部混抽」或「NSFW」）。
- `r18g`：暗黑幻想 / 战损 / 哥特氛围词（默认关闭）。

### 2.5 缩略图 `thumb_rel` 安全规则

- 必须使用 **相对路径**（如 `outfits/linen_dress.webp`），并使用正斜杠 `/`。
- **严禁** 写入盘符路径（如 `C:\...`）、`..` 越级路径或外部远程 HTTP 链接。
- 工作台会自动将合法的 `thumb_rel` 映射到挂载目录对应的 `library-media/` 下并用安全协议 `neko-media://file/` 加载。

---

## 3. JSON 预设包 (`.json`) 格式规范

用于 `创作` → `词库·预设` → `预设/模板` → `导入文件`（同时兼容 `.txt` / `.md` 单文件多选导入）。

支持以下任意一种顶层结构：
- 对象容器：`{ "version": 1, "entries": [ ... ] }`（导出默认格式）
- 分组容器：`{ "presets": [ ... ], "templates": [ ... ] }`
- 通用列表：`{ "items": [ ... ] }` / `{ "data": [ ... ] }` / 直接顶层数组 `[ ... ]`

单条字段说明：

| 字段 | 必填 | 类型 | 说明 |
| --- | --- | --- | --- |
| `kind` | 否 | `"preset"` \| `"template"` | `preset` 为可叠加词组预设，`template` 为完整/长文模板 |
| `name` | 是 | `string` | 卡片标题（兼容 `title`） |
| `cat` | 否 | `string` | 分类名（兼容 `category`，默认 `我的自定义`） |
| `tags` | 是 | `string` | 正向提示词内容（兼容 `prompt` / `positive` / `text` / `value`） |
| `negative` | 否 | `string` | 配套负向提示词（兼容 `neg` / `negativePrompt`） |
| `desc` | 否 | `string` | 简介备注（兼容 `description`） |
| `ratio` | 否 | `string` | 推荐画幅，如 `16:9` / `3:4` |
| `author` | 否 | `string` | 作者 / 来源署名 |
| `isNsfw` | 否 | `boolean` | 是否归入默认锁定的 NSFW 板块（未填时若 `rating` 为 `"r18"`/`"nsfw"` 会自动识别） |
| `format` | 否 | `"tags"` \| `"structured"` | 留空时自动检测（含换行或 `【` 视为 `structured`） |

---

## 4. 合规与发布红线

制作并分享任何公开资源包前，请务必确认：
1. 不包含任何个人本地绝对路径、账号凭据或隐私文件。
2. 不包含未经授权或违反开源协议的第三方代码与闭源数据库。
3. 不包含任何未成年人相关不当内容、非自愿伤害或违法违规条目。
4. 仅在工作台外部独立目录存放与分发 `.db` 文件，不提交到公开源码仓库。

---

## 5. 快速构建与校验步骤

本目录已附带可直接运行的零依赖样例文件：
- `sample-presets.json`：6 条全年龄示例预设（3 条 `preset` + 3 条 `template`）。
- `sample-library-source.json`：18 条全年龄示例素材，完整覆盖全部 9 种 `lib_type`。
- `build_sample_db.py`：标准 SQLite 构建脚本（仅使用 Python 标准库）。

构建命令：

```powershell
python build_sample_db.py --input sample-library-source.json --output sample-library.db --pack-name "猫猫工作台样例词库"
```

构建后脚本会自动执行 `PRAGMA integrity_check`，输出应为 `ok`。
完成后即可在工作台测试挂载：
1. `工坊` → `导入资源包 / 挂载词库` → 选择 `sample-library.db`。
2. `创作` → `词库·预设` → `预设` → `挂载词库包 (.db)` → 切换 `外挂词库包 (2)` 分页浏览与一键套用。
3. `创作` → `词库·预设` → `预设` → `导入文件` → 选择 `sample-presets.json` 导入 6 条示例预设/模板。
