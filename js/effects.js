(function (global) {
  'use strict';

  class EffectsSystem {
    constructor(width, height) {
      this.width = width;
      this.height = height;
      this.fxHigh = true;

      this.particles = [];
      this.shockwaves = [];
      this.wallRipples = [];
      this.callouts = [];
      this.goalFlashes = [];

      this.shakeTrauma = 0;
      this.shakeSeed = 0;

      // Ambient drifting motes
      this.ambientMotes = [];
      for (let i = 0; i < 42; i++) {
        this.ambientMotes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 18,
          vy: (Math.random() - 0.5) * 14,
          size: 1 + Math.random() * 1.8,
          alpha: 0.1 + Math.random() * 0.25,
        });
      }

      // Reactive dot matrix
      this.gridCols = 27;
      this.gridRows = 15;
      this.gridSpacingX = width / (this.gridCols + 1);
      this.gridSpacingY = height / (this.gridRows + 1);
      this.gridNodes = [];
      for (let r = 1; r <= this.gridRows; r++) {
        for (let c = 1; c <= this.gridCols; c++) {
          this.gridNodes.push({
            baseX: c * this.gridSpacingX,
            baseY: r * this.gridSpacingY,
            energy: 0,
            color: '#38bdf8',
          });
        }
      }
    }

    setHighFX(enabled) {
      this.fxHigh = Boolean(enabled);
      if (!this.fxHigh) {
        this.shakeTrauma = 0;
      }
    }

    clearDynamic() {
      this.particles.length = 0;
      this.shockwaves.length = 0;
      this.wallRipples.length = 0;
      this.callouts.length = 0;
      this.goalFlashes.length = 0;
      this.shakeTrauma = 0;
    }

    addShake(amount) {
      if (!this.fxHigh) return;
      this.shakeTrauma = Math.min(1, this.shakeTrauma + amount);
    }

    getShakeTransform() {
      if (!this.fxHigh || this.shakeTrauma <= 0.005) {
        return { x: 0, y: 0, angle: 0 };
      }
      const mag = this.shakeTrauma * this.shakeTrauma;
      const maxOffset = 14 * mag;
      const maxAngle = 0.009 * mag;
      this.shakeSeed += 1.7;
      return {
        x: Math.sin(this.shakeSeed * 13.3) * maxOffset,
        y: Math.cos(this.shakeSeed * 19.7) * maxOffset,
        angle: Math.sin(this.shakeSeed * 23.1) * maxAngle,
      };
    }

    spawnSparks(x, y, options = {}) {
      const {
        count = 20,
        color = '#00f0ff',
        secondaryColor = '#ffffff',
        angle = 0,
        spread = Math.PI * 2,
        speedMin = 90,
        speedMax = 420,
        sizeMin = 1.6,
        sizeMax = 4.2,
        lifeMin = 0.22,
        lifeMax = 0.55,
        drag = 3.2,
        gravity = 0,
      } = options;

      const actualCount = this.fxHigh ? count : Math.max(4, Math.floor(count * 0.45));
      for (let i = 0; i < actualCount; i++) {
        const theta = angle + (Math.random() - 0.5) * spread;
        const speed = speedMin + Math.random() * (speedMax - speedMin);
        const life = lifeMin + Math.random() * (lifeMax - lifeMin);
        const col = Math.random() < 0.28 ? secondaryColor : color;

        this.particles.push({
          x,
          y,
          prevX: x,
          prevY: y,
          vx: Math.cos(theta) * speed,
          vy: Math.sin(theta) * speed,
          size: sizeMin + Math.random() * (sizeMax - sizeMin),
          life,
          maxLife: life,
          drag,
          gravity,
          color: col,
        });
      }
    }

    spawnShockwave(x, y, color = '#00f0ff', maxRadius = 85, lineWidth = 4, duration = 0.36) {
      this.shockwaves.push({
        x,
        y,
        radius: 6,
        maxRadius: this.fxHigh ? maxRadius : maxRadius * 0.7,
        color,
        lineWidth,
        life: duration,
        maxLife: duration,
      });
    }

    spawnWallRipple(x, isTop, color = '#38bdf8', strength = 1) {
      this.wallRipples.push({
        x,
        y: isTop ? 0 : this.height,
        isTop,
        color,
        strength,
        life: 0.45,
        maxLife: 0.45,
      });
    }

    spawnCallout(text, x, y, color = '#ffffff', scale = 1) {
      this.callouts.push({
        text,
        x,
        y,
        vy: -42,
        color,
        scale,
        life: 0.95,
        maxLife: 0.95,
      });
    }

    spawnGoalBurst(isLeftEdge, color) {
      const x = isLeftEdge ? 4 : this.width - 4;
      const baseAngle = isLeftEdge ? 0 : Math.PI;
      this.goalFlashes.push({
        isLeftEdge,
        color,
        life: 0.65,
        maxLife: 0.65,
      });

      for (let i = 0; i < 6; i++) {
        const y = this.height * (0.12 + i * 0.15 + Math.random() * 0.06);
        this.spawnSparks(x, y, {
          count: 16,
          color,
          secondaryColor: '#ffffff',
          angle: baseAngle,
          spread: Math.PI * 0.95,
          speedMin: 160,
          speedMax: 720,
          sizeMin: 2,
          sizeMax: 5.2,
          lifeMin: 0.35,
          lifeMax: 0.9,
          drag: 2.4,
        });
      }

      this.spawnShockwave(x, this.height * 0.5, color, 260, 6, 0.55);
      this.addShake(0.65);
    }

    spawnFirework() {
      const colors = ['#00f0ff', '#ff2e93', '#fbbf24', '#a855f7', '#34d399'];
      const color = colors[Math.floor(Math.random() * colors.length)];
      const x = 140 + Math.random() * (this.width - 280);
      const y = 90 + Math.random() * (this.height - 220);

      this.spawnSparks(x, y, {
        count: 34,
        color,
        secondaryColor: '#ffffff',
        spread: Math.PI * 2,
        speedMin: 80,
        speedMax: 340,
        sizeMin: 2,
        sizeMax: 4.5,
        lifeMin: 0.5,
        lifeMax: 1.05,
        drag: 1.9,
        gravity: 120,
      });
      this.spawnShockwave(x, y, color, 95, 3, 0.42);
    }

    update(dt, balls = []) {
      // Decay screen shake trauma
      if (this.shakeTrauma > 0) {
        this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.1);
      }

      // Ambient motes
      for (let i = 0; i < this.ambientMotes.length; i++) {
        const m = this.ambientMotes[i];
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.x < 0) m.x += this.width;
        if (m.x > this.width) m.x -= this.width;
        if (m.y < 0) m.y += this.height;
        if (m.y > this.height) m.y -= this.height;
      }

      // Reactive dot grid near balls
      const radiusSq = 145 * 145;
      for (let i = 0; i < this.gridNodes.length; i++) {
        const node = this.gridNodes[i];
        node.energy = Math.max(0, node.energy - dt * 2.2);

        for (let b = 0; b < balls.length; b++) {
          const ball = balls[b];
          const dx = ball.x - node.baseX;
          const dy = ball.y - node.baseY;
          const distSq = dx * dx + dy * dy;
          if (distSq < radiusSq) {
            const boost = 1 - Math.sqrt(distSq) / 145;
            if (boost > node.energy) {
              node.energy = boost;
              node.color = ball.glowColor || '#38bdf8';
            }
          }
        }
      }

      // Particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        p.prevX = p.x;
        p.prevY = p.y;

        const damp = Math.exp(-p.drag * dt);
        p.vx *= damp;
        p.vy = p.vy * damp + p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      // Shockwaves
      for (let i = this.shockwaves.length - 1; i >= 0; i--) {
        const s = this.shockwaves[i];
        s.life -= dt;
        if (s.life <= 0) {
          this.shockwaves.splice(i, 1);
          continue;
        }
        const progress = 1 - s.life / s.maxLife;
        const eased = 1 - Math.pow(1 - progress, 3);
        s.radius = 6 + (s.maxRadius - 6) * eased;
      }

      // Wall ripples
      for (let i = this.wallRipples.length - 1; i >= 0; i--) {
        const r = this.wallRipples[i];
        r.life -= dt;
        if (r.life <= 0) {
          this.wallRipples.splice(i, 1);
        }
      }

      // Goal flashes
      for (let i = this.goalFlashes.length - 1; i >= 0; i--) {
        const gf = this.goalFlashes[i];
        gf.life -= dt;
        if (gf.life <= 0) {
          this.goalFlashes.splice(i, 1);
        }
      }

      // Callouts
      for (let i = this.callouts.length - 1; i >= 0; i--) {
        const c = this.callouts[i];
        c.life -= dt;
        if (c.life <= 0) {
          this.callouts.splice(i, 1);
          continue;
        }
        c.y += c.vy * dt;
        c.vy *= Math.exp(-2.8 * dt);
      }
    }

    renderBackgroundLayer(ctx, rallyCount = 0) {
      // Ambient drifting motes
      ctx.save();
      for (let i = 0; i < this.ambientMotes.length; i++) {
        const m = this.ambientMotes[i];
        ctx.fillStyle = `rgba(148, 163, 184, ${m.alpha})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // Reactive dot grid
      for (let i = 0; i < this.gridNodes.length; i++) {
        const node = this.gridNodes[i];
        if (node.energy > 0.04) {
          const alpha = 0.08 + node.energy * 0.55;
          const r = 1.2 + node.energy * 2.6;
          ctx.fillStyle = node.color;
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.arc(node.baseX, node.baseY, r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.globalAlpha = 0.075;
          ctx.fillStyle = '#94a3b8';
          ctx.fillRect(node.baseX - 0.8, node.baseY - 0.8, 1.6, 1.6);
        }
      }
      ctx.globalAlpha = 1;

      // Subtle intensity vignette / aura when rally is hot
      if (rallyCount >= 6) {
        const heat = Math.min(1, (rallyCount - 5) / 14);
        const grad = ctx.createRadialGradient(
          this.width * 0.5,
          this.height * 0.5,
          this.height * 0.25,
          this.width * 0.5,
          this.height * 0.5,
          this.width * 0.65
        );
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, `rgba(251, 146, 60, ${0.09 * heat})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, this.width, this.height);
      }
      ctx.restore();
    }

    renderWallRipples(ctx) {
      if (this.wallRipples.length === 0) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this.wallRipples.length; i++) {
        const r = this.wallRipples[i];
        const t = r.life / r.maxLife;
        const spread = (1 - t) * 230 * r.strength + 40;
        const y = r.isTop ? 3 : this.height - 3;

        const grad = ctx.createLinearGradient(r.x - spread, y, r.x + spread, y);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(0.5, r.color);
        grad.addColorStop(1, 'rgba(0,0,0,0)');

        ctx.globalAlpha = t * 0.95;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 4 + t * 4;
        ctx.beginPath();
        ctx.moveTo(r.x - spread, y);
        ctx.lineTo(r.x + spread, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    renderForegroundLayer(ctx) {
      // Goal flashes
      if (this.goalFlashes.length > 0) {
        ctx.save();
        for (let i = 0; i < this.goalFlashes.length; i++) {
          const gf = this.goalFlashes[i];
          const alpha = (gf.life / gf.maxLife) * 0.36;
          const xStart = gf.isLeftEdge ? 0 : this.width;
          const xEnd = gf.isLeftEdge ? 260 : this.width - 260;
          const grad = ctx.createLinearGradient(xStart, 0, xEnd, 0);
          grad.addColorStop(0, gf.color);
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.globalAlpha = alpha;
          ctx.fillStyle = grad;
          ctx.fillRect(
            gf.isLeftEdge ? 0 : this.width - 260,
            0,
            260,
            this.height
          );
        }
        ctx.restore();
      }

      // Additive particles & shockwaves
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (let i = 0; i < this.shockwaves.length; i++) {
        const s = this.shockwaves[i];
        const alpha = s.life / s.maxLife;
        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.lineWidth * alpha;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = p.color;
        ctx.fillStyle = p.color;
        ctx.lineWidth = p.size * (0.45 + 0.55 * alpha);
        ctx.lineCap = 'round';

        ctx.beginPath();
        ctx.moveTo(p.prevX, p.prevY);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.45 * alpha, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // Callout texts
      if (this.callouts.length > 0) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < this.callouts.length; i++) {
          const c = this.callouts[i];
          const progress = 1 - c.life / c.maxLife;
          const alpha = progress < 0.15 ? progress / 0.15 : Math.max(0, c.life / (c.maxLife * 0.85));
          const popScale = progress < 0.18 ? 0.7 + (progress / 0.18) * 0.45 : 1.15 - progress * 0.15;

          ctx.save();
          ctx.translate(c.x, c.y);
          ctx.scale(c.scale * popScale, c.scale * popScale);
          ctx.globalAlpha = alpha;
          ctx.font = '900 22px "Exo 2", system-ui, sans-serif';
          ctx.shadowColor = c.color;
          ctx.shadowBlur = 16;
          ctx.fillStyle = '#ffffff';
          ctx.fillText(c.text, 0, 0);
          ctx.lineWidth = 1;
          ctx.strokeStyle = c.color;
          ctx.strokeText(c.text, 0, 0);
          ctx.restore();
        }
        ctx.restore();
      }
    }
  }

  global.PongApp = global.PongApp || {};
  global.PongApp.EffectsSystem = EffectsSystem;
})(window);
