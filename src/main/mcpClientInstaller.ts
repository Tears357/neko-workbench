import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AgentClientId,
  AgentClientInstallResult,
  AgentClientStatus,
  McpServerInfo
} from '../shared/types';

const DSH_BLOCK_START = '# >>> neko-workbench-mcp >>>';
const DSH_BLOCK_END = '# <<< neko-workbench-mcp <<<';
const MCP_SERVER_KEY = 'neko-workbench';
const DSH_SERVER_NAME = 'neko_workbench';

function getHomeDir(): string {
  return os.homedir();
}

function getAppDataDir(): string {
  return process.env.APPDATA || path.join(getHomeDir(), 'AppData', 'Roaming');
}

function getDshRoot(): string {
  return path.join(getHomeDir(), '.dsh');
}

function getDshPatchPath(): string {
  return path.join(getDshRoot(), 'profiles', 'desktop', 'cordis.patch.yml');
}

function getDshSkillPath(): string {
  return path.join(getDshRoot(), 'skills', 'neko-workbench', 'SKILL.md');
}

export function buildDshYamlSnippet(port: number): string {
  return [
    DSH_BLOCK_START,
    '- insert:',
    '    - id: neko-workbench-mcp',
    "      name: '@deepseek-ai/dsh-mcp-client'",
    '      config:',
    `        serverName: ${DSH_SERVER_NAME}`,
    '        transport: streamable-http',
    `        url: http://127.0.0.1:${port}/mcp`,
    '        failOnStartupError: false',
    '        reconnect:',
    '          enabled: true',
    DSH_BLOCK_END
  ].join('\n');
}

export function buildCodexTomlSnippet(port: number): string {
  return [
    DSH_BLOCK_START,
    `[mcp_servers.${DSH_SERVER_NAME}]`,
    `url = "http://127.0.0.1:${port}/mcp"`,
    DSH_BLOCK_END
  ].join('\n');
}

function getCodexRoot(): string {
  return path.join(getHomeDir(), '.codex');
}

function getCodexConfigPath(): string {
  return path.join(getCodexRoot(), 'config.toml');
}

function getCodexSkillPath(): string {
  return path.join(getCodexRoot(), 'skills', 'neko-workbench', 'SKILL.md');
}

function buildGrokBotManualJson(port: number): string {
  return JSON.stringify(
    {
      mcpServers: {
        [MCP_SERVER_KEY]: {
          type: 'http',
          url: `http://127.0.0.1:${port}/mcp`,
          executionTarget: 'desktop'
        }
      }
    },
    null,
    2
  );
}

function buildGrokBotStdioJson(info?: McpServerInfo): string {
  return JSON.stringify(
    {
      mcpServers: {
        [MCP_SERVER_KEY]: {
          type: 'stdio',
          command: info?.stdioCommand || 'node',
          args: info?.stdioArgs || [],
          env: info?.stdioEnv || {},
          executionTarget: 'desktop'
        }
      }
    },
    null,
    2
  );
}

