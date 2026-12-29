// Keyboard + mouse input controller, canvas hit-testing for HUD buttons,
// power charging on hold/release and mouse-wiggle sweeping support.

import { WIDTH, HEIGHT } from './config.js';
import { WEIGHT_PRESETS } from './game.js';

export class InputController {
  constructor(canvas, game, renderer) {
    this.canvas = canvas;
    this.game = game;
    this.renderer = renderer;
    this.activeButtonId = null;
    this.chargingWithMouse = false;
    this.wiggleAccum = 0;
    this.wiggleWindow = 0;
    this.lastMouseX = null;
    this.bind();
  }

  toLogical(e) {
    const r = this.canvas.getBoundingClientRect();
    const sx = (e.clientX - r.left) * (WIDTH / (r.width || WIDTH));
    const sy = (e.clientY - r.top) * (HEIGHT / (r.height || HEIGHT));
    return { sx, sy };
  }

  bind() {
    const g = this.game;

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      g.sound.unlock();
      const { sx, sy } = this.toLogical(e);
      g.mouseSX = sx;
      g.mouseSY = sy;

      const btn = this.renderer.buttonAt(sx, sy);
      if (btn && !btn.disabled) {
        this.handleButtonDown(btn.id);
        this.activeButtonId = btn.id;
        return;
      }

      if (g.showHelp) {
        g.closeHelp();
        return;
      }
      if (g.paused) return;

      if (g.phase === 'aim') {
        g.mouseDown = true;
        this.chargingWithMouse = true;
        g.startCharging();
      } else if (g.phase === 'sliding') {
        g.mouseDown = true;
      }
    });

    window.addEventListener('pointermove', (e) => {
      const { sx, sy } = this.toLogical(e);
      g.mouseSX = sx;
      g.mouseSY = sy;
      if (this.lastMouseX !== null && g.phase === 'sliding') {
        const dx = Math.abs(sx - this.lastMouseX);
        this.wiggleAccum += dx;
        this.wiggleWindow += 1 / 60;
        if (this.wiggleWindow > 0.28) {
          this.wiggleAccum = 0;
          this.wiggleWindow = 0;
        } else if (this.wiggleAccum > 150) {
          g.wiggleSweepTimer = 0.35;
          this.wiggleAccum = 0;
        }
      }
      this.lastMouseX = sx;
      if (g.phase === 'aim') g.updateAimFromMouse();
    });

    window.addEventListener('pointerup', () => {
      if (this.activeButtonId === 'fast') g.fastHeldButton = false;
      this.activeButtonId = null;
      if (this.chargingWithMouse && g.phase === 'charging') g.releaseDelivery();
      this.chargingWithMouse = false;
      g.mouseDown = false;
    });

    window.addEventListener('keydown', (e) => {
      g.sound.unlock();
      const code = e.code;
      if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(code)) e.preventDefault();
      g.keys.add(code);

      if (e.repeat) return;

      if (code === 'KeyM') {
        g.sound.toggleMute();
        return;
      }
      if (code === 'KeyH') {
        if (g.showHelp) g.closeHelp();
        else g.openHelp();
        return;
      }
      if (code === 'Escape' || code === 'KeyP') {
        if (g.showHelp) g.closeHelp();
        else g.togglePause();
        return;
      }
      if (code === 'KeyR') {
        if (g.phase !== 'title' && !g.shotMode) g.restartMatch();
        return;
      }
      if (g.showHelp) {
        if (code === 'Enter' || code === 'Space') g.closeHelp();
        return;
      }

      if (g.phase === 'title') {
        if (code === 'Enter') g.startMatch({ ends: g.config.ends, difficulty: g.config.difficulty });
        return;
      }
      if (g.paused || g.shotMode) return;

      if (g.phase === 'endSummary') {
        if (code === 'Enter' || code === 'Space') g.continueAfterEndSummary();
        return;
      }
      if (g.phase === 'gameOver') {
        if (code === 'Enter') g.restartMatch();
        return;
      }

      if (code === 'Space') {
        if (g.phase === 'aim') g.startCharging();
      } else if (code === 'KeyA' || code === 'KeyQ') {
        g.setCurlTurn(1);
      } else if (code === 'KeyD' || code === 'KeyE') {
        g.setCurlTurn(-1);
      } else if (code === 'Digit1') {
        g.applyWeightPreset(WEIGHT_PRESETS[0]);
      } else if (code === 'Digit2') {
        g.applyWeightPreset(WEIGHT_PRESETS[1]);
      } else if (code === 'Digit3') {
        g.applyWeightPreset(WEIGHT_PRESETS[2]);
      } else if (code === 'Digit4') {
        g.applyWeightPreset(WEIGHT_PRESETS[3]);
      }
    });

    window.addEventListener('keyup', (e) => {
      g.keys.delete(e.code);
      if (e.code === 'Space' && g.phase === 'charging' && !this.chargingWithMouse) {
        g.releaseDelivery();
      }
    });

    window.addEventListener('blur', () => {
      g.keys.clear();
      g.mouseDown = false;
      g.fastHeldButton = false;
      this.chargingWithMouse = false;
      if (g.phase === 'charging') g.releaseDelivery();
    });
  }

  handleButtonDown(id) {
    const g = this.game;
    if (id.startsWith('ends:')) {
      g.config.ends = Number(id.split(':')[1]);
      g.matchEnds = g.config.ends;
      g.sound.uiClick();
    } else if (id.startsWith('diff:')) {
      g.config.difficulty = id.split(':')[1];
      g.sound.uiClick();
    } else if (id === 'sound') {
      g.sound.unlock();
      g.sound.toggleMute();
    } else if (id === 'help') {
      g.openHelp();
    } else if (id === 'helpClose') {
      g.closeHelp();
    } else if (id === 'startMatch') {
      g.startMatch({ ends: g.config.ends, difficulty: g.config.difficulty });
    } else if (id.startsWith('curl:')) {
      g.setCurlTurn(Number(id.split(':')[1]));
    } else if (id.startsWith('preset:')) {
      const key = id.split(':')[1];
      const p = WEIGHT_PRESETS.find((w) => w.id === key);
      if (p) g.applyWeightPreset(p);
    } else if (id === 'pause') {
      g.togglePause();
    } else if (id === 'resume') {
      g.togglePause(false);
    } else if (id === 'restart' || id === 'rematch') {
      g.restartMatch();
    } else if (id === 'fast') {
      g.fastHeldButton = true;
    } else if (id === 'nextEnd') {
      g.continueAfterEndSummary();
    }
  }
}
