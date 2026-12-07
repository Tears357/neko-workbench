# 社区方案大厅索引说明（Recipes Hall）

本目录用于托管 **猫猫工作台（v1.1.0+）**「方案 -> 社区方案大厅」在线拉取的公开配方索引 `recipes/index.json`。

## 索引字段规范

`recipes/index.json` 顶层包含 `entries` 数组，每条配方格式如下：

```json
{
  "id": "unique-recipe-id",
  "name": "方案名称",
  "targetFamily": "krea2",
  "group": "分组名称",
  "author": "作者昵称",
  "baseModel": "推荐底模文件名.safetensors",
  "description": "适用场景与调参建议",
  "previewUrl": "recipes/previews/example.webp",
  "tags": ["标签1", "标签2"],
  "items": [
    { "index": 1, "lora": "子目录/first_lora.safetensors", "strength": 0.6 },
    { "index": 2, "lora": "second_lora.safetensors", "strength": 0.45 }
  ],
  "samplePrompt": "可选示例提示词"
}
```

## 注意事项

1. `items` 数组顺序即为工作台内置编译器的 **真实 LoRA 串联执行顺序**（`#1 → #N`）。
2. `previewUrl` 支持仓库相对路径（如 `recipes/previews/demo.webp`）或完整 `https://` 图片地址。
3. 公开索引严禁包含个人本地绝对路径、非授权模型权重文件或未脱敏敏感内容。
