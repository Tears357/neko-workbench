import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Bot, CheckCircle2, Copy, Cpu, Download, ExternalLink, EyeOff, FolderOpen, Globe, Info, Link2, PackagePlus, Palette, Play, Plug, Plus, RefreshCw, Save, ShieldCheck, Sparkles, Trash2, Upload, Volume2, VolumeX, Wifi, Zap } from 'lucide-react';
import { clearAllWorkflowDrafts } from '../../core/draftStore';
import type {
  AgentClientId,
  AgentClientStatus,
  AppUpdateConfig,
  AppUpdateInfo,
  AppUpdateProgress,
  ComfyConfig,
  ComfyLiveObjectInfo,
  CompletionSoundConfig,
  K2GitHubUpdateInfo,
  K2PluginInstallProgress,
  K2PluginStatus,
  McpServerInfo,
  ModelHubConfig,
  ModelScanResult,
  PrivacyConfig,
  PrivacyMaskMode,
  PrivateAddonState,
  ProxyMode,
  SplashConfig,
  UpscaleConfig
} from '../../shared/types';
import {
  AuthorRecommendedCard, FontSettings, playCompletionSound, PrecisionSlider, SectionLabel, ToggleSwitch
} from './ui';

import { DanbooruMount } from './PromptCraftModal';

import { TelaMount } from './TelaStudioPanel';

interface Props {
  onMountDb: (path: string) => void;
  onOpenDictionary: () => void;
  onGlobalRefresh?: () => Promise<void>;
  globalModels?: ModelScanResult | null;
  config: ComfyConfig | null;
  addon: PrivateAddonState | null;
  splashVideoCount: number;
  initialAppUpdateInfo?: AppUpdateInfo | null;
  onAppUpdateInfoChange?: (info: AppUpdateInfo) => void;
  onPreviewSplash: () => void;
  onConfigSaved: (next: ComfyConfig) => void;
  onAddonReloaded: (next: PrivateAddonState) => void;
  onOpenAppearanceModal: () => void;
  onOpenGuideModal: () => void;
  onDiagnose: () => void;
  onOpenAboutModal: () => void;
  onOpenModelsProxy?: () => void;
  onNotify: (msg: string) => void;
}

