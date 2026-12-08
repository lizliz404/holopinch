import './style.css';
import './styles/premium-one-pager.css';
import { resolveAnchors, type AnchorPair } from './anchors';
import { PlaygroundHands, type DemoPinch } from './demo';
import { DEFAULT_FORM_INDEX, FORM_PROFILES } from './forms';
import { HandTracker } from './hands';
import { applyDom, lang, setLang, t } from './i18n';
import {
  discreteForEvent,
  isTextEntryTarget,
  keyboardFamilyForCode,
  ownsKey,
} from './input';
import { initPremiumOnePager } from './lib/premium-one-pager';
import { PrismScene, type ScenePose, type ShadeMode } from './scene';
import type { Landmark } from './landmarks';

// Apply i18n to static DOM before any interaction
applyDom();

// 附 A light: progress + noise + selection/scrollbar/prm. Skip chapter dots (single-screen toy).
// No pop-reveal on hero — LCP brand must stay visible.
initPremiumOnePager({
  enableChapters: false,
  enableReveal: false,
  enableProgress: true,
  enableNoise: true,
});

const app = document.querySelector<HTMLDivElement>('#app')!;
const video = document.querySelector<HTMLVideoElement>('#video')!;
const canvas = document.querySelector<HTMLCanvasElement>('#overlay')!;
const topbar = document.querySelector<HTMLElement>('#topbar')!;
const statusEl = document.querySelector<HTMLElement>('#status')!;
const cameraProgress = document.querySelector<HTMLElement>('#camera-progress')!;
const cameraProgressBar = document.querySelector<HTMLElement>('#camera-progress-bar')!;
const anglesReadout = document.querySelector<HTMLDivElement>('#angles-readout')!;
const labelsRoot = document.querySelector<HTMLDivElement>('#angle-labels')!;
const btnCam = document.querySelector<HTMLButtonElement>('#btn-cam')!;
const btnCamQuick = document.querySelector<HTMLButtonElement>('#btn-cam-quick')!;
const btnCamCompact = document.querySelector<HTMLButtonElement>('#btn-cam-compact')!;
const btnDemo = document.querySelector<HTMLButtonElement>('#btn-demo')!;
const chipAngles = document.querySelector<HTMLButtonElement>('#chip-angles')!;
const chipEdges = document.querySelector<HTMLButtonElement>('#chip-edges')!;
const chipGuess = document.querySelector<HTMLButtonElement>('#chip-guess')!;
const chipShade = document.querySelector<HTMLButtonElement>('#chip-shade')!;
const guessPanel = document.querySelector<HTMLDivElement>('#guess-panel')!;
const guessInput = document.querySelector<HTMLInputElement>('#guess-input')!;
const btnReveal = document.querySelector<HTMLButtonElement>('#btn-reveal')!;
const guessResult = document.querySelector<HTMLDivElement>('#guess-result')!;
const hud = document.querySelector<HTMLElement>('#hud')!;
const hudPanel = document.querySelector<HTMLElement>('#hud-panel')!;
const hudToggle = document.querySelector<HTMLButtonElement>('#hud-toggle')!;
const hudScrim = document.querySelector<HTMLDivElement>('#hud-scrim')!;
const btnAbout = document.querySelector<HTMLButtonElement>('#btn-about')!;
const aboutPanel = document.querySelector<HTMLElement>('#about-panel')!;
const aboutClose = document.querySelector<HTMLButtonElement>('#about-close')!;
const aboutBackdrop = document.querySelector<HTMLDivElement>('#about-backdrop')!;
const gestureHint = document.querySelector<HTMLDivElement>('#gesture-hint')!;
const hintText = document.querySelector<HTMLSpanElement>('#hint-text')!;
const toast = document.querySelector<HTMLDivElement>('#toast')!;
const toastText = document.querySelector<HTMLSpanElement>('#toast-text')!;
const toastAction = document.querySelector<HTMLButtonElement>('#toast-action')!;
const formChips = Array.from(document.querySelectorAll<HTMLButtonElement>('.form-chip'));

const params = new URLSearchParams(location.search);
const debugTelemetry = params.get('debug') === '1';
/** Auto-play card→bar continuum for social motion capture (no camera). */
const motionCapture = params.get('motion') === '1';
/** Hide chrome for cleaner recordings. */
const cleanCapture = params.get('clean') === '1' || motionCapture;
const skipAutoCamera = motionCapture || params.get('clean') === '1';
const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Island stays collapsed by default everywhere — expand is opt-in (Dynamic Island scale). */
const defaultHudExpanded = false;

/* ── i18n-dependent constants: re-initialized by initDynamicStrings() ── */
let DEMO_STATUS_FULL: string;
let DEMO_STATUS_SHORT: string;
let START_STATUS_FULL: string;
let START_STATUS_SHORT: string;
let SHADE_LABEL: Record<ShadeMode, string>;
let SHORT_LABEL: [string, string][];

