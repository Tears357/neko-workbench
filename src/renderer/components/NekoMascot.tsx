import React, { useEffect, useState } from 'react';
import { ExternalLink, Heart, Minimize2, Sparkles } from 'lucide-react';
import type { ComfyStatus, GenerationEvent, GpuTelemetry, ThemeTone } from '../../shared/types';
import mascotImg from '../assets/neko-mascot.jpg';

const PET_COUNT_STORAGE_KEY = 'neko_pet_count_v1';

const IDLE_LINES = [
  '今天想先出哪位角色？记得顺手挑条母题~',
  '显存给你攒得满满当当，随时准备开跑！',
  '拖入任意工作流 JSON 就能秒变干净表单哦',
  '顺手摸摸头，灵感马上就来~',
  '6G / 8G 显存档位都在顶栏，随时一键切换'
];

const BUSY_LINES = [
  '正在专心跑推理，摸头可以帮我加把劲！',
  '显卡全速运转中，桌面壳 0 MB 显存绝不抢位置~',
  '趁现在抽张灵感签，提前想好下一张构图？',
  '每一兆显存都留给主模型了，再稍等一下下~',
  '进度条推进中，喝口水歇会儿，好图马上出来！'
];

const DONE_LINES = [
  '出图完成！悬停预览图还能直接点 1~4 倍超分哦',
  '叮~ 新作品已就位，快看看细节怎么样！',
  '不满意的话，悬停一键回填参数微调超快~'
];

const INSPIRATION_TIPS = [
  '灵感签：逆光发丝 + 浅景深柔光 + 暖冷色温对撞',
  '灵感签：低机位广角仰拍，把主角留在三分线焦点上',
  '灵感签：尝试 K2「3D 场景」母题配薄雾体积光',
  '灵感签：雨夜霓虹湿润地面反射 + 玻璃窗前景虚化',
  '灵感签：极简纯白棚拍 + 单侧硬光勾勒轮廓剪影',
  '灵感签：用 MOSS 画板给双人定好左右错落景别'
];