export const SettingsView: React.FC<Props> = ({
  onMountDb, onOpenDictionary,
  onGlobalRefresh,
  globalModels,
  config,
  addon,
  splashVideoCount,
  initialAppUpdateInfo,
  onAppUpdateInfoChange,
  onPreviewSplash,
  onConfigSaved,
  onAddonReloaded,
  onOpenAppearanceModal,
  onOpenGuideModal,
  onDiagnose,
  onOpenAboutModal,
  onOpenModelsProxy,
  onNotify
}) => {
  const [draft, setDraft] = useState<ComfyConfig | null>(config);
  const [savedNotice, setSavedNotice] = useState('');
  const [mcpInfo, setMcpInfo] = useState<McpServerInfo | null>(null);
  const [mcpCopyHint, setMcpCopyHint] = useState('');
  const [agentClients, setAgentClients] = useState<AgentClientStatus[]>([]);
  const [busyClientId, setBusyClientId] = useState<AgentClientId | null>(null);
  const [k2Status, setK2Status] = useState<K2PluginStatus | null>(null);
  const [k2UpdateInfo, setK2UpdateInfo] = useState<K2GitHubUpdateInfo | null>(null);
  const [k2CheckingUpdate, setK2CheckingUpdate] = useState(false);
  const [k2Progress, setK2Progress] = useState<K2PluginInstallProgress | null>(null);
  const [k2Busy, setK2Busy] = useState(false);
  const [appVersion, setAppVersion] = useState('');
  const [appUpdateInfo, setAppUpdateInfo] = useState<AppUpdateInfo | null>(
    initialAppUpdateInfo ?? null
  );
  const [appCheckingUpdate, setAppCheckingUpdate] = useState(false);
  const [appDownloadingUpdate, setAppDownloadingUpdate] = useState(false);
  const [appUpdateProgress, setAppUpdateProgress] = useState<AppUpdateProgress | null>(null);
  const lastUpdateSeqRef = useRef<{ taskId: string; seq: number }>({ taskId: '', seq: 0 });
  const [liveInfo, setLiveInfo] = useState<ComfyLiveObjectInfo | null>(null);
  const [modelScanPreview, setModelScanPreview] = useState<ModelScanResult | null>(null);
  const [refreshingNodes, setRefreshingNodes] = useState(false);
  const [refreshedNodeCount, setRefreshedNodeCount] = useState<number | null>(null);
  const [aliasSourceInput, setAliasSourceInput] = useState('');
  const [aliasTargetInput, setAliasTargetInput] = useState('');
  const splashSaveTimerRef = useRef<number | null>(null);
  const pendingVolume = useRef<number | null>(null);

  useEffect(() => {
    setDraft(prev => prev && config && prev.danbooruDbPath !== config.danbooruDbPath
      ? { ...prev, danbooruDbPath: config.danbooruDbPath } : config);
  }, [config]);

  useEffect(() => {
    if (globalModels) setModelScanPreview(globalModels);
  }, [globalModels]);

  const refreshAgentClients = async () => {
    try {
      const list = await window.workbench.detectMcpClients();
      setAgentClients(list);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (initialAppUpdateInfo) {
      setAppUpdateInfo((prev) => prev ?? initialAppUpdateInfo);
    }
  }, [initialAppUpdateInfo]);

  useEffect(() => {
    void window.workbench.getAppVersion().then(setAppVersion).catch(() => {});
    void window.workbench.getComfyObjectInfo().then(setLiveInfo).catch(() => {});
    if (!globalModels) {
      void window.workbench.scanModels().then(setModelScanPreview).catch(() => {});
    }
    void window.workbench
      .getAppUpdateProgress()
      .then((live) => {
        if (live.downloading) {
          setAppDownloadingUpdate(true);
        }
        if (live.progress) {
          if (live.progress.taskId && typeof live.progress.seq === 'number') {
            lastUpdateSeqRef.current = { taskId: live.progress.taskId, seq: live.progress.seq };
          }
          setAppUpdateProgress(live.progress);
        }
      })
      .catch(() => {});
    const offK2 = window.workbench.onK2InstallProgress((p) => {
      setK2Progress(p);
      if (p.stage === 'done' || p.stage === 'error') {
        void window.workbench.getK2PluginStatus().then(setK2Status).catch(() => {});
      }
    });
    const offAppUpdate = window.workbench.onAppUpdateProgress((p) => {
      if (p.taskId && typeof p.seq === 'number') {
        const prev = lastUpdateSeqRef.current;
        if (prev.taskId === p.taskId && p.seq <= prev.seq) {
          return;
        }
        lastUpdateSeqRef.current = { taskId: p.taskId, seq: p.seq };
      }
      setAppUpdateProgress(p);
      if (p.stage === 'downloading' || p.stage === 'launching') {
        setAppDownloadingUpdate(true);
      } else if (p.stage === 'done' || p.stage === 'error' || p.stage === 'canceled') {
        setAppDownloadingUpdate(false);
      }
    });
    return () => {
      offK2();
      offAppUpdate();
    };
  }, []);

  useEffect(() => {
    void window.workbench.getMcpInfo().then(setMcpInfo).catch(() => {});
    void window.workbench.getK2PluginStatus().then(setK2Status).catch(() => {});
    void refreshAgentClients();
  }, [config?.comfyUiDir, config?.mcpServer?.port]);

  useEffect(() => {
    return () => {
      if (splashSaveTimerRef.current !== null) {
        window.clearTimeout(splashSaveTimerRef.current);
      }
    };
  }, []);

  if (!draft) return null;

  const splashEnabled = draft.splash?.enabled !== false;
  const splashVolume = draft.splash?.volume ?? 0.35;
  const sound: CompletionSoundConfig = draft.completionSound ?? {
    enabled: true, tone: 'chime', volume: 0.45
  };
  const volumePercent = Math.round(sound.volume * 100);
  const upscaleCfg: UpscaleConfig = {
    imageWorkflowPath: draft.upscale?.imageWorkflowPath || '',
    videoWorkflowPath: draft.upscale?.videoWorkflowPath || '',
    defaultScale: draft.upscale?.defaultScale ?? 2.0
  };
  const modelHubCfg: ModelHubConfig = {
    proxyMode: draft.modelHub?.proxyMode || 'system',
    proxyUrl: draft.modelHub?.proxyUrl || '',
    bypassDomestic: draft.modelHub?.bypassDomestic !== false,
    preferHfMirror: draft.modelHub?.preferHfMirror !== false,
    githubMirrorPrefix: draft.modelHub?.githubMirrorPrefix || '',
    civitaiApiKey: draft.modelHub?.civitaiApiKey || '',
    hfToken: draft.modelHub?.hfToken || '',
    modelScopeToken: draft.modelHub?.modelScopeToken || '',
    githubToken: draft.modelHub?.githubToken || '',
    allowCivitaiNsfw: Boolean(draft.modelHub?.allowCivitaiNsfw),
    organizeByBaseModel: Boolean(draft.modelHub?.organizeByBaseModel),
    favoriteModelIds: draft.modelHub?.favoriteModelIds || []
  };
  const persistModelHub = async (patch: Partial<ModelHubConfig>, message?: string) => {
    const nextHub: ModelHubConfig = {
      ...modelHubCfg,
      ...patch
    };
    const nextConfig: ComfyConfig = {
      ...draft,
      modelHub: nextHub
    };
    setDraft(nextConfig);
    try {
      const saved = await window.workbench.saveConfig(nextConfig);
      onConfigSaved(saved);
      if (message) onNotify(message);
    } catch (err) {
      onNotify(`保存代理设置失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  const appUpdateCfg: AppUpdateConfig = {
    autoCheckOnStartup: draft.appUpdate?.autoCheckOnStartup !== false,
    repo: draft.appUpdate?.repo || 'Tears357/neko-workbench'
  };

  const persistAppUpdate = async (patch: Partial<AppUpdateConfig>, message?: string) => {
    const nextAppUpdate: AppUpdateConfig = {
      ...appUpdateCfg,
      ...patch
    };
    const nextConfig: ComfyConfig = {
      ...draft,
      appUpdate: nextAppUpdate
    };
    setDraft(nextConfig);
    const saved = await window.workbench.saveConfig(nextConfig);
    onConfigSaved(saved);
    if (message) onNotify(message);
  };

  const persistUpscale = async (patch: Partial<UpscaleConfig>, message?: string) => {
    const nextUpscale: UpscaleConfig = {
      ...upscaleCfg,
      ...patch
    };
    const nextConfig: ComfyConfig = {
      ...draft,
      upscale: nextUpscale
    };
    setDraft(nextConfig);
    const saved = await window.workbench.saveConfig(nextConfig);
    onConfigSaved(saved);
    if (message) onNotify(message);
  };

  const persistSplash = (nextSplash: SplashConfig, immediate = false) => {
    const nextConfig: ComfyConfig = {
      ...draft,
      splash: nextSplash
    };
    setDraft(nextConfig);
    if (splashSaveTimerRef.current !== null) {
      window.clearTimeout(splashSaveTimerRef.current);
      splashSaveTimerRef.current = null;
    }
    const commit = async () => {
      const saved = await window.workbench.saveConfig(nextConfig);
      onConfigSaved(saved);
    };
    if (immediate) {
      void commit();
    } else {
      splashSaveTimerRef.current = window.setTimeout(() => {
        splashSaveTimerRef.current = null;
        void commit();
      }, 180);
    }
  };

  const persistImmediatePatch = async (patch: Partial<ComfyConfig>, toastMsg?: string) => {
    const nextConfig: ComfyConfig = {
      ...draft,
      ...patch
    };
    setDraft(nextConfig);
    try {
      const saved = await window.workbench.saveConfig(nextConfig);
      onConfigSaved(saved);
      if (toastMsg) onNotify(toastMsg);
    } catch (err) {
      onNotify(`保存设置失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const saveSound = (patch: Partial<CompletionSoundConfig>) => {
    void persistImmediatePatch({ completionSound: { ...sound, ...patch } });
  };
  const commitVolume = () => {
    if (pendingVolume.current === null) return;
    saveSound({ volume: pendingVolume.current });
    pendingVolume.current = null;
  };

  const directoryActions = (key: 'inputDir' | 'outputDir' | 'customExportDir') => (
    <div className="compact-actions">
      <button className="btn btn-sm" onClick={async () => {
        const dir = await window.workbench.pickDirectory('选择目录');
        if (dir) setDraft({ ...draft, [key]: dir });
      }}>选择目录</button>
      <button className="btn btn-sm" disabled={!draft[key]} onClick={async () => {
        const error = await window.workbench.openModelFolder(draft[key] || '');
        if (error) onNotify(error);
      }}>打开</button>
    </div>
  );

  const handleSave = async () => {
    const saved = await window.workbench.saveConfig(draft);
    onConfigSaved(saved);
    const reloaded = await window.workbench.getAddon();
    onAddonReloaded(reloaded);
    const nextMcp = await window.workbench.getMcpInfo().catch(() => null);
    if (nextMcp) setMcpInfo(nextMcp);
    const nextScan = await window.workbench.scanModels().catch(() => null);
    if (nextScan) setModelScanPreview(nextScan);
    setSavedNotice('配置已保存');
    setTimeout(() => setSavedNotice(''), 2500);
  };

  return (
    <div className="pane-scroll" style={{ flex: 1 }}>
      <div style={{ maxWidth: 1020, width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <TelaMount config={draft} saved={onConfigSaved} settings/>

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Wifi size={15} color="#0ea5e9" />
            网络与代理节点设置
          </span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className={`pill ${modelHubCfg.proxyMode === 'direct' ? 'pill-slate' : modelHubCfg.proxyMode === 'custom' ? 'pill-cyan' : 'pill-emerald'}`}>
              {modelHubCfg.proxyMode === 'direct'
                ? '当前：直连'
                : modelHubCfg.proxyMode === 'custom'
                  ? `自定义代理${modelHubCfg.proxyUrl ? ` (${modelHubCfg.proxyUrl})` : ''}`
                  : '当前：跟随系统代理'}
            </span>
            {onOpenModelsProxy && (
              <button type="button" className="btn btn-sm" onClick={onOpenModelsProxy}>
                <ExternalLink size={12} /> 前往模型页测速与队列
              </button>
            )}
          </div>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          仅作用于模型市场、Hugging Face、Civitai 与 GitHub 检查更新，不影响本机 ComfyUI 与 MCP 通信。
        </div>
        <div className="chip-row">
          {[
            { id: 'system', label: '跟随系统代理' },
            { id: 'direct', label: '直连（不走代理）' },
            { id: 'custom', label: '自定义本地代理节点' }
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              className={`chip-btn ${modelHubCfg.proxyMode === m.id ? 'active' : ''}`}
              onClick={() => void persistModelHub({ proxyMode: m.id as ProxyMode })}
            >
              {m.label}
            </button>
          ))}
        </div>
        {modelHubCfg.proxyMode === 'custom' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="chip-row">
              <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>常用节点一键填入：</span>
              {[
                { label: 'Clash (7890)', url: 'http://127.0.0.1:7890' },
                { label: 'Mihomo / Verge (7897)', url: 'http://127.0.0.1:7897' },
                { label: 'v2rayN HTTP (10809)', url: 'http://127.0.0.1:10809' },
                { label: 'v2rayN SOCKS5 (10808)', url: 'socks5://127.0.0.1:10808' }
              ].map((p) => (
                <button
                  key={p.url}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setDraft({ ...draft, modelHub: { ...modelHubCfg, proxyUrl: p.url } })}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <input
              className="input"
              placeholder="http://127.0.0.1:7890 或 socks5://127.0.0.1:10808"
              value={modelHubCfg.proxyUrl}
              onChange={(e) => setDraft({ ...draft, modelHub: { ...modelHubCfg, proxyUrl: e.target.value } })}
            />
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
          <ToggleSwitch
            checked={modelHubCfg.bypassDomestic}
            onChange={(v) => void persistModelHub({ bypassDomestic: v })}
            label="国内站点直连分流（魔搭 / HF 镜像绕过代理）"
          />
          <ToggleSwitch
            checked={modelHubCfg.preferHfMirror}
            onChange={(v) => void persistModelHub({ preferHfMirror: v })}
            label="Hugging Face 下载优先走 HF 国内镜像"
          />
        </div>
        <div className="field">
          <label>GitHub Release 加速前缀（可选，如 https://gh-proxy.com）</label>
          <input
            className="input"
            placeholder="留空则直连或走上方代理"
            value={modelHubCfg.githubMirrorPrefix}
            onChange={(e) => setDraft({ ...draft, modelHub: { ...modelHubCfg, githubMirrorPrefix: e.target.value } })}
          />
        </div>
        <div className="compact-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void persistModelHub({}, '代理节点设置已保存')}
          >
            <Save size={12} /> 保存代理设置
          </button>
        </div>
      </div>
      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Palette size={15} color="#f472b6" />
            外观、背景壁纸与窗口行为
          </span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={onOpenAboutModal}>
              <Info size={12} /> 关于猫猫工作台
            </button>
            <button type="button" className="btn btn-sm" onClick={onOpenGuideModal}>
              <BookOpen size={12} /> 查看使用说明
            </button>
            <button type="button" className="btn btn-sm" onClick={onOpenAppearanceModal}>
              <Palette size={12} /> 打开主题配色与背景设置
            </button>
          </div>
        </div>
        <FontSettings appearance={draft.appearance} onChange={(appearance) => setDraft({ ...draft, appearance })} />
        <div className="compact-actions">
          <button className="btn btn-sm" onClick={() => void handleSave()}>保存字体设置</button>
        </div>
        <div className="card-soft">
          <div className="switch-row">
            <strong>出图 / 出视频完成提示音</strong>
            <ToggleSwitch label="出图 / 出视频完成提示音" checked={sound.enabled}
              onChange={(enabled) => saveSound({ enabled })} />
          </div>
          <div className="compact-actions">
            <select className="select" aria-label="提示音音色" style={{ width: 'auto' }} value={sound.tone}
              onChange={(e) => saveSound({ tone: e.target.value as CompletionSoundConfig['tone'] })}>
              <option value="chime">星铃和弦</option>
              <option value="bell">水晶风铃</option>
              <option value="soft">轻柔提示</option>
            </select>
            <label htmlFor="completion-volume" className="tabular">音量 {volumePercent}%</label>
            <input id="completion-volume" type="range" className="atelier-range"
              min={0} max={100} step={1} value={volumePercent}
              style={{ '--pct': volumePercent + '%', minWidth: 100 } as React.CSSProperties}
              onChange={(e) => {
                const volume = e.target.valueAsNumber / 100;
                pendingVolume.current = volume;
                setDraft({ ...draft, completionSound: { ...sound, volume } });
              }}
              onPointerUp={commitVolume} onPointerCancel={commitVolume}
              onKeyUp={commitVolume} onBlur={commitVolume} />
            <button type="button" className="btn btn-sm" onClick={() => playCompletionSound(sound.tone, sound.volume)}>
              <Volume2 size={13} /> 试听
            </button>
          </div>
        </div>
        <div className="switch-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: 12 }}>点击关闭按钮时最小化到系统托盘</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              默认关闭即彻底退出（防止后台残留；已启用单实例锁，重复打开只会聚焦现有窗口）
            </div>
          </div>
          <ToggleSwitch
            checked={draft.minimizeToTrayOnClose}
            label="最小化到托盘"
            onChange={(next) => void persistImmediatePatch({ minimizeToTrayOnClose: next })}
          />
        </div>
        <div className="switch-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: 12 }}>显示右下角猫猫状态挂件</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              Q版猫猫状态徽章，零显存占用，点击可收起或展开
            </div>
          </div>
          <ToggleSwitch
            checked={draft.showMascot !== false}
            label="显示猫猫挂件"
            onChange={(next) => void persistImmediatePatch({ showMascot: next })}
          />
        </div>
        <div className="switch-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: 12 }}>启动开场动画（每次启动随机触发）</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              {splashVideoCount > 0
                ? `已内置 ${splashVideoCount} 段动画，右上角默认提供 Skip 跳过按钮`
                : '当前未检测到开场动画视频'}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {splashVideoCount > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={onPreviewSplash}
                title="随机试播一段启动动画"
              >
                <Play size={12} /> 随机试播
              </button>
            )}
            <ToggleSwitch
              checked={splashEnabled}
              label="启用开场动画"
              onChange={(next) =>
                persistSplash({ enabled: next, volume: splashVolume }, true)
              }
            />
          </div>
        </div>
        <div className="switch-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: 12 }}>开场动画音量</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              默认保持柔和音量（35%），拖动滑块即可实时保存
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 230 }}>
            {splashVolume <= 0 ? (
              <VolumeX size={15} color="var(--text-secondary)" />
            ) : (
              <Volume2 size={15} color="#8b5cf6" />
            )}
            <div style={{ flex: 1 }}>
              <PrecisionSlider
                value={Math.round(splashVolume * 100)}
                min={0}
                max={100}
                step={5}
                showNumberInput={false}
                disabled={!splashEnabled}
                onChange={(pct) =>
                  persistSplash(
                    { enabled: splashEnabled, volume: Math.round(pct) / 100 },
                    false
                  )
                }
              />
            </div>
            <span
              className="tabular"
              style={{
                width: 38,
                textAlign: 'right',
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--text-secondary)'
              }}
            >
              {Math.round(splashVolume * 100)}%
            </span>
          </div>
        </div>
        <div className="switch-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: 12 }}>Prompt Forge 解锁 NSFW 专属板块（标签 / 预设 / 模板）</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              默认隐藏以保持公共分发界面洁净，开启后可在词库助手的 NSFW 板块检索成人向标签、预设与模板
            </div>
          </div>
          <ToggleSwitch
            checked={Boolean(draft.showNsfwPromptTags)}
            label="解锁 NSFW 板块"
            onChange={(next) =>
              void persistImmediatePatch(
                { showNsfwPromptTags: next },
                next ? '已解锁 Prompt Forge NSFW 板块' : '已重新锁定 NSFW 板块'
              )
            }
          />
        </div>
        <div className="switch-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: 12 }}>本地工作流草稿与反推缓存</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              切换界面或重启后自动保留提示词、参数修改、MOSS 坐标框与反推结果；若需彻底重置可在此清空
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              clearAllWorkflowDrafts();
              onNotify('已清空所有本地草稿缓存');
            }}
          >
            <Trash2 size={12} /> 清空缓存草稿
          </button>
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <EyeOff size={15} color="#ec4899" />
            隐私防护与 R18 私密板块（红C站模式）
          </span>
          <span className="pill pill-violet">隐私模式 Ctrl+Shift+H</span>
        </div>
        <div className="switch-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: 12 }}>启用本地 R18 模型与 LoRA 私密板块</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              开启后将在「模型」页显示独立的 R18 私密板块，不改动本地磁盘目录；常规列表与下拉框会按开关逻辑隔离
            </div>
          </div>
          <ToggleSwitch
            checked={Boolean(draft.privacy?.nsfwVaultEnabled)}
            label="启用 R18 板块"
            onChange={(next) => {
              const cur: PrivacyConfig = draft.privacy || {
                nsfwVaultEnabled: false,
                maskMode: 'off',
                autoMaskR18Outputs: true,
                nsfwModelIds: [],
                excludedNsfwModelIds: [],
                nsfwGalleryPaths: []
              };
              void persistImmediatePatch(
                { privacy: { ...cur, nsfwVaultEnabled: next } },
                next ? '已开启 R18 私密模型板块' : '已关闭 R18 私密模型板块'
              );
            }}
          />
        </div>
        <div className="switch-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: 12 }}>出图与画廊防社死遮罩模式</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              零显存开销方案：支持纯色安全幕布或极小尺寸 CPU Canvas 像素马赛克（单图仍可点临时查看，顶栏隐私模式可全部强锁）
            </div>
          </div>
          <div style={{ display: 'inline-flex', gap: 5 }}>
            {(
              [
                { id: 'off', label: '关闭' },
                { id: 'veil', label: '纯色幕布' },
                { id: 'mosaic', label: '像素马赛克' }
              ] as Array<{ id: PrivacyMaskMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`chip-btn ${(draft.privacy?.maskMode || 'off') === opt.id ? 'active' : ''}`}
                onClick={() => {
                  const cur: PrivacyConfig = draft.privacy || {
                    nsfwVaultEnabled: false,
                    maskMode: 'off',
                    autoMaskR18Outputs: true,
                    nsfwModelIds: [],
                    excludedNsfwModelIds: [],
                    nsfwGalleryPaths: []
                  };
                  void persistImmediatePatch({ privacy: { ...cur, maskMode: opt.id } });
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <div className="switch-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: 12 }}>使用 R18 模型或词条出图时自动标记并遮罩成片</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              即使总遮罩关闭，用 R18 板块模型/LoRA 或显式词条生成的成片也会自动标记为私密并保护预览
            </div>
          </div>
          <ToggleSwitch
            checked={draft.privacy?.autoMaskR18Outputs !== false}
            label="自动保护 R18 成片"
            onChange={(next) => {
              const cur: PrivacyConfig = draft.privacy || {
                nsfwVaultEnabled: false,
                maskMode: 'off',
                autoMaskR18Outputs: true,
                nsfwModelIds: [],
                excludedNsfwModelIds: [],
                nsfwGalleryPaths: []
              };
              void persistImmediatePatch({ privacy: { ...cur, autoMaskR18Outputs: next } });
            }}
          />
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Globe size={15} color="#0ea5e9" />
            社区方案大厅数据源（双源配置）
          </span>
          <span className="pill pill-cyan">
            {draft.recipeHallApiUrl?.trim() ? '自定义社区 API' : 'GitHub 零服务器'}
          </span>
        </div>
        <div className="field-row">
          <div className="field">
            <label>GitHub 社区方案仓库 (owner/repo)</label>
            <input
              className="input"
              value={draft.recipeHallRepo || ''}
              placeholder="Tears357/neko-workbench"
              onChange={(e) => setDraft({ ...draft, recipeHallRepo: e.target.value })}
            />
          </div>
          <div className="field">
            <label>自定义社区 API 地址（留空则走 GitHub 仓库）</label>
            <input
              className="input"
              value={draft.recipeHallApiUrl || ''}
              placeholder="https://hall.your-domain.com"
              onChange={(e) => setDraft({ ...draft, recipeHallApiUrl: e.target.value })}
            />
          </div>
        </div>
        <div className="field">
          <label>投稿鉴权 Token（可选：GitHub PAT 或自建 API 密钥）</label>
          <input
            type="password"
            className="input"
            value={draft.recipeHallToken || ''}
            placeholder="留空时社区 API 支持免登录直传，GitHub 模式会打开浏览器预填 Issue"
            onChange={(e) => setDraft({ ...draft, recipeHallToken: e.target.value })}
          />
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
          提示：源码仓库已内置 <code>.github/workflows/recipe-hall-publish.yml</code>（GitHub 审核加 <code>approved</code> 标签自动入库）与 <code>community-backend/cloudflare-worker</code> 自建后端模板，记得点击页面顶部或底部的「保存配置」生效。
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span>可选：外部 OpenAI 兼容视觉反推 API（本机未装 VLM 节点时兜底）</span>
          <ToggleSwitch
            checked={Boolean(draft.visionApi?.enabled)}
            label="启用视觉 API"
            onChange={(next) =>
              setDraft({
                ...draft,
                visionApi: {
                  enabled: next,
                  baseUrl: draft.visionApi?.baseUrl || '',
                  apiKey: draft.visionApi?.apiKey || '',
                  model: draft.visionApi?.model || ''
                }
              })
            }
          />
        </div>
        {draft.visionApi?.enabled && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="field">
              <label>Base URL (例如 https://api.siliconflow.cn/v1)</label>
              <input
                className="input"
                value={draft.visionApi.baseUrl}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    visionApi: { ...draft.visionApi!, baseUrl: e.target.value }
                  })
                }
              />
            </div>
            <div className="field-row">
              <div className="field">
                <label>API Key</label>
                <input
                  type="password"
                  className="input"
                  value={draft.visionApi.apiKey}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      visionApi: { ...draft.visionApi!, apiKey: e.target.value }
                    })
                  }
                />
              </div>
              <div className="field">
                <label>视觉模型名 (如 Qwen/Qwen2.5-VL-72B-Instruct)</label>
                <input
                  className="input"
                  value={draft.visionApi.model}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      visionApi: { ...draft.visionApi!, model: e.target.value }
                    })
                  }
                />
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Bot size={15} color="#8b5cf6" />
            Agent / MCP 接管服务（让 AI 助手直接调用工作台）
          </span>
          {mcpInfo?.running ? (
            <span className="pill pill-emerald">监听中 {mcpInfo.httpUrl}</span>
          ) : (
            <span className="pill pill-slate">未启动</span>
          )}
        </div>
        <div className="switch-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: 12 }}>启用内置 MCP 服务 (仅限本机 127.0.0.1)</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              开启后，Antigravity / Claude / Cursor 等 Agent 可直接列出预设、解析工作流、出图、反推画风与推送 UI 状态（改端口需点击底部保存）
            </div>
          </div>
          <ToggleSwitch
            checked={draft.mcpServer?.enabled !== false}
            label="启用内置 MCP 服务"
            onChange={(next) =>
              setDraft({
                ...draft,
                mcpServer: {
                  enabled: next,
                  port: draft.mcpServer?.port || 18188
                }
              })
            }
          />
        </div>

        <div className="field-row" style={{ alignItems: 'flex-end' }}>
          <div className="field">
            <label>MCP 监听端口 (默认 18188)</label>
            <input
              type="number"
              className="input tabular"
              min={1024}
              max={65535}
              value={draft.mcpServer?.port ?? 18188}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  mcpServer: {
                    enabled: draft.mcpServer?.enabled !== false,
                    port: Number(e.target.value) || 18188
                  }
                })
              }
            />
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const url = mcpInfo?.httpUrl || `http://127.0.0.1:${draft.mcpServer?.port || 18188}/mcp`;
                const snippet = JSON.stringify(
                  {
                    mcpServers: {
                      'neko-workbench': {
                        url
                      }
                    }
                  },
                  null,
                  2
                );
                void navigator.clipboard.writeText(snippet);
                setMcpCopyHint('已复制 HTTP MCP 配置');
                setTimeout(() => setMcpCopyHint(''), 2200);
              }}
            >
              <Copy size={12} /> 复制 HTTP MCP 配置
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const snippet = JSON.stringify(
                  {
                    mcpServers: {
                      'neko-workbench': {
                        command: mcpInfo?.stdioCommand || 'node',
                        args: mcpInfo?.stdioArgs || [],
                        env: mcpInfo?.stdioEnv || {}
                      }
                    }
                  },
                  null,
                  2
                );
                void navigator.clipboard.writeText(snippet);
                setMcpCopyHint('已复制 Stdio MCP 配置');
                setTimeout(() => setMcpCopyHint(''), 2200);
              }}
            >
              <Copy size={12} /> 复制 Stdio MCP 配置
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const port = mcpInfo?.port || draft.mcpServer?.port || 18188;
                const dshYaml = [
                  '- insert:',
                  '    - id: neko-workbench-mcp',
                  "      name: '@deepseek-ai/dsh-mcp-client'",
                  '      config:',
                  '        serverName: neko_workbench',
                  '        transport: streamable-http',
                  `        url: http://127.0.0.1:${port}/mcp`,
                  '        failOnStartupError: false',
                  '        reconnect:',
                  '          enabled: true'
                ].join('\n');
                void navigator.clipboard.writeText(dshYaml);
                setMcpCopyHint('已复制 DSH YAML 配置');
                setTimeout(() => setMcpCopyHint(''), 2200);
              }}
            >
              <Copy size={12} /> 复制 DSH YAML 配置
            </button>
            {mcpCopyHint && <span className="pill pill-emerald">{mcpCopyHint}</span>}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Plug size={12} /> 一键快捷接入本机 Agent 客户端（自动备份原配置）
            </span>
            <button type="button" className="btn btn-sm" onClick={() => void refreshAgentClients()}>
              <RefreshCw size={11} /> 重新扫描
            </button>
          </div>
          {agentClients.map((client) => {
            const busy = busyClientId === client.id;
            return (
              <div
                key={client.id}
                className="switch-row"
                style={{
                  padding: '8px 10px',
                  borderRadius: 9,
                  background: 'var(--glass-well)',
                  border: '1px solid var(--border-glow)'
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 600, fontSize: 12 }}>{client.name}</span>
                    <span className={`pill ${client.detected ? 'pill-cyan' : 'pill-slate'}`} style={{ fontSize: 10 }}>
                      {client.detected ? '已检测到' : '未检测到'}
                    </span>
                    {client.installed && (
                      <span className="pill pill-emerald" style={{ fontSize: 10 }}>
                        <CheckCircle2 size={10} /> 已接入
                        {(client.id === 'dsh' || client.id === 'codex') && client.skillInstalled ? ' · 含调试技能' : ''}
                      </span>
                    )}
                    {client.copyOnly && (
                      <span className="pill pill-amber" style={{ fontSize: 10 }}>
                        手动粘贴
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                    {client.description}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {client.copyOnly ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => {
                          if (!client.manualConfigJson) return;
                          void navigator.clipboard.writeText(client.manualConfigJson);
                          setMcpCopyHint(`已复制 ${client.name} 桌面直连 JSON`);
                          setTimeout(() => setMcpCopyHint(''), 2600);
                          onNotify('已复制，打开 Grok Bot 设置 → MCP 粘贴保存即可');
                        }}
                      >
                        <Copy size={11} /> 复制桌面直连 JSON
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          if (!client.manualStdioJson) return;
                          void navigator.clipboard.writeText(client.manualStdioJson);
                          setMcpCopyHint(`已复制 ${client.name} Stdio JSON`);
                          setTimeout(() => setMcpCopyHint(''), 2600);
                          onNotify('已复制 Stdio 配置，打开 Grok Bot 设置 → MCP 粘贴保存即可');
                        }}
                      >
                        <Copy size={11} /> 复制 Stdio 配置
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={`btn btn-sm ${client.installed ? '' : 'btn-primary'}`}
                        disabled={busy}
                        onClick={async () => {
                          setBusyClientId(client.id);
                          try {
                            const res = await window.workbench.installMcpClient(client.id);
                            onNotify(res.message);
                            await refreshAgentClients();
                          } catch (err) {
                            onNotify(err instanceof Error ? err.message : String(err));
                          } finally {
                            setBusyClientId(null);
                          }
                        }}
                      >
                        {client.installed ? '更新接入' : '一键接入'}
                      </button>
                      {client.installed && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busy}
                          onClick={async () => {
                            setBusyClientId(client.id);
                            try {
                              const res = await window.workbench.uninstallMcpClient(client.id);
                              onNotify(res.message);
                              await refreshAgentClients();
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : String(err));
                            } finally {
                              setBusyClientId(null);
                            }
                          }}
                        >
                          移除
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {mcpInfo?.tools && mcpInfo.tools.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {mcpInfo.tools.map((t) => (
              <span key={t.name} className="pill pill-violet" title={t.description}>
                {t.name}
              </span>
            ))}
          </div>
        )}
      </div>

      <AuthorRecommendedCard compact />

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Sparkles size={15} color="#8b5cf6" />
            工作台版本与 GitHub 自动更新
          </span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span className="pill pill-emerald tabular">当前版本 v{appVersion || '1.7.1'}</span>
            <span className="pill pill-cyan">{appUpdateCfg.repo}</span>
            <button type="button" className="btn btn-sm" onClick={onOpenAboutModal}>
              <Info size={12} /> 关于 · 许可与鸣谢
            </button>
          </div>
        </div>

        <div className="switch-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: 12 }}>启动时自动检查 GitHub 新版本</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              复用「模型库」中的代理节点或 GitHub 加速前缀检测 GitHub Releases，发现新版会在顶部提醒
            </div>
          </div>
          <ToggleSwitch
            checked={appUpdateCfg.autoCheckOnStartup}
            onChange={(next) =>
              void persistAppUpdate(
                { autoCheckOnStartup: next },
                next ? '已开启启动时自动检查工作台更新' : '已关闭启动时自动检查工作台更新'
              )
            }
          />
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: 'var(--text-secondary)', minWidth: 92 }}>GitHub 仓库：</span>
          <input
            className="input"
            style={{ flex: 1, minWidth: 210 }}
            value={appUpdateCfg.repo}
            placeholder="Tears357/neko-workbench"
            onChange={(e) =>
              setDraft({
                ...draft,
                appUpdate: {
                  ...appUpdateCfg,
                  repo: e.target.value
                }
              })
            }
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={appCheckingUpdate || appDownloadingUpdate}
            onClick={async () => {
              setAppCheckingUpdate(true);
              try {
                const saved = await window.workbench.saveConfig({
                  ...draft,
                  appUpdate: appUpdateCfg
                });
                onConfigSaved(saved);
                const info = await window.workbench.checkAppUpdate();
                setAppUpdateInfo(info);
                onAppUpdateInfoChange?.(info);
                if (!info.ok) {
                  onNotify(info.error || '检查工作台更新失败');
                } else if (info.hasUpdate) {
                  onNotify(`发现猫猫工作台新版本 v${info.latestVersion}！`);
                } else if (info.notPublishedYet) {
                  onNotify(`仓库 ${info.repo} 暂未发布首个 GitHub Release`);
                } else {
                  onNotify(`猫猫工作台已是最新版本 (v${info.currentVersion})`);
                }
              } finally {
                setAppCheckingUpdate(false);
              }
            }}
          >
            <RefreshCw size={12} /> {appCheckingUpdate ? '检查中...' : '立即检查更新'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void window.workbench.openAppReleases(appUpdateInfo?.releaseUrl)}
          >
            <ExternalLink size={12} /> 打开发布页
          </button>
        </div>

        {appUpdateInfo && (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 9,
              background: 'var(--glass-well)',
              border: '1px solid var(--border-glow)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              fontSize: 12
            }}
          >
            {!appUpdateInfo.ok ? (
              <div style={{ color: '#ef4444' }}>
                检查更新失败：{appUpdateInfo.error}（可在「模型 → 代理与加速」检查代理或填写 GitHub 加速前缀）
              </div>
            ) : appUpdateInfo.notPublishedYet ? (
              <div style={{ color: 'var(--text-secondary)' }}>
                仓库 <code>{appUpdateInfo.repo}</code> 尚未发布首个 GitHub Release，待上传 Release 后即可自动检测更新。
              </div>
            ) : appUpdateInfo.hasUpdate ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="pill pill-amber">
                    发现新版本 v{appUpdateInfo.latestVersion}
                  </span>
                  {appUpdateInfo.releaseName && (
                    <strong style={{ color: 'var(--text-primary)' }}>{appUpdateInfo.releaseName}</strong>
                  )}
                  {appUpdateInfo.publishedAt && (
                    <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                      发布时间：{appUpdateInfo.publishedAt.slice(0, 10)}
                    </span>
                  )}
                </div>
                {appUpdateInfo.releaseNotes && (
                  <pre
                    style={{
                      margin: 0,
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'rgba(15, 23, 42, 0.06)',
                      fontSize: 11.5,
                      color: 'var(--text-secondary)',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      maxHeight: 120,
                      overflowY: 'auto'
                    }}
                  >
                    {appUpdateInfo.releaseNotes}
                  </pre>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {appUpdateInfo.setupAsset && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={appDownloadingUpdate}
                      onClick={async () => {
                        if (!appUpdateInfo.setupAsset) return;
                        setAppDownloadingUpdate(true);
                        try {
                          const res = await window.workbench.downloadAppUpdate(
                            appUpdateInfo.setupAsset.downloadUrl,
                            appUpdateInfo.setupAsset.name,
                            appUpdateInfo.setupAsset.sizeBytes
                          );
                          onNotify(res.message);
                        } finally {
                          setAppDownloadingUpdate(false);
                        }
                      }}
                    >
                      <Download size={12} />{' '}
                      {appDownloadingUpdate ? '正在下载...' : '下载并安装新版 (.exe)'}
                    </button>
                  )}
                  {appUpdateInfo.zipAsset && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={appDownloadingUpdate}
                      onClick={async () => {
                        if (!appUpdateInfo.zipAsset) return;
                        setAppDownloadingUpdate(true);
                        try {
                          const res = await window.workbench.downloadAppUpdate(
                            appUpdateInfo.zipAsset.downloadUrl,
                            appUpdateInfo.zipAsset.name,
                            appUpdateInfo.zipAsset.sizeBytes
                          );
                          onNotify(res.message);
                        } finally {
                          setAppDownloadingUpdate(false);
                        }
                      }}
                    >
                      <Download size={12} /> 下载便携版 (.zip)
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void window.workbench.openAppReleases(appUpdateInfo.releaseUrl)}
                  >
                    <ExternalLink size={12} /> 前往 Release 页面下载
                  </button>
                </div>
              </>
            ) : (
              <div style={{ color: 'var(--text-secondary)' }}>
                当前已是最新版本（v{appUpdateInfo.currentVersion}）。
              </div>
            )}
          </div>
        )}

        {appUpdateProgress && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                fontSize: 11.5,
                color: 'var(--text-secondary)'
              }}
            >
              <span>
                {appUpdateProgress.message} ({appUpdateProgress.percent}%)
              </span>
              {appDownloadingUpdate && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    void window.workbench.cancelAppUpdate();
                  }}
                >
                  取消下载
                </button>
              )}
            </div>
            <div className="meter-track">
              <div
                className="meter-fill"
                style={{
                  width: `${appUpdateProgress.percent}%`,
                  background: 'var(--signature-grad)',
                  transition: 'width 0.12s linear'
                }}
              />
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <PackagePlus size={15} color="#ec4899" />
            K2-Editorial 官方授权内置扩展（0 显存占用）
          </span>
          {k2Status?.installed ? (
            <span className="pill pill-emerald">
              已安装 {k2Status.version ? `v${k2Status.version}` : ''}
            </span>
          ) : (
            <span className="pill pill-amber">未安装</span>
          )}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
          配套内置「K2 白垩光标准档」「K2 平面设计档」工作流，内置 558 条母题、2,432 位角色立绘与 2,800+ 套服装库。安装目标：
          <code>{k2Status?.installDir || '<ComfyUI>/custom_nodes/Comfyui-K2-Editorial'}</code>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            disabled={k2Busy || k2CheckingUpdate}
            onClick={async () => {
              setK2CheckingUpdate(true);
              try {
                const info = await window.workbench.checkK2Update();
                setK2UpdateInfo(info);
                if (!info.ok) {
                  onNotify(info.error || '检查 K2 更新失败');
                } else if (info.hasUpdate) {
                  onNotify(
                    `发现 K2-Editorial 新版 (${info.remoteVersion || info.remoteSha || 'latest'})，可点「从 GitHub 更新」`
                  );
                } else {
                  onNotify(`K2-Editorial 已是最新版本 (${info.localVersion || info.remoteSha || ''})`);
                }
              } finally {
                setK2CheckingUpdate(false);
              }
            }}
          >
            <RefreshCw size={12} /> {k2CheckingUpdate ? '检查中...' : '检查 GitHub 更新'}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={k2Busy || !k2Status?.hasComfyDir}
            onClick={async () => {
              setK2Busy(true);
              try {
                const res = await window.workbench.installK2FromGitHub();
                setK2Status(res.status);
                if (res.ok) setK2UpdateInfo(null);
                onNotify(res.message);
              } finally {
                setK2Busy(false);
              }
            }}
          >
            <Download size={12} /> {k2Busy ? '安装中...' : k2Status?.installed ? '从 GitHub 更新' : 'GitHub 一键安装'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              void window.workbench.openExternal(
                k2Status?.quarkFallbackUrl || 'https://pan.quark.cn/s/bfad1553f7b9'
              )
            }
          >
            <ExternalLink size={12} /> 夸克网盘备用下载
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={k2Busy || !k2Status?.hasComfyDir}
            onClick={async () => {
              setK2Busy(true);
              try {
                const res = await window.workbench.importK2FromZip();
                setK2Status(res.status);
                if (!res.canceled) onNotify(res.message);
              } finally {
                setK2Busy(false);
              }
            }}
          >
            <Upload size={12} /> 本地 ZIP 一键导入
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void window.workbench.openK2PluginFolder()}
          >
            <FolderOpen size={12} /> 打开插件目录
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void window.workbench.getK2PluginStatus().then(setK2Status)}
          >
            <RefreshCw size={12} /> 重新检测
          </button>
        </div>
        {k2UpdateInfo && (
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {!k2UpdateInfo.ok ? (
              <span className="pill pill-danger">检查失败：{k2UpdateInfo.error}</span>
            ) : k2UpdateInfo.hasUpdate ? (
              <span className="pill pill-amber">
                发现新版：{k2UpdateInfo.remoteVersion || k2UpdateInfo.remoteSha || 'new'}{' '}
                {k2UpdateInfo.remoteMessage ? `· ${k2UpdateInfo.remoteMessage}` : ''}
              </span>
            ) : (
              <span className="pill pill-emerald">
                已是最新 ({k2UpdateInfo.localVersion || k2UpdateInfo.remoteSha || 'latest'})
              </span>
            )}
          </div>
        )}
        {k2Progress && k2Progress.stage !== 'idle' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              {k2Progress.message} ({k2Progress.percent}%)
            </div>
            <div className="meter-track">
              <div
                className="meter-fill"
                style={{ width: `${k2Progress.percent}%`, background: 'var(--signature-grad)' }}
              />
            </div>
          </div>
        )}
        <div
          style={{
            padding: '8px 10px',
            borderRadius: 9,
            background: 'var(--glass-well)',
            border: '1px solid var(--border-glow)',
            fontSize: 11.5,
            color: 'var(--text-secondary)',
            lineHeight: 1.6
          }}
        >
          <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 3 }}>
            插件如何启用（安装后无需手动开关）：
          </div>
          <div>1. 上方状态显示「已安装」即表示插件已放入 ComfyUI 的 <code>custom_nodes/Comfyui-K2-Editorial</code>。</div>
          <div>2. 若是刚安装或更新，请点击顶部「停止」再点「启动引擎」（或重启你外部打开的 ComfyUI）加载节点。</div>
          <div>3. 回到「创作」页选中内置「K2 白垩光标准档」或「K2 平面设计档」，直接点「打开 K2 可视化选图面板」（或提示词右上角「K2 长文出题」）即可在工作台内可视化挑角色、母题与服装，无需切回原生画布。</div>
        </div>
        <div
          style={{
            padding: '8px 10px',
            borderRadius: 9,
            background: 'var(--glass-well)',
            border: '1px solid var(--border-glow)',
            fontSize: 11.5,
            color: 'var(--text-secondary)',
            lineHeight: 1.55
          }}
        >
          <div>
            <strong>3 步导入说明：</strong>
            1. 点「GitHub 一键安装」或打开夸克网盘下载 ZIP；2. 点「本地 ZIP 一键导入」自动安全解压至 custom_nodes；3. 重启 ComfyUI 引擎后即可出图。
          </div>
          <div style={{ marginTop: 4, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <span>
              <strong>授权署名（PolyForm Strict 1.0.0）：</strong>
            </span>
            <button
              type="button"
              className="trigger-chip"
              onClick={() =>
                void window.workbench.openExternal('https://github.com/lingdongbudong/Comfyui-K2-Editorial')
              }
            >
              <ExternalLink size={10} /> 插件作者：灵冻不冻 (GitHub)
            </button>
            <button
              type="button"
              className="trigger-chip"
              onClick={() =>
                void window.workbench.openExternal('https://space.bilibili.com/516891894')
              }
            >
              <ExternalLink size={10} /> 灵冻不冻 (B站)
            </button>
            <button
              type="button"
              className="trigger-chip"
              onClick={() =>
                void window.workbench.openExternal('https://space.bilibili.com/1522948414/dynamic')
              }
            >
              <ExternalLink size={10} /> 母题创作者：辞雪沐春 (B站)
            </button>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <PackagePlus size={15} color="#a855f7" />
            图片 / 视频一键超分工作流（预览悬停操作条）
          </span>
          {liveInfo ? (
            liveInfo.hasNativeVideoUpscale ? (
              <span className="pill pill-emerald">
                原生图片+视频超分已就绪 (ComfyUI {liveInfo.comfyVersion || '≥ 0.42.3'})
              </span>
            ) : (
              <span className="pill pill-amber">
                ComfyUI {liveInfo.comfyVersion || '版本偏低'} · 请更新至 ≥ 0.42.3 或导入自定义工作流
              </span>
            )
          ) : (
            <span className="pill pill-violet">原生超分需 ComfyUI ≥ 0.42.3</span>
          )}
        </div>
        <div
          style={{
            padding: '8px 10px',
            borderRadius: 9,
            background: 'var(--glass-well)',
            border: '1px solid var(--border-glow)',
            fontSize: 11.5,
            color: 'var(--text-secondary)',
            lineHeight: 1.6
          }}
        >
          <div>
            <strong>版本要求说明：</strong>
            预览区悬停操作条默认直接调用 <strong>ComfyUI ≥ 0.42.3</strong> 原生内置 <code>SeedVR2</code> 图像/视频超分（零第三方放大插件，视频自动分块防爆显存并保留原音频与帧率）。
          </div>
          <div>
            如果使用的是 <strong>低于 0.42.3 的旧版本 ComfyUI</strong>，请先更新 ComfyUI，或在下方导入自定义的图片/视频超分工作流 <code>.json</code>。
          </div>
        </div>

        <div className="switch-row">
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontWeight: 600, fontSize: 12 }}>图片一键超分工作流</div>
            <div
              style={{
                fontSize: 11,
                color: 'var(--text-secondary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
              title={upscaleCfg.imageWorkflowPath || '默认：内置 ComfyUI ≥ 0.42.3 原生 SeedVR2 图片超分'}
            >
              {upscaleCfg.imageWorkflowPath || '默认：内置 ComfyUI ≥ 0.42.3 原生 SeedVR2 图片超分'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                const picked = await window.workbench.pickUpscaleWorkflow();
                if (picked) {
                  await persistUpscale(
                    { imageWorkflowPath: picked.filePath },
                    `已导入图片超分工作流：${picked.filename}`
                  );
                }
              }}
            >
              <Upload size={12} /> 导入 .json
            </button>
            {upscaleCfg.imageWorkflowPath && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  void persistUpscale({ imageWorkflowPath: '' }, '已恢复默认原生图片超分')
                }
              >
                恢复默认
              </button>
            )}
          </div>
        </div>

        <div className="switch-row">
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontWeight: 600, fontSize: 12 }}>视频一键超分工作流</div>
            <div
              style={{
                fontSize: 11,
                color: 'var(--text-secondary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
              title={upscaleCfg.videoWorkflowPath || '默认：内置 ComfyUI ≥ 0.42.3 原生 SeedVR2 视频超分'}
            >
              {upscaleCfg.videoWorkflowPath || '默认：内置 ComfyUI ≥ 0.42.3 原生 SeedVR2 视频超分'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                const picked = await window.workbench.pickUpscaleWorkflow();
                if (picked) {
                  await persistUpscale(
                    { videoWorkflowPath: picked.filePath },
                    `已导入视频超分工作流：${picked.filename}`
                  );
                }
              }}
            >
              <Upload size={12} /> 导入 .json
            </button>
            {upscaleCfg.videoWorkflowPath && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  void persistUpscale({ videoWorkflowPath: '' }, '已恢复默认原生视频超分')
                }
              >
                恢复默认
              </button>
            )}
          </div>
        </div>

        <div className="switch-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: 12 }}>默认超分倍率</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              悬停操作条的默认倍率（支持 1.0x ~ 4.0x 自定义）
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {[1.25, 1.5, 2.0, 2.5, 3.0, 4.0].map((s) => (
              <button
                key={s}
                type="button"
                className={`chip-btn tabular ${Math.abs(upscaleCfg.defaultScale - s) < 0.01 ? 'active' : ''}`}
                onClick={() => void persistUpscale({ defaultScale: s })}
              >
                {s}x
              </button>
            ))}
            <input
              type="number"
              className="input tabular"
              style={{ width: 68, padding: '4px 6px' }}
              min={1}
              max={4}
              step={0.25}
              value={upscaleCfg.defaultScale}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 1 && v <= 4) {
                  void persistUpscale({ defaultScale: v });
                }
              }}
            />
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <ShieldCheck size={15} color={addon?.loaded ? '#f5d0fe' : '#38bdf8'} />
            外部预设扩展包（可选）
          </span>
          {addon?.loaded ? (
            <span className="pill pill-violet">已挂载扩展包 · {addon.name}</span>
          ) : (
            <span className="pill pill-cyan">标准全功能版</span>
          )}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
          当前工作台已内置全部核心功能（万能工作流反射、MOSS 坐标构图画板、词库、反推、MCP、模型与画廊）。如需加载第三方工作流或 LoRA 预设包，可挂载含 manifest.json 的扩展目录：
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            className="input"
            style={{ flex: 1 }}
            value={draft.privateAddonDir}
            placeholder="未挂载外部扩展包（支持随时拖入 .json 工作流或保存本地预设）"
            onChange={(e) => setDraft({ ...draft, privateAddonDir: e.target.value })}
          />
          <button
            className="btn"
            onClick={async () => {
              const res = await window.workbench.pickAddonDir();
              if (res) {
                onAddonReloaded(res);
                setDraft((prev) => (prev ? { ...prev, privateAddonDir: res.dir } : prev));
              }
            }}
          >
            <FolderOpen size={13} /> 选择扩展目录
          </button>
          {draft.privateAddonDir && (
            <button
              className="btn"
              onClick={async () => {
                const res = await window.workbench.clearAddonDir();
                onAddonReloaded(res);
                setDraft((prev) => (prev ? { ...prev, privateAddonDir: '' } : prev));
              }}
            >
              卸载
            </button>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span>ComfyUI 环境路径</span>
          <button
            className="btn btn-sm"
            onClick={async () => {
              const detected = await window.workbench.redetectConfig();
              setDraft(detected);
              onConfigSaved(detected);
            }}
          >
            <RefreshCw size={12} /> 重新探测 Comfy Desktop
          </button>
        </div>

        <SectionLabel title="核心可执行路径" />
        <div className="field">
          <label>ComfyUI 主目录 (含 main.py)</label>
          <input
            className="input"
            value={draft.comfyUiDir}
            onChange={(e) => setDraft({ ...draft, comfyUiDir: e.target.value })}
          />
        </div>

        <div className="field">
          <label>Python 解释器路径 (.venv\Scripts\python.exe)</label>
          <input
            className="input"
            value={draft.pythonPath}
            onChange={(e) => setDraft({ ...draft, pythonPath: e.target.value })}
          />
        </div>

        <SectionLabel title="Danbooru 离线词库" />
        <DanbooruMount path={config?.danbooruDbPath} onMount={onMountDb}/>
        <button className="btn btn-sm" onClick={onOpenDictionary}>打开词库检索与随机抽卡</button>

        <SectionLabel title="共享资产目录" />
        <div className="field">
          <label>共享模型目录（支持 ComfyUI-Shared\models 或外层共享目录）</label>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              className="input"
              style={{ flex: 1 }}
              value={draft.sharedModelsDir}
              onChange={(e) => setDraft({ ...draft, sharedModelsDir: e.target.value })}
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                const dir = await window.workbench.pickDirectory('选择共享模型目录');
                if (dir) setDraft({ ...draft, sharedModelsDir: dir });
              }}
            >
              <FolderOpen size={12} /> 选择目录
            </button>
          </div>
        </div>

        <div className="field">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <label style={{ margin: 0 }}>
              外部多盘模型目录 / extra_model_paths.yaml（已自动读取 ComfyUI 同级 YAML）
            </label>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  const dir = await window.workbench.pickDirectory('添加额外模型目录 (例如 E:\\ComfyUI_Share)');
                  if (!dir) return;
                  const existing = draft.extraModelDirs || [];
                  if (existing.some((x) => x.toLowerCase() === dir.toLowerCase())) return;
                  setDraft({ ...draft, extraModelDirs: [...existing, dir] });
                }}
              >
                <FolderOpen size={12} /> 添加模型目录
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  const yamlPath = await window.workbench.pickExtraModelYaml();
                  if (!yamlPath) return;
                  const existing = draft.extraModelDirs || [];
                  if (existing.some((x) => x.toLowerCase() === yamlPath.toLowerCase())) return;
                  setDraft({ ...draft, extraModelDirs: [...existing, yamlPath] });
                }}
              >
                <Upload size={12} /> 导入 YAML
              </button>
            </div>
          </div>

          {(draft.extraModelDirs || []).length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
              {(draft.extraModelDirs || []).map((item, idx) => (
                <div
                  key={`${item}-${idx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'var(--glass-well)',
                    border: '1px solid var(--border-glow)',
                    fontSize: 11.5
                  }}
                >
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={item}>
                    {item}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        extraModelDirs: (draft.extraModelDirs || []).filter((_, i) => i !== idx)
                      })
                    }
                  >
                    <Trash2 size={11} /> 移除
                  </button>
                </div>
              ))}
            </div>
          )}

          {modelScanPreview && modelScanPreview.roots.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {modelScanPreview.roots.map((r) => (
                <span
                  key={`${r.label}-${r.path}`}
                  className={`pill ${r.exists ? 'pill-emerald' : 'pill-slate'}`}
                  title={r.path}
                  style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                  {r.label}: {r.path}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="field-row">
          <div className="field">
            <label>输入目录 (input)</label>
            <input
              className="input"
              value={draft.inputDir}
              onChange={(e) => setDraft({ ...draft, inputDir: e.target.value })}
            />
            {directoryActions('inputDir')}
          </div>
          <div className="field">
            <label>输出目录 (output)</label>
            <input
              className="input"
              value={draft.outputDir}
              onChange={(e) => setDraft({ ...draft, outputDir: e.target.value })}
            />
            {directoryActions('outputDir')}
          </div>
        </div>

        <div className="field">
          <label>快捷成品存放目录</label>
          <input className="input" value={draft.customExportDir || ''} placeholder="留空使用默认输出目录"
            onChange={(e) => setDraft({ ...draft, customExportDir: e.target.value })} />
          <div className="compact-actions">
            {directoryActions('customExportDir')}
            <select className="select" aria-label="成品存放模式" style={{ width: 'auto' }}
              value={draft.customExportMode || 'off'} onChange={(e) =>
                setDraft({ ...draft, customExportMode: e.target.value as ComfyConfig['customExportMode'] })}>
              <option value="off">关闭</option>
              <option value="move">移动省空间</option>
              <option value="copy">复制双份</option>
            </select>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 6 }}>
          <button className="btn btn-primary" onClick={() => void handleSave()}>
            <Save size={13} /> 保存配置
          </button>
          {savedNotice && <span className="pill pill-emerald">{savedNotice}</span>}
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Cpu size={14} color="#38bdf8" /> 引擎启动参数 & 节点缓存热刷新
          </span>
          <button type="button" className="btn btn-sm" onClick={onDiagnose}>环境体检</button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={refreshingNodes}
            onClick={async () => {
              setRefreshingNodes(true);
              try {
                if (onGlobalRefresh) {
                  await onGlobalRefresh();
                  setLiveInfo(await window.workbench.getComfyObjectInfo());
                  return;
                }
                const res = await window.workbench.refreshComfyNodes();
                if (res.ok) {
                  setRefreshedNodeCount(res.nodeCount);
                  window.dispatchEvent(new Event('comfy-nodes-refreshed'));
                }
                onNotify(res.message);
                void window.workbench.getComfyObjectInfo().then(setLiveInfo).catch(() => {});
              } catch (err) {
                onNotify(`热刷新节点失败: ${err instanceof Error ? err.message : String(err)}`);
              } finally {
                setRefreshingNodes(false);
              }
            }}
            title="向运行中的 ComfyUI 重新拉取节点定义，新装插件后无需重启工作台"
          >
            <Zap size={12} color="#f59e0b" /> {refreshingNodes ? '刷新中...' : '热刷新 ComfyUI 节点缓存'}
          </button>
        </div>

        <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 10, lineHeight: 1.55 }}>
          可视化控制 ComfyUI 启动命令行参数（修改并保存后，下次启动引擎生效）。默认「自动兼容」会在 NVIDIA 驱动版本低于 570 时自动跳过 <code>--use-ck-attention</code> 以防 CUDA 内核崩溃。
        </div>

        <div className="field-row">
          <div className="field">
            <label>注意力加速后端 (Attention Backend)</label>
            <select
              className="select"
              value={draft.attentionBackend || 'auto'}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  attentionBackend: e.target.value as 'auto' | 'pytorch' | 'ck_attention'
                })
              }
            >
              <option value="auto">自动兼容（驱动 &lt; 570 自动回退 PyTorch）</option>
              <option value="pytorch">强制 PyTorch SDPA（最稳兼容）</option>
              <option value="ck_attention">强制 CK-Attention（需 570+ 驱动）</option>
            </select>
          </div>
          <div className="field">
            <label>保留显存 --reserve-vram (GB，0 表示使用默认 headroom)</label>
            <input
              type="number"
              className="input"
              min={0}
              max={12}
              step={0.5}
              value={draft.reserveVramGb ?? 0}
              onChange={(e) => {
                const v = Number(e.target.value);
                setDraft({
                  ...draft,
                  reserveVramGb: Number.isFinite(v) && v >= 0 ? v : 0
                });
              }}
            />
          </div>
        </div>

        <div className="field">
          <label>附加自定义启动参数（空格分隔，如 --preview-method auto --fp16-vae）</label>
          <input
            className="input"
            placeholder="留空则使用默认参数"
            value={draft.extraLaunchArgs || ''}
            onChange={(e) => setDraft({ ...draft, extraLaunchArgs: e.target.value })}
          />
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 6 }}>
          <button className="btn btn-primary btn-sm" onClick={() => void handleSave()}>
            <Save size={12} /> 保存引擎参数
          </button>
          {refreshedNodeCount !== null ? (
            <span className="pill pill-emerald">已热刷新节点定义：{refreshedNodeCount} 个</span>
          ) : liveInfo ? (
            <span className="pill pill-emerald">
              已同步引擎节点（{liveInfo.unetNames.length} 底模 · {liveInfo.loraNames.length} LoRA）
            </span>
          ) : null}
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Link2 size={14} color="#a855f7" /> 模型智能别名映射表（不同量化 / 版本自动代换）
          </span>
          <span className="pill pill-violet">
            {Object.keys(draft.modelAliases || {}).length} 条映射
          </span>
        </div>

        <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 10, lineHeight: 1.55 }}>
          当导入外部工作流或预设引用了本机没有的量化版本/步数版本（例如 <code>krea2_turbo_int8_convrot.safetensors</code>），系统在检测依赖与排队出图时会自动将其无缝替换为你指定的本机模型，不再标红拦截。
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
          <input
            className="input"
            style={{ flex: '1 1 200px' }}
            placeholder="原工作流引用的模型文件名（如 krea2_turbo_int8_convrot.safetensors）"
            value={aliasSourceInput}
            onChange={(e) => setAliasSourceInput(e.target.value)}
          />
          <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 700 }}>→</span>
          <select
            className="select"
            style={{ flex: '1 1 220px' }}
            value={aliasTargetInput}
            onChange={(e) => setAliasTargetInput(e.target.value)}
          >
            <option value="">选择本机替代模型...</option>
            {(modelScanPreview?.items || []).map((m) => (
              <option key={m.fullPath} value={m.relativePath}>
                [{m.category}] {m.relativePath}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!aliasSourceInput.trim() || !aliasTargetInput.trim()}
            onClick={async () => {
              const src = aliasSourceInput.trim();
              const dst = aliasTargetInput.trim();
              if (!src || !dst) return;
              const updated = await window.workbench.setModelAlias(src, dst);
              setDraft(updated);
              onConfigSaved(updated);
              setAliasSourceInput('');
              setAliasTargetInput('');
              onNotify(`已记住模型映射：${src} → ${dst}`);
            }}
          >
            <Plus size={12} /> 添加映射
          </button>
        </div>

        {Object.keys(draft.modelAliases || {}).length === 0 ? (
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', padding: '6px 2px' }}>
            暂无映射规则。你也可以在「创作」页缺少模型提示栏中点击「记住别名」一键添加。
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {Object.entries(draft.modelAliases || {}).map(([srcKey, target]) => (
              <div
                key={srcKey}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '7px 10px',
                  borderRadius: 10,
                  background: 'var(--glass-well)',
                  border: '1px solid var(--border-glow)',
                  fontSize: 11.5
                }}
              >
                <span
                  style={{
                    flex: 1,
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    color: 'var(--text-secondary)'
                  }}
                  title={srcKey}
                >
                  {srcKey}
                </span>
                <span style={{ color: '#a855f7', fontWeight: 700 }}>→</span>
                <span
                  style={{
                    flex: 1,
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    color: 'var(--text-primary)',
                    fontWeight: 600
                  }}
                  title={target}
                >
                  {target}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    const updated = await window.workbench.removeModelAlias(srcKey);
                    setDraft(updated);
                    onConfigSaved(updated);
                    onNotify(`已删除映射：${srcKey}`);
                  }}
                >
                  <Trash2 size={11} /> 删除
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-title">
          <span>多源模型市场与代理节点说明</span>
          <span className="pill pill-violet">魔搭 / HF / Civitai / GitHub</span>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
          代理节点与国内镜像分流已置顶在当前「设置」页顶部「网络与代理节点设置」卡片中，与左侧「模型 → 代理节点与下载队列」实时同步；如需查看各站点延迟测速或下载队列，请点击下方快捷按钮。
        </div>
        {onOpenModelsProxy && (
          <div className="compact-actions">
            <button type="button" className="btn btn-sm" onClick={onOpenModelsProxy}>
              <Wifi size={12} /> 打开模型页测速与下载队列
            </button>
          </div>
        )}
      </div>
      </div>
    </div>
  );
};
