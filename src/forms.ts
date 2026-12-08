export type FormKey = 'prism' | 'foil' | 'ribbon' | 'lens' | 'spire';

export type FormDeform = {
  twist: number;
  taper: number;
  wave: number;
  bulge: number;
  flatten: number;
};

export type FormProfile = {
  key: FormKey;
  pinch: {
    span: number;
    open: number;
    spread: number;
  };
  pose: {
    yaw: number;
    pitch: number;
    scale: number;
  };
  deform: FormDeform;
  hueShift: number;
  lattice: number;
  wire: boolean;
};

export const DEFAULT_FORM_INDEX = 0;

export const FORM_PROFILES: FormProfile[] = [
  {
    key: 'prism',
    pinch: { span: 0.34, open: 0.12, spread: 0.62 },
    pose: { yaw: -0.22, pitch: 0.1, scale: 1 },
    deform: { twist: 0.12, taper: 0.08, wave: 0.015, bulge: 0.12, flatten: 0.9 },
    hueShift: 0,
    lattice: 0.62,
    wire: true,
  },
  {
    key: 'foil',
    pinch: { span: 0.27, open: 0.075, spread: 0.34 },
    pose: { yaw: -0.14, pitch: 0.08, scale: 1.04 },
    deform: { twist: 0.02, taper: 0.02, wave: 0.004, bulge: 0.01, flatten: 0.28 },
    hueShift: 0.08,
    lattice: 0.32,
    wire: true,
  },
  {
    key: 'ribbon',
    pinch: { span: 0.43, open: 0.065, spread: 0.42 },
    pose: { yaw: 0.18, pitch: -0.06, scale: 1 },
    deform: { twist: 0.34, taper: 0.12, wave: 0.11, bulge: 0.03, flatten: 0.42 },
    hueShift: 0.18,
    lattice: 0.5,
    wire: true,
  },
  {
    key: 'lens',
    pinch: { span: 0.25, open: 0.17, spread: 0.95 },
    pose: { yaw: -0.2, pitch: 0.12, scale: 0.94 },
    deform: { twist: 0.18, taper: 0.42, wave: 0.01, bulge: 0.36, flatten: 0.78 },
    hueShift: 0.3,
    lattice: 0.78,
    wire: true,
  },
  {
    key: 'spire',
    pinch: { span: 0.46, open: 0.15, spread: 0.88 },
    pose: { yaw: 0.24, pitch: -0.1, scale: 1.03 },
    deform: { twist: 0.72, taper: 0.34, wave: 0.035, bulge: 0.18, flatten: 0.68 },
    hueShift: 0.42,
    lattice: 0.88,
    wire: true,
  },
];

export function formIndexByKey(key: FormKey): number {
  return Math.max(0, FORM_PROFILES.findIndex((form) => form.key === key));
}
