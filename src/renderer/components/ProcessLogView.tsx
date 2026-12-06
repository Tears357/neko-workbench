import React, { useEffect, useRef } from 'react';
import { CheckCircle2, Terminal, Trash2 } from 'lucide-react';
import type { ComfyConfig, ComfyStatus, LogEntry } from '../../shared/types';
import { SectionLabel } from './ui';

interface Props {
  config: ComfyConfig | null;
  comfyStatus: ComfyStatus;
  logs: LogEntry[];
  onClearLogs: () => Promise<void>;
}

function stripAnsi(text: string): string {
  return text.replace(/\x1b\[[0-9;]*m/g, '');
}

function classifyLogEntry(entry: LogEntry): {
  badge: string;
  badgeColor: string;
  textColor: string;
} {
  const clean = stripAnsi(entry.text);
  if (entry.stream === 'system') {
    return {
      badge: 'SYS',
      badgeColor: 'var(--accent-cyan)',
      textColor: 'var(--accent-cyan)'
    };
  }
  if (entry.stream === 'stderr') {
    if (/\[(INFO|DEBUG)\]/i.test(clean)) {
      return {
        badge: 'INFO',
        badgeColor: 'var(--text-tertiary)',
        textColor: 'var(--text-secondary)'
      };
    }
    if (/\[(WARNING|WARN)\]/i.test(clean)) {
      return {
        badge: 'WARN',
        badgeColor: '#d97706',
        textColor: '#d97706'
      };
    }
    if (/(Traceback|Error:|Exception|ModuleNotFoundError|Cannot import|Failed|FATAL)/i.test(clean)) {
      return {
        badge: 'ERR',
        badgeColor: 'var(--accent-rose)',
        textColor: 'var(--accent-rose)'
      };
    }
    return {
      badge: 'LOG',
      badgeColor: 'var(--text-tertiary)',
      textColor: 'var(--text-secondary)'
    };
  }
  return {
    badge: 'OUT',
    badgeColor: 'var(--text-tertiary)',
    textColor: 'var(--text-primary)'
  };
}

export const ProcessLogView: React.FC<Props> = ({
  config,
  comfyStatus,
  logs,
  onClearLogs
}) => {
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs.length]);

  const isReady = comfyStatus.state === 'running' || comfyStatus.state === 'attached';

  return (
    <section className="pane" style={{ flex: 1 }}>
      <div className="pane-header">
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Terminal size={15} color="#8b5cf6" />
          <span>ComfyUI 引擎终端日志</span>
          <span className="pill pill-slate tabular">{logs.length} 行</span>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          {isReady && (
            <span className="pill pill-emerald">
              <CheckCircle2 size={11} /> 已就绪 :{comfyStatus.port}
            </span>
          )}
          <button className="btn btn-sm" onClick={() => void onClearLogs()}>
            <Trash2 size={12} /> 清空日志
          </button>
        </div>
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          padding: 14,
          gap: 10,
          overflow: 'hidden'
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: 10,
            flexShrink: 0
          }}
        >
          <div className="card" style={{ padding: '10px 12px', gap: 4 }}>
            <SectionLabel title="运行状态" />
            <div style={{ fontWeight: 700, fontSize: 13 }} className="tabular">
              {comfyStatus.state.toUpperCase()} · :{comfyStatus.port}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>{comfyStatus.baseUrl}</div>
          </div>
          <div className="card" style={{ padding: '10px 12px', gap: 4 }}>
            <SectionLabel title="显存档位" />
            <div style={{ fontWeight: 700, fontSize: 13 }}>
              {config?.launchProfile === '6g_ultra' ? '6G 救砖档' : '8G 主力档'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
              PID: {comfyStatus.pid ?? '外部/未托管'}
            </div>
          </div>
          <div className="card" style={{ padding: '10px 12px', gap: 4 }}>
            <SectionLabel title="ComfyUI 内核" />
            <div
              style={{
                fontSize: 11.5,
                color: 'var(--text-primary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
              title={config?.comfyUiDir}
            >
              {config?.comfyUiDir || '未探测'}
            </div>
            <div
              style={{
                fontSize: 10.5,
                color: 'var(--text-tertiary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
              title={config?.pythonPath}
            >
              {config?.pythonPath || '未探测'}
            </div>
          </div>
          <div className="card" style={{ padding: '10px 12px', gap: 4 }}>
            <SectionLabel title="共享路径" />
            <div
              style={{
                fontSize: 11.5,
                color: 'var(--text-primary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
              title={config?.sharedModelsDir}
            >
              模型: {config?.sharedModelsDir || '未配置'}
            </div>
            <div
              style={{
                fontSize: 10.5,
                color: 'var(--text-tertiary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
              title={config?.outputDir}
            >
              输出: {config?.outputDir || '未配置'}
            </div>
          </div>
        </div>

        {isReady && (
          <div
            className="card-soft"
            style={{
              padding: '7px 12px',
              fontSize: 11.5,
              color: 'var(--text-secondary)',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              flexShrink: 0
            }}
          >
            <CheckCircle2 size={14} color="#10b981" />
            <span>
              ComfyUI 引擎已就绪 (:{comfyStatus.port})。Python 部分插件加载时打印的 INFO / 个别缺包提示通常不影响核心出图。
            </span>
          </div>
        )}

        <div className="log-box">
          {logs.length === 0 ? (
            <div style={{ color: 'var(--text-tertiary)' }}>
              暂无日志输出。点击顶部「启动引擎」后将实时显示内核输出。
            </div>
          ) : (
            logs.map((entry) => {
              const cls = classifyLogEntry(entry);
              const clean = stripAnsi(entry.text);
              return (
                <div key={entry.id} style={{ display: 'flex', gap: 8, color: cls.textColor }}>
                  <span style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} className="tabular">
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </span>
                  <span
                    style={{
                      flexShrink: 0,
                      width: 34,
                      fontSize: 10,
                      fontWeight: 700,
                      color: cls.badgeColor
                    }}
                  >
                    {cls.badge}
                  </span>
                  <span style={{ wordBreak: 'break-all' }}>{clean}</span>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>
      </div>
    </section>
  );
};
