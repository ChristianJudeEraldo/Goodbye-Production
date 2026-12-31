import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { BurstType, FireworksCanvasHandle, RocketLaunchOptions } from '../engine/types';

export interface FireworksCanvasProps {
  onBurst?: (type: BurstType) => void;
  waterReflection?: boolean;
}

interface AnyFireworksEngine {
  resize(): void;
  launchRocket(
    targetX: number,
    targetY: number,
    forcedType?: BurstType,
    options?: RocketLaunchOptions,
  ): void;
  emitFuseSparks(x: number, y: number, intensity?: number): void;
  triggerDetonation(originX: number, originY: number): void;
  cancelBarrage(): void;
  clear(): void;
  destroy(): void;
  setWaterReflection?: (enabled: boolean) => void;
}

type QueuedCall =
  | {
      kind: 'launchRocket';
      targetX: number;
      targetY: number;
      forcedType?: BurstType;
      options?: RocketLaunchOptions;
    }
  | { kind: 'emitFuseSparks'; x: number; y: number; intensity?: number }
  | { kind: 'triggerDetonation'; originX: number; originY: number };

export const FireworksCanvas = forwardRef<FireworksCanvasHandle, FireworksCanvasProps>(
  function FireworksCanvas({ onBurst, waterReflection = false }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const engineRef = useRef<AnyFireworksEngine | null>(null);
    const queueRef = useRef<QueuedCall[]>([]);
    const onBurstRef = useRef<((type: BurstType) => void) | undefined>(onBurst);
    const waterRef = useRef<boolean>(waterReflection);
    const [useFallback2D, setUseFallback2D] = useState(false);

    onBurstRef.current = onBurst;
    waterRef.current = waterReflection;

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      let cancelled = false;
      let activeEngine: AnyFireworksEngine | null = null;

      const handleResize = () => {
        activeEngine?.resize();
      };

      const flushQueue = (engine: AnyFireworksEngine) => {
        const queued = queueRef.current;
        if (queued.length === 0) return;
        queueRef.current = [];
        for (const call of queued) {
          if (call.kind === 'launchRocket') {
            engine.launchRocket(call.targetX, call.targetY, call.forcedType, call.options);
          } else if (call.kind === 'emitFuseSparks') {
            engine.emitFuseSparks(call.x, call.y, call.intensity);
          } else {
            engine.triggerDetonation(call.originX, call.originY);
          }
        }
      };

      const init = async () => {
        try {
          if (!useFallback2D) {
            const { ThreeFireworksEngine } = await import('../engine/fireworksThree');
            if (cancelled) return;
            const three = new ThreeFireworksEngine(canvas, () => onBurstRef.current);
            three.setWaterReflection(waterRef.current);
            activeEngine = three;
          } else {
            const { FireworksEngine } = await import('../engine/fireworks');
            if (cancelled) return;
            activeEngine = new FireworksEngine(canvas, () => onBurstRef.current);
          }

          engineRef.current = activeEngine;
          window.addEventListener('resize', handleResize);
          window.addEventListener('orientationchange', handleResize);
          flushQueue(activeEngine);
        } catch {
          if (!cancelled && !useFallback2D) {
            // Re-mount a fresh single <canvas> in pure 2D fallback mode
            setUseFallback2D(true);
          }
        }
      };

      void init();

      return () => {
        cancelled = true;
        window.removeEventListener('resize', handleResize);
        window.removeEventListener('orientationchange', handleResize);
        if (activeEngine) {
          activeEngine.destroy();
        }
        engineRef.current = null;
      };
    }, [useFallback2D]);

    useEffect(() => {
      engineRef.current?.setWaterReflection?.(Boolean(waterReflection));
    }, [waterReflection]);

    useImperativeHandle(
      ref,
      (): FireworksCanvasHandle => ({
        launchRocket: (targetX, targetY, forcedType, options) => {
          const engine = engineRef.current;
          if (engine) {
            engine.launchRocket(targetX, targetY, forcedType, options);
          } else {
            queueRef.current.push({ kind: 'launchRocket', targetX, targetY, forcedType, options });
          }
        },
        emitFuseSparks: (x, y, intensity) => {
          const engine = engineRef.current;
          if (engine) {
            engine.emitFuseSparks(x, y, intensity);
          } else {
            queueRef.current.push({ kind: 'emitFuseSparks', x, y, intensity });
          }
        },
        triggerDetonation: (originX, originY) => {
          const engine = engineRef.current;
          if (engine) {
            engine.triggerDetonation(originX, originY);
          } else {
            queueRef.current.push({ kind: 'triggerDetonation', originX, originY });
          }
        },
        cancelBarrage: () => {
          queueRef.current = queueRef.current.filter((call) => call.kind !== 'triggerDetonation');
          engineRef.current?.cancelBarrage();
        },
        clear: () => {
          queueRef.current = [];
          engineRef.current?.clear();
        },
      }),
      [],
    );

    return (
      <canvas
        key={useFallback2D ? 'fallback-2d' : 'webgl-hdr'}
        ref={canvasRef}
        className="fixed inset-0 z-20 h-dvh w-full pointer-events-none"
        aria-hidden="true"
      />
    );
  },
);
