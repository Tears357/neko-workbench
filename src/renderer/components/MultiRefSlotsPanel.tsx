import { ArrowLeft, ArrowRight, Eraser, ImagePlus } from 'lucide-react';
import type { EditableControl } from '../../shared/types';
import { toMediaUrl } from './ui';

interface ImageValue {
  localPath: string;
  previewUrl: string;
}

interface Props {
  controls: Extract<EditableControl, { kind: 'image' }>[];
  uploadedImages: Record<string, ImageValue>;
  maskedImageNodes?: Record<string, boolean>;
  inputDir: string;
  onPick: (nodeId: string) => void;
  onDrop: (nodeId: string, file: File) => void;
  onClear: (nodeId: string) => void;
  onSwap: (a: string, b: string) => void;
  onMask: (ctrl: Extract<EditableControl, { kind: 'image' }>) => void;
  isMossWorkflow?: boolean;
}

export function MultiRefSlotsPanel({
  controls,
  uploadedImages,
  maskedImageNodes,
  inputDir,
  onPick,
  onDrop,
  onClear,
  onSwap,
  onMask,
  isMossWorkflow
}: Props) {
  return (
    <div className="multi-ref-panel">
      <div className="multi-ref-heading">
        <div>
          <strong>多图参考槽位</strong>
          <span>按编号管理输入图片</span>
        </div>
        {(controls.length >= 3 || isMossWorkflow) && (
          <div className="multi-ref-tip">
            8GB 显存友好：4 路参考图建议单路 ≤ 0.25 MP（约 512px），防止 ref_kv 爆显存
          </div>
        )}
      </div>

      <div className="multi-ref-grid">
        {controls.map((ctrl, index) => {
          const staged = uploadedImages[ctrl.nodeId];
          const isMasked = Boolean(maskedImageNodes?.[ctrl.nodeId]);
          const defaultPath = ctrl.filename
            ? `${inputDir.replace(/[\\/]$/, '')}\\${ctrl.filename}`
            : '';
          const src = staged?.previewUrl || (defaultPath ? toMediaUrl(defaultPath) : '');
          const leftDisabled = index > 0 && !staged && !uploadedImages[controls[index - 1].nodeId];
          const rightDisabled =
            index < controls.length - 1 && !staged && !uploadedImages[controls[index + 1].nodeId];
          const defaultHint = '两侧都是工作流默认槽位，请先上传至少一张图片再互换';

          return (
            <div
              className="multi-ref-slot"
              key={ctrl.nodeId}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) onDrop(ctrl.nodeId, file);
              }}
            >
              <div className="card-title">
                <span>
                  图 {index + 1} · {ctrl.title}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  {isMasked && <span className="pill pill-emerald">已绘遮罩</span>}
                  <span className="pill pill-slate">{staged ? '已选' : '默认'}</span>
                </span>
              </div>

              <button
                type="button"
                className="multi-ref-preview"
                onClick={() => onPick(ctrl.nodeId)}
              >
                {src ? (
                  <img src={src} alt={ctrl.filename} />
                ) : (
                  <>
                    <ImagePlus size={20} />
                    <span>点击或拖入图片</span>
                  </>
                )}
              </button>

              <div className="multi-ref-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onPick(ctrl.nodeId)}
                >
                  上传
                </button>
                {(staged || src) && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onMask(ctrl)}
                  >
                    涂抹遮罩
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onClear(ctrl.nodeId)}
                >
                  <Eraser size={12} /> 清除
                </button>
                {index > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={leftDisabled}
                    title={leftDisabled ? defaultHint : '与左侧互换'}
                    onClick={() => onSwap(ctrl.nodeId, controls[index - 1].nodeId)}
                  >
                    <ArrowLeft size={12} />
                  </button>
                )}
                {index < controls.length - 1 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={rightDisabled}
                    title={rightDisabled ? defaultHint : '与右侧互换'}
                    onClick={() => onSwap(ctrl.nodeId, controls[index + 1].nodeId)}
                  >
                    <ArrowRight size={12} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
