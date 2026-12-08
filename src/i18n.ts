/**
 * Two-locale i18n for HoloPinch with client-side switching.
 * - Single app shell per locale; lang detected from trailing /zh/ → localStorage → default en.
 * - setLang() swaps all strings in-place, updates the locale path via History API.
 * - No page reload → no model re-fetch, no WASM re-download.
 */

export type Lang = 'en' | 'zh';

const STORAGE_KEY = 'holopinch-lang';

function isZhPath(pathname: string): boolean {
  return /(?:^|\/)zh\/?$/.test(pathname);
}

function appBasePath(pathname: string): string {
  const withoutLocale = isZhPath(pathname) ? pathname.replace(/zh\/?$/, '') : pathname;
  return withoutLocale.endsWith('/') ? withoutLocale : `${withoutLocale}/`;
}

function detectLang(): Lang {
  if (isZhPath(location.pathname)) return 'zh';
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'zh' || stored === 'en') return stored;
  } catch { /* private mode */ }
  return 'en';
}

let current: Lang = detectLang();

export function lang(): Lang {
  return current;
}

const en = {
  tagline: 'Hold light between your hands — or sculpt it right here.',
  aboutWhat: 'A living hologram loft in the browser. Camera hand-tracking is an upgrade, not a gate: the light playground works immediately with mouse, touch, or keyboard.',
  aboutPlay: 'Drag the light or its glowing ends. Scroll to thicken it, Shift+scroll to spread the lattice, or use Arrow/WASD plus 1–5 forms. Press C when you want camera hand-tracking.',
  aboutAngles: 'Angles stay off by default so the light stays primary. Open controls → Angles / Guess when you want the STEM layer.',
  aboutTech: 'MediaPipe HandLandmarker + WebGL + three.js. One flatness value drives opacity, edges, and foil; form presets shape the same continuous mesh.',
  aboutWhatH: 'What',
  aboutPlayH: 'Play',
  aboutAnglesH: 'Angles',
  aboutTechH: 'Tech',
  btnAboutClose: 'Close about',
  btnAboutTitle: 'About',
  btnCamQuickTitle: 'Toggle camera',
  btnCamCompactStop: 'Stop',
  btnCamCompactTitle: 'Stop camera',
  hudToggleLabel: 'Open controls',
  hudToggleTitle: 'Controls',
  chipDemo: 'Playground',
  chipAngles: 'Angles',
  chipEdges: 'Edges',
  chipGuess: 'Guess',
  chipShade: 'Shade',
  chipShadeTitle: 'Cycle shade: hybrid → holo → normal',
  btnCamPrimary: 'Camera',
  guessLabel: 'Guess angle (°)',
  btnReveal: 'Reveal',
  guessPlaceholder: '°',
  btnLangLabel: '中',
  btnLangTitle: '中文',
  btnLangAria: 'Switch to Chinese',
  webglFallback: '<strong>WebGL is unavailable</strong> in this browser — HoloPinch needs it to render the hologram. Try a current Chrome/Safari.',
  formsLabel: 'Forms',
  keymapForms: 'forms',
  keymapMove: 'rotate · Shift scale',
  keymapPulse: 'hold freeze, release pulse',
  keymapReset: 'reset',
  keymapCamera: 'camera',
  keymapHud: 'controls',

  demoFull: 'Playground — drag the light or its ends · two-finger pinch stretches',
  demoFullDesktop: 'Playground — drag the light or its ends · scroll thickens · Shift+scroll spreads',
  demoShort: 'Playground',
  startFull: 'Playground live — press C for camera hand-tracking',
  startShort: 'Playground',
  loadingWasm: 'Fetching hand-tracker runtime…',
  loadingModel: 'Downloading hand landmarks…',
  loadingInit: 'Starting hand tracker…',
  loadingGeneric: 'Preparing hand tracker…',
  requestingCamera: 'Waiting for camera permission…',
  statusShowHand: 'Camera live — show a hand and pinch',
  statusNoHands: 'Show a hand — more light helps',
  statusSpread: 'Spread fingers in frame',
  statusTracking: 'Tracking — the mesh follows your fingers',
  statusFading: 'Hands lost — releasing softly…',
  statusHolding: 'Hands lost — holding the pose…',
  statusShareHint: 'Screenshot it — tag #HoloPinch',
  statusCamBlocked: 'Camera blocked — playground stays live',
  statusNoCam: 'No camera found — playground stays live',
  statusCamBusy: 'Camera busy — playground stays live',
  statusCamFail: 'Camera unavailable — playground stays live',
  statusModelFail: 'Hand model failed — playground stays live',
  btnStopCam: 'Stop camera',
  btnRetryCam: 'Start camera',
  ariaStopCam: 'Stop camera',
  ariaStartCam: 'Start camera',
  shadeHybrid: 'Shade · hybrid',
  shadeHolo: 'Shade · holo',
  shadeNormal: 'Shade · normal',
  guessNoAngle: 'No angle yet — shape the light first',
  anglesWaiting: 'Waiting for hand…',
  anglesHidden: 'Angles hidden — guess, then Reveal',
  motionHoldLight: 'hold light',
  demoLeftHand: 'Left energy node',
  demoRightHand: 'Right energy node',
  hintPointer: 'Drag the light · pull the glowing ends · C for camera',
  hintTouch: 'Drag the light · two-finger pinch stretches and spins',
  hintKeyboard: 'Arrows/WASD sculpt · Shift+W/S scales · Space pulses',
  hintCamera: 'Pinch or spread your hands in frame',
  hintLoading: 'Play now — press C whenever you want hand-tracking',
  formPrism: 'Prism',
  formFoil: 'Foil',
  formRibbon: 'Ribbon',
  formLens: 'Lens',
  formSpire: 'Spire',
  toastCameraBlocked: 'Camera is blocked. The playground is still fully playable.',
  toastNoCam: 'No camera was found. The playground is still fully playable.',
  toastCamBusy: 'The camera is busy elsewhere. The playground is still fully playable.',
  toastCamFail: 'Camera could not start. The playground is still fully playable.',
  toastModelFail: 'The hand model could not load. The playground is still fully playable.',
  toastRetry: 'Retry',
  toastReset: 'Hologram reset',
  toastUndo: 'Undo',
  toastUndoMissing: 'Nothing to undo',
  statusFrozen: 'Frozen — release Space to pulse',
  shortWasm: 'Runtime…',
  shortModel: 'Landmarks…',
  shortLoading: 'Starting…',
  shortCamera: 'Permission…',
  shortShowHand: 'Show hand',
  shortSpread: 'Spread…',
  shortTracking: 'Tracking',
  shortSnapIt: 'Snap it',
  shortFading: 'Fading…',
  shortHolding: 'Holding…',
  shortModelFail: 'Model fail',
  shortBlocked: 'Playground',
  shortNoCam: 'Playground',
  shortCamBusy: 'Playground',
  shortCamFail: 'Playground',
} as const;