function initDynamicStrings(): void {
  DEMO_STATUS_FULL = isCoarsePointer ? t('demoFull') : t('demoFullDesktop');
  DEMO_STATUS_SHORT = t('demoShort');
  START_STATUS_FULL = t('startFull');
  START_STATUS_SHORT = t('startShort');
  SHADE_LABEL = {
    hybrid: t('shadeHybrid'),
    holo: t('shadeHolo'),
    normal: t('shadeNormal'),
  };
  SHORT_LABEL = [
    [t('loadingWasm'), t('shortWasm')],
    [t('loadingModel'), t('shortModel')],
    [t('loadingInit'), t('shortLoading')],
    [t('loadingGeneric'), t('shortLoading')],
    [t('requestingCamera'), t('shortCamera')],
    [t('statusShowHand'), t('shortShowHand')],
    [t('statusNoHands'), t('shortShowHand')],
    [t('statusSpread'), t('shortSpread')],
    [t('statusTracking'), t('shortTracking')],
    [t('statusShareHint'), t('shortSnapIt')],
    [t('statusFading'), t('shortFading')],
    [t('statusHolding'), t('shortHolding')],
    [t('statusModelFail'), t('shortModelFail')],
    [t('statusCamBlocked'), t('shortBlocked')],
    [t('statusNoCam'), t('shortNoCam')],
    [t('statusCamBusy'), t('shortCamBusy')],
    [t('statusCamFail'), t('shortCamFail')],
    [t('statusFrozen'), t('statusFrozen')],
    [DEMO_STATUS_FULL, DEMO_STATUS_SHORT],
    [t('demoFullDesktop'), DEMO_STATUS_SHORT],
  ];
}
/** Keep in emitted JS so Cloudflare custom-domain asset URLs rotate after cache poison. */
const BUILD_ID = 'module-wasm-loader-2026-12-08-w2';
if (typeof document !== 'undefined') {
  document.documentElement.dataset.build = BUILD_ID;
}

const demo = new PlaygroundHands(app);

if (cleanCapture) {
  document.documentElement.classList.add('capture-clean');
  hud.classList.add('capture-hidden');
  hudScrim.classList.add('capture-hidden');
  gestureHint.classList.add('capture-hidden');
  toast.classList.add('capture-hidden');
}

function showWebGlFallback(): void {
  const msg = document.createElement('div');
  msg.id = 'webgl-fallback';
  msg.innerHTML = `<p>${t('webglFallback')}</p>`;
  app.appendChild(msg);
  canvas.style.display = 'none';
  hud.style.display = 'none';
  hudScrim.style.display = 'none';
  demo.setEnabled(false);
}

let scene: PrismScene | null = null;
try {
  scene = new PrismScene(canvas);
  scene.setReducedMotion(prefersReducedMotion);
} catch (err) {
  console.error(err);
  showWebGlFallback();
}

if (scene) {
  startApp(scene);
}

