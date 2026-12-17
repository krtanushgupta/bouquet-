import {
  Camera,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Droplets,
  Flower2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Wind,
} from 'lucide-react';
import {
  CAMERA_PRESETS,
  CameraPresetId,
  ClickMode,
  CULTIVARS,
  CultivarId,
  FocusInfo,
  LightingMood,
  SPECIES_OPTIONS,
  SpeciesMode,
  TulipSimulationState,
} from '../tulip/types';

interface BotanicalHUDProps {
  state: TulipSimulationState;
  hoveredPetal: number | null;
  focusInfo: FocusInfo;
  controlsHidden: boolean;
  onToggleControls: () => void;
  onBloomChange: (val: number) => void;
  onToggleAutoBloom: () => void;
  onWindChange: (val: number) => void;
  onTogglePaused: () => void;
  onCultivarChange: (id: CultivarId) => void;
  onSpeciesModeChange: (mode: SpeciesMode) => void;
  onToggleLightingMood: () => void;
  onCameraPreset: (id: CameraPresetId) => void;
  onToggleDof: () => void;
  onClickModeChange: (mode: ClickMode) => void;
  onWater: () => void;
  onReset: () => void;
}

const CULTIVAR_ORDER: CultivarId[] = ['ivory', 'crimson', 'apricot', 'aubergine'];

