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
  enabledImageNodes?: Record<string, boolean>;
  inputDir: string;
  onPick: (nodeId: string) => void;
  onDrop: (nodeId: string, file: File) => void;
  onClear: (nodeId: string) => void;
  onSwap: (a: string, b: string) => void;
  onMask: (ctrl: Extract<EditableControl, { kind: 'image' }>) => void;
  onToggleSlot?: (nodeId: string, enabled: boolean) => void;
  isMossWorkflow?: boolean;
  isQwen21Workflow?: boolean;
}

export function MultiRefSlotsPanel({
  controls,
  uploadedImages,
  maskedImageNodes,
  enabledImageNodes,
  inputDir,
  onPick,
  onDrop,
  onClear,
  onSwap,
  onMask,
  onToggleSlot,
  isMossWorkflow,
  isQwen21Workflow
}: Props) {
  return (
    <div className="multi-ref-panel">
      <div className="multi-ref-heading">
        <div>
          <strong>多图参考槽位</strong>
          <span>按编号管理输入图片</span>
        </div>
        {isQwen21Workflow ? (
          <div className="multi-ref-tip">
            图 1 决定输出画幅；3～4 路多图 8GB 显存建议将 QwenImage21Cache 设为 cpu（实测 39.50s 提速 3.58 倍），或设 resolution=0 分路缩放省缓存
          </div>
        ) : (
          (controls.length >= 3 || isMossWorkflow) && (
            <div className="multi-ref-tip">
              8GB 显存友好：4 路参考图建议单路 ≤ 0.25 MP（约 512px），防止 ref_kv 爆显存
            </div>
          )
        )}
      </div>

      <div className="multi-ref-grid">
        {controls.map((ctrl, index) => {
          const staged = uploadedImages[ctrl.nodeId];
          const isMasked = Boolean(maskedImageNodes?.[ctrl.nodeId]);
          const isEnabled = enabledImageNodes?.[ctrl.nodeId] ?? !ctrl.defaultDisabled;
          const slotNum = ctrl.refSlotIndex ?? index + 1;
          const slotLabel =
            isQwen21Workflow && slotNum === 1
              ? `图 1 · 主图(定画幅)`
              : `图 ${slotNum} · ${ctrl.title}`;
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
              style={!isEnabled ? { opacity: 0.68 } : undefined}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) onDrop(ctrl.nodeId, file);
              }}
            >
              <div className="card-title">
                <span>{slotLabel}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  {isMasked && <span className="pill pill-emerald">已绘遮罩</span>}
                  {ctrl.optional ? (
                    <span className={`pill ${isEnabled ? 'pill-emerald' : 'pill-slate'}`}>
                      {isEnabled ? (staged ? '已启用·已选' : '已启用') : '已停用'}
                    </span>
                  ) : (
                    <span className="pill pill-slate">{staged ? '已选' : '默认'}</span>
                  )}
                </span>
              </div>

              <button
                type="button"
                className="multi-ref-preview"
                onClick={() => onPick(ctrl.nodeId)}
              >
                {src && isEnabled ? (
                  <img src={src} alt={ctrl.filename} />
                ) : (
                  <>
                    <ImagePlus size={20} />
                    <span>{isEnabled ? '点击或拖入图片' : '未启用（上传或点启用）'}</span>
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
                {ctrl.optional && onToggleSlot && (
                  <button
                    type="button"
                    className={`btn btn-sm ${isEnabled ? '' : 'btn-primary'}`}
                    onClick={() => onToggleSlot(ctrl.nodeId, !isEnabled)}
                  >
                    {isEnabled ? '停用' : '启用'}
                  </button>
                )}
                {isEnabled && (staged || src) && (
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