const zh: Record<keyof typeof en, string> = {
  tagline: '把光握在双手之间——也可以直接在这里塑形。',
  aboutWhat: '浏览器里的活体全息放样。摄像头手部追踪是增强，不是门槛：鼠标、触摸或键盘都能立刻玩转这束光。',
  aboutPlay: '拖动光体或两端的发光节点。滚轮加厚，Shift+滚轮展开晶格，或用方向键/WASD 与 1–5 形态。想用手势追踪时按 C 开启摄像头。',
  aboutAngles: '角度默认关闭，让光保持主角地位。想看 STEM 图层时，打开控制面板 → 角度 / 猜角度。',
  aboutTech: 'MediaPipe HandLandmarker + WebGL + three.js。一个 flatness 值驱动透明度、边缘和箔面；形态预设塑造同一张连续网格。',
  aboutWhatH: '是什么',
  aboutPlayH: '怎么玩',
  aboutAnglesH: '角度',
  aboutTechH: '技术',
  btnAboutClose: '关闭关于',
  btnAboutTitle: '关于',
  btnCamQuickTitle: '切换摄像头',
  btnCamCompactStop: '停止',
  btnCamCompactTitle: '停止摄像头',
  hudToggleLabel: '打开控制面板',
  hudToggleTitle: '控制面板',
  chipDemo: '游乐场',
  chipAngles: '角度',
  chipEdges: '线框',
  chipGuess: '猜角度',
  chipShade: '着色',
  chipShadeTitle: '循环着色模式：混合 → 全息 → 普通',
  btnCamPrimary: '摄像头',
  guessLabel: '猜角度 (°)',
  btnReveal: '揭晓',
  guessPlaceholder: '°',
  btnLangLabel: 'EN',
  btnLangTitle: 'English',
  btnLangAria: '切换到英文',
  webglFallback: '<strong>WebGL 不可用</strong> —— HoloPinch 需要 WebGL 来渲染全息效果。请使用较新的 Chrome/Safari。',
  formsLabel: '形态',
  keymapForms: '形态',
  keymapMove: '旋转 · Shift 缩放',
  keymapPulse: '按住冻结，松开脉冲',
  keymapReset: '重置',
  keymapCamera: '摄像头',
  keymapHud: '控制',

  demoFull: '游乐场 —— 拖动光体或两端 · 双指捏合拉伸',
  demoFullDesktop: '游乐场 —— 拖动光体或两端 · 滚轮加厚 · Shift+滚轮展开',
  demoShort: '游乐场',
  startFull: '游乐场已就绪 —— 按 C 开启手势追踪',
  startShort: '游乐场',
  loadingWasm: '正在获取手部追踪运行时…',
  loadingModel: '正在下载手部关键点模型…',
  loadingInit: '正在启动手部追踪…',
  loadingGeneric: '正在准备手部追踪…',
  requestingCamera: '等待摄像头权限…',
  statusShowHand: '摄像头已开启 —— 伸出手并捏合',
  statusNoHands: '伸出手 —— 光线充足会更稳定',
  statusSpread: '在画面中张开手指',
  statusTracking: '追踪中 —— 网格跟随手指',
  statusFading: '手丢失 —— 柔和释放…',
  statusHolding: '手丢失 —— 保持姿势…',
  statusShareHint: '截图分享 —— 标记 #HoloPinch',
  statusCamBlocked: '摄像头被阻止 —— 游乐场继续可玩',
  statusNoCam: '未找到摄像头 —— 游乐场继续可玩',
  statusCamBusy: '摄像头被占用 —— 游乐场继续可玩',
  statusCamFail: '摄像头不可用 —— 游乐场继续可玩',
  statusModelFail: '手部模型失败 —— 游乐场继续可玩',
  btnStopCam: '停止摄像头',
  btnRetryCam: '开启摄像头',
  ariaStopCam: '停止摄像头',
  ariaStartCam: '开启摄像头',
  shadeHybrid: '着色 · 混合',
  shadeHolo: '着色 · 全息',
  shadeNormal: '着色 · 普通',
  guessNoAngle: '还没有角度 —— 先给光塑形',
  anglesWaiting: '等待手部…',
  anglesHidden: '角度已隐藏 —— 先猜，再揭晓',
  motionHoldLight: 'hold light',
  demoLeftHand: '左能量节点',
  demoRightHand: '右能量节点',
  hintPointer: '拖动光体 · 拉动发光端点 · 按 C 开摄像头',
  hintTouch: '拖动光体 · 双指捏合拉伸旋转',
  hintKeyboard: '方向键/WASD 塑形 · Shift+W/S 缩放 · 空格脉冲',
  hintCamera: '在画面里捏合或张开双手',
  hintLoading: '现在就能玩 —— 想用手势追踪时按 C',
  formPrism: '棱镜',
  formFoil: '箔片',
  formRibbon: '缎带',
  formLens: '透镜',
  formSpire: '尖塔',
  toastCameraBlocked: '摄像头被阻止。游乐场仍然完整可玩。',
  toastNoCam: '没有找到摄像头。游乐场仍然完整可玩。',
  toastCamBusy: '摄像头正被其他应用占用。游乐场仍然完整可玩。',
  toastCamFail: '摄像头无法启动。游乐场仍然完整可玩。',
  toastModelFail: '手部模型无法加载。游乐场仍然完整可玩。',
  toastRetry: '重试',
  toastReset: '全息已重置',
  toastUndo: '撤销',
  toastUndoMissing: '没有可撤销的操作',
  statusFrozen: '已冻结 —— 松开空格发出脉冲',
  shortWasm: '运行时…',
  shortModel: '关键点…',
  shortLoading: '启动中…',
  shortCamera: '权限…',
  shortShowHand: '伸出手',
  shortSpread: '张开…',
  shortTracking: '追踪中',
  shortSnapIt: '截图吧',
  shortFading: '淡出…',
  shortHolding: '保持…',
  shortModelFail: '模型失败',
  shortBlocked: '游乐场',
  shortNoCam: '游乐场',
  shortCamBusy: '游乐场',
  shortCamFail: '游乐场',
};

