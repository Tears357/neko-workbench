import React, { useState } from 'react';
import type { ComfyStatus, GenerationEvent } from '../../shared/types';
import mascotImg from '../assets/neko-mascot.jpg';

interface Props {
  visible: boolean;
  comfyStatus: ComfyStatus;
  genEvent: GenerationEvent | null;
  isGenerating: boolean;
}

export const NekoMascot: React.FC<Props> = ({
  visible,
  comfyStatus,
  genEvent,
  isGenerating
}) => {
  const [minimized, setMinimized] = useState(false);
  if (!visible) return null;

  const isStarting = comfyStatus.state === 'starting';
  const isBusy = isGenerating || isStarting;
  const isDone = !isGenerating && genEvent?.type === 'completed';

  const statusText = isStarting
    ? '启动引擎中...'
    : isGenerating
      ? genEvent?.type === 'progress' && genEvent.max
        ? `画图中 ${Math.round(((genEvent.value || 0) / genEvent.max) * 100)}%`
        : '努力出图中...'
      : isDone
        ? '出图完成'
        : comfyStatus.state === 'running' || comfyStatus.state === 'attached'
          ? '引擎待命中'
          : '休息待机中';

  return (
    <div
      className={`neko-mascot-widget ${minimized ? 'is-mini' : ''} ${isBusy ? 'is-busy' : ''}`}
      onClick={() => setMinimized((v) => !v)}
      title={minimized ? '展开猫猫助手' : '点击收起挂件'}
    >
      <img
        src={mascotImg}
        alt="猫猫"
        className="neko-mascot-avatar"
        draggable={false}
      />
      {!minimized && (
        <div className="neko-mascot-bubble">
          <span className="neko-mascot-name">猫猫</span>
          <span className="neko-mascot-status">{statusText}</span>
        </div>
      )}
    </div>
  );
};
