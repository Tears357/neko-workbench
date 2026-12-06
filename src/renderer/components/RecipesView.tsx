import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  ShieldCheck,
  Sparkles,
  Trash2
} from 'lucide-react';
import type {
  CustomRecipe,
  LoraRecipe,
  PrivateAddonState,
  SanitizeReport,
  WorkflowOverrides,
  WorkflowPreset
} from '../../shared/types';
import { SectionLabel } from './ui';

interface Props {
  addon: PrivateAddonState | null;
  customRecipes: CustomRecipe[];
  activePreset: WorkflowPreset | null;
  activeRawWorkflow: unknown;
  activeOverrides: WorkflowOverrides;
  onApplyRecipeToStudio: (recipe: LoraRecipe) => void;
  onDeleteCustomRecipe: (id: string) => void;
  onNotify: (msg: string) => void;
}

export const RecipesView: React.FC<Props> = ({
  addon,
  customRecipes,
  activePreset,
  activeRawWorkflow,
  activeOverrides,
  onApplyRecipeToStudio,
  onDeleteCustomRecipe,
  onNotify
}) => {
  const [lastSanitize, setLastSanitize] = useState<{
    filePath?: string;
    checklistPath?: string;
    report: SanitizeReport;
  } | null>(null);

  const privateRecipes = addon?.loaded ? addon.recipes : [];

  const handleExportBakedJson = async () => {
    if (!activeRawWorkflow) return;
    const res = await window.workbench.exportWorkflowJson({
      rawWorkflow: activeRawWorkflow,
      overrides: activeOverrides,
      suggestedName: activePreset?.id || 'workflow_baked'
    });
    if (!res.canceled && res.filePath) {
      onNotify(`已导出完整工作流: ${res.filePath}`);
    }
  };

  const handleExportSanitized = async () => {
    if (!activeRawWorkflow) return;
    const res = await window.workbench.exportSanitizedWorkflow({
      rawWorkflow: activeRawWorkflow,
      overrides: activeOverrides,
      suggestedName: activePreset?.id || 'public_workflow'
    });
    setLastSanitize({
      filePath: res.filePath,
      checklistPath: res.checklistPath,
      report: res.report
    });
    if (!res.canceled && res.filePath) {
      onNotify('已导出脱敏公开版 JSON 与模型清单');
    }
  };

  const handleExportRecipe = async (recipe: LoraRecipe | CustomRecipe, ext: 'json' | 'md') => {
    const content =
      ext === 'json'
        ? JSON.stringify(recipe, null, 2)
        : [
            `# ${recipe.name}`,
            '',
            `- 适用家族: ${recipe.targetFamily}`,
            recipe.baseModel ? `- 推荐底模: \`${recipe.baseModel}\`` : '',
            `- 说明: ${recipe.description}`,
            '',
            '## LoRA 组合',
            ...recipe.items.map((it) => `- #${it.index} \`${it.lora}\` (权重 ${it.strength})`),
            recipe.samplePrompt ? `\n## 示例提示词\n\`\`\`\n${recipe.samplePrompt}\n\`\`\`` : ''
          ]
            .filter(Boolean)
            .join('\n');

    const res = await window.workbench.exportRecipe({
      name: recipe.id || recipe.name,
      content,
      ext
    });
    if (!res.canceled && res.filePath) {
      onNotify(`已导出方案: ${res.filePath}`);
    }
  };

  return (
    <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 420px', gap: 10, minHeight: 0 }}>
      <section className="pane">
        <div className="pane-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <Sparkles size={15} color="#ec4899" />
            配方与方案库
          </span>
          <span className="pill pill-violet tabular">
            共 {customRecipes.length + privateRecipes.length} 套方案
          </span>
        </div>

        <div className="pane-scroll">
          {customRecipes.length > 0 && (
            <>
              <SectionLabel title={`我的自定义配方 (${customRecipes.length})`} />
              <div className="bento-pair">
                {customRecipes.map((rec) => (
                  <div className="card" key={rec.id}>
                    <div className="card-title">
                      <span>{rec.name}</span>
                      <span className="pill pill-emerald">{rec.items.length} 支 LoRA</span>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                      {rec.description || '自建配方快照'}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                      {rec.items.slice(0, 5).map((it) => (
                        <span key={it.lora} className="pill pill-slate tabular">
                          #{it.index} {it.strength}
                        </span>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
                      <button
                        className="btn btn-primary btn-sm"
                        style={{ flex: 1 }}
                        onClick={() => onApplyRecipeToStudio(rec)}
                      >
                        套用到创作区
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() => void handleExportRecipe(rec, 'md')}
                        title="导出 Markdown 配方卡"
                      >
                        <Download size={11} /> MD
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() => void handleExportRecipe(rec, 'json')}
                        title="导出 JSON"
                      >
                        JSON
                      </button>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => onDeleteCustomRecipe(rec.id)}
                        title="删除此配方"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          <SectionLabel title={`实测内置配方 (${privateRecipes.length})`} />
          {privateRecipes.length === 0 ? (
            <div className="card" style={{ color: 'var(--text-secondary)' }}>
              当前未挂载外部扩展配方库。可在“创作”页调好 LoRA 组合后点击“存为新配方”保存到本地方案库。
            </div>
          ) : (
            <div className="bento-pair">
              {privateRecipes.map((rec) => (
                <div className="card" key={rec.id}>
                  <div className="card-title">
                    <span>{rec.name}</span>
                    <span className="pill pill-violet tabular">
                      {rec.targetFamily.toUpperCase()} · {rec.items.length} 支
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    {rec.description}
                  </div>
                  {rec.baseModel && (
                    <div style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                      推荐底模: {rec.baseModel}
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
                    <button
                      className="btn btn-primary btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => onApplyRecipeToStudio(rec)}
                    >
                      套用到创作区
                    </button>
                    {rec.samplePrompt && (
                      <button
                        className="btn btn-sm"
                        onClick={() => {
                          void navigator.clipboard.writeText(rec.samplePrompt || '');
                          onNotify('已复制示例提示词');
                        }}
                      >
                        <Copy size={11} /> 词
                      </button>
                    )}
                    <button
                      className="btn btn-sm"
                      onClick={() => void handleExportRecipe(rec, 'md')}
                    >
                      <Download size={11} /> 导出
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="pane">
        <div className="pane-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <FileJson size={15} color="#8b5cf6" />
            工作流导出与公开脱敏中心
          </span>
        </div>

        <div className="pane-scroll">
          <div className="card">
            <div className="card-title">
              <span>当前编辑中工作流</span>
              <span className="pill pill-cyan">{activePreset ? activePreset.badge : '未加载'}</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              {activePreset
                ? activePreset.name
                : '请先在创作区、视频区或 MOSS 区打开一个工作流。'}
            </div>
            <button
              className="btn btn-primary"
              disabled={!activeRawWorkflow}
              onClick={() => void handleExportBakedJson()}
            >
              <Download size={14} /> 导出完整工作流 (.json)
            </button>
            <div style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
              将你在界面修改后的提示词、开关、LoRA 权重与种子烘焙回标准 ComfyUI JSON，方便自己备份或直接拖回原生画布。
            </div>
          </div>

          <div className="card">
            <div className="card-title">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={15} color="#10b981" />
                脱敏公开导出（分享专用）
              </span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              自动剥离外部扩展 LoRA 槽位、清洗 Windows 本地路径泄露、检查示例图与风险开关，并附带生成一份公开模型依赖清单 (.md)。
            </div>
            <button
              className="btn btn-emerald"
              disabled={!activeRawWorkflow}
              onClick={() => void handleExportSanitized()}
            >
              <ShieldCheck size={14} /> 一键脱敏导出公开版 + 模型清单
            </button>
          </div>

          {lastSanitize && (
            <div className="card">
              <div className="card-title">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <CheckCircle2 size={14} color="#10b981" />
                  脱敏审计报告
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div>已剥离扩展 LoRA: {lastSanitize.report.removedPrivateLoras.length} 支</div>
                <div>已清洗本地路径: {lastSanitize.report.scrubbedPathCount} 处</div>
                {lastSanitize.filePath && (
                  <div style={{ fontSize: 11, color: 'var(--text-primary)' }}>
                    导出文件: {lastSanitize.filePath}
                  </div>
                )}
              </div>
              {lastSanitize.report.warnings.length > 0 && (
                <div className="alert-banner">
                  {lastSanitize.report.warnings.map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}
              <pre
                style={{
                  margin: 0,
                  padding: 10,
                  borderRadius: 10,
                  background: 'var(--glass-well)',
                  border: '1px solid var(--border-glow)',
                  fontSize: 11,
                  maxHeight: 200,
                  overflowY: 'auto',
                  whiteSpace: 'pre-wrap'
                }}
              >
                {lastSanitize.report.modelChecklistMarkdown}
              </pre>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