function startApp(scene: PrismScene): void {

let tracker: HandTracker | null = null;

type InputMode = 'playground' | 'camera';
type BrandState = 'intro' | 'loading' | 'idle' | 'active';
type DeviceMode = 'pointer' | 'touch' | 'keyboard-wasd' | 'keyboard-arrows' | 'camera';
type CameraIssue = 'blocked' | 'noCam' | 'busy' | 'fail';
type VisualSource = 'none' | 'playground' | 'camera';

type HoloSnapshot = {
  pinch: DemoPinch;
  pose: ScenePose;
  formIndex: number;
};

type BlendState = {
  fromLeft: Landmark[];
  fromRight: Landmark[];
  startedAt: number;
  duration: number;
};

const SHADE_CYCLE: ShadeMode[] = ['hybrid', 'holo', 'normal'];
const initialForm = FORM_PROFILES[DEFAULT_FORM_INDEX];

let inputMode: InputMode = 'playground';
let lastAngles: number[] = [];
let revealed = false;
let cameraStarting = false;
let cameraLiveAt = 0;
let cameraHadAnchor = false;
let showAngles = false;
let shadeMode: ShadeMode = 'hybrid';
let formIndex = DEFAULT_FORM_INDEX;
let pose: ScenePose = { ...initialForm.pose, roll: 0 };

let camLeft: AnchorPair['left'] | null = null;
let camRight: AnchorPair['right'] | null = null;
let lastHandsSeen: 0 | 1 | 2 = 0;
let lastTipCount = 0;

let shareHintShown = false;
let shareHintUntil = 0;
let aboutOpen = false;
let hudExpanded = defaultHudExpanded;
let brandState: BrandState = 'idle';
let introStage = !motionCapture;
let introAttracting = !motionCapture && !prefersReducedMotion;
let statusFull = START_STATUS_FULL ?? '';
let statusShort = START_STATUS_SHORT ?? '';
let deviceMode: DeviceMode = isCoarsePointer ? 'touch' : 'pointer';
let hintUntil = performance.now() + 7200;
let undoSnapshot: HoloSnapshot | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let toastActionHandler: (() => void) | null = null;
let toastTextKey: Parameters<typeof t>[0] | null = null;
let toastActionKey: Parameters<typeof t>[0] | null = null;
let keysDown = new Set<string>();
let spaceFrozen = false;
let frozenPair: { left: Landmark[]; right: Landmark[] } | null = null;
let visualSource: VisualSource = 'none';
let visualPair: { left: Landmark[]; right: Landmark[] } | null = null;
let blend: BlendState | null = null;
let lastFrameAt = performance.now();

function setBrandState(next: BrandState): void {
  if (brandState === next) return;
  brandState = next;
  topbar.dataset.brand = next;
}

function paintStatus(): void {
  statusEl.textContent = hudExpanded ? statusFull : statusShort;
  statusEl.title = statusFull;
}

function setStatus(full: string, short?: string): void {
  statusFull = full;
  statusShort = short ?? shortenStatus(full);
  paintStatus();
}

/** Map full status strings → short labels for the collapsed pill. */
function shortenStatus(full: string): string {
  for (const [long, short] of SHORT_LABEL) {
    if (full === long) return short;
  }
  return full.length > 18 ? `${full.slice(0, 16)}…` : full;
}

function setCameraProgress(ratio: number | null): void {
  cameraProgress.classList.toggle('active', ratio !== null);
  cameraProgressBar.style.transform = `scaleX(${ratio ?? 0})`;
}

function setChip(el: HTMLButtonElement, on: boolean): void {
  el.classList.toggle('active', on);
  el.setAttribute('aria-pressed', on ? 'true' : 'false');
}

function clonePose(value: ScenePose): ScenePose {
  return { ...value };
}

function captureSnapshot(): HoloSnapshot {
  return {
    pinch: demo.snapshot(),
    pose: clonePose(pose),
    formIndex,
  };
}

function updateFormChips(): void {
  for (const chip of formChips) {
    const active = Number(chip.dataset.form) === formIndex;
    chip.classList.toggle('active', active);
    chip.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

function applyForm(index: number, opts: { snapPinch?: boolean; pulse?: boolean } = {}): void {
  formIndex = ((index % FORM_PROFILES.length) + FORM_PROFILES.length) % FORM_PROFILES.length;
  const profile = FORM_PROFILES[formIndex];
  scene.setFormProfile(profile);
  if (opts.snapPinch !== false && inputMode === 'playground') {
    demo.applyShape(profile.pinch);
  }
  pose = { ...pose, ...profile.pose, roll: pose.roll };
  scene.setPose(pose);
  updateFormChips();
  document.documentElement.dataset.form = profile.key;
  if (opts.pulse !== false) scene.pulse(0.55);
}

function restoreSnapshot(snapshot: HoloSnapshot): void {
  formIndex = snapshot.formIndex;
  const profile = FORM_PROFILES[formIndex];
  scene.setFormProfile(profile);
  demo.restore(snapshot.pinch);
  pose = clonePose(snapshot.pose);
  scene.setPose(pose);
  updateFormChips();
  document.documentElement.dataset.form = profile.key;
  scene.pulse(0.5);
}

function showToast(
  text: string,
  action?: { label: string; run: () => void },
  duration = 5600,
  textKey: Parameters<typeof t>[0] | null = null,
  actionKey: Parameters<typeof t>[0] | null = null,
): void {
  if (toastTimer) clearTimeout(toastTimer);
  toastTextKey = textKey;
  toastActionKey = action ? actionKey : null;
  toastText.textContent = textKey ? t(textKey) : text;
  toastActionHandler = action?.run ?? null;
  if (action) {
    toastAction.textContent = actionKey ? t(actionKey) : action.label;
    toastAction.classList.remove('hidden');
  } else {
    toastAction.classList.add('hidden');
  }
  toast.classList.remove('hidden');
  toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
    toastTimer = null;
  }, duration);
}

function repaintToast(): void {
  if (toast.classList.contains('hidden')) return;
  if (toastTextKey) toastText.textContent = t(toastTextKey);
  if (toastActionKey && toastActionHandler) toastAction.textContent = t(toastActionKey);
}

function syncChromeOffsets(): void {
  const height = hud.getBoundingClientRect().height || 42;
  document.documentElement.style.setProperty('--hud-clearance', `${Math.ceil(height)}px`);
}

function resetHologram(): void {
  undoSnapshot = captureSnapshot();
  const profile = FORM_PROFILES[DEFAULT_FORM_INDEX];
  formIndex = DEFAULT_FORM_INDEX;
  demo.restore({
    left: { x: 0.5 - profile.pinch.span * 0.5, y: 0.54 },
    right: { x: 0.5 + profile.pinch.span * 0.5, y: 0.54 },
    open: profile.pinch.open,
    spread: profile.pinch.spread,
  });
  pose = { ...profile.pose, roll: 0 };
  scene.setPose(pose);
  scene.setFormProfile(profile);
  updateFormChips();
  scene.pulse(0.75);
  showToast(
    t('toastReset'),
    {
      label: t('toastUndo'),
      run: () => {
        if (undoSnapshot) restoreSnapshot(undoSnapshot);
      },
    },
    5600,
    'toastReset',
    'toastUndo',
  );
}

function undoLastReset(): void {
  if (!undoSnapshot) {
    showToast(t('toastUndoMissing'), undefined, 2400, 'toastUndoMissing');
    return;
  }
  restoreSnapshot(undoSnapshot);
  undoSnapshot = null;
  toast.classList.add('hidden');
}

function paintHint(stayVisible = false): void {
  if (stayVisible) hintUntil = performance.now() + 5200;
  let key: Parameters<typeof t>[0];
  if (inputMode === 'camera') key = 'hintCamera';
  else if (cameraStarting) key = 'hintLoading';
  else if (deviceMode === 'touch') key = 'hintTouch';
  else if (deviceMode === 'keyboard-wasd' || deviceMode === 'keyboard-arrows') key = 'hintKeyboard';
  else key = 'hintPointer';
  hintText.textContent = t(key);
  gestureHint.classList.toggle('hidden', performance.now() > hintUntil);
}

function noteDevice(mode: DeviceMode): void {
  deviceMode = mode;
  paintHint(true);
}

const ABOUT_FADE_MS = 300;
let aboutTimer: ReturnType<typeof setTimeout> | null = null;

function setAboutOpen(open: boolean): void {
  aboutOpen = open;
  if (aboutTimer) {
    clearTimeout(aboutTimer);
    aboutTimer = null;
  }
  aboutBackdrop.setAttribute('aria-hidden', open ? 'false' : 'true');
  btnAbout.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open) {
    aboutPanel.style.display = '';
    aboutBackdrop.style.display = '';
    void aboutPanel.offsetWidth;
    aboutPanel.classList.remove('hidden');
    aboutBackdrop.classList.remove('hidden');
    aboutClose.focus();
  } else {
    aboutPanel.classList.add('hidden');
    aboutBackdrop.classList.add('hidden');
    aboutTimer = setTimeout(() => {
      if (!aboutOpen) {
        aboutPanel.style.display = 'none';
        aboutBackdrop.style.display = 'none';
      }
      aboutTimer = null;
    }, ABOUT_FADE_MS);
    btnAbout.focus();
  }
}

