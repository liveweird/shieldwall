import type { ArcRotateCamera } from '@babylonjs/core';

const CAMERA_KEYS = new Set(['w', 'a', 's', 'd', 'q', 'e']);
const TURN_RADIANS_PER_SECOND = 1.25;

export class BattlefieldKeyboardCamera {
  private readonly held = new Set<string>();
  private readonly listeners = new AbortController();

  constructor(
    canvas: HTMLCanvasElement,
    private readonly camera: ArcRotateCamera,
  ) {
    const options = { signal: this.listeners.signal };
    const releaseKeys = () => this.held.clear();
    canvas.addEventListener(
      'keydown',
      (event) => {
        if (
          event.defaultPrevented ||
          event.isComposing ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey
        ) {
          releaseKeys();
          return;
        }
        const key = event.key.toLowerCase();
        if (!CAMERA_KEYS.has(key)) return;
        event.preventDefault();
        if (!event.repeat) this.held.add(key);
      },
      options,
    );
    canvas.addEventListener('keyup', (event) => this.held.delete(event.key.toLowerCase()), options);
    canvas.addEventListener('blur', releaseKeys, options);
    window.addEventListener('blur', releaseKeys, options);
    document.addEventListener('visibilitychange', releaseKeys, options);
  }

  update(deltaMilliseconds: number): void {
    if (!this.held.size) return;

    const deltaSeconds = Math.min(deltaMilliseconds, 100) / 1000;
    const forward = Number(this.held.has('w')) - Number(this.held.has('s'));
    const right = Number(this.held.has('d')) - Number(this.held.has('a'));
    const turn = Number(this.held.has('e')) - Number(this.held.has('q'));
    this.camera.alpha += turn * TURN_RADIANS_PER_SECOND * deltaSeconds;

    if (forward || right) {
      const panSpeed = Math.max(1.5, this.camera.radius * 0.55);
      const step = (panSpeed * deltaSeconds) / Math.hypot(forward, right);
      const cos = Math.cos(this.camera.alpha);
      const sin = Math.sin(this.camera.alpha);
      // Translate the orbit target using ground-plane axes in the right-handed battlefield.
      this.camera.target.x += (right * sin - forward * cos) * step;
      this.camera.target.z -= (right * cos + forward * sin) * step;
    }
  }

  dispose(): void {
    this.listeners.abort();
    this.held.clear();
  }
}
