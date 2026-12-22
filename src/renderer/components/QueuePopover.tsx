import React, { useEffect, useRef, useState } from 'react';
import { ListOrdered, RefreshCw, Square, Trash2, X, Zap } from 'lucide-react';
import type { ComfyQueueSnapshot, ComfyStatus } from '../../shared/types';

interface Props {
  onGlobalRefresh?: () => Promise<void>;
  comfyStatus: ComfyStatus;
  isGenerating: boolean;
  onNotify: (msg: string) => void;
}

export const QueuePopover: React.FC<Props> = ({ onGlobalRefresh, comfyStatus, isGenerating, onNotify }) => {
  const [open, setOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<ComfyQueueSnapshot>({
    connected: false,
    running: [],
    pending: []
  });
  const [loading, setLoading] = useState(false);
  const [refreshingNodes, setRefreshingNodes] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const isRunning = comfyStatus.state === 'running' || comfyStatus.state === 'attached';

  const fetchQueue = async (silent = true) => {
    if (!isRunning) {
      setSnapshot({ connected: false, running: [], pending: [] });
      return;
    }
    if (!silent) setLoading(true);
    try {
      const next = await window.workbench.getComfyQueue();
      setSnapshot(next);
    } catch {
      // ignore transient errors
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    if (!isRunning) {
      setSnapshot({ connected: false, running: [], pending: [] });
      return;
    }
    void fetchQueue(true);
    const shouldPollFast = open || isGenerating || (comfyStatus.queueRemaining || 0) > 0;
    const intervalMs = shouldPollFast ? 2500 : 8000;
    const timer = window.setInterval(() => {
      void fetchQueue(true);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isRunning, open, isGenerating, comfyStatus.queueRemaining]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const totalCount = Math.max(
    snapshot.running.length + snapshot.pending.length,
    comfyStatus.queueRemaining || 0
  );

  const handleInterrupt = async () => {
    try {
      const ok = await window.workbench.interruptComfy();
      onNotify(ok ? '已发送中断信号给 ComfyUI 当前任务' : '中断请求未生效');
      window.setTimeout(() => void fetchQueue(true), 600);
    } catch (err) {
      onNotify(`中断失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleDeletePending = async (promptId: string) => {
    try {
      const ok = await window.workbench.deleteComfyQueueItem(promptId);
      if (ok) {
        onNotify('已取消该排队任务');
        await fetchQueue(true);
      } else {
        onNotify('未能取消该任务（可能已开始执行）');
      }
    } catch (err) {
      onNotify(`取消任务失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleClearPending = async () => {
    try {
      const ok = await window.workbench.clearComfyQueue();
      if (ok) {
        onNotify('已清空全部待执行队列');
        await fetchQueue(true);
      } else {
        onNotify('清空队列失败');
      }
    } catch (err) {
      onNotify(`清空队列失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleRefreshNodes = async () => {
    if (!isRunning || refreshingNodes) return;
    setRefreshingNodes(true);
    try {
      if (onGlobalRefresh) return await onGlobalRefresh();
      const res = await window.workbench.refreshComfyNodes();
      if (res.ok) window.dispatchEvent(new Event('comfy-nodes-refreshed'));
      onNotify(res.message);
    } catch (err) {
      onNotify(`节点刷新失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRefreshingNodes(false);
    }
  };

  return (
    <div ref={wrapRef} className="queue-wrap" style={{ position: 'relative' }}>
      <button
        type="button"
        className={`btn btn-sm ${totalCount > 0 ? 'btn-primary' : ''}`}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void fetchQueue(false);
        }}
        title="查看并管理 ComfyUI 实时任务队列（支持取消排队任务、中断当前任务、热刷新节点）"
        style={{ gap: 5 }}
      >
        <ListOrdered size={12} />
        <span className="topbar-btn-label">队列</span>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: 18,
            height: 16,
            padding: '0 5px',
            borderRadius: 999,
            fontSize: 10.5,
            fontWeight: 700,
            background: totalCount > 0 ? 'rgba(255,255,255,0.24)' : 'var(--glass-well)',
            color: totalCount > 0 ? '#fff' : 'var(--text-secondary)'
          }}
        >
          {totalCount}
        </span>
      </button>

      {open && (
        <div className="queue-popover">
          <div className="queue-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12.5 }}>
              <ListOrdered size={14} color="#a855f7" />
              <span>实时出图队列</span>
              <span className="pill pill-violet" style={{ fontSize: 10 }}>
                运行 {snapshot.running.length} / 等待 {snapshot.pending.length}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!isRunning || loading}
                onClick={() => { void fetchQueue(false); void onGlobalRefresh?.(); }}
                title="刷新队列状态"
                style={{ padding: '3px 6px' }}
              >
                <RefreshCw size={11} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setOpen(false)}
                style={{ padding: '3px 6px' }}
              >
                <X size={11} />
              </button>
            </div>
          </div>

          {!isRunning ? (
            <div style={{ padding: '18px 12px', textAlign: 'center', fontSize: 12, color: 'var(--text-secondary)' }}>
              ComfyUI 引擎尚未启动或附着，请先点击右上角「启动引擎」或「探测」。
            </div>
          ) : (
            <>
              <div className="queue-body">
                {snapshot.running.length === 0 && snapshot.pending.length === 0 ? (
                  <div style={{ padding: '16px 10px', textAlign: 'center', fontSize: 12, color: 'var(--text-secondary)' }}>
                    当前队列空闲，随时可以开始出图或批量任务。
                  </div>
                ) : (
                  <>
                    {snapshot.running.length > 0 && (
                      <div style={{ marginBottom: 8 }}>
                        <div className="queue-section-label">正在执行</div>
                        {snapshot.running.map((job) => (
                          <div key={job.promptId} className="queue-item running">
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div className="queue-item-title" title={job.label}>
                                #{job.number} · {job.label}
                              </div>
                              <div className="queue-item-sub">ID: {job.promptId.slice(0, 12)}</div>
                            </div>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => void handleInterrupt()}
                              title="中断当前正在运行的任务"
                              style={{ padding: '3px 7px', fontSize: 11 }}
                            >
                              <Square size={10} /> 中断
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {snapshot.pending.length > 0 && (
                      <div>
                        <div className="queue-section-label">排队等待中 ({snapshot.pending.length})</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 220, overflowY: 'auto' }}>
                          {snapshot.pending.map((job) => (
                            <div key={job.promptId} className="queue-item">
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className="queue-item-title" title={job.label}>
                                  #{job.number} · {job.label}
                                </div>
                                <div className="queue-item-sub">ID: {job.promptId.slice(0, 12)}</div>
                              </div>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => void handleDeletePending(job.promptId)}
                                title="从队列移除该待执行任务"
                                style={{ padding: '3px 7px', fontSize: 11 }}
                              >
                                <Trash2 size={10} /> 取消
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="queue-footer">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={refreshingNodes}
                  onClick={() => void handleRefreshNodes()}
                  title="向运行中的 ComfyUI 重新拉取最新节点定义缓存（新装插件后免重启桌面端）"
                >
                  <Zap size={11} color="#f59e0b" /> {refreshingNodes ? '刷新中...' : '热刷新节点'}
                </button>
                <div style={{ display: 'flex', gap: 6 }}>
                  {snapshot.pending.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void handleClearPending()}
                    >
                      <Trash2 size={11} /> 清空等待
                    </button>
                  )}
                  {snapshot.running.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => void handleInterrupt()}
                    >
                      <Square size={10} /> 中断当前
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
