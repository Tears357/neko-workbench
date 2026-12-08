import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Film, Lock, ShieldAlert } from 'lucide-react';
import type { PrivacyMaskMode } from '../../shared/types';

interface Props {
  src: string;
  alt?: string;
  isVideo?: boolean;
  masked: boolean;
  mode: PrivacyMaskMode;
  forceLocked?: boolean;
  allowPeek?: boolean;
  compact?: boolean;
  badgeText?: string;
  fit?: 'contain' | 'cover';
  imgClassName?: string;
  imgStyle?: React.CSSProperties;
  mediaLoading?: 'lazy' | 'eager';
  videoControls?: boolean;
  videoAutoPlay?: boolean;
  videoLoop?: boolean;
  videoMuted?: boolean;
  videoPreload?: 'none' | 'metadata' | 'auto';
  onImageClick?: () => void;
}

export const PrivacyMedia: React.FC<Props> = ({
  src,
  alt = '',
  isVideo = false,
  masked,
  mode,
  forceLocked = false,
  allowPeek = true,
  compact = false,
  badgeText,
  fit = 'contain',
  imgClassName,
  imgStyle,
  mediaLoading,
  videoControls = false,
  videoAutoPlay = false,
  videoLoop = false,
  videoMuted = true,
  videoPreload = 'metadata',
  onImageClick
}) => {
  const [peeking, setPeeking] = useState(false);
  const [mosaicReady, setMosaicReady] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (forceLocked || !masked) {
      setPeeking(false);
    }
  }, [forceLocked, masked, src]);

  const effectiveMasked = masked && (forceLocked || !peeking);
  const resolvedMode: 'veil' | 'mosaic' = mode === 'mosaic' ? 'mosaic' : 'veil';
  const showMosaic = effectiveMasked && resolvedMode === 'mosaic' && !isVideo && Boolean(src);

  useEffect(() => {
    if (!showMosaic) {
      setMosaicReady(false);
      return;
    }
    let cancelled = false;
    setMosaicReady(false);
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const natW = Math.max(1, img.naturalWidth || 1);
      const natH = Math.max(1, img.naturalHeight || 1);
      const smallW = compact ? 14 : 24;
      const smallH = Math.max(8, Math.min(36, Math.round((smallW * natH) / natW)));
      canvas.width = smallW;
      canvas.height = smallH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, smallW, smallH);
      ctx.drawImage(img, 0, 0, smallW, smallH);
      setMosaicReady(true);
    };
    img.onerror = () => {
      if (!cancelled) setMosaicReady(false);
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [showMosaic, src, compact]);

  const handleTogglePeek = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (forceLocked || !allowPeek) return;
    setPeeking((v) => !v);
  };

  return (
    <div className={`privacy-media-box ${fit === 'cover' ? 'fit-cover' : 'fit-contain'}`}>
      {/* Only mount raw unmasked media element when not actively masked, avoiding accidental flash */}
      {!effectiveMasked &&
        (isVideo ? (
          <video
            src={src}
            controls={videoControls}
            autoPlay={videoAutoPlay}
            loop={videoLoop}
            muted={videoMuted}
            playsInline
            preload={videoPreload}
            style={imgStyle}
          />
        ) : (
          <img
            src={src}
            alt={alt}
            loading={mediaLoading}
            className={imgClassName}
            style={imgStyle}
            onClick={onImageClick}
          />
        ))}

      {effectiveMasked && showMosaic && (
        <div
          className="privacy-mosaic-wrap"
          onClick={allowPeek && !forceLocked ? handleTogglePeek : undefined}
          title={forceLocked ? '隐私模式已开启' : '像素马赛克保护中'}
        >
          <canvas
            ref={canvasRef}
            className="privacy-mosaic-canvas"
            style={{ opacity: mosaicReady ? 1 : 0, objectFit: fit }}
          />
          {!mosaicReady && (
            <div className="privacy-veil-overlay compact">
              <Lock size={compact ? 14 : 20} />
            </div>
          )}
          {!compact && (
            <div className="privacy-mosaic-badge">
              <span>{forceLocked ? '隐私模式已锁定' : badgeText || '马赛克已保护'}</span>
              {allowPeek && !forceLocked && (
                <button
                  type="button"
                  className="privacy-peek-btn"
                  onClick={handleTogglePeek}
                >
                  <Eye size={11} /> 临时查看
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {effectiveMasked && !showMosaic && (
        <div
          className={`privacy-veil-overlay ${compact ? 'compact' : ''}`}
          onClick={allowPeek && !forceLocked && !compact ? handleTogglePeek : undefined}
          title={forceLocked ? '隐私模式已开启' : badgeText || '已启用防社死遮罩'}
        >
          {forceLocked ? (
            <ShieldAlert size={compact ? 14 : 22} />
          ) : isVideo ? (
            <Film size={compact ? 14 : 22} />
          ) : (
            <EyeOff size={compact ? 14 : 22} />
          )}
          {!compact && (
            <>
              <span style={{ fontWeight: 700, fontSize: 11.5 }}>
                {forceLocked
                  ? '隐私模式已锁定'
                  : badgeText || (isVideo ? '私密视频已遮罩' : '防社死遮罩中')}
              </span>
              {allowPeek && !forceLocked && (
                <button
                  type="button"
                  className="privacy-peek-btn"
                  onClick={handleTogglePeek}
                >
                  <Eye size={11} /> 点击临时查看
                </button>
              )}
            </>
          )}
        </div>
      )}

      {masked && !effectiveMasked && peeking && !forceLocked && !compact && (
        <button
          type="button"
          className="privacy-rehide-pill"
          onClick={handleTogglePeek}
          title="重新开启防社死遮罩"
        >
          <EyeOff size={11} /> 重新遮罩
        </button>
      )}
    </div>
  );
};
