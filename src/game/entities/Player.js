import Phaser from "phaser";

const SPEED = 180;
const JUMP_VELOCITY = -520;

export default class Player extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, x, y) {
    super(scene, x, y, "courier", 0);
    scene.add.existing(this);
    scene.physics.add.existing(this);

    // Keep consistent 32x64 gameplay hitbox aligned to the bottom boot baseline of the 88x96 frame
    this.body.setSize(32, 64);
    this.body.setOffset(28, 32);
    this.body.setCollideWorldBounds(true);

    this.facing = 1;
    this.inputEnabled = true;
    this.isPushing = false;
    this.isHiding = false;
    this.isOnLadder = false;
    this.setDepth(2);

    // Jump buffering, coyote time, and ladder re-grab cooldown
    this.jumpBuffer = 0;
    this.coyoteTimer = 0;
    this.ladderCooldown = 0;

    const kb = scene.input.keyboard;
    this.cursors = kb.createCursorKeys();
    this.keys = kb.addKeys({ left: "A", right: "D", up: "W", down: "S", jump: "SPACE" });
  }

  setInputEnabled(value) {
    this.inputEnabled = value;
    if (!value) {
      this.body.setVelocityX(0);
      if (this.isOnLadder) {
        this.isOnLadder = false;
        this.body.setAllowGravity(true);
        this.body.setVelocityY(0);
      }
      this.jumpBuffer = 0;
      this.coyoteTimer = 0;
    }
  }

  playAnimationSafe(key) {
    if (this.anims && this.scene.anims.exists(key) && this.anims.currentAnim?.key !== key) {
      this.anims.play(key, true);
    }
  }

  update(time, delta = 16.6) {
    if (this.ladderCooldown > 0) {
      this.ladderCooldown = Math.max(0, this.ladderCooldown - delta);
    }

    if (this.inputEnabled) {
      const left = this.cursors.left.isDown || this.keys.left.isDown;
      const right = this.cursors.right.isDown || this.keys.right.isDown;
      const up = this.cursors.up.isDown || this.keys.up.isDown;
      const down = this.cursors.down.isDown || this.keys.down.isDown;
      const jumpKey = Phaser.Input.Keyboard.JustDown(this.keys.jump);

      // Check proximity to any environmental ladder
      // Player feet sit at (this.y + 48), so allow climbing until feet clear lad.yTop
      let nearLadder = null;
      const grabRadius = this.isOnLadder ? 22 : 18;
      if (this.ladderCooldown <= 0 && this.scene.ladders && this.scene.ladders.length > 0) {
        for (let i = 0; i < this.scene.ladders.length; i++) {
          const lad = this.scene.ladders[i];
          const dx = Math.abs(this.x - lad.x);
          const feetY = this.y + 48;
          const inYRange = feetY >= lad.yTop - 10 && this.y - 16 <= lad.yBottom + 10;
          if (dx <= grabRadius && inYRange) {
            nearLadder = lad;
            break;
          }
        }
      }

      const onGroundOrObject = this.body.blocked.down || this.body.touching.down;

      // Space jumps off a ladder immediately from anywhere on it
      if (this.isOnLadder && jumpKey) {
        this.isOnLadder = false;
        this.ladderCooldown = 260;
        this.body.setAllowGravity(true);
        this.body.setVelocityY(JUMP_VELOCITY * 0.88);
        this.body.setVelocityX(left ? -SPEED : right ? SPEED : 0);
      } else if (nearLadder && (up || down || (this.isOnLadder && !onGroundOrObject))) {
        this.isOnLadder = true;
        this.body.setAllowGravity(false);

        // Only center onto ladder rails when actively climbing vertically without horizontal dismount input
        if ((up || down) && !left && !right) {
          this.x = Phaser.Math.Linear(this.x, nearLadder.x, 0.2);
        }

        const topDismountY = nearLadder.yTop - 50;
        if (up) {
          if (this.y > topDismountY) {
            this.body.setVelocityY(-170);
          } else {
            // Feet sit 2px above platform top so player can step sideways cleanly onto the catwalk
            this.y = topDismountY;
            this.body.setVelocityY(0);
          }
        } else if (down) {
          if (this.y + 48 < nearLadder.yBottom - 6) {
            this.body.setVelocityY(170);
          } else {
            // Reached bottom of ladder: dismount cleanly onto floor
            this.isOnLadder = false;
            this.body.setAllowGravity(true);
            this.body.setVelocityY(20);
          }
        } else {
          this.body.setVelocityY(0);
        }

        // Full horizontal dismount speed so player never gets trapped on the ladder
        if (left === right) {
          this.body.setVelocityX(0);
        } else if (left) {
          this.body.setVelocityX(-SPEED);
          this.facing = -1;
        } else {
          this.body.setVelocityX(SPEED);
          this.facing = 1;
        }
      } else {
        if (this.isOnLadder) {
          this.isOnLadder = false;
          this.body.setAllowGravity(true);
        }

        if (left === right) {
          this.body.setVelocityX(0);
        } else if (left) {
          this.body.setVelocityX(-SPEED);
          this.facing = -1;
        } else {
          this.body.setVelocityX(SPEED);
          this.facing = 1;
        }
      }

      const jumpPressed =
        Phaser.Input.Keyboard.JustDown(this.cursors.up) ||
        Phaser.Input.Keyboard.JustDown(this.keys.up) ||
        jumpKey;

      // Ground / platform jump (blocked while actively climbing a ladder)
      if (!this.isOnLadder && this.ladderCooldown <= 0) {
        if (jumpPressed) {
          this.jumpBuffer = 140; // 140ms input buffer
        } else if (this.jumpBuffer > 0) {
          this.jumpBuffer -= delta;
        }

        if (onGroundOrObject) {
          this.coyoteTimer = 100; // 100ms coyote grace period
        } else if (this.coyoteTimer > 0) {
          this.coyoteTimer -= delta;
        }

        if (this.jumpBuffer > 0 && this.coyoteTimer > 0) {
          this.body.setVelocityY(JUMP_VELOCITY);
          this.jumpBuffer = 0;
          this.coyoteTimer = 0;
        }
      }
    }

    // Update character animation state & horizontal facing flip
    const onGround = this.body.blocked.down || this.body.touching.down;
    if (this.isPushing) {
      this.playAnimationSafe("courier_push");
      if (Math.abs(this.body.velocity.x) > 10) {
        this.scene.soundSystem?.playFootstep(this.scene.time.now);
      }
    } else if (this.isOnLadder) {
      if (Math.abs(this.body.velocity.y) > 10 || Math.abs(this.body.velocity.x) > 10) {
        this.playAnimationSafe("courier_walk");
      } else {
        this.playAnimationSafe("courier_idle");
      }
    } else if (!onGround) {
      this.playAnimationSafe(this.body.velocity.y < -20 ? "courier_jump" : "courier_fall");
    } else if (Math.abs(this.body.velocity.x) > 10) {
      this.playAnimationSafe("courier_walk");
      this.scene.soundSystem?.playFootstep(this.scene.time.now);
    } else {
      this.playAnimationSafe("courier_idle");
    }

    this.setFlipX(this.facing === -1);
  }
}
