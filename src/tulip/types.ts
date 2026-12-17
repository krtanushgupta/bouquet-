export type CultivarId = 'crimson' | 'apricot' | 'aubergine' | 'ivory';
export type SpeciesMode = 'arrangement' | 'rose' | 'tulip' | 'lily' | 'cherry';
export type LightingMood = 'sunlit' | 'moonlit';

export interface SpeciesOption {
  id: SpeciesMode;
  label: string;
  scientificTitle: string;
}

export const SPECIES_OPTIONS: SpeciesOption[] = [
  { id: 'arrangement', label: 'Bouquet', scientificTitle: 'Romantic Botanical Arrangement' },
  { id: 'rose', label: 'Rose', scientificTitle: 'Rosa × hybrida · Garden Rose' },
  { id: 'tulip', label: 'Tulip', scientificTitle: 'Tulipa gesneriana' },
  { id: 'lily', label: 'Lily', scientificTitle: 'Lilium orientalis' },
  { id: 'cherry', label: 'Cherry', scientificTitle: 'Prunus serrulata' },
];

export interface CultivarProfile {
  id: CultivarId;
  name: string;
  scientificSub: string;
  swatch: string;
  baseHex: string;
  midHex: string;
  tipHex: string;
  veinHex: string;
  blotchHex: string;
  blotchHaloHex: string;
  sssColorHex: string;
  outerGreenFlush: string;
  stamenHex: string;
  pollenHex: string;
  // Romantic arrangement companion palette harmonies
  roseOuterHex: string;
  roseInnerHex: string;
  roseEdgeHex: string;
  roseSssHex: string;
  lilyBaseHex: string;
  lilyTipHex: string;
  lilySpotHex: string;
  cherryBaseHex: string;
  cherryTipHex: string;
}

export const CULTIVARS: Record<CultivarId, CultivarProfile> = {
  ivory: {
    id: 'ivory',
    name: 'Ivory & Blush',
    scientificSub: 'Garden Rose · White Tulip · Sakura',
    swatch: '#ece4d2',
    baseHex: '#d7d5b2',
    midHex: '#f2ece0',
    tipHex: '#fbf8f2',
    veinHex: '#dfd7c3',
    blotchHex: '#b8be6e',
    blotchHaloHex: '#ece49e',
    sssColorHex: '#fff3d1',
    outerGreenFlush: '#8a9d6e',
    stamenHex: '#5d5336',
    pollenHex: '#e2bd4b',
    roseOuterHex: '#e7c1b8',
    roseInnerHex: '#c66f73',
    roseEdgeHex: '#faf2ec',
    roseSssHex: '#ffcab8',
    lilyBaseHex: '#e8d7be',
    lilyTipHex: '#fbf7f1',
    lilySpotHex: '#c67d75',
    cherryBaseHex: '#e4a8ae',
    cherryTipHex: '#fbf1f2',
  },
  crimson: {
    id: 'crimson',
    name: 'Velvet Crimson',
    scientificSub: 'Garden Rose · Darwin Tulip · Lily',
    swatch: '#c82838',
    baseHex: '#7e0f20',
    midHex: '#c42235',
    tipHex: '#eb6c48',
    veinHex: '#8d1122',
    blotchHex: '#1b1122',
    blotchHaloHex: '#e8c45e',
    sssColorHex: '#ff4233',
    outerGreenFlush: '#738248',
    stamenHex: '#23172b',
    pollenHex: '#d8a63c',
    roseOuterHex: '#6c1220',
    roseInnerHex: '#a51c2e',
    roseEdgeHex: '#d94853',
    roseSssHex: '#ff3d3b',
    lilyBaseHex: '#e8c7c4',
    lilyTipHex: '#faf3ef',
    lilySpotHex: '#8e2334',
    cherryBaseHex: '#dd8e9c',
    cherryTipHex: '#fae8ec',
  },
  apricot: {
    id: 'apricot',
    name: 'Apricot Silk',
    scientificSub: 'Tea Rose · Triumph Tulip · Lily',
    swatch: '#e88b72',
    baseHex: '#d65a52',
    midHex: '#ee8f77',
    tipHex: '#fbd6be',
    veinHex: '#c95c5b',
    blotchHex: '#8d432e',
    blotchHaloHex: '#f5dc82',
    sssColorHex: '#ff966e',
    outerGreenFlush: '#90a369',
    stamenHex: '#4f382e',
    pollenHex: '#e5b94c',
    roseOuterHex: '#df8c76',
    roseInnerHex: '#c85c52',
    roseEdgeHex: '#fae0cf',
    roseSssHex: '#ffa178',
    lilyBaseHex: '#f0cfbe',
    lilyTipHex: '#fcf6ef',
    lilySpotHex: '#b85c48',
    cherryBaseHex: '#eaa79f',
    cherryTipHex: '#fcf1eb',
  },
  aubergine: {
    id: 'aubergine',
    name: 'Nocturne Velvet',
    scientificSub: 'Heirloom Rose · Late Tulip · Sakura',
    swatch: '#4a1d42',
    baseHex: '#1e0b1f',
    midHex: '#3f163b',
    tipHex: '#723568',
    veinHex: '#260b27',
    blotchHex: '#11091d',
    blotchHaloHex: '#463e75',
    sssColorHex: '#942c6b',
    outerGreenFlush: '#45543e',
    stamenHex: '#16111c',
    pollenHex: '#b38c46',
    roseOuterHex: '#4e1d3b',
    roseInnerHex: '#76264e',
    roseEdgeHex: '#a5567b',
    roseSssHex: '#b83770',
    lilyBaseHex: '#dcc2d4',
    lilyTipHex: '#f6eef3',
    lilySpotHex: '#63294d',
    cherryBaseHex: '#cc89a5',
    cherryTipHex: '#f7e9ef',
  },
};