function syncCamButtons(): void {
  const live = inputMode === 'camera';
  btnCam.classList.toggle('active', live);
  btnCam.textContent = live ? t('btnStopCam') : t('btnRetryCam');
  btnCamQuick.disabled = cameraStarting;
  btnCamQuick.setAttribute('aria-label', live ? t('ariaStopCam') : t('ariaStartCam'));
  btnCamCompact.classList.toggle('hidden', !live);
  btnCamCompact.disabled = cameraStarting;
}

function setHudExpanded(open: boolean): void {
  hudExpanded = open;
  hud.dataset.state = open ? 'expanded' : 'collapsed';
  hudToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open) hudPanel.removeAttribute('hidden');
  else hudPanel.setAttribute('hidden', '');
  const useScrim = open && (isCoarsePointer || window.innerWidth < 768);
  scene.setLayoutLift(open ? (isCoarsePointer || window.innerWidth < 768 ? 0.46 : 0.24) : 0);
  requestAnimationFrame(syncChromeOffsets);
  window.setTimeout(syncChromeOffsets, 310);
  hudScrim.classList.toggle('hidden', !useScrim);
  hudScrim.setAttribute('aria-hidden', useScrim ? 'false' : 'true');
  paintStatus();
}

function setInputMode(mode: InputMode): void {
  inputMode = mode;
  app.dataset.input = mode;
  setChip(btnDemo, mode === 'playground');
  syncCamButtons();
  demo.setEnabled(mode === 'playground');
  video.classList.toggle('live', mode === 'camera');
  if (mode === 'playground') {
    cameraHadAnchor = false;
    setStatus(DEMO_STATUS_FULL, DEMO_STATUS_SHORT);
    if (!cameraStarting) setBrandState('idle');
  } else {
    cameraLiveAt = performance.now();
    noteDevice('camera');
  }
  paintHint(true);
}

function liveVideoStream(): MediaStream | null {
  const existing = video.srcObject as MediaStream | null;
  if (!existing) return null;
  const live = existing.getVideoTracks().some((track) => track.readyState === 'live');
  return live ? existing : null;
}

function cameraIssue(err: unknown): CameraIssue {
  const name = err instanceof DOMException ? err.name : '';
  const text = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  if (name === 'NotAllowedError' || /NotAllowed|Permission|denied/i.test(text)) return 'blocked';
  if (name === 'NotFoundError' || /NotFound|no camera|DevicesNotFound|mediaDevices/i.test(text)) return 'noCam';
  if (name === 'NotReadableError' || /NotReadable|track|in use/i.test(text)) return 'busy';
  return 'fail';
}

function setCameraPermissionStatus(issue: CameraIssue): void {
  const fullKey =
    issue === 'blocked'
      ? 'statusCamBlocked'
      : issue === 'noCam'
        ? 'statusNoCam'
        : issue === 'busy'
          ? 'statusCamBusy'
          : 'statusCamFail';
  const shortKey =
    issue === 'blocked'
      ? 'shortBlocked'
      : issue === 'noCam'
        ? 'shortNoCam'
        : issue === 'busy'
          ? 'shortCamBusy'
          : 'shortCamFail';
  setStatus(t(fullKey), t(shortKey));
}

function cameraToastKey(issue: CameraIssue): Parameters<typeof t>[0] {
  if (issue === 'blocked') return 'toastCameraBlocked';
  if (issue === 'noCam') return 'toastNoCam';
  if (issue === 'busy') return 'toastCamBusy';
  return 'toastCamFail';
}

function showCameraRecoveryToast(issue: CameraIssue): void {
  const key = cameraToastKey(issue);
  showToast(
    t(key),
    {
      label: t('toastRetry'),
      run: () => void enableCamera(),
    },
    6800,
    key,
    'toastRetry',
  );
}

