import type { Landmark } from './landmarks';
import { t } from './i18n';

export type DemoPinch = {
  left: { x: number; y: number };
  right: { x: number; y: number };
  open: number;
  spread: number;
};

type Point = { x: number; y: number };
type DragMode = 'left' | 'right' | 'body';

type DragState = {
  mode: DragMode;
  pointerId: number;
  startClient: Point;
  startLeft: Point;
  startRight: Point;
};

type GestureState = {
  startDistance: number;
  startMid: Point;
  startOpen: number;
  startSpread: number;
  lastAngle: number;
};

const MIN_X = 0.07;
const MAX_X = 0.93;
const MIN_Y = 0.13;
const MAX_Y = 0.84;
const MIN_SPAN = 0.14;
const MAX_SPAN = 0.58;

function clamp01Point(p: Point): Point {
  return {
    x: Math.min(MAX_X, Math.max(MIN_X, p.x)),
    y: Math.min(MAX_Y, Math.max(MIN_Y, p.y)),
  };
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clonePinch(pinch: DemoPinch): DemoPinch {
  return {
    left: { ...pinch.left },
    right: { ...pinch.right },
    open: pinch.open,
    spread: pinch.spread,
  };
}

export class PlaygroundHands {
  pinch: DemoPinch = {
    left: { x: 0.33, y: 0.54 },
    right: { x: 0.67, y: 0.54 },
    open: 0.12,
    spread: 0.62,
  };

  pointMapper: ((clientX: number, clientY: number) => Point | null) | null = null;
  onUserAction: ((kind: 'pointer' | 'touch' | 'wheel') => void) | null = null;
  onSpin: ((deltaRadians: number) => void) | null = null;

  private root: HTMLElement;
  private handles: { el: HTMLElement; side: 'left' | 'right' }[] = [];
  private pointers = new Map<number, Point>();
  private drag: DragState | null = null;
  private gesture: GestureState | null = null;
  private projected: { left: Point | null; right: Point | null } = {
    left: null,
    right: null,
  };
  enabled = true;

  constructor(root: HTMLElement) {
    this.root = root;
    this.mountHandles();
  }

  get interacting(): boolean {
    return this.pointers.size > 0;
  }

  snapshot(): DemoPinch {
    return clonePinch(this.pinch);
  }

  restore(snapshot: DemoPinch): void {
    this.pinch = clonePinch(snapshot);
    this.clampPinch();
    this.syncHandles();
  }

  applyShape(shape: { span: number; open: number; spread: number }): void {
    this.setSpan(shape.span);
    this.pinch.open = Math.min(0.35, Math.max(0.03, shape.open));
    this.pinch.spread = Math.min(1.2, Math.max(0.15, shape.spread));
    this.clampPinch();
    this.syncHandles();
  }

  setSpan(span: number): void {
    const next = Math.min(MAX_SPAN, Math.max(MIN_SPAN, span));
    const cx = (this.pinch.left.x + this.pinch.right.x) * 0.5;
    const cy = (this.pinch.left.y + this.pinch.right.y) * 0.5;
    let dx = this.pinch.right.x - this.pinch.left.x;
    let dy = this.pinch.right.y - this.pinch.left.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) {
      dx = 1;
      dy = 0;
    } else {
      dx /= len;
      dy /= len;
    }
    this.pinch.left = clamp01Point({ x: cx - dx * next * 0.5, y: cy - dy * next * 0.5 });
    this.pinch.right = clamp01Point({ x: cx + dx * next * 0.5, y: cy + dy * next * 0.5 });
  }

  span(): number {
    return distance(this.pinch.left, this.pinch.right);
  }

  private normalize(clientX: number, clientY: number): Point {
    const mapped = this.pointMapper?.(clientX, clientY);
    if (mapped) return clamp01Point(mapped);
    const rect = this.root.getBoundingClientRect();
    return clamp01Point({
      x: (clientX - rect.left) / Math.max(rect.width, 1),
      y: (clientY - rect.top) / Math.max(rect.height, 1),
    });
  }

  private handleScreen(side: 'left' | 'right'): Point {
    const projected = this.projected[side];
    if (projected) return projected;
    const rect = this.root.getBoundingClientRect();
    return {
      x: this.pinch[side].x * rect.width,
      y: this.pinch[side].y * rect.height,
    };
  }

  private chooseMode(x: number, y: number): DragMode {
    const rect = this.root.getBoundingClientRect();
    const dl = this.handleScreen('left');
    const dr = this.handleScreen('right');
    const hitRadius = Math.max(88, Math.min(150, rect.width * 0.11));
    const leftDist = Math.hypot(x - dl.x, y - dl.y);
    const rightDist = Math.hypot(x - dr.x, y - dr.y);
    if (leftDist < hitRadius && leftDist <= rightDist) return 'left';
    if (rightDist < hitRadius) return 'right';
    return 'body';
  }

  private isChromeTarget(target: HTMLElement | null): boolean {
    if (!target) return false;
    if (target.classList.contains('demo-handle')) return false;
    return !!target.closest(
      'button,input,label,select,textarea,a,#hud,#about-panel,#about-backdrop,#toast',
    );
  }

  private capturePointer(e: PointerEvent): void {
    try {
      (e.target as Element | null)?.setPointerCapture?.(e.pointerId);
    } catch {
      /* pointer capture is best-effort */
    }
  }

  private beginDrag(e: PointerEvent, mode: DragMode): void {
    this.drag = {
      mode,
      pointerId: e.pointerId,
      startClient: { x: e.clientX, y: e.clientY },
      startLeft: { ...this.pinch.left },
      startRight: { ...this.pinch.right },
    };
    for (const h of this.handles) {
      h.el.classList.toggle('dragging', h.side === mode);
    }
  }

  private beginGesture(): void {
    const pts = [...this.pointers.values()];
    if (pts.length < 2) return;
    const [a, b] = pts;
    this.drag = null;
    this.gesture = {
      startDistance: Math.max(distance(a, b), 1),
      startMid: { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 },
      startOpen: this.pinch.open,
      startSpread: this.pinch.spread,
      lastAngle: Math.atan2(b.y - a.y, b.x - a.x),
    };
    for (const h of this.handles) h.el.classList.remove('dragging');
  }

  private mountHandles(): void {
    for (const side of ['left', 'right'] as const) {
      const el = document.createElement('div');
      el.className = `demo-handle ${side === 'right' ? 'right' : ''}`;
      el.dataset.side = side;
      el.title = side === 'left' ? t('demoLeftHand') : t('demoRightHand');
      this.root.appendChild(el);
      this.handles.push({ el, side });

      el.addEventListener('pointerdown', (e: PointerEvent) => {
        if (!this.enabled) return;
        e.preventDefault();
        e.stopPropagation();
        this.capturePointer(e);
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this.onUserAction?.(e.pointerType === 'touch' ? 'touch' : 'pointer');
        if (this.pointers.size === 1) this.beginDrag(e, side);
        else this.beginGesture();
      });
    }

    this.root.addEventListener(
      'pointerdown',
      (e: PointerEvent) => {
        if (!this.enabled) return;
        const target = e.target as HTMLElement | null;
        if (this.isChromeTarget(target)) return;
        e.preventDefault();
        this.capturePointer(e);
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this.onUserAction?.(e.pointerType === 'touch' ? 'touch' : 'pointer');
        if (this.pointers.size === 1) {
          const rect = this.root.getBoundingClientRect();
          this.beginDrag(e, this.chooseMode(e.clientX - rect.left, e.clientY - rect.top));
        } else {
          this.beginGesture();
        }
      },
      { passive: false },
    );

    window.addEventListener(
      'pointermove',
      (e: PointerEvent) => {
        if (!this.enabled || !this.pointers.has(e.pointerId)) return;
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.pointers.size >= 2 && this.gesture) {
          e.preventDefault();
          this.updateGesture();
          return;
        }
        if (!this.drag || this.drag.pointerId !== e.pointerId) return;
        e.preventDefault();
        this.updateDrag(e);
      },
      { passive: false },
    );

    const endPointer = (e: PointerEvent) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.delete(e.pointerId);
      if (this.drag?.pointerId === e.pointerId) this.drag = null;
      for (const h of this.handles) h.el.classList.remove('dragging');
      if (this.pointers.size >= 2) this.beginGesture();
      else this.gesture = null;
    };
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);

    this.root.addEventListener(
      'wheel',
      (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        this.onUserAction?.('wheel');
        const dir = e.deltaY > 0 ? -1 : 1;
        if (e.altKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
          const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
          this.setSpan(this.span() + (horizontal > 0 ? -0.018 : 0.018));
        } else if (e.shiftKey) {
          this.pinch.spread = Math.min(1.2, Math.max(0.15, this.pinch.spread + dir * 0.04));
        } else {
          this.pinch.open = Math.min(0.35, Math.max(0.03, this.pinch.open + dir * 0.01));
        }
        this.syncHandles();
      },
      { passive: false },
    );

    this.syncHandles();
  }

  private updateDrag(e: PointerEvent): void {
    if (!this.drag) return;
    if (this.drag.mode === 'body') {
      const start = this.normalize(this.drag.startClient.x, this.drag.startClient.y);
      const now = this.normalize(e.clientX, e.clientY);
      const dx = now.x - start.x;
      const dy = now.y - start.y;
      this.pinch.left = clamp01Point({
        x: this.drag.startLeft.x + dx,
        y: this.drag.startLeft.y + dy,
      });
      this.pinch.right = clamp01Point({
        x: this.drag.startRight.x + dx,
        y: this.drag.startRight.y + dy,
      });
    } else {
      this.pinch[this.drag.mode] = this.normalize(e.clientX, e.clientY);
    }
    this.clampPinch();
    this.syncHandles();
  }

  private updateGesture(): void {
    if (!this.gesture) return;
    const pts = [...this.pointers.values()];
    if (pts.length < 2) return;
    const [a, b] = pts;
    const dist = Math.max(distance(a, b), 1);
    this.setSpan(this.span() * (dist / this.gesture.startDistance));
    this.gesture.startDistance = dist;

    const rect = this.root.getBoundingClientRect();
    const mid = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
    const dx = mid.x - this.gesture.startMid.x;
    const dy = mid.y - this.gesture.startMid.y;
    this.pinch.open = Math.min(
      0.35,
      Math.max(0.03, this.gesture.startOpen + (-dy / Math.max(rect.height, 1)) * 0.42),
    );
    this.pinch.spread = Math.min(
      1.2,
      Math.max(0.15, this.gesture.startSpread + (dx / Math.max(rect.width, 1)) * 0.9),
    );

    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    let delta = angle - this.gesture.lastAngle;
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;
    this.gesture.lastAngle = angle;
    if (Math.abs(delta) > 0.002) this.onSpin?.(delta);
    this.clampPinch();
    this.syncHandles();
  }

  private clampPinch(): void {
    this.pinch.left = clamp01Point(this.pinch.left);
    this.pinch.right = clamp01Point(this.pinch.right);
    const span = this.span();
    if (span < MIN_SPAN) this.setSpan(MIN_SPAN);
    if (span > MAX_SPAN) this.setSpan(MAX_SPAN);
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    for (const h of this.handles) {
      h.el.style.display = on ? 'block' : 'none';
    }
    if (!on) {
      this.drag = null;
      this.gesture = null;
      this.pointers.clear();
      for (const h of this.handles) h.el.classList.remove('dragging');
    }
  }

  syncHandles(projected?: { left: Point | null; right: Point | null }): void {
    if (projected) this.projected = projected;
    const rect = this.root.getBoundingClientRect();
    for (const h of this.handles) {
      const p = this.projected[h.side] ?? {
        x: this.pinch[h.side].x * rect.width,
        y: this.pinch[h.side].y * rect.height,
      };
      h.el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0) translate(-50%, -50%)`;
    }
  }

  toLandmarks(timeMs = performance.now()): { left: Landmark[]; right: Landmark[] } {
    const breath = Math.sin(timeMs * 0.002) * 0.004;

    const mk = (cx: number, cy: number, side: 1 | -1): Landmark[] => {
      const pts: Landmark[] = Array.from({ length: 21 }, () => ({
        x: cx,
        y: cy,
        z: 0,
      }));
      const open = this.pinch.open + breath;
      const sp = this.pinch.spread;
      const rx = open * (0.48 + sp * 0.16);
      const ry = open * (0.82 + sp * 0.1);
      const angles = [-45, 45, 135, -135];
      // Saddle depth keeps the playground volumetric instead of collapsing into a flat quad.
      const depthSlots = [-0.036, 0.04, -0.03, 0.026];
      const slots = [4, 8, 12, 16];
      for (let i = 0; i < slots.length; i++) {
        const a = (angles[i] * Math.PI) / 180;
        const depth = depthSlots[i] * (1.25 + sp * 1.35);
        pts[slots[i]] = {
          x: cx + Math.cos(a) * rx * side,
          y: cy + Math.sin(a) * ry,
          z: depth + Math.sin(timeMs * 0.0012 + i * 1.4) * 0.004,
        };
      }
      pts[20] = {
        x: cx - side * rx * 0.55,
        y: cy + ry * 0.72,
        z: -0.018 * sp,
      };
      pts[0] = { x: cx, y: cy + open * 0.32, z: 0.018 * sp };
      return pts;
    };

    return {
      left: mk(this.pinch.left.x, this.pinch.left.y, -1),
      right: mk(this.pinch.right.x, this.pinch.right.y, 1),
    };
  }
}

export { PlaygroundHands as DemoHands };