export type CameraPresetId = 'portrait' | 'macro' | 'backlight' | 'profile' | 'specimen';

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  dofFocus: number;
  dofAperture: number;
}

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'portrait',
    label: 'Portrait',
    position: [1.88, 3.25, 4.42],
    target: [0.04, 2.32, 0.0],
    fov: 36,
    dofFocus: 4.8,
    dofAperture: 0.00046,
  },
  {
    id: 'macro',
    label: 'Interior',
    position: [0.62, 4.15, 1.18],
    target: [0.04, 2.88, 0.02],
    fov: 30,
    dofFocus: 1.72,
    dofAperture: 0.00072,
  },
  {
    id: 'backlight',
    label: 'Translucency',
    position: [-1.62, 2.95, -2.55],
    target: [0.02, 2.55, 0.0],
    fov: 33,
    dofFocus: 3.05,
    dofAperture: 0.00056,
  },
  {
    id: 'profile',
    label: 'Profile',
    position: [3.55, 2.65, 0.35],
    target: [0.02, 2.25, 0.0],
    fov: 35,
    dofFocus: 3.6,
    dofAperture: 0.00042,
  },
  {
    id: 'specimen',
    label: 'Full Study',
    position: [2.25, 2.52, 4.95],
    target: [0.0, 1.65, 0.0],
    fov: 37,
    dofFocus: 5.45,
    dofAperture: 0.00026,
  },
];

export type ClickMode = 'focus' | 'bloom';

export interface FocusInfo {
  label: string;
  distance: number;
}

export interface TulipSimulationState {
  bloom: number; // 0 (closed bud) to 1 (fully open)
  autoBloom: boolean; // gentle organic breathing / bloom playback
  windStrength: number; // 0 (calm) to 1 (brisk breeze)
  paused: boolean;
  cultivar: CultivarId;
  speciesMode: SpeciesMode;
  lightingMood: LightingMood;
  cameraPreset: CameraPresetId;
  dofEnabled: boolean;
  clickMode: ClickMode;
}

export interface TulipSceneCallbacks {
  onBloomChange?: (bloom: number) => void;
  onActivePetalChange?: (petalIndex: number | null) => void;
  onFocusChange?: (info: FocusInfo) => void;
}
