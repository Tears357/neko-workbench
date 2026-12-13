import React, { useEffect, useState } from 'react';
import { Copy, RefreshCw, X } from 'lucide-react';
import type { EnvDiagnostic } from '../../shared/types';

const labels = { ok: '正常', warn: '注意', error: '异常' };

export function EnvDiagnosticsModal({ onClose }: { onClose: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const [items, setItems] = useState<EnvDiagnostic[] | null>(null);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', escape);
    return () => { window.removeEventListener('keydown', escape); };
  }, [onClose]);

  useEffect(() => {
    let closed = false;
    window.workbench.diagnoseEnv().then(report => {
      if (!closed) setItems(report);
    }).catch(() => {
      if (!closed) setItems([{ id: 'ipc', title: '环境体检', status: 'error', summary: '体检请求失败，请重检。' }]);
    });
    return () => { closed = true; };
  }, [attempt]);

  const copy = async () => {
    if (!items) return;
    const report = items.map(item =>
      [`[${labels[item.status]}] ${item.title} · ${item.summary}`, item.detail, item.fixHint].filter(Boolean).join('  ')
    ).join('\n');
    try {
      await navigator.clipboard.writeText('猫猫工作台 · 环境体检\n' + report
        .replace(/[a-z]:[\\/]Users[\\/][^\\/\n]+/gi, '<USER>')
        .replace(/[a-z]:[\\/][^\n]*/gi, '<ComfyUI>'));
      setFeedback('已复制脱敏报告');
    } catch { setFeedback('复制失败，请检查剪贴板权限'); }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section className="modal-panel env-panel" role="dialog" aria-modal="true" aria-label="环境体检" onClick={e => e.stopPropagation()}>
        <div className="pane-header">
          环境体检
          <button className="btn btn-sm" autoFocus aria-label="关闭" onClick={onClose}><X size={14} /></button>
        </div>
        <div className="pane-scroll">
          {!items ? '正在检查已保存的配置、驱动、依赖和引擎连接…' : items.map(item => (
            <div key={item.id} className="env-row" data-status={item.status}>
              <strong>{labels[item.status]} · {item.title}</strong>
              <div>{item.summary}{item.detail && <span> · {item.detail}</span>}</div>
              {item.fixHint && <div>{item.fixHint}</div>}
            </div>
          ))}
        </div>
        <div className="pane-header">
          <span role="status">{feedback || (items ? `${items.length} 项检查，${items.filter(i => i.status !== 'ok').length} 项需关注` : '只读检查，不修改环境')}</span>
          <button className="btn btn-sm" disabled={!items} onClick={() => {
            setItems(null);
            setFeedback('');
            setAttempt(n => n + 1);
          }}><RefreshCw size={12} /> 重检</button>
          <button className="btn btn-sm btn-primary" disabled={!items} onClick={copy}><Copy size={12} /> 复制脱敏诊断报告</button>
        </div>
      </section>
    </div>
  );
}
