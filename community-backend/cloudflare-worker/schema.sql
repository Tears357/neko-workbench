CREATE TABLE IF NOT EXISTS recipes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  target_family TEXT NOT NULL DEFAULT 'krea2',
  base_model TEXT,
  description TEXT NOT NULL DEFAULT '',
  items_json TEXT NOT NULL,
  sample_prompt TEXT,
  group_name TEXT DEFAULT '社区投稿',
  author TEXT NOT NULL DEFAULT '匿名猫友',
  tags_json TEXT DEFAULT '[]',
  preview_key TEXT,
  workflow_hint TEXT,
  nsfw INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'approved',
  likes INTEGER NOT NULL DEFAULT 0,
  downloads INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_recipes_status_created ON recipes (status, created_at DESC);
