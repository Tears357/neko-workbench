import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SkipForward } from 'lucide-react';
import type { SplashVideoItem } from '../../shared/types';

interface Props {
  video: SplashVideoItem;
  volume: number;
  onFinish: () => void;
}

export const SplashOverlay: React.FC<Props> = ({ video, volume, onFinish }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const finishedRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  const [leaving, setLeaving] = useState(false);
  const [progress, setProgress] = useState(0);

  const cleanupVideoElement = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    try {
      el.pause();
      el.removeAttribute('src');
      el.load();
    } catch {
      // ignore cleanup errors
    }
  }, []);

  const dismiss = useCallback(
    (fast: boolean) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      setLeaving(true);
      const el = videoRef.current;
      if (el) {
        try {
          el.pause();
        } catch {
          // ignore
        }
      }
      timerRef.current = window.setTimeout(() => {
        cleanupVideoElement();
        onFinishRef.current();
      }, fast ? 180 : 320);
    },
    [cleanupVideoElement]
  );

  useEffect(() => {
    finishedRef.current = false;
    setLeaving(false);
    setProgress(0);
    const el = videoRef.current;
    if (!el) return;

    const initialVol = volumeRef.current;
    const clamped = Math.max(0, Math.min(1, Number.isFinite(initialVol) ? initialVol : 0.35));
    el.volume = clamped;
    el.muted = clamped <= 0;

    void el.play().catch(async () => {
      if (finishedRef.current) return;
      try {
        el.muted = true;
        await el.play();
      } catch {
        dismiss(true);
      }
    });

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      cleanupVideoElement();
    };
  }, [video.url, cleanupVideoElement, dismiss]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.35));
    el.volume = clamped;
    el.muted = clamped <= 0;
  }, [volume]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        dismiss(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dismiss]);

  return (
    <div className={`splash-overlay ${leaving ? 'is-leaving' : ''}`} role="dialog" aria-label="启动动画">
      <video
        ref={videoRef}
        className="splash-video"
        src={video.url}
        playsInline
        preload="auto"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          const v = volumeRef.current;
          const clamped = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0.35));
          el.volume = clamped;
          el.muted = clamped <= 0;
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (el.duration > 0) {
            setProgress(Math.min(100, (el.currentTime / el.duration) * 100));
          }
        }}
        onEnded={() => dismiss(false)}
        onError={() => {
          if (!finishedRef.current) {
            dismiss(true);
          }
        }}
      />

      <button
        type="button"
        className="splash-skip-btn"
        title="点击跳过启动动画 (Esc)"
        onClick={() => dismiss(true)}
      >
        <SkipForward size={14} />
        <span>Skip</span>
      </button>

      <div className="splash-progress-track">
        <div className="splash-progress-fill" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
};
