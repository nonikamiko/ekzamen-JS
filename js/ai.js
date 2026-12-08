(function (global) {
  'use strict';

  const DIFFICULTY_PRESETS = {
    easy: {
      speedFactor: 0.66,
      reactionInterval: 0.24,
      errorRange: 54,
      predictDepth: 0,
      useDash: false,
      idleReturnSpeed: 0.45,
      detectThresholdX: 0.42,
    },
    medium: {
      speedFactor: 0.88,
      reactionInterval: 0.11,
      errorRange: 26,
      predictDepth: 2,
      useDash: true,
      dashChance: 0.25,
      idleReturnSpeed: 0.65,
      detectThresholdX: 0.22,
    },
    hard: {
      speedFactor: 1.06,
      reactionInterval: 0.045,
      errorRange: 9,
      predictDepth: 4,
      useDash: true,
      dashChance: 0.72,
      idleReturnSpeed: 0.85,
      detectThresholdX: 0.05,
    },
  };

  class AIController {
    constructor(difficulty = 'medium') {
      this.setDifficulty(difficulty);
      this.targetY = 360;
      this.errorOffset = 0;
      this.reactionTimer = 0;
      this.aimBias = 0;
    }

    setDifficulty(difficulty) {
      this.difficulty = DIFFICULTY_PRESETS[difficulty] ? difficulty : 'medium';
      this.config = DIFFICULTY_PRESETS[this.difficulty];
    }

    reset(arenaHeight) {
      this.targetY = arenaHeight * 0.5;
      this.errorOffset = 0;
      this.reactionTimer = 0;
      this.aimBias = 0;
    }

    _predictBallY(ball, paddleX, arenaHeight, maxBounces) {
      if (ball.vx <= 5) {
        return arenaHeight * 0.5;
      }

      if (maxBounces === 0) {
        return ball.y;
      }

      let simX = ball.x;
      let simY = ball.y;
      let simVx = ball.vx;
      let simVy = ball.vy;
      const r = ball.radius;
      const minY = r + 6;
      const maxY = arenaHeight - r - 6;

      // Approximate spin curve contribution over remaining flight
      const timeToReach = Math.max(0, (paddleX - simX) / simVx);
      simVy += (ball.spin || 0) * 180 * Math.min(0.65, timeToReach * 0.5);

      let bounces = 0;
      while (simX < paddleX && bounces <= maxBounces) {
        const dtWall =
          simVy > 0
            ? (maxY - simY) / simVy
            : simVy < 0
              ? (minY - simY) / simVy
              : Infinity;

        const dtPaddle = (paddleX - simX) / simVx;

        if (dtPaddle <= dtWall || !Number.isFinite(dtWall)) {
          simY += simVy * dtPaddle;
          break;
        }

        simX += simVx * dtWall;
        simY = simVy > 0 ? maxY : minY;
        simVy = -simVy;
        bounces++;
      }

      return Math.max(minY, Math.min(maxY, simY));
    }

    _selectPrimaryBall(balls, paddleX) {
      let bestBall = null;
      let soonestTime = Infinity;

      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (b.vx > 0) {
          const eta = (paddleX - b.x) / b.vx;
          if (eta >= -0.05 && eta < soonestTime) {
            soonestTime = eta;
            bestBall = b;
          }
        }
      }

      if (!bestBall && balls.length > 0) {
        // Return closest ball if none are heading right
        let maxX = -Infinity;
        for (let i = 0; i < balls.length; i++) {
          if (balls[i].x > maxX) {
            maxX = balls[i].x;
            bestBall = balls[i];
          }
        }
      }

      return bestBall;
    }

    update(dt, paddle, balls, arenaWidth, arenaHeight, basePaddleSpeed) {
      this.reactionTimer -= dt;
      const primary = this._selectPrimaryBall(balls, paddle.x);

      if (this.reactionTimer <= 0) {
        this.reactionTimer = this.config.reactionInterval * (0.85 + Math.random() * 0.3);
        this.errorOffset = (Math.random() - 0.5) * 2 * this.config.errorRange;

        if (this.difficulty === 'hard' && primary && primary.vx > 0) {
          // Slight edge offset to return steeper angles or induce spin
          this.aimBias = (Math.random() - 0.5) * paddle.height * 0.42;
        } else {
          this.aimBias = 0;
        }
      }

      let desiredY = arenaHeight * 0.5;
      let moveScale = this.config.idleReturnSpeed;

      if (primary && primary.vx > 0 && primary.x > arenaWidth * this.config.detectThresholdX) {
        const predicted = this._predictBallY(
          primary,
          paddle.x - paddle.width * 0.5 - primary.radius,
          arenaHeight,
          this.config.predictDepth
        );
        desiredY = predicted + this.errorOffset + this.aimBias;
        moveScale = 1;
      }

      const diff = desiredY - paddle.y;
      const deadZone = 5;
      let moveDir = 0;
      if (Math.abs(diff) > deadZone) {
        moveDir = Math.sign(diff);
      }

      // Optional tactical dash when ball is fast and far from paddle
      let triggerDash = false;
      if (
        this.config.useDash &&
        paddle.dashCooldown <= 0 &&
        primary &&
        primary.vx > 0 &&
        primary.x > arenaWidth * 0.65 &&
        Math.abs(diff) > paddle.height * 0.72
      ) {
        if (Math.random() < this.config.dashChance * dt * 8) {
          triggerDash = true;
        }
      }

      const maxSpeed = basePaddleSpeed * this.config.speedFactor * moveScale;
      // Smooth proportional clamp so AI doesn't jitter around target
      const desiredVel = Math.max(-maxSpeed, Math.min(maxSpeed, diff * 12));

      return {
        desiredVelocity: Math.abs(diff) <= deadZone ? 0 : desiredVel,
        moveDir,
        triggerDash,
      };
    }
  }

  global.PongApp = global.PongApp || {};
  global.PongApp.AIController = AIController;
})(window);