async function enableCamera(): Promise<void> {
  if (cameraStarting) return;
  cameraStarting = true;
  setBrandState('loading');
  btnCam.disabled = true;
  syncCamButtons();
  paintHint(true);
  let acquired: MediaStream | null = null;
  let keepStream = false;
  let progressIv: ReturnType<typeof setInterval> | null = null;
  try {
    if (!tracker) tracker = new HandTracker();
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('NotFoundError: mediaDevices camera API unavailable');
    }

    let modelDone = false;
    let camDone = !!liveVideoStream();
    const paintProgress = () => {
      let ratio = 0.08;
      if (!modelDone) {
        const stage = tracker?.initProgress;
        if (stage === 'wasm') {
          ratio = 0.22;
          setStatus(t('loadingWasm'), t('shortWasm'));
        } else if (stage === 'model') {
          ratio = 0.52;
          setStatus(t('loadingModel'), t('shortModel'));
        } else if (stage === 'init') {
          ratio = 0.7;
          setStatus(t('loadingInit'), t('shortLoading'));
        } else {
          setStatus(t('loadingGeneric'), t('shortLoading'));
        }
      } else if (!camDone) {
        ratio = 0.84;
        setStatus(t('requestingCamera'), t('shortCamera'));
      } else {
        ratio = 0.94;
      }
      setCameraProgress(ratio);
    };
    paintProgress();
    progressIv = setInterval(paintProgress, 250);

    const tPromise = tracker.init().then(() => {
      modelDone = true;
      paintProgress();
      return tracker!;
    });

    const existing = liveVideoStream();
    const streamPromise = existing
      ? Promise.resolve(existing).then((stream) => {
          camDone = true;
          paintProgress();
          return stream;
        })
      : navigator.mediaDevices
          .getUserMedia({
            video: {
              facingMode: 'user',
              width: { ideal: 960 },
              height: { ideal: 540 },
            },
            audio: false,
          })
          .then((stream) => {
            camDone = true;
            acquired = stream;
            paintProgress();
            return stream;
          });

    const [tResult, sResult] = await Promise.allSettled([tPromise, streamPromise]);
    if (progressIv) {
      clearInterval(progressIv);
      progressIv = null;
    }

    if (tResult.status === 'fulfilled' && sResult.status === 'fulfilled') {
      const trackerInstance = tResult.value;
      const stream = sResult.value;
      acquired = stream;
      await trackerInstance.adoptStream(video, stream);
      keepStream = true;
      setCameraProgress(1);
      window.setTimeout(() => setCameraProgress(null), 360);
      setInputMode('camera');
      setStatus(t('statusShowHand'), t('shortShowHand'));
      setBrandState('idle');
      return;
    }

    if (sResult.status === 'rejected') {
      const issue = cameraIssue(sResult.reason);
      setInputMode('playground');
      setBrandState('idle');
      introAttracting = false;
      setCameraPermissionStatus(issue);
      showCameraRecoveryToast(issue);
      return;
    }

    console.warn('[HoloPinch] hand model init failed', tResult.status === 'rejected' ? tResult.reason : 'unknown');
    const stream: MediaStream = sResult.value;
    stream.getTracks().forEach((track) => track.stop());
    acquired = null;
    setInputMode('playground');
    setBrandState('idle');
    introAttracting = false;
    setStatus(t('statusModelFail'), t('shortModelFail'));
    showToast(
      t('toastModelFail'),
      {
        label: t('toastRetry'),
        run: () => void enableCamera(),
      },
      6800,
      'toastModelFail',
      'toastRetry',
    );
  } catch (err) {
    if (acquired && !keepStream) {
      acquired.getTracks().forEach((track) => track.stop());
    }
    const issue = cameraIssue(err);
    setInputMode('playground');
    setBrandState('idle');
    introAttracting = false;
    setCameraPermissionStatus(issue);
    showCameraRecoveryToast(issue);
  } finally {
    if (progressIv) clearInterval(progressIv);
    if (acquired && !keepStream) {
      acquired.getTracks().forEach((track) => track.stop());
    }
    cameraStarting = false;
    btnCam.disabled = false;
    if (!keepStream) setCameraProgress(null);
    syncCamButtons();
    paintHint(true);
  }
}

function disableCamera(): void {
  tracker?.stopCamera(video);
  camLeft = null;
  camRight = null;
  lastHandsSeen = 0;
  lastTipCount = 0;
  setInputMode('playground');
  setBrandState('idle');
  setStatus(DEMO_STATUS_FULL, DEMO_STATUS_SHORT);
}

function toggleCamera(): void {
  if (inputMode === 'camera') disableCamera();
  else void enableCamera();
}

async function enableCameraWhenAlreadyGranted(): Promise<void> {
  if (skipAutoCamera || !navigator.permissions?.query) return;
  try {
    const permission = await navigator.permissions.query({ name: 'camera' as PermissionName });
    if (permission.state === 'granted') void enableCamera();
  } catch {
    /* permission query is optional */
  }
}

// Language switcher: client-side swap, no page reload → no model re-fetch
const btnLang = document.querySelector<HTMLButtonElement>('#btn-lang')!;

function refreshLocale(): void {
  initDynamicStrings();
  syncCamButtons();
  chipShade.textContent = SHADE_LABEL[shadeMode];
  paintHint(true);
  repaintToast();
  if (spaceFrozen) setStatus(t('statusFrozen'), t('statusFrozen'));
  else if (inputMode === 'playground') setStatus(DEMO_STATUS_FULL, DEMO_STATUS_SHORT);
  else setStatus(t('statusShowHand'), t('shortShowHand'));
}

btnLang.addEventListener('click', () => {
  setLang(lang() === 'zh' ? 'en' : 'zh');
  refreshLocale();
});

btnCam.addEventListener('click', toggleCamera);
btnCamQuick.addEventListener('click', toggleCamera);

btnCamCompact.addEventListener('click', () => {
  if (inputMode === 'camera') disableCamera();
});

btnDemo.addEventListener('click', () => {
  if (inputMode === 'camera') disableCamera();
  else setInputMode('playground');
});

for (const chip of formChips) {
  chip.addEventListener('click', () => {
    applyForm(Number(chip.dataset.form));
  });
}

chipAngles.addEventListener('click', () => {
  showAngles = !showAngles;
  setChip(chipAngles, showAngles);
});

chipEdges.addEventListener('click', () => {
  const on = !chipEdges.classList.contains('active');
  setChip(chipEdges, on);
  scene.setShowWire(on);
});

