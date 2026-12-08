# 猫猫工作台 · 社区方案大厅自建后端模板（Cloudflare Workers + D1 + R2）

如果你买了自己的域名并绑定 Cloudflare，按下面 4 步即可在 10 分钟内搭建一个**群友免登录、带预览图上传与点赞统计**的社区方案大厅 API（个人小群用量基本落在 Cloudflare 免费额度内）。

## 部署步骤

1. 安装并登录 Wrangler CLI：
   ```bash
   npm install -g wrangler
   wrangler login
   ```
2. 创建 D1 数据库与 R2 存储桶：
   ```bash
   wrangler d1 create neko_recipe_hall
   wrangler r2 bucket create neko-recipe-previews
   ```
   将终端输出里的 `database_id` 填回 `wrangler.toml`。
3. 初始化数据表：
   ```bash
   wrangler d1 execute neko_recipe_hall --remote --file=./schema.sql
   ```
4. 设置管理员审核密钥（**必须配置**，未设置时 `/api/admin/*` 默认返回 `403` 禁止访问，防止普通用户调用审核接口），以及可选的投稿口令（不设则允许群友免登录直传投稿）：
   ```bash
   wrangler secret put ADMIN_TOKEN
   # （可选）若只允许带口令的人投稿：
   # wrangler secret put SUBMIT_TOKEN
   ```
   然后发布 Worker：
   ```bash
   wrangler deploy
   ```
5. 在 Cloudflare Dashboard 给该 Worker 绑定你自己的自定义域名（例如 `https://hall.example.com`），接着在猫猫工作台「设置 -> 社区方案大厅数据源」或「方案 -> 社区方案大厅」填入该地址即可生效。