export function buildDshSkillMarkdown(port: number): string {
  return [
    '---',
    'name: neko-workbench',
    'description: "驱动本地 猫猫工作台 MCP（mcp__neko_workbench__*）：检索 LoRA 目录与配方、调用 33 套结构化母题模板与词库、按单变量闭环自调试出图并沉淀配方"',
    'whenToUse: "当用户要求画图、改图、测试 LoRA 权重组合、套用版面志/海报合并式/双人拼心/构图参数法模板、反推图片画风，或让工作台出图并复盘时"',
    '---',
    '',
    '# 猫猫工作台（Neko Workbench）闭环调试指南',
    '',
    `工作台默认在本机 \`http://127.0.0.1:${port}/mcp\` 暴露 \`mcp__${DSH_SERVER_NAME}__*\` 工具集。调用前若工具返回未连接，请提示用户先启动「猫猫工作台」。`,
    '',
    '## 一、标准自调试闭环（五步）',
    '',
    '1. **查状态与后端**：调用 `workbench_status` 确认 ComfyUI 状态；若为 `stopped`，先调用 `comfy_control({ action: "start" })` 或 `attach`。',
    '2. **选工作流预设**：调用 `list_presets`（可按 `category` 过滤 `txt2img` / `img2img` / `edit` / `video` / `moss`）拿到 `presetId`，再用 `inspect_workflow` 检查节点控件与 `missingModels`。',
    '3. **查 LoRA 与母题模板**：',
    '   - 调用 `list_loras_and_recipes` 查看所有可用 LoRA 的编号（`#index`）、相对路径、推荐权重区间（`minWeight`–`maxWeight`）、触发词（`triggerWords`）、注意事项（`warning`）与互斥组（`exclusiveGroup`），以及已沉淀的完整配方（`recipeId`）。',
    '   - 调用 `search_prompt_forge({ kind: "templates" })` 获取 33 套内置模板（含 21 套版面志 F 式、海报合并式、P 族、双人拼心、构图参数法结构化模板与 12 套经典配方），或按 `tags` / `characters` / `presets` 检索词条。',
    '   - 也可调用 `k2_search_editorial` 与 `k2_build_prompt` 检索角色/母题/服装并装配原味 K2 长文；`generate_image` 与 `ui_push_state` 均支持传入 `k2Editorial` 对象参数。',
    '4. **单变量出图调试（固定 seed）**：',
    '   - 调用 `generate_image`，可直接传入：`presetId`、`templateId`（支持 `templateMode: "prepend" | "append" | "replace"`）、`positivePrompt`、`loras`（支持 `#编号`、文件名关键词或完整路径）、`loraMode: "merge" | "replace"`、`autoTriggerWords: true`、`seed`、`steps`、`cfg`、`syncToUi: true`。',
    '   - **铁律**：每轮微调只改一个变量（只调某一支 LoRA 权重、只换一个模板或只改一处构图/光影描写），保持 `seed` 不变，方便对比效果。',
    '5. **看图复盘与沉淀配方**：',
    '   - 拿到返回的 `outputs[0].fullPath` 后，使用视觉能力直接看图验收构图、占比、字层与材质，或调用 `interrogate_image` 反推校对。',
    '   - 调试出满意组合后，调用 `save_lora_recipe` 保存为工作台自定义配方，方便后续一键复用。',
    '',
    '## 二、常用组合技巧',
    '',
    '- **直接按编号挂 LoRA**：`loras: [{ lora: "#3", strength: 0.7 }, { lora: "#12", strength: 0.5 }]`，`loraMode: "replace"` 可先清空旧 LoRA 槽位再只启用这几支。',
    '- **套用结构化模板 + 角色替换**：先用 `search_prompt_forge({ kind: "templates", query: "F-1" })` 读出正文结构，替换【人】或【背景】段落后传入 `positivePrompt`，或直接传 `templateId` + `autoTriggerWords: true`。',
    '- **长耗时任务与超时恢复**：跑 4K 精修或视频长任务时可传 `wait: false`，再调用 `get_generation_status({ promptId })` 查看队列状态与出图路径，切勿重复提交；若提示超时也可直接用 `get_generation_status` 接力取回成片。',
    '- **同步到桌面界面**：在 `generate_image` 传入 `syncToUi: true`，或单独调用 `ui_push_state`，即可把当前调试的提示词与 LoRA 组合实时推到工作台界面展示。',
    ''
  ].join('\n');
}

function makeBackup(filePath: string): string | undefined {
  if (!fs.existsSync(filePath)) return undefined;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = `${filePath}.bak-neko-${stamp}`;
  fs.copyFileSync(filePath, backupPath);
  return backupPath;
}

