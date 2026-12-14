import { useEffect, useRef } from 'react';
import { mouthDriver } from './mouthDriver';

/**
 * Mouth / jaw region on the original 992×1340 asset (lower face under the bearskin).
 * A closed-mouth photo can only approximate speech — we exaggerate jaw drop for preview.
 */
const MOUTH = {
  /** Calibrated from skin/lip sampling on mascot-original.png (~0.53, ~0.38) */
  cx: 0.53,
  cy: 0.385,
  rx: 0.12,
  ry: 0.08,
  /** Exaggerated for preview — closed-mouth photo cannot do real lip-sync */
  maxDrop: 0.09,
};

interface MascotCanvasProps {
  src: string;
  className?: string;
  framing: 'conversation' | 'torso' | 'full' | 'hero';
}

function sourceCrop(
  framing: MascotCanvasProps['framing'],
  iw: number,
  ih: number,
): { sx: number; sy: number; sw: number; sh: number } {
  if (framing === 'conversation') {
    // Favour head + upper torso so the mouth is large on screen
    const sw = iw * 0.78;
    const sh = ih * 0.58;
    return { sx: (iw - sw) / 2 + iw * 0.02, sy: ih * 0.01, sw, sh };
  }
  if (framing === 'torso' || framing === 'hero') {
    const sw = iw * 0.88;
    const sh = ih * 0.62;
    return { sx: (iw - sw) / 2, sy: ih * 0.02, sw, sh };
  }
  return { sx: 0, sy: 0, sw: iw, sh: ih };
}

/**
 * Draws the original PNG and warps the lower-face region for mouth openness.
 * Not real lip-sync — a single closed-mouth still can only approximate jaw motion.
 */
export function MascotCanvas({ src, className, framing }: MascotCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const opennessRef = useRef(0);
  const rafRef = useRef(0);

  useEffect(() => {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    imgRef.current = img;

    const paint = () => {
      const canvas = canvasRef.current;
      const image = imgRef.current;
      if (!canvas || !image || !image.complete || image.naturalWidth === 0) {
        rafRef.current = requestAnimationFrame(paint);
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = Math.max(1, canvas.clientWidth || 400);
      const cssH = Math.max(1, canvas.clientHeight || 480);
      const tw = Math.round(cssW * dpr);
      const th = Math.round(cssH * dpr);
      if (canvas.width !== tw || canvas.height !== th) {
        canvas.width = tw;
        canvas.height = th;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (!offscreenRef.current) {
        offscreenRef.current = document.createElement('canvas');
      }
      const off = offscreenRef.current;
      if (off.width !== tw || off.height !== th) {
        off.width = tw;
        off.height = th;
      }
      const octx = off.getContext('2d');
      if (!octx) return;

      const { sx, sy, sw, sh } = sourceCrop(framing, image.naturalWidth, image.naturalHeight);
      octx.clearRect(0, 0, tw, th);
      octx.imageSmoothingEnabled = true;
      octx.imageSmoothingQuality = 'high';
      octx.drawImage(image, sx, sy, sw, sh, 0, 0, tw, th);

      ctx.clearRect(0, 0, tw, th);
      ctx.drawImage(off, 0, 0);

      const open = opennessRef.current;
      if (open > 0.02) {
        const mx = ((MOUTH.cx * image.naturalWidth - sx) / sw) * tw;
        const my = ((MOUTH.cy * image.naturalHeight - sy) / sh) * th;
        const mrx = ((MOUTH.rx * image.naturalWidth) / sw) * tw;
        const mry = ((MOUTH.ry * image.naturalHeight) / sh) * th;
        const drop = open * ((MOUTH.maxDrop * image.naturalHeight) / sh) * th;
        const pivotY = my - mry * 0.25;
        const scaleY = 1 + open * 0.85;

        // Single vertical stretch from the upper-lip pivot (smoother than band slices)
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(
          mx,
          my + drop * 0.2,
          mrx * (1 + open * 0.15),
          mry * (1.4 + open * 0.7),
          0,
          0,
          Math.PI * 2,
        );
        ctx.clip();
        ctx.translate(mx, pivotY);
        ctx.scale(1 + open * 0.04, scaleY);
        ctx.translate(-mx, -pivotY + drop * 0.15);
        ctx.drawImage(off, 0, 0);
        ctx.restore();

        // Dark cavity so “open” reads clearly on a closed-mouth photo
        if (open > 0.08) {
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(
            mx,
            my + mry * 0.08 + drop * 0.4,
            mrx * (0.4 + open * 0.42),
            mry * (0.16 + open * 0.5),
            0,
            0,
            Math.PI * 2,
          );
          ctx.fillStyle = `rgba(12, 4, 4, ${0.4 + open * 0.5})`;
          ctx.fill();
          ctx.restore();
        }
      }

      rafRef.current = requestAnimationFrame(paint);
    };

    const onReady = () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(paint);
    };
    if (img.complete) onReady();
    else img.addEventListener('load', onReady);

    const unsub = mouthDriver.subscribe((v) => {
      opennessRef.current = v;
    });

    return () => {
      unsub();
      cancelAnimationFrame(rafRef.current);
      img.removeEventListener('load', onReady);
    };
  }, [src, framing]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}