chipGuess.addEventListener('click', () => {
  const on = !chipGuess.classList.contains('active');
  setChip(chipGuess, on);
  guessPanel.classList.toggle('hidden', !on);
  revealed = false;
  guessResult.textContent = '';
});

chipShade.addEventListener('click', () => {
  const i = SHADE_CYCLE.indexOf(shadeMode);
  shadeMode = SHADE_CYCLE[(i + 1) % SHADE_CYCLE.length];
  scene.setShadeMode(shadeMode);
  chipShade.textContent = SHADE_LABEL[shadeMode];
  setChip(chipShade, shadeMode !== 'hybrid');
});

btnReveal.addEventListener('click', () => {
  revealed = true;
  const guess = Number(guessInput.value);
  if (!lastAngles.length) {
    guessResult.textContent = t('guessNoAngle');
    return;
  }
  const truth = lastAngles[0];
  if (Number.isFinite(guess)) {
    const err = Math.abs(guess - truth);
    guessResult.textContent = lang() === 'zh'
      ? `真实 ${truth.toFixed(1)}° · 你猜 ${guess}° · 误差 ${err.toFixed(1)}°`
      : `True ${truth.toFixed(1)}° · you ${guess}° · err ${err.toFixed(1)}°`;
  } else {
    guessResult.textContent = lang() === 'zh'
      ? `真实角度 ${truth.toFixed(1)}°`
      : `True angle ${truth.toFixed(1)}°`;
  }
});

btnAbout.addEventListener('click', (e) => {
  e.stopPropagation();
  setAboutOpen(!aboutOpen);
});

aboutBackdrop.addEventListener('click', () => {
  setAboutOpen(false);
});

aboutClose.addEventListener('click', () => {
  setAboutOpen(false);
});

toastAction.addEventListener('click', () => {
  const run = toastActionHandler;
  toast.classList.add('hidden');
  if (run) run();
});

document.addEventListener('visibilitychange', () => {
  const stream = video.srcObject as MediaStream | null;
  if (!stream || inputMode !== 'camera') return;
  const on = !document.hidden;
  for (const track of stream.getVideoTracks()) track.enabled = on;
});

hudToggle.addEventListener('click', () => {
  setHudExpanded(!hudExpanded);
});

hudScrim.addEventListener('click', () => {
  setHudExpanded(false);
});

demo.pointMapper = (x, y) => scene.screenToNormalized(x, y);
demo.onUserAction = (kind) => {
  introStage = false;
  introAttracting = false;
  noteDevice(kind === 'touch' ? 'touch' : 'pointer');
  if (inputMode === 'playground') setBrandState('active');
};
demo.onSpin = (delta) => {
  if (inputMode !== 'playground') return;
  pose.roll = clamp(pose.roll + delta, -0.9, 0.9);
  scene.setPose(pose);
};

app.addEventListener(
  'pointerdown',
  () => {
    if (!introStage) return;
    introStage = false;
    introAttracting = false;
    if (inputMode === 'playground') setBrandState('idle');
  },
  { passive: true },
);

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function startFreeze(): void {
  if (spaceFrozen) return;
  spaceFrozen = true;
  frozenPair = visualPair
    ? {
        left: visualPair.left.map((p) => ({ ...p })),
        right: visualPair.right.map((p) => ({ ...p })),
      }
    : null;
  scene.setFrozen(true);
  setStatus(t('statusFrozen'), t('statusFrozen'));
}

function releaseFreeze(): void {
  if (!spaceFrozen) return;
  spaceFrozen = false;
  frozenPair = null;
  scene.setFrozen(false);
  scene.pulse(1);
  if (inputMode === 'playground') setStatus(DEMO_STATUS_FULL, DEMO_STATUS_SHORT);
  else setStatus(t('statusTracking'), t('shortTracking'));
}

window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (isTextEntryTarget(e.target)) return;
  keysDown.add(e.code);
  if (ownsKey(e)) e.preventDefault();

  if (e.code === 'Escape') {
    if (aboutOpen) setAboutOpen(false);
    else if (hudExpanded) setHudExpanded(false);
    return;
  }

  const family = keyboardFamilyForCode(e.code);
  if (family) noteDevice(family === 'wasd' ? 'keyboard-wasd' : 'keyboard-arrows');

  if (e.repeat) return;
  const action = discreteForEvent(e);
  if (!action) return;

  if (action === 'pulse-start') startFreeze();
  else if (action === 'reset') resetHologram();
  else if (action === 'camera') toggleCamera();
  else if (action === 'hud') setHudExpanded(!hudExpanded);
  else if (action === 'language') {
    setLang(lang() === 'zh' ? 'en' : 'zh');
    refreshLocale();
  } else if (action === 'undo') undoLastReset();
  else if (action === 'form-prev') applyForm(formIndex - 1);
  else if (action === 'form-next') applyForm(formIndex + 1);
  else if (action.startsWith('form-')) applyForm(Number(action.slice(-1)) - 1);
});

window.addEventListener('keyup', (e) => {
  keysDown.delete(e.code);
  if (e.code === 'Space') {
    e.preventDefault();
    releaseFreeze();
  }
});

window.addEventListener('blur', () => {
  keysDown = new Set();
  releaseFreeze();
});

const labelPool: HTMLDivElement[] = Array.from({ length: 4 }, () => {
  const el = document.createElement('div');
  el.className = 'angle-tag';
  el.hidden = true;
  labelsRoot.appendChild(el);
  return el;
});

