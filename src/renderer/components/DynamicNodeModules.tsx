import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Cpu, Pin, Trash2 } from 'lucide-react';
import type {
  DynamicNodeStage,
  DynamicWidgetField,
  EditableControl,
  WorkflowOverrides
} from '../../shared/types';
import { PrecisionSlider, ToggleSwitch } from './ui';

type DynamicNodeControl = Extract<EditableControl, { kind: 'dynamic_node' }>;

const STAGE_LABELS: Record<DynamicNodeStage, string> = {
  input: '素材输入',
  prompt: '文本与词库',
  model: '模型与扩展',
  sampling: '采样与调度',
  control: '控图与细节修复',
  post: '放大与后处理',
  other: '其他扩展节点'
};

interface Props {
  dynamicControls: DynamicNodeControl[];
  overrides: WorkflowOverrides;
  pinnedNodeIds: string[];
  onTogglePin: (nodeId: string) => void;
  onChangeField: (nodeId: string, fieldName: string, value: unknown) => void;
}

export const DynamicNodeCard: React.FC<{
  ctrl: DynamicNodeControl;
  overrides: WorkflowOverrides;
  pinned: boolean;
  onTogglePin: (nodeId: string) => void;
  onChangeField: (nodeId: string, fieldName: string, value: unknown) => void;
}> = ({ ctrl, overrides, pinned, onTogglePin, onChangeField }) => {
  const nodeOv = overrides[ctrl.nodeId] || {};

  const renderField = (field: DynamicWidgetField) => {
    const val = nodeOv[field.name] !== undefined ? nodeOv[field.name] : field.value;

    if (field.valueType === 'BOOLEAN') {
      return (
        <div key={field.name} className="switch-row">
          <span style={{ fontSize: 12, fontWeight: 500 }}>{field.label}</span>
          <ToggleSwitch
            checked={Boolean(val)}
            label={field.label}
            onChange={(checked) => onChangeField(ctrl.nodeId, field.name, checked)}
          />
        </div>
      );
    }

    if (field.valueType === 'COMBO' && field.options && field.options.length > 0) {
      return (
        <div key={field.name} className="field">
          <label>{field.label}</label>
          <select
            className="select"
            value={String(val)}
            onChange={(e) => onChangeField(ctrl.nodeId, field.name, e.target.value)}
          >
            {field.options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (field.valueType === 'INT' || field.valueType === 'FLOAT') {
      const numVal = Number(val ?? 0);
      const min = field.min ?? 0;
      const max = field.max ?? (field.valueType === 'FLOAT' ? Math.max(10, numVal * 2) : Math.max(100, numVal * 2));
      const step = field.step ?? (field.valueType === 'FLOAT' ? 0.05 : 1);
      const useSlider = max > min && max - min <= 4096;

      return (
        <div key={field.name} className="field">
          <label>
            {field.label} ({numVal})
          </label>
          {useSlider ? (
            <PrecisionSlider
              value={numVal}
              min={min}
              max={max}
              step={step}
              onChange={(next) => onChangeField(ctrl.nodeId, field.name, next)}
            />
          ) : (
            <input
              type="number"
              className="input tabular"
              step={step}
              value={numVal}
              onChange={(e) => onChangeField(ctrl.nodeId, field.name, Number(e.target.value))}
            />
          )}
        </div>
      );
    }

    if (field.multiline) {
      const displayText =
        typeof val === 'object' && val !== null ? JSON.stringify(val) : String(val ?? '');
      return (
        <div key={field.name} className="field">
          <label>{field.label}</label>
          <textarea
            className="textarea"
            style={{ minHeight: 74 }}
            value={displayText}
            onChange={(e) => onChangeField(ctrl.nodeId, field.name, e.target.value)}
          />
        </div>
      );
    }

    const displayInput =
      typeof val === 'object' && val !== null ? JSON.stringify(val) : String(val ?? '');
    return (
      <div key={field.name} className="field">
        <label>{field.label}</label>
        <input
          className="input"
          value={displayInput}
          onChange={(e) => onChangeField(ctrl.nodeId, field.name, e.target.value)}
        />
      </div>
    );
  };

  return (
    <div className="card">
      <div className="card-title">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Cpu size={13} color="#8b5cf6" />
          <span>{ctrl.title}</span>
          <span className="pill pill-slate" style={{ fontSize: 10 }}>
            {ctrl.groupTitle || STAGE_LABELS[ctrl.stage]}
          </span>
        </span>
        <button
          type="button"
          className={`btn btn-sm ${pinned ? 'btn-danger' : ''}`}
          title={pinned ? '移出主面板并收回到扩展区' : '固定到主参数流'}
          onClick={() => onTogglePin(ctrl.nodeId)}
        >
          {pinned ? <Trash2 size={11} /> : <Pin size={11} />}
          {pinned ? '移出面板' : '固定主区'}
        </button>
      </div>
      <div className="dynamic-fields-grid">{ctrl.fields.map(renderField)}</div>
    </div>
  );
};

export const DynamicNodeModules: React.FC<Props> = ({
  dynamicControls,
  overrides,
  pinnedNodeIds,
  onTogglePin,
  onChangeField
}) => {
  const [expanded, setExpanded] = useState(false);

  const unpinned = dynamicControls.filter((c) => !pinnedNodeIds.includes(c.nodeId));
  if (unpinned.length === 0) return null;

  return (
    <div className="card">
      <div
        className="card-title"
        style={{ cursor: 'pointer', marginBottom: 0 }}
        onClick={() => setExpanded((v) => !v)}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Cpu size={14} color="#8b5cf6" />
          <span>自适应识别的扩展节点 ({unpinned.length} 个可调模块)</span>
        </span>
        <span className="btn btn-sm">
          {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          {expanded ? '收起' : '展开调节'}
        </span>
      </div>

      {expanded && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
          {unpinned.map((ctrl) => (
            <DynamicNodeCard
              key={ctrl.nodeId}
              ctrl={ctrl}
              overrides={overrides}
              pinned={false}
              onTogglePin={onTogglePin}
              onChangeField={onChangeField}
            />
          ))}
        </div>
      )}
    </div>
  );
};