function readJsonObjectSafe(filePath: string): Record<string, any> {
  if (!fs.existsSync(filePath)) return {};
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  if (!raw) return {};
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Expected JSON object in ${filePath}`);
  }
  return parsed as Record<string, any>;
}

function writeJsonFormatted(filePath: string, data: Record<string, any>): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function isJsonClientInstalled(filePath: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  try {
    const data = readJsonObjectSafe(filePath);
    return Boolean(data.mcpServers && typeof data.mcpServers === 'object' && data.mcpServers[MCP_SERVER_KEY]);
  } catch {
    return false;
  }
}

export function detectAgentClients(port: number, info?: McpServerInfo): AgentClientStatus[] {
  const home = getHomeDir();
  const appData = getAppDataDir();

  const dshRoot = getDshRoot();
  const dshPatchPath = getDshPatchPath();
  const dshSkillPath = getDshSkillPath();
  const dshDetected = fs.existsSync(dshRoot) && fs.existsSync(path.dirname(dshPatchPath));
  let dshInstalled = false;
  if (fs.existsSync(dshPatchPath)) {
    const yml = fs.readFileSync(dshPatchPath, 'utf8');
    dshInstalled = yml.includes('neko-workbench-mcp') || yml.includes(`serverName: ${DSH_SERVER_NAME}`);
  }
  const dshSkillInstalled = fs.existsSync(dshSkillPath);

  const codexRoot = getCodexRoot();
  const codexConfigPath = getCodexConfigPath();
  const codexSkillPath = getCodexSkillPath();
  const codexDetected = fs.existsSync(codexRoot);
  let codexInstalled = false;
  if (fs.existsSync(codexConfigPath)) {
    const toml = fs.readFileSync(codexConfigPath, 'utf8');
    codexInstalled =
      toml.includes(DSH_BLOCK_START) ||
      /^\s*\[mcp_servers\.(?:neko_workbench|"neko-workbench"|'neko-workbench')\]/m.test(toml);
  }
  const codexSkillInstalled = fs.existsSync(codexSkillPath);

  const grokBotDetected =
    fs.existsSync(path.join(home, '.grokbot')) || fs.existsSync(path.join(appData, 'Grok Bot'));

  const claudeCodePath = path.join(home, '.claude.json');
  const cursorPath = path.join(home, '.cursor', 'mcp.json');
  const claudeDesktopPath = path.join(appData, 'Claude', 'claude_desktop_config.json');

  return [
    {
      id: 'dsh',
      name: 'DeepSeek Harness (DSH)',
      description: '写入桌面配置 cordis.patch.yml（Streamable HTTP）并安装 neko-workbench 闭环调试技能',
      transport: 'streamable-http',
      configPath: dshPatchPath,
      skillPath: dshSkillPath,
      detected: dshDetected,
      installed: dshInstalled,
      skillInstalled: dshSkillInstalled,
      restartHint: '重启 DeepSeek Harness 后即可在对话中直接调用 mcp__neko_workbench__* 工具'
    },
    {
      id: 'codex',
      name: 'OpenAI Codex (CLI / Desktop)',
      description: '写入 ~/.codex/config.toml（Streamable HTTP）并安装 neko-workbench 闭环调试技能',
      transport: 'streamable-http',
      configPath: codexConfigPath,
      skillPath: codexSkillPath,
      detected: codexDetected,
      installed: codexInstalled,
      skillInstalled: codexSkillInstalled,
      restartHint: '重开 Codex CLI / Desktop 会话即可生效'
    },
    {
      id: 'grok-bot',
      name: 'Grok Bot Desktop',
      description: 'Grok Bot 通过账号云端管理 MCP 配置（无本地 mcp.json）；点击复制已含 executionTarget: "desktop" 的配置到 Grok Bot 设置 → MCP 粘贴保存',
      transport: 'streamable-http',
      configPath: path.join(home, '.grokbot', 'settings.json'),
      detected: grokBotDetected,
      installed: false,
      copyOnly: true,
      manualConfigJson: buildGrokBotManualJson(port),
      manualStdioJson: buildGrokBotStdioJson(info),
      restartHint: '打开 Grok Bot 设置 → MCP，粘贴配置并保存即可直连本机工作台'
    },
    {
      id: 'claude-code',
      name: 'Claude Code CLI',
      description: '写入 ~/.claude.json 的 mcpServers（Streamable HTTP）',
      transport: 'streamable-http',
      configPath: claudeCodePath,
      detected: fs.existsSync(claudeCodePath) || fs.existsSync(path.join(home, '.claude')),
      installed: isJsonClientInstalled(claudeCodePath),
      restartHint: '重开 Claude Code 会话即可生效'
    },
    {
      id: 'cursor',
      name: 'Cursor',
      description: '写入 ~/.cursor/mcp.json 的 mcpServers（Streamable HTTP）',
      transport: 'streamable-http',
      configPath: cursorPath,
      detected: fs.existsSync(path.join(home, '.cursor')),
      installed: isJsonClientInstalled(cursorPath),
      restartHint: '在 Cursor MCP 设置中点击刷新或重启 Cursor 即可生效'
    },
    {
      id: 'claude-desktop',
      name: 'Claude Desktop',
      description: '写入 Claude Desktop 配置的 mcpServers（零依赖 Stdio 桥接）',
      transport: 'stdio',
      configPath: claudeDesktopPath,
      detected: fs.existsSync(path.dirname(claudeDesktopPath)),
      installed: isJsonClientInstalled(claudeDesktopPath),
      restartHint: '完全退出并重启 Claude Desktop 即可生效'
    }
  ];
}

function upsertDshBlock(existingContent: string, block: string): string {
  const escapedStart = DSH_BLOCK_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedEnd = DSH_BLOCK_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const blockRe = new RegExp(`${escapedStart}[\\s\\S]*?${escapedEnd}`, 'm');
  if (blockRe.test(existingContent)) {
    return existingContent.replace(blockRe, block);
  }
  const trimmed = existingContent.trimEnd();
  return trimmed ? `${trimmed}\n\n${block}\n` : `${block}\n`;
}

function removeDshBlock(existingContent: string): string {
  const escapedStart = DSH_BLOCK_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedEnd = DSH_BLOCK_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const blockRe = new RegExp(`\\r?\\n?${escapedStart}[\\s\\S]*?${escapedEnd}\\r?\\n?`, 'm');
  return existingContent.replace(blockRe, '\n').trimEnd() + '\n';
}

export function installAgentClient(
  clientId: AgentClientId,
  info: McpServerInfo
): AgentClientInstallResult {
  const clients = detectAgentClients(info.port);
  const target = clients.find((c) => c.id === clientId);
  if (!target) {
    throw new Error(`Unknown agent client: ${clientId}`);
  }

  if (clientId === 'grok-bot') {
    const updated = detectAgentClients(info.port, info).find((c) => c.id === clientId)!;
    return {
      ok: true,
      clientId,
      message: 'Grok Bot 使用云端账号 MCP 配置，请点击「复制桌面直连 JSON」后在 Grok Bot 设置 → MCP 中粘贴保存',
      status: updated
    };
  }

  if (clientId === 'codex') {
    const configPath = getCodexConfigPath();
    const skillPath = getCodexSkillPath();
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    const backupPath = makeBackup(configPath);
    const prev = fs.existsSync(configPath) ? fs.readFileSync(configPath, 'utf8') : '';
    const cleaned = prev.includes(DSH_BLOCK_START)
      ? prev
      : prev.replace(/\r?\n?\[mcp_servers\.(?:neko_workbench|"neko-workbench"|'neko-workbench')\][^\r\n]*(?:\r?\n(?!\s*\[)[^\r\n]*)*/m, '\n');
    const next = upsertDshBlock(cleaned, buildCodexTomlSnippet(info.port));
    fs.writeFileSync(configPath, next, 'utf8');

    fs.mkdirSync(path.dirname(skillPath), { recursive: true });
    fs.writeFileSync(skillPath, buildDshSkillMarkdown(info.port), 'utf8');

    const updated = detectAgentClients(info.port, info).find((c) => c.id === clientId)!;
    return {
      ok: true,
      clientId,
      message: '已接入 OpenAI Codex（config.toml + 闭环调试技能），重开会话即可调用',
      backupPath,
      skillPath,
      status: updated
    };
  }

  if (clientId === 'dsh') {
    const patchPath = getDshPatchPath();
    const skillPath = getDshSkillPath();
    fs.mkdirSync(path.dirname(patchPath), { recursive: true });
    const backupPath = makeBackup(patchPath);
    const prev = fs.existsSync(patchPath) ? fs.readFileSync(patchPath, 'utf8') : '';
    const next = upsertDshBlock(prev, buildDshYamlSnippet(info.port));
    fs.writeFileSync(patchPath, next, 'utf8');

    fs.mkdirSync(path.dirname(skillPath), { recursive: true });
    fs.writeFileSync(skillPath, buildDshSkillMarkdown(info.port), 'utf8');

    const updated = detectAgentClients(info.port, info).find((c) => c.id === clientId)!;
    return {
      ok: true,
      clientId,
      message: '已接入 DeepSeek Harness（MCP 配置 + 闭环调试技能），重启 DSH 即可调用',
      backupPath,
      skillPath,
      status: updated
    };
  }

  const backupPath = makeBackup(target.configPath);
  const json = readJsonObjectSafe(target.configPath);
  const mcpServers =
    json.mcpServers && typeof json.mcpServers === 'object' && !Array.isArray(json.mcpServers)
      ? { ...(json.mcpServers as Record<string, unknown>) }
      : {};

  if (target.transport === 'streamable-http') {
    mcpServers[MCP_SERVER_KEY] =
      clientId === 'claude-code'
        ? { type: 'http', url: info.httpUrl }
        : { url: info.httpUrl };
  } else {
    mcpServers[MCP_SERVER_KEY] = {
      command: info.stdioCommand,
      args: info.stdioArgs,
      env: info.stdioEnv || {}
    };
  }

  json.mcpServers = mcpServers;
  writeJsonFormatted(target.configPath, json);

  const updated = detectAgentClients(info.port, info).find((c) => c.id === clientId)!;
  return {
    ok: true,
    clientId,
    message: `已将工作台 MCP 写入 ${target.name} 配置，${target.restartHint}`,
    backupPath,
    status: updated
  };
}

export function uninstallAgentClient(
  clientId: AgentClientId,
  port: number,
  info?: McpServerInfo
): AgentClientInstallResult {
  const target = detectAgentClients(port, info).find((c) => c.id === clientId);
  if (!target) {
    throw new Error(`Unknown agent client: ${clientId}`);
  }

  if (clientId === 'grok-bot') {
    const updated = detectAgentClients(port, info).find((c) => c.id === clientId)!;
    return {
      ok: true,
      clientId,
      message: 'Grok Bot MCP 配置由云端账号管理，请在 Grok Bot 设置 → MCP 中手动移除',
      status: updated
    };
  }

  if (clientId === 'codex') {
    const configPath = getCodexConfigPath();
    const skillPath = getCodexSkillPath();
    const backupPath = makeBackup(configPath);
    if (fs.existsSync(configPath)) {
      const prev = fs.readFileSync(configPath, 'utf8');
      const next = prev.includes(DSH_BLOCK_START)
        ? removeDshBlock(prev)
        : prev.replace(/\r?\n?\[mcp_servers\.(?:neko_workbench|"neko-workbench"|'neko-workbench')\][^\r\n]*(?:\r?\n(?!\s*\[)[^\r\n]*)*/m, '\n').trimEnd() + '\n';
      fs.writeFileSync(configPath, next, 'utf8');
    }
    if (fs.existsSync(skillPath)) {
      fs.unlinkSync(skillPath);
    }
    const updated = detectAgentClients(port, info).find((c) => c.id === clientId)!;
    return {
      ok: true,
      clientId,
      message: '已从 OpenAI Codex 移除工作台 MCP 与调试技能',
      backupPath,
      status: updated
    };
  }

  if (clientId === 'dsh') {
    const patchPath = getDshPatchPath();
    const skillPath = getDshSkillPath();
    const backupPath = makeBackup(patchPath);
    if (fs.existsSync(patchPath)) {
      const prev = fs.readFileSync(patchPath, 'utf8');
      fs.writeFileSync(patchPath, removeDshBlock(prev), 'utf8');
    }
    if (fs.existsSync(skillPath)) {
      fs.unlinkSync(skillPath);
    }
    const updated = detectAgentClients(port, info).find((c) => c.id === clientId)!;
    return {
      ok: true,
      clientId,
      message: '已从 DeepSeek Harness 移除工作台 MCP 与调试技能',
      backupPath,
      status: updated
    };
  }

  const backupPath = makeBackup(target.configPath);
  if (fs.existsSync(target.configPath)) {
    const json = readJsonObjectSafe(target.configPath);
    if (json.mcpServers && typeof json.mcpServers === 'object' && !Array.isArray(json.mcpServers)) {
      const nextServers = { ...(json.mcpServers as Record<string, unknown>) };
      delete nextServers[MCP_SERVER_KEY];
      json.mcpServers = nextServers;
      writeJsonFormatted(target.configPath, json);
    }
  }

  const updated = detectAgentClients(port, info).find((c) => c.id === clientId)!;
  return {
    ok: true,
    clientId,
    message: `已从 ${target.name} 移除工作台 MCP 配置`,
    backupPath,
    status: updated
  };
}
