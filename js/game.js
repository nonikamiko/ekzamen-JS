(function (global) {
  'use strict';

  const LOGICAL_WIDTH = 1280;
  const LOGICAL_HEIGHT = 720;
  const WALL_MARGIN = 10;
  const PADDLE_X_OFFSET = 46;
  const PADDLE_WIDTH = 18;
  const PADDLE_BASE_HEIGHT = 114;
  const PADDLE_BASE_SPEED = 690;
  const BALL_RADIUS = 10;
  const BALL_BASE_SPEED = 570;
  const BALL_MAX_SPEED = 1320;
  const DASH_DURATION = 0.16;
  const DASH_COOLDOWN = 2.5;
  const DASH_SPEED_MULT = 2.45;
  const STATS_KEY = 'hyper_pong_stats_v1';

  const COLORS = {
    p1: '#00f0ff',
    p1Core: '#e0faff',
    p2: '#ff2e93',
    p2Core: '#ffe4f2',
    wall: '#38bdf8',
    gold: '#fbbf24',
    fire: '#ff6b2b',
    violet: '#c084fc',
  };

  const POWERUP_DEFS = [
    {
      type: 'extend',
      label: 'ШИРОКАЯ РАКЕТКА!',
      short: 'W+',
      color: '#34d399',
    },
    {
      type: 'shrink',
      label: 'СЖАТИЕ СОПЕРНИКА!',
      short: 'S-',
      color: '#e879f9',
    },
    {
      type: 'multiball',
      label: 'МУЛЬТИ-ШАР!',
      short: 'x2',
      color: '#38bdf8',
    },
    {
      type: 'fireball',
      label: 'ОГНЕННЫЙ МЯЧ!',
      short: '🔥',
      color: '#fb923c',
    },
  ];

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  class PingPongGame {
    constructor() {
      const { SoundEngine, EffectsSystem, AIController } = global.PongApp;

      this.canvas = document.getElementById('gameCanvas');
      this.ctx = this.canvas.getContext('2d');
      this.arenaFrame = document.getElementById('arenaFrame');
      this.arenaWrapper = this.arenaFrame.parentElement;

      this.sound = new SoundEngine();
      this.effects = new EffectsSystem(LOGICAL_WIDTH, LOGICAL_HEIGHT);
      this.aiLeft = new AIController('hard'); // Used in menu attract mode
      this.aiRight = new AIController('medium');

      // Configuration
      this.config = {
        players: 1,
        difficulty: 'medium',
        ruleset: 'classic',
        targetScore: 7,
        mouseControl: true,
        fxHigh: true,
      };

      // Persistent career stats
      this.records = this._loadRecords();

      // State: 'MENU' | 'SERVE' | 'PLAYING' | 'PAUSED' | 'GAME_OVER'
      this.state = 'MENU';
      this.serveTimer = 0;
      this.serveDirection = 1;
      this.hitStopTimer = 0;
      this.fireworkTimer = 0;
      this.powerupSpawnTimer = 4.5;
      this.lastFrameTime = 0;
      this.matchElapsed = 0;

      // Match telemetry
      this.score = { p1: 0, p2: 0 };
      this.rally = 0;
      this.maxRally = 0;
      this.totalHits = 0;
      this.maxSpeedRatio = 1.0;

      // Input tracking
      this.keys = new Set();
      this.mouseY = LOGICAL_HEIGHT * 0.5;
      this.mouseActive = false;
      this.lastMouseMoveTime = 0;
      this.touchTargets = { left: null, right: null };

      // Entities
      this.p1 = this._createPaddle(PADDLE_X_OFFSET, COLORS.p1, COLORS.p1Core, true);
      this.p2 = this._createPaddle(LOGICAL_WIDTH - PADDLE_X_OFFSET, COLORS.p2, COLORS.p2Core, false);
      this.balls = [];
      this.powerups = [];

      this._cacheDOM();
      this._bindEvents();
      this._resizeCanvas();
      this._syncSoundIcon();
      this._refreshRecordsUI();
      this._applyConfigUI();
      this._startAttractDemo();

      this.lastFrameTime = performance.now();
      requestAnimationFrame((ts) => this._loop(ts));
    }

    _createPaddle(x, color, coreColor, isLeft) {
      return {
        x,
        y: LOGICAL_HEIGHT * 0.5,
        vy: 0,
        width: PADDLE_WIDTH,
        height: PADDLE_BASE_HEIGHT,
        targetHeight: PADDLE_BASE_HEIGHT,
        sizeTimer: 0,
        color,
        coreColor,
        isLeft,
        recoilX: 0,
        hitFlash: 0,
        dashTimer: 0,
        dashCooldown: 0,
        afterimages: [],
      };
    }

    _createBall(x = LOGICAL_WIDTH * 0.5, y = LOGICAL_HEIGHT * 0.5, vx = BALL_BASE_SPEED, vy = 0) {
      return {
        x,
        y,
        vx,
        vy,
        radius: BALL_RADIUS,
        spin: 0,
        spinAngle: 0,
        lastHitBy: null,
        fireTimer: 0,
        glowColor: '#ffffff',
        trail: [],
      };
    }

    _cacheDOM() {
      this.dom = {
        p1NameLabel: document.getElementById('p1NameLabel'),
        p2NameLabel: document.getElementById('p2NameLabel'),
        p1Pips: document.getElementById('p1Pips'),
        p2Pips: document.getElementById('p2Pips'),
        p1Score: document.getElementById('p1Score'),
        p2Score: document.getElementById('p2Score'),
        matchMetaLabel: document.getElementById('matchMetaLabel'),
        rallyValue: document.getElementById('rallyValue'),
        speedValue: document.getElementById('speedValue'),
        modeBadge: document.getElementById('modeBadge'),
        arenaBanner: document.getElementById('arenaBanner'),

        soundToggleBtn: document.getElementById('soundToggleBtn'),
        soundOnIcon: document.getElementById('soundOnIcon'),
        soundOffIcon: document.getElementById('soundOffIcon'),
        pauseBtn: document.getElementById('pauseBtn'),
        menuBtn: document.getElementById('menuBtn'),

        startOverlay: document.getElementById('startOverlay'),
        pauseOverlay: document.getElementById('pauseOverlay'),
        victoryOverlay: document.getElementById('victoryOverlay'),

        difficultyBlock: document.getElementById('difficultyBlock'),
        mouseToggleWrap: document.getElementById('mouseToggleWrap'),
        mouseControlToggle: document.getElementById('mouseControlToggle'),
        fxIntensityToggle: document.getElementById('fxIntensityToggle'),

        bestRallyStat: document.getElementById('bestRallyStat'),
        bestSpeedStat: document.getElementById('bestSpeedStat'),
        totalWinsStat: document.getElementById('totalWinsStat'),

        startMatchBtn: document.getElementById('startMatchBtn'),
        resumeBtn: document.getElementById('resumeBtn'),
        restartPauseBtn: document.getElementById('restartPauseBtn'),
        backToMenuBtn: document.getElementById('backToMenuBtn'),

        victoryKicker: document.getElementById('victoryKicker'),
        victoryTitle: document.getElementById('victoryTitle'),
        victoryScoreLine: document.getElementById('victoryScoreLine'),
        statHits: document.getElementById('statHits'),
        statMaxRally: document.getElementById('statMaxRally'),
        statMaxSpeed: document.getElementById('statMaxSpeed'),
        statDuration: document.getElementById('statDuration'),
        rematchBtn: document.getElementById('rematchBtn'),
        victoryMenuBtn: document.getElementById('victoryMenuBtn'),
      };
    }

    _loadRecords() {
      try {
        const raw = localStorage.getItem(STATS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          return {
            bestRally: Number(parsed.bestRally) || 0,
            bestSpeed: Number(parsed.bestSpeed) || 1.0,
            totalWins: Number(parsed.totalWins) || 0,
          };
        }
      } catch (_err) {
        // Ignore storage error
      }
      return { bestRally: 0, bestSpeed: 1.0, totalWins: 0 };
    }

    _saveRecords() {
      try {
        localStorage.setItem(STATS_KEY, JSON.stringify(this.records));
      } catch (_err) {
        // Ignore storage error
      }
    }

    _refreshRecordsUI() {
      this.dom.bestRallyStat.textContent = String(this.records.bestRally);
      this.dom.bestSpeedStat.textContent = `${this.records.bestSpeed.toFixed(1)}x`;
      this.dom.totalWinsStat.textContent = String(this.records.totalWins);
    }

    _bindEvents() {
      // Resize
      global.addEventListener('resize', () => this._resizeCanvas());
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => this._resizeCanvas());
        this.resizeObserver.observe(this.arenaWrapper);
      }

      // Keyboard
      global.addEventListener('keydown', (e) => this._onKeyDown(e));
      global.addEventListener('keyup', (e) => this._onKeyUp(e));
      global.addEventListener('blur', () => {
        this.keys.clear();
        if (this.state === 'PLAYING' || this.state === 'SERVE') {
          this.togglePause();
        }
      });

      // Mouse on canvas
      this.canvas.addEventListener('mousemove', (e) => this._onMouseMove(e));
      this.canvas.addEventListener('mousedown', (e) => this._onMouseDown(e));

      // Touch controls on canvas
      this.canvas.addEventListener('touchstart', (e) => this._onTouch(e), { passive: false });
      this.canvas.addEventListener('touchmove', (e) => this._onTouch(e), { passive: false });
      this.canvas.addEventListener('touchend', (e) => this._onTouchEnd(e));
      this.canvas.addEventListener('touchcancel', (e) => this._onTouchEnd(e));

      // Segmented buttons
      document.querySelectorAll('[data-players]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.config.players = Number(btn.dataset.players);
          this._setActiveButton('[data-players]', btn);
          this._applyConfigUI();
        });
      });

      document.querySelectorAll('[data-diff]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.config.difficulty = btn.dataset.diff;
          this._setActiveButton('[data-diff]', btn);
          this._applyConfigUI();
        });
      });

      document.querySelectorAll('[data-ruleset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.config.ruleset = btn.dataset.ruleset;
          this._setActiveButton('[data-ruleset]', btn);
          this._applyConfigUI();
        });
      });

      document.querySelectorAll('[data-target]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.config.targetScore = Number(btn.dataset.target);
          this._setActiveButton('[data-target]', btn);
          this._applyConfigUI();
        });
      });

      this.dom.mouseControlToggle.addEventListener('change', (e) => {
        this.config.mouseControl = e.target.checked;
      });

      this.dom.fxIntensityToggle.addEventListener('change', (e) => {
        this.config.fxHigh = e.target.checked;
        this.effects.setHighFX(this.config.fxHigh);
      });

      // Buttons
      this.dom.startMatchBtn.addEventListener('click', () => {
        this.sound.unlock();
        this.startNewMatch();
      });

      this.dom.soundToggleBtn.addEventListener('click', () => {
        this.sound.unlock();
        this.sound.toggleMute();
        this._syncSoundIcon();
      });

      this.dom.pauseBtn.addEventListener('click', () => this.togglePause());
      this.dom.menuBtn.addEventListener('click', () => this.openMenu());
      this.dom.resumeBtn.addEventListener('click', () => this.togglePause());
      this.dom.restartPauseBtn.addEventListener('click', () => this.startNewMatch());
      this.dom.backToMenuBtn.addEventListener('click', () => this.openMenu());
      this.dom.rematchBtn.addEventListener('click', () => this.startNewMatch());
      this.dom.victoryMenuBtn.addEventListener('click', () => this.openMenu());
    }

    _setActiveButton(selector, activeBtn) {
      document.querySelectorAll(selector).forEach((el) => {
        el.classList.toggle('active', el === activeBtn);
      });
    }

    _applyConfigUI() {
      const isSingle = this.config.players === 1;
      this.dom.difficultyBlock.classList.toggle('disabled', !isSingle);
      this.dom.mouseToggleWrap.classList.toggle('disabled', !isSingle);

      const diffNames = { easy: 'НОВИЧОК', medium: 'ПРОФИ', hard: 'КИБОРГ' };
      this.dom.p1NameLabel.textContent = 'ИГРОК 1';
      this.dom.p2NameLabel.textContent = isSingle
        ? `ИИ · ${diffNames[this.config.difficulty]}`
        : 'ИГРОК 2';

      this.dom.matchMetaLabel.textContent =
        this.config.targetScore > 0 ? `ДО ${this.config.targetScore}` : '∞ РЕЖИМ';

      const isArcade = this.config.ruleset === 'arcade';
      this.dom.modeBadge.textContent = isArcade ? 'АРКАДА' : 'КЛАССИКА';
      this.dom.modeBadge.classList.toggle('arcade', isArcade);

      this.aiRight.setDifficulty(this.config.difficulty);
      this._renderScorePips();
    }

    _syncSoundIcon() {
      const muted = this.sound.muted;
      this.dom.soundOnIcon.classList.toggle('hidden', muted);
      this.dom.soundOffIcon.classList.toggle('hidden', !muted);
      this.dom.soundToggleBtn.classList.toggle('muted', muted);
    }

    _resizeCanvas() {
      const wrapperRect = this.arenaWrapper.getBoundingClientRect();
      if (wrapperRect.width > 10 && wrapperRect.height > 10) {
        const maxW = Math.min(wrapperRect.width, LOGICAL_WIDTH);
        const maxH = wrapperRect.height;
        let frameW = maxW;
        let frameH = (frameW * 9) / 16;
        if (frameH > maxH) {
          frameH = maxH;
          frameW = (frameH * 16) / 9;
        }
        this.arenaFrame.style.width = `${Math.max(240, Math.floor(frameW))}px`;
        this.arenaFrame.style.height = `${Math.max(135, Math.floor(frameH))}px`;
      }

      const rect = this.arenaFrame.getBoundingClientRect();
      const dpr = Math.min(global.devicePixelRatio || 1, 2.5);
      const w = rect.width > 10 ? Math.round(rect.width * dpr) : LOGICAL_WIDTH;
      const h = rect.height > 10 ? Math.round(rect.height * dpr) : LOGICAL_HEIGHT;
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
    }

    _clientToLogical(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return { x: LOGICAL_WIDTH * 0.5, y: LOGICAL_HEIGHT * 0.5 };
      }
      return {
        x: ((clientX - rect.left) / rect.width) * LOGICAL_WIDTH,
        y: ((clientY - rect.top) / rect.height) * LOGICAL_HEIGHT,
      };
    }

    _onMouseMove(e) {
      if (this.config.players !== 1 || !this.config.mouseControl) return;
      const pos = this._clientToLogical(e.clientX, e.clientY);
      this.mouseY = pos.y;
      this.mouseActive = true;
      this.lastMouseMoveTime = performance.now();
    }

    _onMouseDown(e) {
      if (e.button !== 0) return;
      this.sound.unlock();
      if (this.state === 'PLAYING' && this.config.players === 1 && this.config.mouseControl) {
        this._triggerDash(this.p1);
      }
    }

    _onTouch(e) {
      if (this.state !== 'PLAYING' && this.state !== 'SERVE') return;
      e.preventDefault();
      this.sound.unlock();

      let leftY = null;
      let rightY = null;
      for (let i = 0; i < e.touches.length; i++) {
        const pos = this._clientToLogical(e.touches[i].clientX, e.touches[i].clientY);
        if (this.config.players === 1) {
          leftY = pos.y;
        } else if (pos.x < LOGICAL_WIDTH * 0.5) {
          leftY = pos.y;
        } else {
          rightY = pos.y;
        }
      }
      this.touchTargets.left = leftY;
      this.touchTargets.right = rightY;
    }

    _onTouchEnd(e) {
      if (e.touches.length === 0) {
        this.touchTargets.left = null;
        this.touchTargets.right = null;
      } else {
        this._onTouch(e);
      }
    }

    _onKeyDown(e) {
      const code = e.code;

      if (
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'Space'
      ) {
        if (this.state === 'PLAYING' || this.state === 'SERVE' || this.state === 'PAUSED') {
          e.preventDefault();
        }
      }

      this.keys.add(code);

      if (
        code === 'KeyW' ||
        code === 'KeyS' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown'
      ) {
        // Keyboard input takes priority until mouse moves again
        if (this.config.players === 1) {
          this.mouseActive = false;
        }
      }

      if (code === 'KeyM') {
        this.sound.unlock();
        this.sound.toggleMute();
        this._syncSoundIcon();
        return;
      }

      if (code === 'KeyP' || code === 'Escape') {
        if (this.state === 'PLAYING' || this.state === 'SERVE' || this.state === 'PAUSED') {
          this.togglePause();
        }
        return;
      }

      if (code === 'KeyR' && (this.state === 'PLAYING' || this.state === 'SERVE' || this.state === 'PAUSED' || this.state === 'GAME_OVER')) {
        this.startNewMatch();
        return;
      }

      if (this.state === 'PLAYING' || this.state === 'SERVE') {
        if (code === 'Space' || code === 'ShiftLeft') {
          this.sound.unlock();
          this._triggerDash(this.p1);
        }
        if ((code === 'Enter' || code === 'ShiftRight') && this.config.players === 2) {
          this.sound.unlock();
          this._triggerDash(this.p2);
        }
      }
    }

    _onKeyUp(e) {
      this.keys.delete(e.code);
    }

    _triggerDash(paddle) {
      if (paddle.dashCooldown > 0 || paddle.dashTimer > 0) return;
      paddle.dashTimer = DASH_DURATION;
      paddle.dashCooldown = DASH_COOLDOWN;

      const pan = paddle.isLeft ? -0.75 : 0.75;
      this.sound.playDash(pan);
      this.effects.spawnShockwave(paddle.x, paddle.y, paddle.color, 64, 3.5, 0.28);
      this.effects.spawnSparks(paddle.x, paddle.y, {
        count: 14,
        color: paddle.color,
        secondaryColor: '#ffffff',
        spread: Math.PI * 2,
        speedMin: 60,
        speedMax: 240,
        lifeMin: 0.16,
        lifeMax: 0.34,
      });
    }

    _startAttractDemo() {
      this.state = 'MENU';
      this.score = { p1: 0, p2: 0 };
      this.rally = 0;
      this._resetEntitiesForPoint(1, true);
      this.dom.startOverlay.classList.remove('hidden');
      this.dom.pauseOverlay.classList.add('hidden');
      this.dom.victoryOverlay.classList.add('hidden');
      this.dom.arenaBanner.classList.add('hidden');
      this.arenaFrame.classList.remove('match-point');
      this._updateScoreUI(false);
    }

    openMenu() {
      this._startAttractDemo();
    }

    startNewMatch() {
      this.sound.unlock();
      this._applyConfigUI();
      this.effects.clearDynamic();
      this.score = { p1: 0, p2: 0 };
      this.rally = 0;
      this.maxRally = 0;
      this.totalHits = 0;
      this.maxSpeedRatio = 1.0;
      this.matchElapsed = 0;
      this.powerupSpawnTimer = 4.0;
      this.powerups = [];
      this.hitStopTimer = 0;

      this.p1.y = LOGICAL_HEIGHT * 0.5;
      this.p2.y = LOGICAL_HEIGHT * 0.5;
      this.mouseActive = false;
      this.aiRight.reset(LOGICAL_HEIGHT);

      this.dom.startOverlay.classList.add('hidden');
      this.dom.pauseOverlay.classList.add('hidden');
      this.dom.victoryOverlay.classList.add('hidden');

      this._updateScoreUI(false);
      this._beginServe(Math.random() < 0.5 ? 1 : -1);
    }

    togglePause() {
      if (this.state === 'PLAYING' || this.state === 'SERVE') {
        this.prePauseState = this.state;
        this.state = 'PAUSED';
        this.dom.pauseOverlay.classList.remove('hidden');
      } else if (this.state === 'PAUSED') {
        this.state = this.prePauseState || 'PLAYING';
        this.dom.pauseOverlay.classList.add('hidden');
      }
    }

    _resetEntitiesForPoint(direction, immediateLaunch = false) {
      this.serveDirection = direction;
      this.rally = 0;
      this.powerups = [];

      this.p1.targetHeight = PADDLE_BASE_HEIGHT;
      this.p1.sizeTimer = 0;
      this.p1.dashTimer = 0;
      this.p1.dashCooldown = 0;
      this.p2.targetHeight = PADDLE_BASE_HEIGHT;
      this.p2.sizeTimer = 0;
      this.p2.dashTimer = 0;
      this.p2.dashCooldown = 0;

      const angle = (Math.random() - 0.5) * 0.62;
      const vx = Math.cos(angle) * BALL_BASE_SPEED * direction;
      const vy = Math.sin(angle) * BALL_BASE_SPEED;
      this.balls = [this._createBall(LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5, vx, vy)];

      if (!immediateLaunch) {
        this.serveTimer = 0.68;
      } else {
        this.serveTimer = 0;
      }
      this._updateTelemetryUI();
    }

    _beginServe(direction) {
      this.state = 'SERVE';
      this._resetEntitiesForPoint(direction, false);
      this._updateMatchBanner();
    }

    _updateMatchBanner() {
      const target = this.config.targetScore;
      if (target <= 0 || this.state === 'MENU' || this.state === 'GAME_OVER') {
        this.dom.arenaBanner.classList.add('hidden');
        this.arenaFrame.classList.remove('match-point');
        return;
      }

      const p1MP = this.score.p1 === target - 1;
      const p2MP = this.score.p2 === target - 1;
      if (p1MP && p2MP) {
        this.dom.arenaBanner.textContent = 'РЕШАЮЩЕЕ ОЧКО!';
        this.dom.arenaBanner.classList.remove('hidden');
        this.arenaFrame.classList.add('match-point');
      } else if (p1MP || p2MP) {
        this.dom.arenaBanner.textContent = 'МАТЧ-ПОЙНТ';
        this.dom.arenaBanner.classList.remove('hidden');
        this.arenaFrame.classList.add('match-point');
      } else {
        this.dom.arenaBanner.classList.add('hidden');
        this.arenaFrame.classList.remove('match-point');
      }
    }

    _renderScorePips() {
      const target = this.config.targetScore;
      if (target <= 0 || target > 11) {
        this.dom.p1Pips.innerHTML = '';
        this.dom.p2Pips.innerHTML = '';
        return;
      }

      const buildPips = (count, filled, cls) => {
        let html = '';
        for (let i = 0; i < count; i++) {
          html += `<span class="pip ${i < filled ? cls : ''}"></span>`;
        }
        return html;
      };

      this.dom.p1Pips.innerHTML = buildPips(target, this.score.p1, 'filled-p1');
      this.dom.p2Pips.innerHTML = buildPips(target, this.score.p2, 'filled-p2');
    }

    _updateScoreUI(animateSide = null) {
      this.dom.p1Score.textContent = String(this.score.p1);
      this.dom.p2Score.textContent = String(this.score.p2);
      this._renderScorePips();

      if (animateSide) {
        const el = animateSide === 'p1' ? this.dom.p1Score : this.dom.p2Score;
        el.classList.remove('score-pop');
        void el.offsetWidth; // Force reflow for replayable pop animation
        el.classList.add('score-pop');
        setTimeout(() => el.classList.remove('score-pop'), 260);
      }
    }

    _updateTelemetryUI() {
      this.dom.rallyValue.textContent = String(this.rally);
      this.dom.rallyValue.classList.toggle('hot', this.rally >= 8);

      let fastest = BALL_BASE_SPEED;
      for (let i = 0; i < this.balls.length; i++) {
        const b = this.balls[i];
        const spd = Math.hypot(b.vx, b.vy);
        if (spd > fastest) fastest = spd;
      }
      const ratio = fastest / BALL_BASE_SPEED;
      if (this.state === 'PLAYING' && ratio > this.maxSpeedRatio) {
        this.maxSpeedRatio = ratio;
      }

      this.dom.speedValue.textContent = `${ratio.toFixed(1)}x`;
      this.dom.speedValue.classList.toggle('hot', ratio >= 1.55);
    }

    _loop(timestamp) {
      const rawDt = (timestamp - this.lastFrameTime) / 1000;
      this.lastFrameTime = timestamp;
      const dt = Math.min(0.04, Math.max(0.001, rawDt));

      this._update(dt);
      this._render();

      requestAnimationFrame((ts) => this._loop(ts));
    }

    _update(dt) {
      if (this.state === 'PAUSED') {
        return;
      }

      if (this.state === 'GAME_OVER') {
        this.fireworkTimer -= dt;
        if (this.fireworkTimer <= 0) {
          this.fireworkTimer = 0.32 + Math.random() * 0.35;
          this.effects.spawnFirework();
        }
        this.effects.update(dt, []);
        return;
      }

      if (this.state === 'PLAYING') {
        this.matchElapsed += dt;
      }

      // Hit-stop briefly pauses ball movement for punchy smash impacts, while keeping particles alive
      if (this.hitStopTimer > 0) {
        this.hitStopTimer -= dt;
        this.effects.update(dt, this.balls);
        this._decayPaddleVisuals(this.p1, dt);
        this._decayPaddleVisuals(this.p2, dt);
        return;
      }

      // Update paddles
      this._updatePaddles(dt);

      // Handle serve countdown
      if (this.state === 'SERVE') {
        this.serveTimer -= dt;
        this.effects.update(dt, this.balls);
        if (this.serveTimer <= 0) {
          this.state = 'PLAYING';
          this.sound.playServe();
          this.effects.spawnShockwave(
            LOGICAL_WIDTH * 0.5,
            LOGICAL_HEIGHT * 0.5,
            this.serveDirection > 0 ? COLORS.p2 : COLORS.p1,
            72,
            3,
            0.3
          );
        }
        return;
      }

      // Arcade powerups spawning & animation
      if (this.state === 'PLAYING' && this.config.ruleset === 'arcade') {
        this._updatePowerups(dt);
      }

      // Sub-stepped ball physics to prevent tunneling at extreme speeds
      let maxSpd = BALL_BASE_SPEED;
      for (let i = 0; i < this.balls.length; i++) {
        const s = Math.hypot(this.balls[i].vx, this.balls[i].vy);
        if (s > maxSpd) maxSpd = s;
      }
      const subSteps = Math.max(1, Math.min(8, Math.ceil((maxSpd * dt) / 5.5)));
      const subDt = dt / subSteps;

      for (let step = 0; step < subSteps; step++) {
        this._stepBalls(subDt);
      }

      // Update trails and ball glow colors
      for (let i = 0; i < this.balls.length; i++) {
        const ball = this.balls[i];
        if (ball.fireTimer > 0) {
          ball.fireTimer = Math.max(0, ball.fireTimer - dt);
        }
        ball.spinAngle += ball.spin * 15 * dt;
        ball.glowColor = this._getBallColor(ball);

        ball.trail.unshift({
          x: ball.x,
          y: ball.y,
          color: ball.glowColor,
        });
        if (ball.trail.length > 18) {
          ball.trail.pop();
        }

        // Shed subtle embers on hot balls or fireballs
        const speedRatio = Math.hypot(ball.vx, ball.vy) / BALL_BASE_SPEED;
        if ((speedRatio > 1.55 || ball.fireTimer > 0) && Math.random() < (ball.fireTimer > 0 ? 0.85 : 0.42)) {
          this.effects.spawnSparks(ball.x, ball.y, {
            count: 1,
            color: ball.glowColor,
            secondaryColor: '#ffffff',
            angle: Math.atan2(-ball.vy, -ball.vx),
            spread: 0.9,
            speedMin: 25,
            speedMax: 110,
            sizeMin: 1.5,
            sizeMax: 3.2,
            lifeMin: 0.14,
            lifeMax: 0.28,
          });
        }
      }

      this.effects.update(dt, this.balls);
      if (this.state === 'PLAYING') {
        this._updateTelemetryUI();
      }
    }

    _decayPaddleVisuals(paddle, dt) {
      paddle.recoilX *= Math.exp(-18 * dt);
      paddle.hitFlash = Math.max(0, paddle.hitFlash - dt * 5.2);
      paddle.height = lerp(paddle.height, paddle.targetHeight, Math.min(1, dt * 9));

      if (paddle.sizeTimer > 0) {
        paddle.sizeTimer -= dt;
        if (paddle.sizeTimer <= 0) {
          paddle.targetHeight = PADDLE_BASE_HEIGHT;
        }
      }
      if (paddle.dashCooldown > 0) {
        paddle.dashCooldown = Math.max(0, paddle.dashCooldown - dt);
      }
      if (paddle.dashTimer > 0) {
        paddle.dashTimer = Math.max(0, paddle.dashTimer - dt);
        paddle.afterimages.unshift({ y: paddle.y, height: paddle.height, alpha: 0.5 });
        if (paddle.afterimages.length > 6) paddle.afterimages.pop();
      } else if (paddle.afterimages.length > 0) {
        paddle.afterimages.forEach((a) => (a.alpha -= dt * 3));
        paddle.afterimages = paddle.afterimages.filter((a) => a.alpha > 0.02);
      }
    }

    _updatePaddles(dt) {
      this._decayPaddleVisuals(this.p1, dt);
      this._decayPaddleVisuals(this.p2, dt);

      // Left paddle control
      if (this.state === 'MENU') {
        const mirroredPaddle = { ...this.p1, x: LOGICAL_WIDTH - this.p1.x };
        const mirroredBalls = this.balls.map((b) => ({
          ...b,
          x: LOGICAL_WIDTH - b.x,
          vx: -b.vx,
          spin: -b.spin,
        }));
        const res = this.aiLeft.update(
          dt,
          mirroredPaddle,
          mirroredBalls,
          LOGICAL_WIDTH,
          LOGICAL_HEIGHT,
          PADDLE_BASE_SPEED * 0.92
        );
        this.p1.vy = res.desiredVelocity;
        this.p1.y += this.p1.vy * dt;
      } else {
        this._controlHumanPaddle(this.p1, true, dt);
      }

      // Right paddle control
      if (this.state === 'MENU' || this.config.players === 1) {
        const aiRes = this.aiRight.update(
          dt,
          this.p2,
          this.balls,
          LOGICAL_WIDTH,
          LOGICAL_HEIGHT,
          PADDLE_BASE_SPEED
        );
        if (aiRes.triggerDash && this.state === 'PLAYING') {
          this._triggerDash(this.p2);
        }
        const dashMult = this.p2.dashTimer > 0 ? DASH_SPEED_MULT : 1;
        this.p2.vy = aiRes.desiredVelocity * dashMult;
        this.p2.y += this.p2.vy * dt;
      } else {
        this._controlHumanPaddle(this.p2, false, dt);
      }

      // Clamp paddles inside walls
      const p1Half = this.p1.height * 0.5 + WALL_MARGIN;
      const p2Half = this.p2.height * 0.5 + WALL_MARGIN;
      this.p1.y = clamp(this.p1.y, p1Half, LOGICAL_HEIGHT - p1Half);
      this.p2.y = clamp(this.p2.y, p2Half, LOGICAL_HEIGHT - p2Half);
    }

    _controlHumanPaddle(paddle, isLeft, dt) {
      const dashMult = paddle.dashTimer > 0 ? DASH_SPEED_MULT : 1;
      const maxSpeed = PADDLE_BASE_SPEED * dashMult;
      const prevY = paddle.y;

      let dir = 0;
      if (isLeft) {
        const up =
          this.keys.has('KeyW') ||
          (this.config.players === 1 && this.keys.has('ArrowUp'));
        const down =
          this.keys.has('KeyS') ||
          (this.config.players === 1 && this.keys.has('ArrowDown'));
        if (up) dir -= 1;
        if (down) dir += 1;

        if (dir !== 0) {
          paddle.vy = dir * maxSpeed;
          paddle.y += paddle.vy * dt;
          return;
        }

        // Touch drag
        if (this.touchTargets.left !== null) {
          const diff = this.touchTargets.left - paddle.y;
          const step = clamp(diff, -maxSpeed * 1.45 * dt, maxSpeed * 1.45 * dt);
          paddle.y += step;
          paddle.vy = (paddle.y - prevY) / dt;
          return;
        }

        // Mouse tracking in 1P mode
        if (this.config.players === 1 && this.config.mouseControl && this.mouseActive) {
          const diff = this.mouseY - paddle.y;
          const maxStep = maxSpeed * 1.35 * dt;
          const smoothStep = clamp(diff * Math.min(1, dt * 24), -maxStep, maxStep);
          paddle.y += smoothStep;
          paddle.vy = (paddle.y - prevY) / dt;
          return;
        }

        paddle.vy *= Math.exp(-22 * dt);
      } else {
        if (this.keys.has('ArrowUp')) dir -= 1;
        if (this.keys.has('ArrowDown')) dir += 1;

        if (dir !== 0) {
          paddle.vy = dir * maxSpeed;
          paddle.y += paddle.vy * dt;
          return;
        }

        if (this.touchTargets.right !== null) {
          const diff = this.touchTargets.right - paddle.y;
          const step = clamp(diff, -maxSpeed * 1.45 * dt, maxSpeed * 1.45 * dt);
          paddle.y += step;
          paddle.vy = (paddle.y - prevY) / dt;
          return;
        }

        paddle.vy *= Math.exp(-22 * dt);
      }
    }

    _updatePowerups(dt) {
      this.powerupSpawnTimer -= dt;
      if (this.powerupSpawnTimer <= 0 && this.powerups.length < 2) {
        this.powerupSpawnTimer = 5.5 + Math.random() * 4.5;
        const def = POWERUP_DEFS[Math.floor(Math.random() * POWERUP_DEFS.length)];
        this.powerups.push({
          ...def,
          x: LOGICAL_WIDTH * (0.34 + Math.random() * 0.32),
          y: LOGICAL_HEIGHT * (0.18 + Math.random() * 0.64),
          radius: 22,
          pulse: Math.random() * Math.PI * 2,
          life: 13,
        });
      }

      for (let i = this.powerups.length - 1; i >= 0; i--) {
        const pu = this.powerups[i];
        pu.pulse += dt * 3.6;
        pu.life -= dt;
        if (pu.life <= 0) {
          this.powerups.splice(i, 1);
        }
      }
    }

    _stepBalls(dt) {
      for (let i = this.balls.length - 1; i >= 0; i--) {
        const ball = this.balls[i];

        // Magnus spin curve (preserves speed magnitude and prevents overly vertical lock)
        if (Math.abs(ball.spin) > 0.01) {
          const speed = Math.hypot(ball.vx, ball.vy);
          ball.vy += ball.spin * 185 * dt;
          const maxVy = speed * 0.84;
          ball.vy = clamp(ball.vy, -maxVy, maxVy);
          const nextVxMag = Math.sqrt(Math.max(100, speed * speed - ball.vy * ball.vy));
          ball.vx = Math.sign(ball.vx || 1) * nextVxMag;
        }

        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;

        // Top / bottom wall bounce
        const minY = WALL_MARGIN + ball.radius;
        const maxY = LOGICAL_HEIGHT - WALL_MARGIN - ball.radius;
        if (ball.y <= minY) {
          ball.y = minY;
          ball.vy = Math.abs(ball.vy);
          ball.spin *= 0.62;
          this._onWallBounce(ball, true);
        } else if (ball.y >= maxY) {
          ball.y = maxY;
          ball.vy = -Math.abs(ball.vy);
          ball.spin *= 0.62;
          this._onWallBounce(ball, false);
        }

        // Paddle collisions
        if (ball.vx < 0) {
          this._checkPaddleCollision(ball, this.p1);
        } else if (ball.vx > 0) {
          this._checkPaddleCollision(ball, this.p2);
        }

        // Powerup collection (Arcade mode)
        if (this.state === 'PLAYING' && this.config.ruleset === 'arcade') {
          this._checkPowerupHit(ball);
        }

        // Goal check
        if (ball.x < -ball.radius - 10) {
          this._handleGoal(i, false); // Right player scored
        } else if (ball.x > LOGICAL_WIDTH + ball.radius + 10) {
          this._handleGoal(i, true); // Left player scored
        }
      }
    }

    _onWallBounce(ball, isTop) {
      const pan = ((ball.x / LOGICAL_WIDTH) - 0.5) * 1.6;
      const speedRatio = Math.hypot(ball.vx, ball.vy) / BALL_BASE_SPEED;
      if (this.state === 'PLAYING') {
        this.sound.playWallHit(pan, speedRatio);
      }
      const wallColor = ball.glowColor || COLORS.wall;
      this.effects.spawnWallRipple(ball.x, isTop, wallColor, Math.min(1.8, speedRatio));
      this.effects.spawnSparks(ball.x, isTop ? WALL_MARGIN : LOGICAL_HEIGHT - WALL_MARGIN, {
        count: 9,
        color: wallColor,
        angle: isTop ? Math.PI * 0.5 : -Math.PI * 0.5,
        spread: Math.PI * 0.75,
        speedMin: 60,
        speedMax: 220,
        lifeMin: 0.14,
        lifeMax: 0.3,
      });
    }

    _checkPaddleCollision(ball, paddle) {
      const halfW = paddle.width * 0.5;
      const halfH = paddle.height * 0.5;

      // Don't rescue balls that have already passed behind the paddle center plane
      if (paddle.isLeft && ball.x < paddle.x - halfW * 0.35) {
        return false;
      }
      if (!paddle.isLeft && ball.x > paddle.x + halfW * 0.35) {
        return false;
      }

      // Closest point on paddle AABB
      const closestX = clamp(ball.x, paddle.x - halfW, paddle.x + halfW);
      const closestY = clamp(ball.y, paddle.y - halfH, paddle.y + halfH);
      const dx = ball.x - closestX;
      const dy = ball.y - closestY;

      if (dx * dx + dy * dy > ball.radius * ball.radius) {
        return false;
      }

      // Reposition cleanly outside paddle face
      if (paddle.isLeft) {
        ball.x = paddle.x + halfW + ball.radius + 0.5;
      } else {
        ball.x = paddle.x - halfW - ball.radius - 0.5;
      }

      // Compute bounce angle & speed escalation
      const relY = clamp((ball.y - paddle.y) / halfH, -1, 1);
      const maxAngle = (54 * Math.PI) / 180;
      const bounceAngle = relY * maxAngle;

      const currentSpeed = Math.hypot(ball.vx, ball.vy);
      const isSmash = paddle.dashTimer > 0 || Math.abs(paddle.vy) > 540;
      const speedMult = isSmash ? 1.12 : 1.055;
      const nextSpeed = Math.min(BALL_MAX_SPEED, Math.max(BALL_BASE_SPEED, currentSpeed * speedMult));

      const dir = paddle.isLeft ? 1 : -1;
      ball.vx = Math.cos(bounceAngle) * nextSpeed * dir;
      ball.vy = Math.sin(bounceAngle) * nextSpeed;

      // Impart spin from paddle motion
      const impartedSpin = clamp(paddle.vy / 640, -1.25, 1.25);
      ball.spin = clamp(ball.spin * 0.35 + impartedSpin, -1.35, 1.35);
      ball.lastHitBy = paddle.isLeft ? 'p1' : 'p2';

      // Paddle feedback
      paddle.recoilX = paddle.isLeft ? -10 : 10;
      paddle.hitFlash = 1;

      // Telemetry & audio
      if (this.state === 'PLAYING') {
        this.rally += 1;
        this.totalHits += 1;
        if (this.rally > this.maxRally) this.maxRally = this.rally;

        const speedRatio = nextSpeed / BALL_BASE_SPEED;
        const pan = paddle.isLeft ? -0.78 : 0.78;
        this.sound.playPaddleHit(pan, speedRatio, isSmash);

        if (isSmash) {
          this.hitStopTimer = 0.028;
          this.effects.addShake(0.32);
          this.effects.spawnCallout(
            'СМЭШ!',
            paddle.x + dir * 75,
            clamp(ball.y - 28, 56, LOGICAL_HEIGHT - 56),
            COLORS.gold,
            0.95
          );
        } else if (Math.abs(ball.spin) > 0.85) {
          this.effects.spawnCallout(
            'КРУЧЁНЫЙ!',
            paddle.x + dir * 82,
            clamp(ball.y - 26, 56, LOGICAL_HEIGHT - 56),
            paddle.color,
            0.82
          );
        }

        if (this.rally === 5 || this.rally === 10 || this.rally === 15 || this.rally % 10 === 0 && this.rally >= 20) {
          const rallyLabel =
            this.rally >= 15
              ? `БЕЗУМИЕ x${this.rally}!`
              : this.rally >= 10
                ? `ГОРЯЧО x${this.rally}!`
                : `СЕРИЯ x${this.rally}!`;
          this.effects.spawnCallout(rallyLabel, LOGICAL_WIDTH * 0.5, 92, COLORS.gold, 1.12);
        }
      }

      // Impact sparks & shockwave
      const impactX = paddle.isLeft ? paddle.x + halfW : paddle.x - halfW;
      const sparkCount = isSmash ? 34 : 20;
      this.effects.spawnSparks(impactX, ball.y, {
        count: sparkCount,
        color: isSmash ? COLORS.gold : paddle.color,
        secondaryColor: '#ffffff',
        angle: paddle.isLeft ? 0 : Math.PI,
        spread: Math.PI * 0.88,
        speedMin: 110,
        speedMax: isSmash ? 560 : 390,
        sizeMin: 1.8,
        sizeMax: isSmash ? 4.8 : 3.6,
        lifeMin: 0.18,
        lifeMax: 0.45,
      });
      this.effects.spawnShockwave(
        impactX,
        ball.y,
        isSmash ? COLORS.gold : paddle.color,
        isSmash ? 98 : 68,
        isSmash ? 4.5 : 3.2,
        0.32
      );
      this.effects.addShake(isSmash ? 0.25 : 0.11);

      return true;
    }

    _checkPowerupHit(ball) {
      for (let i = this.powerups.length - 1; i >= 0; i--) {
        const pu = this.powerups[i];
        const dx = ball.x - pu.x;
        const dy = ball.y - pu.y;
        const hitDist = ball.radius + pu.radius;
        if (dx * dx + dy * dy <= hitDist * hitDist) {
          this.powerups.splice(i, 1);
          this._activatePowerup(pu, ball);
          break;
        }
      }
    }

    _activatePowerup(pu, ball) {
      const ownerKey = ball.lastHitBy || (ball.vx >= 0 ? 'p1' : 'p2');
      const owner = ownerKey === 'p1' ? this.p1 : this.p2;
      const opponent = ownerKey === 'p1' ? this.p2 : this.p1;

      this.sound.playPowerup(pu.type === 'shrink');
      this.effects.spawnShockwave(pu.x, pu.y, pu.color, 115, 4, 0.42);
      this.effects.spawnSparks(pu.x, pu.y, {
        count: 26,
        color: pu.color,
        secondaryColor: '#ffffff',
        spread: Math.PI * 2,
        speedMin: 90,
        speedMax: 350,
      });
      this.effects.spawnCallout(pu.label, pu.x, clamp(pu.y - 28, 56, LOGICAL_HEIGHT - 56), pu.color, 0.96);

      if (pu.type === 'extend') {
        owner.targetHeight = Math.round(PADDLE_BASE_HEIGHT * 1.48);
        owner.sizeTimer = 9.0;
      } else if (pu.type === 'shrink') {
        opponent.targetHeight = Math.round(PADDLE_BASE_HEIGHT * 0.66);
        opponent.sizeTimer = 7.5;
      } else if (pu.type === 'multiball') {
        if (this.balls.length < 3) {
          const speed = Math.hypot(ball.vx, ball.vy);
          const angle = Math.atan2(ball.vy, ball.vx) + (ball.vy >= 0 ? -0.38 : 0.38);
          const clone = this._createBall(
            ball.x,
            ball.y,
            Math.cos(angle) * speed,
            Math.sin(angle) * speed
          );
          clone.lastHitBy = ball.lastHitBy;
          clone.spin = -ball.spin * 0.5;
          this.balls.push(clone);
        }
      } else if (pu.type === 'fireball') {
        ball.fireTimer = 6.0;
        const speed = Math.min(BALL_MAX_SPEED, Math.hypot(ball.vx, ball.vy) * 1.22);
        const angle = Math.atan2(ball.vy, ball.vx);
        ball.vx = Math.cos(angle) * speed;
        ball.vy = Math.sin(angle) * speed;
      }
    }

    _handleGoal(ballIndex, leftPlayerScored) {
      const scoredColor = leftPlayerScored ? COLORS.p1 : COLORS.p2;
      this.effects.spawnGoalBurst(!leftPlayerScored, scoredColor);
      this.balls.splice(ballIndex, 1);

      if (this.state === 'MENU') {
        // Attract mode silently respawns ball
        if (this.balls.length === 0) {
          this._resetEntitiesForPoint(leftPlayerScored ? -1 : 1, true);
        }
        return;
      }

      if (leftPlayerScored) {
        this.score.p1 += 1;
        this._updateScoreUI('p1');
      } else {
        this.score.p2 += 1;
        this._updateScoreUI('p2');
      }

      this.sound.playScore(leftPlayerScored);

      const target = this.config.targetScore;
      const matchWon =
        target > 0 && (this.score.p1 >= target || this.score.p2 >= target);

      if (matchWon) {
        this._finishMatch(this.score.p1 >= target);
        return;
      }

      // In Multi-ball, continue playing until the last ball clears the arena
      if (this.balls.length === 0) {
        this._beginServe(leftPlayerScored ? -1 : 1);
      } else {
        this._updateMatchBanner();
      }
    }

    _finishMatch(p1Won) {
      this.state = 'GAME_OVER';
      this.balls = [];
      this.powerups = [];
      this.dom.arenaBanner.classList.add('hidden');
      this.arenaFrame.classList.remove('match-point');
      this.sound.playVictory(p1Won);
      this.fireworkTimer = 0.05;

      // Persist records
      if (this.maxRally > this.records.bestRally) {
        this.records.bestRally = this.maxRally;
      }
      if (this.maxSpeedRatio > this.records.bestSpeed) {
        this.records.bestSpeed = Number(this.maxSpeedRatio.toFixed(1));
      }
      if (p1Won && this.config.players === 1) {
        this.records.totalWins += 1;
      }
      this._saveRecords();
      this._refreshRecordsUI();

      // Populate summary modal
      const p2Title = this.config.players === 1 ? 'ПОБЕДИЛ ИИ!' : 'ПОБЕДА ИГРОКА 2!';
      this.dom.victoryTitle.textContent = p1Won ? 'ПОБЕДА ИГРОКА 1!' : p2Title;
      this.dom.victoryTitle.style.color = p1Won ? COLORS.p1 : COLORS.p2;
      this.dom.victoryKicker.textContent =
        p1Won && this.config.players === 1 ? 'ЧЕМПИОН АРЕНЫ' : 'МАТЧ ЗАВЕРШЕН';
      this.dom.victoryScoreLine.textContent = `${this.score.p1} : ${this.score.p2}`;

      this.dom.statHits.textContent = String(this.totalHits);
      this.dom.statMaxRally.textContent = String(this.maxRally);
      this.dom.statMaxSpeed.textContent = `${this.maxSpeedRatio.toFixed(1)}x`;

      const mins = Math.floor(this.matchElapsed / 60);
      const secs = Math.floor(this.matchElapsed % 60);
      this.dom.statDuration.textContent = `${mins}:${secs < 10 ? '0' : ''}${secs}`;

      this.dom.victoryOverlay.classList.remove('hidden');
    }

    _getBallColor(ball) {
      if (ball.fireTimer > 0) return COLORS.fire;
      const ratio = Math.hypot(ball.vx, ball.vy) / BALL_BASE_SPEED;
      if (ratio >= 1.75) return COLORS.p2;
      if (ratio >= 1.38) return COLORS.gold;
      if (ball.lastHitBy === 'p1') return '#7cf8ff';
      if (ball.lastHitBy === 'p2') return '#ff85bf';
      return '#ffffff';
    }

    _render() {
      const ctx = this.ctx;
      const scaleX = this.canvas.width / LOGICAL_WIDTH;
      const scaleY = this.canvas.height / LOGICAL_HEIGHT;

      ctx.save();
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

      // Clear background
      ctx.fillStyle = '#050916';
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

      // Apply camera trauma shake
      const shake = this.effects.getShakeTransform();
      if (shake.x !== 0 || shake.y !== 0 || shake.angle !== 0) {
        ctx.translate(LOGICAL_WIDTH * 0.5 + shake.x, LOGICAL_HEIGHT * 0.5 + shake.y);
        ctx.rotate(shake.angle);
        ctx.translate(-LOGICAL_WIDTH * 0.5, -LOGICAL_HEIGHT * 0.5);
      }

      // Court ambient glow & reactive dot grid
      this.effects.renderBackgroundLayer(ctx, this.rally);

      // Court markings, center net & glowing borders
      this._renderCourt(ctx);
      this.effects.renderWallRipples(ctx);

      // Arcade power-up orbs
      if (this.powerups.length > 0) {
        this._renderPowerups(ctx);
      }

      // Paddles + dash afterimages + cooldown charge bars
      this._renderPaddle(ctx, this.p1);
      this._renderPaddle(ctx, this.p2);

      // Balls + trails + serve reticle
      if (this.state === 'SERVE') {
        this._renderServeIndicator(ctx);
      }
      for (let i = 0; i < this.balls.length; i++) {
        this._renderBall(ctx, this.balls[i]);
      }

      // Foreground sparks, shockwaves, goal flashes & floating callouts
      this.effects.renderForegroundLayer(ctx);

      ctx.restore();
    }

    _renderCourt(ctx) {
      const midX = LOGICAL_WIDTH * 0.5;
      const midY = LOGICAL_HEIGHT * 0.5;

      ctx.save();
      // Subtle center court halo
      const centerGrad = ctx.createRadialGradient(midX, midY, 10, midX, midY, 150);
      centerGrad.addColorStop(0, 'rgba(56, 189, 248, 0.08)');
      centerGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = centerGrad;
      ctx.beginPath();
      ctx.arc(midX, midY, 150, 0, Math.PI * 2);
      ctx.fill();

      // Center circle
      const circlePulse = this.rally > 0 ? Math.sin(performance.now() * 0.008) * 3 : 0;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(midX, midY, 82 + circlePulse, 0, Math.PI * 2);
      ctx.stroke();

      // Dashed center net
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.lineWidth = 3;
      ctx.setLineDash([14, 14]);
      ctx.beginPath();
      ctx.moveTo(midX, WALL_MARGIN + 8);
      ctx.lineTo(midX, LOGICAL_HEIGHT - WALL_MARGIN - 8);
      ctx.stroke();
      ctx.setLineDash([]);

      // Top & bottom neon rails
      const railGrad = ctx.createLinearGradient(0, 0, LOGICAL_WIDTH, 0);
      railGrad.addColorStop(0, 'rgba(0, 240, 255, 0.55)');
      railGrad.addColorStop(0.5, 'rgba(148, 163, 184, 0.35)');
      railGrad.addColorStop(1, 'rgba(255, 46, 147, 0.55)');
      ctx.fillStyle = railGrad;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, 4);
      ctx.fillRect(0, LOGICAL_HEIGHT - 4, LOGICAL_WIDTH, 4);

      ctx.restore();
    }

    _renderPowerups(ctx) {
      ctx.save();
      for (let i = 0; i < this.powerups.length; i++) {
        const pu = this.powerups[i];
        const scale = 1 + Math.sin(pu.pulse) * 0.08;
        const r = pu.radius * scale;

        ctx.save();
        ctx.translate(pu.x, pu.y);

        // Outer rotating dashed ring
        ctx.save();
        ctx.rotate(pu.pulse * 0.45);
        ctx.strokeStyle = pu.color;
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 5]);
        ctx.shadowColor = pu.color;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Core orb
        const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.35, pu.color);
        grad.addColorStop(1, 'rgba(15, 23, 42, 0.85)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();

        // Symbol
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 14px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pu.short, 0, 1);

        ctx.restore();
      }
      ctx.restore();
    }

    _renderPaddle(ctx, paddle) {
      const drawX = paddle.x + paddle.recoilX;
      const halfW = paddle.width * 0.5;
      const halfH = paddle.height * 0.5;
      const cornerR = halfW;

      ctx.save();

      // Dash afterimages
      for (let i = 0; i < paddle.afterimages.length; i++) {
        const img = paddle.afterimages[i];
        ctx.globalAlpha = Math.max(0, img.alpha * 0.42);
        ctx.fillStyle = paddle.color;
        this._roundedRect(
          ctx,
          drawX - halfW,
          img.y - img.height * 0.5,
          paddle.width,
          img.height,
          cornerR
        );
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Outer neon glow
      ctx.shadowColor = paddle.hitFlash > 0.2 ? '#ffffff' : paddle.color;
      ctx.shadowBlur = paddle.dashTimer > 0 ? 30 : 18 + paddle.hitFlash * 16;

      // Gradient fill
      const grad = ctx.createLinearGradient(drawX - halfW, paddle.y - halfH, drawX + halfW, paddle.y + halfH);
      grad.addColorStop(0, paddle.color);
      grad.addColorStop(0.5, paddle.hitFlash > 0.15 ? '#ffffff' : paddle.coreColor);
      grad.addColorStop(1, paddle.color);

      ctx.fillStyle = grad;
      this._roundedRect(ctx, drawX - halfW, paddle.y - halfH, paddle.width, paddle.height, cornerR);
      ctx.fill();

      // Inner bright core stripe
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      this._roundedRect(
        ctx,
        drawX - 2.5,
        paddle.y - halfH + 10,
        5,
        Math.max(12, paddle.height - 20),
        2.5
      );
      ctx.fill();

      // Dash readiness indicator bar on outer side of paddle
      const charge = 1 - paddle.dashCooldown / DASH_COOLDOWN;
      const barX = paddle.isLeft ? drawX - halfW - 8 : drawX + halfW + 5;
      const barH = Math.max(24, paddle.height * 0.52);
      const barTop = paddle.y - barH * 0.5;

      ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.fillRect(barX, barTop, 3, barH);

      const filledH = barH * clamp(charge, 0, 1);
      ctx.fillStyle = charge >= 0.99 ? paddle.color : 'rgba(226, 232, 240, 0.55)';
      ctx.fillRect(barX, barTop + (barH - filledH), 3, filledH);

      ctx.restore();
    }

    _renderServeIndicator(ctx) {
      const progress = clamp(1 - this.serveTimer / 0.68, 0, 1);
      const midX = LOGICAL_WIDTH * 0.5;
      const midY = LOGICAL_HEIGHT * 0.5;
      const color = this.serveDirection > 0 ? COLORS.p2 : COLORS.p1;

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.85 * (1 - progress * 0.35);
      const ringRadius = lerp(58, BALL_RADIUS + 4, progress);
      ctx.beginPath();
      ctx.arc(midX, midY, ringRadius, 0, Math.PI * 2);
      ctx.stroke();

      // Directional chevron arrow
      const arrowX = midX + this.serveDirection * (24 + Math.sin(progress * Math.PI * 3) * 5);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(arrowX + this.serveDirection * 10, midY);
      ctx.lineTo(arrowX - this.serveDirection * 4, midY - 7);
      ctx.lineTo(arrowX - this.serveDirection * 4, midY + 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _renderBall(ctx, ball) {
      ctx.save();

      // Motion ribbon / afterimage trail
      const trailLen = ball.trail.length;
      if (trailLen > 1) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = trailLen - 1; i >= 1; i--) {
          const pt = ball.trail[i];
          const t = 1 - i / trailLen;
          ctx.globalAlpha = t * t * 0.48;
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, ball.radius * (0.25 + t * 0.72), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Spin orbiting halo when ball is spun
      if (Math.abs(ball.spin) > 0.25) {
        ctx.save();
        ctx.translate(ball.x, ball.y);
        ctx.rotate(ball.spinAngle);
        ctx.strokeStyle = ball.glowColor;
        ctx.lineWidth = 2;
        ctx.globalAlpha = Math.min(0.85, Math.abs(ball.spin) * 0.65);
        ctx.beginPath();
        ctx.arc(0, 0, ball.radius + 6, 0, Math.PI * 0.7);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, ball.radius + 6, Math.PI, Math.PI * 1.7);
        ctx.stroke();
        ctx.restore();
      }

      // Glowing ball core
      ctx.shadowColor = ball.glowColor;
      ctx.shadowBlur = ball.fireTimer > 0 ? 28 : 20;

      const grad = ctx.createRadialGradient(
        ball.x - ball.radius * 0.28,
        ball.y - ball.radius * 0.28,
        1,
        ball.x,
        ball.y,
        ball.radius
      );
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.55, '#f8fafc');
      grad.addColorStop(1, ball.glowColor);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _roundedRect(ctx, x, y, w, h, r) {
      const radius = Math.min(r, w * 0.5, h * 0.5);
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.arcTo(x + w, y, x + w, y + h, radius);
      ctx.arcTo(x + w, y + h, x, y + h, radius);
      ctx.arcTo(x, y + h, x, y, radius);
      ctx.arcTo(x, y, x + w, y, radius);
      ctx.closePath();
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    global.pongGame = new PingPongGame();
  });
})(window);