function paintLabels(
  angles: { deg: number; x: number; y: number }[],
  visible: boolean,
): void {
  const hideNumbers = chipGuess.classList.contains('active') && !revealed;
  for (let i = 0; i < labelPool.length; i++) {
    const el = labelPool[i];
    const a = visible ? angles[i] : undefined;
    if (!a) {
      el.hidden = true;
      continue;
    }
    el.hidden = false;
    el.style.left = `${a.x}px`;
    el.style.top = `${a.y}px`;
    el.textContent = hideNumbers ? '?' : `${a.deg.toFixed(0)}°`;
  }
}

/** 5s loop: hands settle → card → crystal bar → angles readable → reset. */
function driveMotionCapture(nowMs: number): void {
  const time = (nowMs % 5000) / 5000;
  const wave = 0.5 - 0.5 * Math.cos(time * Math.PI * 2);
  const bar = Math.min(1, Math.max(0, (wave - 0.15) / 0.7));
  const midX = 0.5;
  const half = 0.12 + bar * 0.2;
  const y = 0.52 + Math.sin(time * Math.PI * 2) * 0.02;
  demo.pinch.left = { x: midX - half, y: y + 0.01 };
  demo.pinch.right = { x: midX + half, y: y - 0.01 };
  demo.pinch.open = 0.07 + bar * 0.16;
  demo.pinch.spread = 0.35 + bar * 0.75;
}

function driveAmbientAttract(nowMs: number): void {
  if (demo.interacting) return;
  const profile = FORM_PROFILES[formIndex];
  const sway = Math.sin(nowMs * 0.00055) * 0.018;
  const lift = Math.sin(nowMs * 0.0008 + 0.7) * 0.012;
  demo.pinch.left.x = 0.5 - profile.pinch.span * 0.5 + sway;
  demo.pinch.right.x = 0.5 + profile.pinch.span * 0.5 + sway;
  demo.pinch.left.y = 0.54 + lift;
  demo.pinch.right.y = 0.54 - lift * 0.35;
}

function canonicalize(hand: Landmark[] | null, mirrorX: boolean): Landmark[] | null {
  if (!hand) return null;
  if (!mirrorX) return hand.map((p) => ({ ...p }));
  return hand.map((p) => ({ ...p, x: 1 - p.x }));
}

function blendLandmarks(
  from: Landmark[],
  to: Landmark[],
  amount: number,
): Landmark[] {
  const n = Math.max(from.length, to.length);
  const out: Landmark[] = [];
  for (let i = 0; i < n; i++) {
    const a = from[Math.min(i, from.length - 1)];
    const b = to[Math.min(i, to.length - 1)];
    out.push({
      x: a.x + (b.x - a.x) * amount,
      y: a.y + (b.y - a.y) * amount,
      z: a.z + (b.z - a.z) * amount,
    });
  }
  return out;
}

function blendPair(
  state: BlendState,
  target: { left: Landmark[]; right: Landmark[] },
  now: number,
): { left: Landmark[]; right: Landmark[]; done: boolean } {
  const raw = (now - state.startedAt) / state.duration;
  const amount = raw >= 1 ? 1 : smooth01(raw);
  return {
    left: blendLandmarks(state.fromLeft, target.left, amount),
    right: blendLandmarks(state.fromRight, target.right, amount),
    done: raw >= 1,
  };
}

function smooth01(tValue: number): number {
  const x = clamp(tValue, 0, 1);
  return x * x * (3 - 2 * x);
}

function pairFromDemo(): { left: Landmark[]; right: Landmark[] } {
  const d = demo.toLandmarks();
  return {
    left: canonicalize(d.left, false)!,
    right: canonicalize(d.right, false)!,
  };
}

function prepareVisualInput(
  target: { left: Landmark[]; right: Landmark[] } | null,
  source: VisualSource,
  now: number,
): { left: Landmark[]; right: Landmark[] } | null {
  if (!target) {
    visualSource = 'none';
    visualPair = null;
    blend = null;
    return null;
  }

  if (source !== visualSource) {
    if (visualPair && !prefersReducedMotion) {
      blend = {
        fromLeft: visualPair.left.map((p) => ({ ...p })),
        fromRight: visualPair.right.map((p) => ({ ...p })),
        startedAt: now,
        duration: 420,
      };
    }
    visualSource = source;
  }

  let current = target;
  if (blend && visualPair) {
    const blended = blendPair(blend, target, now);
    current = { left: blended.left, right: blended.right };
    if (blended.done) blend = null;
  }
  visualPair = {
    left: current.left.map((p) => ({ ...p })),
    right: current.right.map((p) => ({ ...p })),
  };
  return current;
}

function updateKeyboardPose(dt: number): void {
  if (inputMode !== 'playground' || spaceFrozen) return;
  const left = keysDown.has('ArrowLeft') || keysDown.has('KeyA');
  const right = keysDown.has('ArrowRight') || keysDown.has('KeyD');
  const up = keysDown.has('ArrowUp') || keysDown.has('KeyW');
  const down = keysDown.has('ArrowDown') || keysDown.has('KeyS');
  if (!left && !right && !up && !down) return;

  const shift = keysDown.has('ShiftLeft') || keysDown.has('ShiftRight');
  const yawDelta = (right ? 1 : 0) - (left ? 1 : 0);
  const pitchDelta = (down ? 1 : 0) - (up ? 1 : 0);
  if (shift) {
    const scaleDelta = (up ? 1 : 0) - (down ? 1 : 0);
    pose.scale = clamp(pose.scale * (1 + scaleDelta * dt * 0.72), 0.72, 1.38);
  } else {
    pose.yaw += yawDelta * dt * 1.75;
    pose.pitch = clamp(pose.pitch + pitchDelta * dt * 1.25, -0.82, 0.82);
  }
  scene.setPose(pose);
}