const dict: Record<Lang, Record<keyof typeof en, string>> = { en, zh };

export function t(key: keyof typeof en): string {
  return dict[current][key];
}

/** Swap locale in-place: re-paint DOM, update URL + localStorage, re-init dynamic strings. */
export function setLang(next: Lang): void {
  if (next === current) return;
  current = next;
  document.documentElement.lang = next;
  try { localStorage.setItem(STORAGE_KEY, next); } catch { /* ok */ }
  const basePath = appBasePath(location.pathname);
  const canonical = next === 'zh' ? `${basePath}zh/` : basePath;
  // Browsers can lazily re-resolve favicons after a History API path change; pin them to the app base.
  const assetBase = new URL(basePath, location.origin);
  document.querySelectorAll<HTMLLinkElement>('link[rel*="icon"]').forEach((link) => {
    const file = (link.getAttribute('href') || '').split('/').pop();
    if (file) link.href = new URL(file, assetBase).href;
  });
  // Preserve query (e.g. ?motion=1) and hash — house setLang must not drop location.search
  history.replaceState(null, '', canonical + location.search + location.hash);
  applyDom();
}

/** Apply data-i18n / data-i18n-title / data-i18n-aria / data-i18n-placeholder to DOM. */
export function applyDom(): void {
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n as keyof typeof en;
    if (key && dict[current][key] != null) el.textContent = dict[current][key];
  });
  document.querySelectorAll<HTMLElement>('[data-i18n-html]').forEach((el) => {
    const key = el.dataset.i18nHtml as keyof typeof en;
    if (key && dict[current][key] != null) el.innerHTML = dict[current][key];
  });
  document.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => {
    const key = el.dataset.i18nTitle as keyof typeof en;
    if (key && dict[current][key] != null) el.title = dict[current][key];
  });
  document.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach((el) => {
    const key = el.dataset.i18nAria as keyof typeof en;
    if (key && dict[current][key] != null) el.setAttribute('aria-label', dict[current][key]);
  });
  document.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]').forEach((el) => {
    const key = el.dataset.i18nPlaceholder as keyof typeof en;
    if (key && dict[current][key] != null) el.placeholder = dict[current][key];
  });
}
