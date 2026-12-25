import React from 'react';
import { BookOpen, ExternalLink, FileText, Info, Sparkles, X } from 'lucide-react';
import { SectionLabel } from './ui';

interface Props {
  open: boolean;
  appVersion?: string;
  onClose: () => void;
  onOpenAbout?: () => void;
}

export const GuideModal: React.FC<Props> = ({ open, appVersion, onClose, onOpenAbout }) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" style={{ maxWidth: 740 }} onClick={(e) => e.stopPropagation()}>
        <div className="pane-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <BookOpen size={15} color="#8b5cf6" />
            猫猫工作台 v{appVersion || '1.7.1'} 使用说明
          </span>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={13} /> 关闭
          </button>
        </div>

        <div className="pane-scroll" style={{ padding: 16, gap: 12 }}>
          <SectionLabel title="一、3 步快速开始" />
          <div className="card" style={{ gap: 6, fontSize: 12, lineHeight: 1.65 }}>
            <div>
              <strong>1. 启动或探测引擎：</strong>点击右上角「启动引擎」拉起本机 ComfyUI；若后台已启动 ComfyUI，直接点「探测」自动接入。
            </div>
            <div>
              <strong>2. 选预设或拖入工作流：</strong>左侧「创作」页已内置 51 套开箱即用工作流（含 K2 白垩光、Krea2 原生 SeedVR2 真 4K、SeedVR2 视频超分、ACE-Step 1.5 AI 配乐及历期实测预设）；也可以直接将任意 ComfyUI <code>.json</code> 工作流拖入窗口并点击「存为预设」。
            </div>
            <div>
              <strong>3. 缺模型 / 缺节点安全锁：</strong>缺失本地模型或自定义节点时，出图按钮会自动锁定，并提供 6 源模型库下载或一键插件安装引导；补齐后即可出图。
            </div>
          </div>

          <SectionLabel title="二、K2-Editorial 插件如何安装与启用" />
          <div className="card" style={{ gap: 6, fontSize: 12, lineHeight: 1.65 }}>
            <div>
              <strong>第 1 步（安装或确认状态）：</strong>前往「设置 -&gt; K2-Editorial 官方授权内置扩展」查看安装状态。支持 GitHub 一键安装、夸克网盘备用下载、或「选择本地 ZIP 一键导入」；若你的 ComfyUI 目录里已安装该插件，页面会直接显示「已安装」。
            </div>
            <div>
              <strong>第 2 步（重启引擎加载节点）：</strong>新安装或更新插件后，需点击顶部「停止」再点「启动引擎」（或重启你外部打开的 ComfyUI），让后端重新加载 <code>K2EditorialBuilder</code> 节点。
            </div>
            <div>
              <strong>第 3 步（在工作台内直接可视化出题，无需原生画布）：</strong>回到「创作」页，选中内置的 <strong>K2 白垩光标准档 (3:4)</strong> 或 <strong>K2 平面设计档 (1:1)</strong>，点击上方 <strong>「打开 K2 可视化选图面板（选角色 · 选母题）」</strong>（或在任意工作流提示词右上角点 <strong>「K2 长文出题」</strong>），即可直接浏览 2,432 位角色立绘与 558+ 条母题缩略图、选择服装与画幅并一键应用，完全不用切回 ComfyUI 原生画布。
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
              署名保留（PolyForm Strict License 1.0.0，已获作者授权内置）：插件作者 灵冻不冻 (lingdongbudong) / 母题创作者 辞雪沐春。
            </div>
          </div>

          <SectionLabel title="三、外观同步与启动动画" />
          <div className="card" style={{ gap: 6, fontSize: 12, lineHeight: 1.65 }}>
            <div>
              <strong>跟随本机外观：</strong>点击顶部「主题背景」，可一键开启「跟随 Windows 系统浅色 / 深色模式」，或点击「一键同步本机桌面壁纸」直接沿用你的 Windows 桌面壁纸（全程零显存模糊开销）。
            </div>
            <div>
              <strong>启动开场动画：</strong>每次启动默认播放精选开场动画，右上角提供 <strong>Skip</strong> 按钮（或按 <code>Esc</code>）一键跳过；可在「设置 -&gt; 外观、背景壁纸与窗口行为」随时关闭动画或调节音量。
            </div>
          </div>

          <SectionLabel title="四、Agent / MCP 接管服务" />
          <div className="card" style={{ gap: 6, fontSize: 12, lineHeight: 1.65 }}>
            <div>
              工作台默认开启本地 <code>http://127.0.0.1:18188/mcp</code> 服务并内置 20 个工具，可在「设置 -&gt; Agent / MCP 接管服务」一键接入 DeepSeek Harness (DSH)、OpenAI Codex、Claude Code、Cursor 或 Claude Desktop（亦提供 Grok Bot Desktop 直连 JSON 复制）。
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Sparkles size={12} color="#8b5cf6" />
              程序同级目录附带完整的 README-使用与MCP接入说明.txt
            </span>
            <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
              {onOpenAbout && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    onClose();
                    onOpenAbout();
                  }}
                >
                  <Info size={12} /> 关于与特别鸣谢
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => void window.workbench.openReadmeFile()}
              >
                <FileText size={12} /> 打开本地说明文档 (.txt) <ExternalLink size={11} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