function readInitialPetCount(): number {
  try {
    const raw = localStorage.getItem(PET_COUNT_STORAGE_KEY);
    const n = Number.parseInt(raw || '0', 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

function savePetCount(count: number): void {
  try {
    localStorage.setItem(PET_COUNT_STORAGE_KEY, String(count));
  } catch {
    // ignore storage failures
  }
}

interface Props {
  visible: boolean;
  poppedOut?: boolean;
  comfyStatus: ComfyStatus;
  genEvent: GenerationEvent | null;
  isGenerating: boolean;
  onPopOut?: () => void;
}

export const NekoMascot: React.FC<Props> = ({
  visible,
  poppedOut = false,
  comfyStatus,
  genEvent,
  isGenerating,
  onPopOut
}) => {
  const [minimized, setMinimized] = useState(false);
  const [petCount, setPetCount] = useState<number>(() => readInitialPetCount());
  const [reactionTick, setReactionTick] = useState(0);
  const [customBubble, setCustomBubble] = useState<string>('');
  const [tipIndex, setTipIndex] = useState(0);

  useEffect(() => {
    if (!customBubble) return;
    const t = setTimeout(() => setCustomBubble(''), 4200);
    return () => clearTimeout(t);
  }, [customBubble, reactionTick]);

  if (!visible || poppedOut) return null;

  const isStarting = comfyStatus.state === 'starting';
  const isBusy = isGenerating || isStarting;
  const isDone = !isGenerating && genEvent?.type === 'completed';

  const progressPct =
    isGenerating && genEvent?.type === 'progress' && genEvent.max
      ? Math.max(2, Math.min(100, Math.round(((genEvent.value || 0) / genEvent.max) * 100)))
      : null;

  const defaultStatus = isStarting
    ? '启动引擎中...'
    : isGenerating
      ? progressPct !== null
        ? `画图中 ${progressPct}%`
        : '努力出图中...'
      : isDone
        ? '出图完成'
        : comfyStatus.state === 'running' || comfyStatus.state === 'attached'
          ? '引擎待命中'
          : '休息待机中';

  const handlePet = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const next = petCount + 1;
    setPetCount(next);
    savePetCount(next);
    setReactionTick((t) => t + 1);
    const pool = isBusy ? BUSY_LINES : isDone ? DONE_LINES : IDLE_LINES;
    setCustomBubble(pool[next % pool.length]);
  };

  const handleDrawTip = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextIdx = (tipIndex + 1) % INSPIRATION_TIPS.length;
    setTipIndex(nextIdx);
    setReactionTick((t) => t + 1);
    setCustomBubble(INSPIRATION_TIPS[nextIdx]);
  };

  if (minimized) {
    return (
      <div
        className={`neko-mascot-widget is-mini ${isBusy ? 'is-busy' : ''}`}
        onClick={() => setMinimized(false)}
        title="点击展开猫猫互动挂件"
      >
        <img
          src={mascotImg}
          alt="猫猫"
          className="neko-mascot-avatar"
          draggable={false}
        />
        {progressPct !== null && (
          <span className="neko-mascot-mini-pct tabular">{progressPct}%</span>
        )}
      </div>
    );
  }

  return (
    <div
      className={`neko-mascot-widget ${isBusy ? 'is-busy' : ''} ${reactionTick > 0 ? 'is-interactive' : ''}`}
    >
      <button
        type="button"
        className="neko-mascot-avatar-btn"
        onClick={handlePet}
        title="点我摸摸头~（支持等待生图时互动打气）"
      >
        <img
          key={reactionTick}
          src={mascotImg}
          alt="猫猫"
          className={`neko-mascot-avatar ${reactionTick > 0 ? 'is-boop' : ''}`}
          draggable={false}
        />
        {petCount > 0 && <span className="neko-pet-badge tabular">♥ {petCount}</span>}
      </button>

      <div className="neko-mascot-body">
        <div className="neko-mascot-head">
          <span className="neko-mascot-name">猫猫助手</span>
          <span className={`neko-mascot-status ${isBusy ? 'is-busy' : ''}`}>{defaultStatus}</span>
          <div className="neko-mascot-tools">
            {onPopOut && (
              <button
                type="button"
                className="neko-mini-icon-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onPopOut();
                }}
                title="弹出为独立桌面悬浮挂件"
              >
                <ExternalLink size={11} />
              </button>
            )}
            <button
              type="button"
              className="neko-mini-icon-btn"
              onClick={(e) => {
                e.stopPropagation();
                setMinimized(true);
              }}
              title="收起为小头像"
            >
              <Minimize2 size={11} />
            </button>
          </div>
        </div>

        <div className="neko-mascot-line" title={customBubble || defaultStatus}>
          {customBubble || (isBusy ? '点击头像摸头打气，或抽张灵感签~' : '点头像摸摸头，右上角可弹出独立桌面挂件')}
        </div>

        {progressPct !== null && (
          <div className="neko-mascot-progress-track">
            <div className="neko-mascot-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
        )}

        <div className="neko-mascot-actions">
          <button type="button" className="neko-chip-action" onClick={handlePet}>
            <Heart size={10} /> 摸头打气
          </button>
          <button type="button" className="neko-chip-action" onClick={handleDrawTip}>
            <Sparkles size={10} /> 灵感签
          </button>
          {onPopOut && (
            <button
              type="button"
              className="neko-chip-action is-accent"
              onClick={(e) => {
                e.stopPropagation();
                onPopOut();
              }}
            >
              <ExternalLink size={10} /> 独立小窗
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const MascotPopoutApp: React.FC = () => {
  const [themeTone, setThemeTone] = useState<ThemeTone>('light');
  const [comfyStatus, setComfyStatus] = useState<ComfyStatus>({
    state: 'stopped',
    pid: null,
    port: 8188,
    baseUrl: 'http://127.0.0.1:8188',
    message: '休息待机中',
    queueRemaining: 0
  });
  const [isGenerating, setIsGenerating] = useState(false);
  const [genEvent, setGenEvent] = useState<GenerationEvent | null>(null);
  const [telemetry, setTelemetry] = useState<GpuTelemetry>({
    available: false,
    gpuName: 'GPU',
    vramUsedMiB: 0,
    vramTotalMiB: 8188,
    gpuUtilPct: 0,
    ramUsedMiB: 0,
    ramTotalMiB: 32768,
    timestamp: 0
  });
  const [petCount, setPetCount] = useState<number>(() => readInitialPetCount());
  const [reactionTick, setReactionTick] = useState(0);
  const [bubbleText, setBubbleText] = useState('已弹出为独立桌面挂件，随时拖动摆放~');
  const [tipIndex, setTipIndex] = useState(0);

  useEffect(() => {
    void window.workbench.getMascotState().then((st) => {
      setComfyStatus(st.comfyStatus);
      setIsGenerating(st.isGenerating);
      setTelemetry(st.telemetry);
      setThemeTone(st.themeTone);
    });

    const offStatus = window.workbench.onComfyStatus((st) => setComfyStatus(st));
    const offTel = window.workbench.onTelemetry((t) => setTelemetry(t));
    const offTheme = window.workbench.onMascotThemeChanged((tone) => setThemeTone(tone));
    const offGen = window.workbench.onGenerationEvent((ev) => {
      setGenEvent(ev);
      if (ev.type === 'progress' || ev.type === 'executing') {
        setIsGenerating(true);
      } else if (ev.type === 'completed' || ev.type === 'error') {
        setIsGenerating(false);
        if (ev.type === 'completed') {
          setBubbleText(DONE_LINES[0]);
        }
      }
    });

    return () => {
      offStatus();
      offTel();
      offTheme();
      offGen();
    };
  }, []);

  const isStarting = comfyStatus.state === 'starting';
  const isBusy = isGenerating || isStarting;
  const isDone = !isGenerating && genEvent?.type === 'completed';
  const progressPct =
    isGenerating && genEvent?.type === 'progress' && genEvent.max
      ? Math.max(2, Math.min(100, Math.round(((genEvent.value || 0) / genEvent.max) * 100)))
      : null;

  const statusText = isStarting
    ? '启动引擎中...'
    : isGenerating
      ? progressPct !== null
        ? `画图中 ${progressPct}%`
        : '努力出图中...'
      : isDone
        ? '出图完成'
        : comfyStatus.state === 'running' || comfyStatus.state === 'attached'
          ? `在线 :${comfyStatus.port}`
          : '待机中';

  const handlePet = () => {
    const next = petCount + 1;
    setPetCount(next);
    savePetCount(next);
    setReactionTick((t) => t + 1);
    const pool = isBusy ? BUSY_LINES : isDone ? DONE_LINES : IDLE_LINES;
    setBubbleText(pool[next % pool.length]);
  };

  const handleDrawTip = () => {
    const nextIdx = (tipIndex + 1) % INSPIRATION_TIPS.length;
    setTipIndex(nextIdx);
    setReactionTick((t) => t + 1);
    setBubbleText(INSPIRATION_TIPS[nextIdx]);
  };

  return (
    <div
      className="app-root neko-popout-root"
      data-theme={themeTone}
      data-preset={themeTone === 'dark' ? 'nebula-dark' : 'pastel-sakura'}
    >
      <div className="neko-popout-shell">
        <div className="neko-popout-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="neko-mascot-name">猫猫桌面挂件</span>
            <span className={`pill ${isBusy ? 'pill-violet' : 'pill-cyan'}`} style={{ fontSize: 10, padding: '1px 7px' }}>
              {statusText}
            </span>
          </div>
          <div className="neko-popout-winbtns">
            <button
              type="button"
              className="neko-chip-action"
              onClick={() => void window.workbench.focusMainWindow()}
              title="呼出工作台主窗口"
            >
              主窗
            </button>
            <button
              type="button"
              className="neko-chip-action"
              onClick={() => void window.workbench.closeMascotWindow()}
              title="关闭独立窗口，停靠回主界面右下角"
            >
              停靠
            </button>
          </div>
        </div>

        <div className="neko-popout-main">
          <button
            type="button"
            className="neko-mascot-avatar-btn"
            onClick={handlePet}
            title="点我摸摸头~"
          >
            <img
              key={reactionTick}
              src={mascotImg}
              alt="猫猫"
              className={`neko-mascot-avatar is-popout ${isBusy ? 'is-busy' : ''} ${reactionTick > 0 ? 'is-boop' : ''}`}
              draggable={false}
            />
            <span className="neko-pet-badge tabular">♥ {petCount}</span>
          </button>

          <div className="neko-popout-bubble">
            <div className="neko-popout-text">{bubbleText}</div>
            {progressPct !== null && (
              <div className="neko-mascot-progress-track">
                <div className="neko-mascot-progress-fill" style={{ width: `${progressPct}%` }} />
              </div>
            )}
            <div className="neko-popout-telemetry tabular">
              <span>
                VRAM {(telemetry.vramUsedMiB / 1024).toFixed(1)}/{(telemetry.vramTotalMiB / 1024).toFixed(1)}G
              </span>
              <span>
                RAM {(telemetry.ramUsedMiB / 1024).toFixed(1)}/{(telemetry.ramTotalMiB / 1024).toFixed(0)}G
              </span>
            </div>
          </div>
        </div>

        <div className="neko-popout-footer">
          <button type="button" className="neko-chip-action is-accent" onClick={handlePet}>
            <Heart size={11} /> 摸头打气
          </button>
          <button type="button" className="neko-chip-action" onClick={handleDrawTip}>
            <Sparkles size={11} /> 抽个灵感签
          </button>
        </div>
      </div>
    </div>
  );
};
