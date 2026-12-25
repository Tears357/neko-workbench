import React from 'react';
import licenseText from '../../../LICENSE?raw';
import { Coffee, ExternalLink, Github, Heart, Info, ShieldCheck, X } from 'lucide-react';
import { AuthorRecommendedCard, BrandMark, SectionLabel } from './ui';

interface SupporterItem {
  name: string;
  note?: string;
}

// 后续支持者昵称可直接在此数组追加，版本更新时自动渲染到「特别鸣谢」展示区
const AFDIAN_SUPPORTERS: SupporterItem[] = [];

const REPO_URL = 'https://github.com/Tears357/neko-workbench';
const RELEASES_URL = 'https://github.com/Tears357/neko-workbench/releases';
const AFDIAN_URL = 'https://ifdian.net/a/neko-workbench';

interface Props {
  open: boolean;
  appVersion?: string;
  onClose: () => void;
}

export const AboutModal: React.FC<Props> = ({ open, appVersion, onClose }) => {
  if (!open) return null;

  const ver = appVersion || '1.7.1';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: 540 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pane-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <Info size={15} color="#8b5cf6" />
            关于猫猫工作台
          </span>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={13} /> 关闭
          </button>
        </div>

        <div className="pane-scroll" style={{ padding: 16, gap: 12 }}>
          <div className="card" style={{ gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 12,
                  background: 'var(--glass-well)',
                  border: '1px solid var(--border-glow)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <BrandMark size={28} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                    猫猫工作台
                  </span>
                  <span className="pill pill-cyan tabular">v{ver}</span>
                  <span className="pill pill-slate">仅限非商业使用</span>
                  <span className="pill pill-emerald">0 MB 显存壳</span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                  Neko Workbench · 面向 ComfyUI 创作者的轻量级零显存桌面工作台
                </div>
              </div>
            </div>

            <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              禁用 Chromium GPU 硬件合成，把显存完整留给生图与视频推理；内置万能工作流反射、社区工作流/方案/词库共享、K2 可视化选图、MOSS 画板与 Agent MCP 接管。
            </div>

            <details style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              <summary style={{ cursor: 'pointer' }}>仅限非商业使用 · 原作者 Tears357 · 查看非商业许可全文</summary>
              <pre
                tabIndex={0}
                style={{ maxHeight: '32vh', overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', userSelect: 'text' }}
              >
                {licenseText}
              </pre>
            </details>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void window.workbench.openExternal(REPO_URL)}
              >
                <Github size={12} /> GitHub 源码仓库 <ExternalLink size={11} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void window.workbench.openExternal(RELEASES_URL)}
              >
                <ShieldCheck size={12} /> 发行版与更新日志 <ExternalLink size={11} />
              </button>
            </div>
          </div>

          <div
            className="card-soft"
            style={{
              gap: 10,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              padding: '12px 14px'
            }}
          >
            <div style={{ flex: 1, minWidth: 220 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                欢迎支持作者继续维护猫猫工作台
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 3 }}>
                点击将直接调用系统默认浏览器打开爱发电主页，绝不内置任何网页组件
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              style={{ flexShrink: 0 }}
              onClick={() => void window.workbench.openExternal(AFDIAN_URL)}
            >
              <Coffee size={13} color="#ec4899" /> 支持作者（爱发电） <ExternalLink size={11} />
            </button>
          </div>

          <AuthorRecommendedCard compact />
          <SectionLabel title="💖 特别鸣谢" />
          <div style={{ fontSize: 12, lineHeight: 1.7 }}>社区功能共建：星月夜（水晶主题、水晶收藏室与效率套件）· 次元硅基猫娘（LoRA 家族联动与面板去重方案）</div>
          <div className="card" style={{ gap: 10 }}>
            <div>
              <div
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  marginBottom: 8
                }}
              >
                <Heart size={12} color="#ec4899" />
                爱发电支持者名单
              </div>
              {AFDIAN_SUPPORTERS.length > 0 ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {AFDIAN_SUPPORTERS.map((sup, idx) => (
                    <span
                      key={`${sup.name}-${idx}`}
                      className="pill pill-violet"
                      title={sup.note || undefined}
                    >
                      {sup.name}
                    </span>
                  ))}
                </div>
              ) : (
                <div
                  style={{
                    padding: '9px 12px',
                    borderRadius: 9,
                    background: 'var(--glass-well)',
                    border: '1px dashed var(--border-glow)',
                    fontSize: 11.5,
                    color: 'var(--text-tertiary)'
                  }}
                >
                  虚位以待 · 后续版本将在此展示支持者昵称名单，感谢每一位同行与投喂的伙伴。
                </div>
              )}
            </div>

            <div
              style={{
                borderTop: '1px solid var(--border-glow)',
                paddingTop: 8,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                fontSize: 11.5,
                color: 'var(--text-secondary)',
                lineHeight: 1.55
              }}
            >
              <div>
                {['Luxvanyu/prompt-craft', 'Lotus0614/ComfyUI-Prompt-Gallery',
                  'Lotus0614/moss-manga-studio', 'Lotus0614/ComfyUI-APP-MCP'].map(repo => (
                  <button key={repo} className="btn btn-sm" onClick={() => void window.workbench.openExternal('https://github.com/' + repo)}>
                    {repo.split('/')[1]}（MIT License） · 作者 {repo.split('/')[0]}
                  </button>
                ))}
              </div>
              <div>
                Tela 为外部可选挂载引擎，独立遵循 BSL-1.1（BUSL-1.1）。pi-H3 / MiniMax-H3 权重遵循 MiniMax H3 Community License Agreement。工作台不内置引擎或权重，原非商业条款继续适用。
              </div>
              <div>
                <strong>K2-Editorial</strong>（PolyForm Strict License 1.0.0 授权内置）：插件作者{' '}
                <strong>灵冻不冻 (lingdongbudong)</strong> · 母题创作者 <strong>辞雪沐春</strong>
              </div>
              <div>
                <strong>离线模型收录（45,023 条）</strong>：<strong>小翼</strong>
              </div>
              <div>
                <strong>社区词库贡献</strong>：次元硅基猫娘 · 白川凌鱼 · 咲咲夜 · 江小皮
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