function frame(): void {
  const now = performance.now();
  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameAt) / 1000));
  lastFrameAt = now;
  updateKeyboardPose(dt);

  let targetPair: { left: Landmark[]; right: Landmark[] } | null = null;
  let targetSource: VisualSource = 'none';
  let meshDriving = false;

  if (inputMode === 'playground') {
    if (motionCapture) driveMotionCapture(now);
    else if (introAttracting) driveAmbientAttract(now);
    targetPair = pairFromDemo();
    targetSource = 'playground';
    meshDriving = true;
  } else if (tracker) {
    const det = tracker.detect(video);
    const hands = det.hands.length ? det.hands : tracker.listHands();
    const anchor = resolveAnchors(hands);
    lastHandsSeen = (hands.length >= 2 ? 2 : hands.length === 1 ? 1 : 0) as
      | 0
      | 1
      | 2;
    lastTipCount = anchor?.activeTips ?? 0;

    if (anchor) {
      cameraHadAnchor = true;
      camLeft = anchor.left;
      camRight = anchor.right;
    } else {
      camLeft = null;
      camRight = null;
    }

    const resolved = scene.resolveHands(camLeft, camRight);
    const canonicalLeft = canonicalize(resolved.left, true);
    const canonicalRight = canonicalize(resolved.right, true);
    if (canonicalLeft && canonicalRight) {
      targetPair = { left: canonicalLeft, right: canonicalRight };
      targetSource = 'camera';
    } else if (!cameraHadAnchor) {
      targetPair = pairFromDemo();
      targetSource = 'playground';
    }

    const meshLive = !resolved.held && !resolved.fading && !!anchor;
    meshDriving = !!(targetPair && (targetSource === 'playground' || !resolved.fading || resolved.held));

    if (!spaceFrozen) {
      if (meshLive && !shareHintShown) {
        shareHintShown = true;
        shareHintUntil = now + 6000;
        setStatus(t('statusShareHint'), t('shortSnapIt'));
      } else if (now < shareHintUntil) {
        // keep share hint
      } else if (!resolved.held && !resolved.fading) {
        if (!lastHandsSeen || lastTipCount === 0) {
          const waitingLong = now - cameraLiveAt > 4200;
          setStatus(
            waitingLong ? t('statusNoHands') : t('statusShowHand'),
            t('shortShowHand'),
          );
        } else if (!anchor && lastHandsSeen >= 1) {
          setStatus(t('statusSpread'), t('shortSpread'));
        } else {
          setStatus(t('statusTracking'), t('shortTracking'));
        }
      } else if (resolved.fading) {
        setStatus(t('statusFading'), t('shortFading'));
      } else if (resolved.held) {
        setStatus(t('statusHolding'), t('shortHolding'));
      }
    }
  }

  if (spaceFrozen && frozenPair) {
    targetPair = frozenPair;
  }

  const inputPair = prepareVisualInput(targetPair, targetSource, now);
  const result = scene.updateFromHands(
    inputPair?.left ?? null,
    inputPair?.right ?? null,
    false,
  );
  lastAngles = result.angles.map((a) => a.deg);
  if (inputMode === 'playground') demo.syncHandles(result.endpoints);

  if (cameraStarting) {
    setBrandState('loading');
  } else if (inputMode === 'playground' && introStage) {
    setBrandState('intro');
  } else if (result.angles.length > 0 && meshDriving) {
    setBrandState('active');
  } else {
    setBrandState('idle');
  }

  if (result.angles.length) {
    const angText =
      chipGuess.classList.contains('active') && !revealed
        ? t('anglesHidden')
        : `∠ ${result.angles.map((a) => a.deg.toFixed(0) + '°').join(' · ')}`;
    anglesReadout.textContent = debugTelemetry
      ? `${angText}  ·  span ${result.span.toFixed(2)}  ·  flat ${result.flatness.toFixed(2)}`
      : angText;
  } else {
    anglesReadout.textContent =
      inputMode === 'camera' ? t('anglesWaiting') : '';
  }

  paintLabels(result.angles, showAngles && result.angles.length > 0);
  paintHint();
  scene.render();
  requestAnimationFrame(frame);
}

window.addEventListener('resize', () => {
  scene.resize();
  demo.syncHandles();
  syncChromeOffsets();
});

initDynamicStrings();
statusFull = START_STATUS_FULL;
statusShort = START_STATUS_SHORT;
scene.setShadeMode('hybrid');
scene.setShowWire(true);
scene.setFormProfile(initialForm);
scene.setPose(pose);
setChip(chipAngles, showAngles);
chipShade.textContent = SHADE_LABEL.hybrid;
setHudExpanded(defaultHudExpanded);
syncChromeOffsets();
updateFormChips();
document.documentElement.dataset.form = initialForm.key;
setInputMode('playground');
if (motionCapture) {
  introStage = false;
  introAttracting = false;
  showAngles = false;
  setChip(chipAngles, false);
  setStatus(t('motionHoldLight'), t('motionHoldLight'));
  setBrandState('active');
} else {
  setStatus(START_STATUS_FULL, START_STATUS_SHORT);
  setBrandState('intro');
  paintHint(true);
  void enableCameraWhenAlreadyGranted();
}
scene.resize();
requestAnimationFrame(frame);
}
