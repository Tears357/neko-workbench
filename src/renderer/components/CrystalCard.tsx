import React, { useRef } from 'react';
import type { VaultRarity } from '../../shared/types';

export const CrystalMotionContext = React.createContext(false);

interface CrystalCardProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  rarity?: VaultRarity;
  tiltMax?: number;
  onClick?: () => void;
  title?: string;
}

export const CrystalCard: React.FC<CrystalCardProps> = ({
  children,
  className = '',
  style,
  rarity = 'crystal',
  tiltMax = 8,
  onClick,
  title
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const crystalMotionEnabled = React.useContext(CrystalMotionContext);
  const pointer = useRef({ x: 0, y: 0 });

  const reset = React.useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    const style = cardRef.current?.style;
    style?.removeProperty('transform');
    style?.removeProperty('--mx');
    style?.removeProperty('--my');
  }, []);

  React.useLayoutEffect(() => {
    if (crystalMotionEnabled) return reset;
  }, [crystalMotionEnabled, reset]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    pointer.current.x = e.clientX;
    pointer.current.y = e.clientY;
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const card = cardRef.current;
      if (!card) return;
      const rect = card.getBoundingClientRect();
      const px = (pointer.current.x - rect.left) / Math.max(1, rect.width);
      const py = (pointer.current.y - rect.top) / Math.max(1, rect.height);
      const rotY = (px - 0.5) * 2 * tiltMax;
      const rotX = (0.5 - py) * 2 * tiltMax;
      card.style.transform = `perspective(920px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translateY(-4px)`;
      card.style.setProperty('--mx', `${px * 100}%`);
      card.style.setProperty('--my', `${py * 100}%`);
    });
  };

  return (
    <div
      ref={cardRef}
      title={title}
      onClick={onClick}
      onMouseMove={crystalMotionEnabled ? handleMouseMove : undefined}
      onMouseLeave={crystalMotionEnabled ? reset : undefined}
      className={`crystal-3d-card crystal-rarity-${rarity} ${className}`}
      style={style}
    >
      <div className="crystal-holo-foil" aria-hidden="true" />
      <div className="crystal-glare-layer" aria-hidden="true" />
      <div className="crystal-prism-rim" aria-hidden="true" />
      <div className="crystal-card-inner">{children}</div>
    </div>
  );
};
