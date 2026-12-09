# 社区大厅索引说明（Community Hall）

本目录用于托管 **猫猫工作台（v1.1.0+ / v1.2.6+）** 左侧独立 **「社区」** 页面在线拉取的公开分享索引 `recipes/index.json`，支持三类社区内容：

- `recipe`（默认，可省略 `entryKind`）：LoRA 配方方案
- `workflow`：已脱敏 ComfyUI 工作流（`.json` 文件存放于 `recipes/workflows/`）
- `prompt`：提示词模板、光影 / 构图 / 画风风格预设（`promptKind: "preset" | "template"`）

## 索引字段规范

`recipes/index.json` 顶层包含 `entries` 数组，典型格式如下：

```json
{
  "id": "unique-entry-id",
  "entryKind": "recipe",
  "name": "方案 / 工作流 / 预设名称",
  "targetFamily": "krea2",
  "group": "分组名称",
  "author": "作者昵称",
  "baseModel": "推荐底模文件名.safetensors",
  "description": "适用场景与调参建议",
  "previewUrl": "recipes/previews/example.webp",
  "workflowUrl": "recipes/workflows/example.json",
  "workflowCategory": "txt2img",
  "promptKind": "preset",
  "promptCategory": "光影风格",
  "tags": ["标签1", "标签2"],
  "items": [
    { "index": 1, "lora": "子目录/first_lora.safetensors", "strength": 0.6 }
  ],
  "samplePrompt": "可选示例提示词或预设正文",
  "negativePrompt": "可选配套负向提示词"
}
```

## 注意事项

1. `items` 数组顺序即为工作台内置编译器的 **真实 LoRA 串联执行顺序**（`#1 → #N`）。
2. `previewUrl` 与 `workflowUrl` 支持仓库相对路径（如 `recipes/previews/demo.webp`、`recipes/workflows/demo.json`）或完整 `https://` 地址。
3. 公开索引严禁包含个人本地绝对路径、非授权模型权重文件或未脱敏敏感内容。
