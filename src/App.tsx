import { useCallback, useEffect, useRef, useState } from 'react';
import { BotanicalHUD } from './components/BotanicalHUD';
import { TulipViewport, TulipViewportHandle } from './components/TulipViewport';
import {
  CameraPresetId,
  ClickMode,
  CultivarId,
  FocusInfo,
  SpeciesMode,
  TulipSimulationState,
} from './tulip/types';

const INITIAL_STATE: TulipSimulationState = {
  bloom: 0.52,
  autoBloom: false,
  windStrength: 0.32,
  paused: false,
  cultivar: 'ivory',
  speciesMode: 'arrangement',
  lightingMood: 'sunlit',
  cameraPreset: 'portrait',
  dofEnabled: true,
  clickMode: 'focus',
};

export default function App() {
  const viewportRef = useRef<TulipViewportHandle | null>(null);
  const [simState, setSimState] = useState<TulipSimulationState>(INITIAL_STATE);
  const [hoveredPetal, setHoveredPetal] = useState<number | null>(null);
  const [focusInfo, setFocusInfo] = useState<FocusInfo>({ label: 'Portrait', distance: 4.55 });
  const [controlsHidden, setControlsHidden] = useState(false);

  const handleBloomChange = useCallback((bloom: number) => {
    setSimState((prev) => ({ ...prev, bloom, autoBloom: false }));
  }, []);

  const handleBloomSync = useCallback((bloom: number) => {
    setSimState((prev) => ({ ...prev, bloom }));
  }, []);

  const handleToggleAutoBloom = useCallback(() => {
    setSimState((prev) => ({ ...prev, autoBloom: !prev.autoBloom, paused: false }));
  }, []);

  const handleWindChange = useCallback((windStrength: number) => {
    setSimState((prev) => ({ ...prev, windStrength }));
  }, []);

  const handleTogglePaused = useCallback(() => {
    setSimState((prev) => ({ ...prev, paused: !prev.paused }));
  }, []);

  const handleCultivarChange = useCallback((cultivar: CultivarId) => {
    setSimState((prev) => ({ ...prev, cultivar }));
  }, []);

  const handleSpeciesModeChange = useCallback((speciesMode: SpeciesMode) => {
    setSimState((prev) => ({ ...prev, speciesMode }));
  }, []);

  const handleToggleLightingMood = useCallback(() => {
    setSimState((prev) => ({
      ...prev,
      lightingMood: prev.lightingMood === 'sunlit' ? 'moonlit' : 'sunlit',
    }));
  }, []);

  const handleCameraPreset = useCallback((cameraPreset: CameraPresetId) => {
    setSimState((prev) => ({ ...prev, cameraPreset }));
    viewportRef.current?.setCameraPreset(cameraPreset);
  }, []);

  const handleToggleDof = useCallback(() => {
    setSimState((prev) => ({ ...prev, dofEnabled: !prev.dofEnabled }));
  }, []);

  const handleClickModeChange = useCallback((clickMode: ClickMode) => {
    setSimState((prev) => ({ ...prev, clickMode }));
  }, []);

  const handleWater = useCallback(() => {
    setSimState((prev) => ({ ...prev, paused: false }));
    viewportRef.current?.triggerWatering();
  }, []);

  const handleReset = useCallback(() => {
    setSimState((prev) => ({
      ...INITIAL_STATE,
      cultivar: prev.cultivar,
      speciesMode: prev.speciesMode,
      lightingMood: prev.lightingMood,
      dofEnabled: prev.dofEnabled,
      clickMode: prev.clickMode,
    }));
    viewportRef.current?.resetAll();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'h' || e.key === 'H') {
        setControlsHidden((prev) => !prev);
      } else if (e.code === 'Space') {
        e.preventDefault();
        setSimState((prev) => ({ ...prev, paused: !prev.paused }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#07080a]">
      <TulipViewport
        ref={viewportRef}
        state={simState}
        onBloomSync={handleBloomSync}
        onHoverPetalChange={setHoveredPetal}
        onFocusChange={setFocusInfo}
        onResetScene={handleReset}
      />
      <BotanicalHUD
        state={simState}
        hoveredPetal={hoveredPetal}
        focusInfo={focusInfo}
        controlsHidden={controlsHidden}
        onToggleControls={() => setControlsHidden((v) => !v)}
        onBloomChange={handleBloomChange}
        onToggleAutoBloom={handleToggleAutoBloom}
        onWindChange={handleWindChange}
        onTogglePaused={handleTogglePaused}
        onCultivarChange={handleCultivarChange}
        onSpeciesModeChange={handleSpeciesModeChange}
        onToggleLightingMood={handleToggleLightingMood}
        onCameraPreset={handleCameraPreset}
        onToggleDof={handleToggleDof}
        onClickModeChange={handleClickModeChange}
        onWater={handleWater}
        onReset={handleReset}
      />
    </main>
  );
}