export function BotanicalHUD({
  state,
  hoveredPetal,
  focusInfo,
  controlsHidden,
  onToggleControls,
  onBloomChange,
  onToggleAutoBloom,
  onWindChange,
  onTogglePaused,
  onCultivarChange,
  onSpeciesModeChange,
  onToggleLightingMood,
  onCameraPreset,
  onToggleDof,
  onClickModeChange,
  onWater,
  onReset,
}: BotanicalHUDProps) {
  const cultivar = CULTIVARS[state.cultivar];
  const speciesObj =
    SPECIES_OPTIONS.find((s) => s.id === state.speciesMode) ?? SPECIES_OPTIONS[0];
  const bloomPct = Math.round(state.bloom * 100);
  const windPct = Math.round(state.windStrength * 100);

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Minimal Top-Left Botanical Specimen Header */}
      <header className="absolute top-5 left-5 sm:top-7 sm:left-8 max-w-[calc(100vw-2.5rem)] drop-shadow-[0_1px_8px_rgba(0,0,0,0.92)]">
        <h1 className="font-display text-2xl sm:text-[2rem] font-normal tracking-wide text-[#f2ede4] leading-none">
          {speciesObj.scientificTitle}
        </h1>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#cbc6bd]">
          <span>{cultivar.name}</span>
          <span aria-hidden="true">·</span>
          <span>{state.lightingMood === 'sunlit' ? 'Sunlit' : 'Moonlit'}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">
            Focus: {focusInfo.label} ({focusInfo.distance.toFixed(2)}m)
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {hoveredPetal !== null
              ? `Tepal ${hoveredPetal + 1} (${hoveredPetal % 2 === 0 ? 'Outer' : 'Inner'}) — Click to ${
                  state.clickMode === 'bloom' ? 'focus & bloom' : 'focus macro DOF'
                }`
              : 'Click any part to focus macro DOF · Double-click to bloom'}
          </span>
        </div>
      </header>

      {/* Collapsible Bottom Studio Dock */}
      <div
        className={`fixed left-1/2 bottom-4 sm:bottom-5 -translate-x-1/2 w-[min(980px,95vw)] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] pointer-events-none ${
          controlsHidden ? 'translate-y-[calc(100%+20px)]' : 'translate-y-0'
        }`}
      >
        {/* Dock Collapse/Expand Tab */}
        <div className="flex justify-center mb-2 pointer-events-auto">
          <button
            type="button"
            onClick={onToggleControls}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#b9b4aa] hover:text-[#f2ede4] bg-[#101217]/95 border border-white/10 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/60"
            title="Toggle studio controls (H)"
          >
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Hide Controls</span>
          </button>
        </div>

        {/* Main Studio Dock Surface (no backdrop-blur over WebGL) */}
        <div className="pointer-events-auto rounded-2xl bg-[#101217]/95 border border-white/10 shadow-[0_18px_50px_rgba(0,0,0,0.75)] px-3.5 py-3 sm:px-5 sm:py-3.5">
          {/* Primary Row: Sliders, Cultivars, Actions */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
            {/* Bloom Slider + Auto Bloom */}
            <div className="flex items-center gap-2.5 min-w-[175px] flex-1">
              <Flower2 className="w-4 h-4 text-[#c8c2b6] shrink-0" aria-hidden="true" />
              <label htmlFor="bloom-slider" className="text-xs font-medium text-[#d4cfc6] whitespace-nowrap shrink-0">
                Bloom
              </label>
              <input
                id="bloom-slider"
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={state.bloom}
                onChange={(e) => onBloomChange(parseFloat(e.target.value))}
                className="studio-slider w-full min-w-[72px]"
                aria-label="Bloom openness"
              />
              <span className="font-mono-tabular text-[11px] text-[#9c9890] w-8 text-right shrink-0">
                {bloomPct}%
              </span>
              <button
                type="button"
                onClick={onToggleAutoBloom}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/60 ${
                  state.autoBloom
                    ? 'bg-[#e8dfd1] text-[#111318]'
                    : 'bg-white/6 text-[#b9b4aa] hover:text-white hover:bg-white/12'
                }`}
              >
                Auto
              </button>
            </div>

            {/* Wind Slider */}
            <div className="flex items-center gap-2.5 min-w-[150px] flex-1">
              <Wind className="w-4 h-4 text-[#c8c2b6] shrink-0" aria-hidden="true" />
              <label htmlFor="wind-slider" className="text-xs font-medium text-[#d4cfc6] whitespace-nowrap shrink-0">
                Breeze
              </label>
              <input
                id="wind-slider"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={state.windStrength}
                onChange={(e) => onWindChange(parseFloat(e.target.value))}
                className="studio-slider w-full min-w-[66px]"
                aria-label="Wind strength"
              />
              <span className="font-mono-tabular text-[11px] text-[#9c9890] w-8 text-right shrink-0">
                {windPct}%
              </span>
            </div>

            {/* Cultivar Color Swatches */}
            <div className="flex items-center gap-2 shrink-0" role="group" aria-label="Botanical cultivar palette">
              {CULTIVAR_ORDER.map((id) => {
                const c = CULTIVARS[id];
                const active = state.cultivar === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onCultivarChange(id)}
                    title={c.name}
                    aria-label={c.name}
                    aria-pressed={active}
                    className={`w-6 h-6 rounded-full transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/70 ${
                      active
                        ? 'scale-110 ring-2 ring-[#f2ede4] ring-offset-2 ring-offset-[#101217]'
                        : 'opacity-75 hover:opacity-100 hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.swatch }}
                  />
                );
              })}
            </div>

            {/* Action Buttons: Water, Sunlit/Moonlit, Pause/Resume, Reset */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onWater}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/8 text-[#ece8e1] hover:bg-white/16 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/60"
              >
                <Droplets className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                <span>Water</span>
              </button>

              <button
                type="button"
                onClick={onToggleLightingMood}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/8 text-[#ece8e1] hover:bg-white/16 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/60"
                title="Switch between natural golden sunlight and silver moonlight"
              >
                {state.lightingMood === 'sunlit' ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-200" aria-hidden="true" />
                    <span>Sunlit</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-indigo-200" aria-hidden="true" />
                    <span>Moonlit</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onTogglePaused}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/8 text-[#ece8e1] hover:bg-white/16 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/60"
                aria-label={state.paused ? 'Resume animation' : 'Pause animation'}
              >
                {state.paused ? (
                  <>
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Resume</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pause</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onReset}
                title="Reset specimen & camera"
                aria-label="Reset specimen and camera"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#b9b4aa] hover:text-white bg-white/6 hover:bg-white/14 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/60"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Hairline Divider */}
          <div className="my-2.5 border-t border-white/8" />

          {/* Secondary Row: Species Selector, Camera Presets, Click Mode, Depth of Field */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            {/* Species Selector */}
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Botanical species focus">
              {SPECIES_OPTIONS.map((sp) => {
                const active = state.speciesMode === sp.id;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => onSpeciesModeChange(sp.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/60 ${
                      active
                        ? 'bg-[#e8dfd1] text-[#111318]'
                        : 'text-[#9c9890] hover:text-[#e6e1d8] hover:bg-white/6'
                    }`}
                  >
                    {sp.label}
                  </button>
                );
              })}
            </div>

            {/* Camera Presets */}
            <div className="flex flex-wrap items-center gap-1">
              <Camera className="w-3.5 h-3.5 text-[#9c9890] mr-0.5 shrink-0" aria-hidden="true" />
              {CAMERA_PRESETS.map((preset) => {
                const active = state.cameraPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onCameraPreset(preset.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/60 ${
                      active
                        ? 'bg-white/16 text-[#f5efe6]'
                        : 'text-[#9c9890] hover:text-[#e6e1d8] hover:bg-white/6'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {/* Click Behavior Segmented Control */}
              <div
                className="flex items-center gap-0.5 p-0.5 rounded-lg bg-white/6"
                role="group"
                aria-label="Click interaction mode"
              >
                <button
                  type="button"
                  onClick={() => onClickModeChange('focus')}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    state.clickMode === 'focus'
                      ? 'bg-white/16 text-[#f5efe6]'
                      : 'text-[#8c8880] hover:text-[#dcd7ce]'
                  }`}
                  title="Click any part to focus macro DOF"
                >
                  <Crosshair className="w-3 h-3" aria-hidden="true" />
                  <span>Click Focus</span>
                </button>
                <button
                  type="button"
                  onClick={() => onClickModeChange('bloom')}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    state.clickMode === 'bloom'
                      ? 'bg-white/16 text-[#f5efe6]'
                      : 'text-[#8c8880] hover:text-[#dcd7ce]'
                  }`}
                  title="Click petal to focus and bloom"
                >
                  <Flower2 className="w-3 h-3" aria-hidden="true" />
                  <span>Click Bloom</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onToggleDof}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/60 ${
                  state.dofEnabled
                    ? 'bg-white/14 text-[#f2ede4]'
                    : 'text-[#848078] hover:text-[#d4cfc6] hover:bg-white/6'
                }`}
                title="Toggle macro depth of field"
              >
                Macro DOF {state.dofEnabled ? 'On' : 'Off'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Re-open Controls Button when Collapsed (Cinema Mode) */}
      {controlsHidden && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 pointer-events-auto">
          <button
            type="button"
            onClick={onToggleControls}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-[#d4cfc6] hover:text-white bg-[#101217]/95 border border-white/10 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/60"
            title="Show studio controls (H)"
          >
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Show Controls</span>
          </button>
        </div>
      )}
    </div>
  );
}
