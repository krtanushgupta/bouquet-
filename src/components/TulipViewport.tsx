import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { SceneErrorBoundary } from './SceneErrorBoundary';
import { TulipSceneContent, TulipSceneHandle } from '../tulip/r3f/TulipSceneContent';
import { CAMERA_PRESETS, CameraPresetId, FocusInfo, TulipSimulationState } from '../tulip/types';

export interface TulipViewportHandle {
  triggerWatering: () => void;
  resetAll: () => void;
  setCameraPreset: (preset: CameraPresetId) => void;
}

interface TulipViewportProps {
  state: TulipSimulationState;
  onBloomSync: (bloom: number) => void;
  onHoverPetalChange: (petalIndex: number | null) => void;
  onFocusChange: (info: FocusInfo) => void;
  onResetScene?: () => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export const TulipViewport = forwardRef<TulipViewportHandle, TulipViewportProps>(
  function TulipViewport(
    { state, onBloomSync, onHoverPetalChange, onFocusChange, onResetScene },
    ref,
  ) {
    const sceneRef = useRef<TulipSceneHandle | null>(null);
    const [contextLost, setContextLost] = useState(false);

    const isSoftwareGl = useMemo(() => detectSoftwareWebGL(), []);
    const initialPreset = useMemo(
      () => CAMERA_PRESETS.find((p) => p.id === state.cameraPreset) ?? CAMERA_PRESETS[0],
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [],
    );

    useImperativeHandle(ref, () => ({
      triggerWatering: () => sceneRef.current?.triggerWatering(),
      resetAll: () => sceneRef.current?.resetAll(),
      setCameraPreset: (preset: CameraPresetId) => sceneRef.current?.setCameraPreset(preset),
    }));

    return (
      <SceneErrorBoundary onReset={onResetScene}>
        <div
          className="fixed inset-0 w-full h-full touch-none select-none"
          aria-label="Interactive 3D Botanical Arrangement Viewport"
        >
          <Canvas
            shadows={!isSoftwareGl}
            dpr={isSoftwareGl ? 1 : [1, 2]}
            frameloop={isSoftwareGl ? 'demand' : 'always'}
            camera={{
              position: initialPreset.position,
              fov: initialPreset.fov,
              near: 0.08,
              far: 45,
            }}
            gl={{
              antialias: !isSoftwareGl,
              powerPreference: 'high-performance',
              toneMapping: isSoftwareGl ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping,
              toneMappingExposure: 1.08,
              outputColorSpace: THREE.SRGBColorSpace,
            }}
            onCreated={({ gl }) => {
              const canvas = gl.domElement;
              canvas.addEventListener('webglcontextlost', (e) => {
                e.preventDefault();
                setContextLost(true);
              });
              canvas.addEventListener('webglcontextrestored', () => {
                setContextLost(false);
              });
            }}
          >
            <TulipSceneContent
              ref={sceneRef}
              state={state}
              isSoftwareGl={isSoftwareGl}
              onBloomChange={onBloomSync}
              onHoverPetalChange={onHoverPetalChange}
              onFocusChange={onFocusChange}
            />
          </Canvas>

          {contextLost && (
            <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#090a0c] text-[#ece8e1] p-6">
              <div className="max-w-sm text-center space-y-2 border border-white/10 bg-[#111318] px-6 py-5 rounded-xl">
                <p className="font-display text-2xl">Graphics Context Interrupted</p>
                <p className="text-sm text-[#a6a29a]">
                  The 3D WebGL context was suspended by your browser. Reload or tap anywhere to restore the studio view.
                </p>
              </div>
            </div>
          )}
        </div>
      </SceneErrorBoundary>
    );
  },
);
