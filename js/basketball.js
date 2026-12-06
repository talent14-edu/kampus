import * as THREE from 'three';
import { soundEngine } from './audio.js';

/**
 * Basketbol Mini Oyunu
 * Topu al → sahada dolaş (top sekerek taşınır) → [E] basılı tut, güç çubuğu
 * dolup boşalır → yeşil bölgede bırak. Top gerçek bir yörüngeyle uçar; panya,
 * direk, çember ve zeminle çarpışır. Üç sayı çizgisinin dışından atış 3 sayıdır.
 */

const GRAVITY = 9.8;
const PERFECT_POWER = 0.6;   // güç çubuğunda ideal bırakma noktası
const METER_PERIOD = 1.6;    // çubuğun dolup boşalma süresi (sn)
const PHYSICS_STEP = 1 / 120;
const RETURN_DURATION = 0.5;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export class BasketballGame {
  constructor({ court, player, gameplay, saved }) {
    this.court = court;
    this.player = player;
    this.gameplay = gameplay;
    this.ball = court.ball;

    this.inGame = false;       // oyuncu topu aldı mı
    this.ballState = 'rest';   // rest | held | flying | returning
    this.charging = false;
    this.awaitRelease = false; // topu alan [E] basışı bırakılmadan şarj başlamasın
    this.chargeTime = 0;
    this.power = 0;

    this.velocity = new THREE.Vector3();
    this.shot = null;
    this.flightTime = 0;
    this.clock = 0;
    this.lastBounceSound = 0;
    this.lastDribbleSin = 0;
    this.netWobble = 0;
    this.returnState = null;
    this.warnedLowEnergy = false;

    this.stats = {
      points: 0,
      made: 0,
      attempts: 0,
      streak: 0,
      best: saved?.rekorSeri ?? 0,
      total: saved?.toplamSayi ?? 0
    };

    this.initDOM();
  }

  get active() {
    return this.inGame;
  }

  getSaveData() {
    return { rekorSeri: this.stats.best, toplamSayi: this.stats.total };
  }

  initDOM() {
    this.hud = document.getElementById('basket-hud');
    this.meterFill = document.getElementById('basket-fill');
    this.meterZone = document.getElementById('basket-zone');
    this.meterNeedle = document.getElementById('basket-needle');
    this.shotTypeEl = document.getElementById('basket-shot-type');
    this.helpEl = document.getElementById('basket-help');
    this.calloutEl = document.getElementById('basket-callout');

    document.getElementById('basket-drop')?.addEventListener('click', () => this.drop('Topu bıraktın.'));
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyQ' && this.inGame && !document.querySelector('.modal-overlay.active')) {
        this.drop('Topu bıraktın.');
      }
    });
    this.renderStats();
  }

  /**
   * OTURUM
   */
  pickUp() {
    if (this.inGame || this.ballState !== 'rest') return;
    this.inGame = true;
    this.awaitRelease = true;
    this.charging = false;
    this.ballState = 'held';
    this.hud.hidden = false;
    soundEngine.playInteract();
    this.gameplay.showToast('🏀 Top sende! [E] basılı tut, yeşil bölgede bırak. Çıkmak için [Q].');
  }

  drop(message) {
    if (!this.inGame) return;
    this.inGame = false;
    this.charging = false;
    this.power = 0;
    this.hud.hidden = true;
    if (this.ballState === 'held') this.startReturn(false);
    else if (this.ballState === 'returning') this.startReturn(false);
    if (message) this.gameplay.showToast(message);
  }

  isPlayerOnCourt(margin) {
    const { bounds } = this.court;
    const p = this.player.position;
    return p.x >= bounds.minX - margin && p.x <= bounds.maxX + margin
      && p.z >= bounds.minZ - margin && p.z <= bounds.maxZ + margin;
  }

  distanceToRim() {
    const rim = this.court.rimCenter;
    return Math.hypot(rim.x - this.player.position.x, rim.z - this.player.position.z);
  }

  // Mesafe arttıkça yeşil bölge daralır
  zoneWidth(distance) {
    return clamp(0.18 - distance * 0.009, 0.07, 0.18);
  }

  /**
   * KARE GÜNCELLEMESİ
   */
  update(delta) {
    this.clock += delta;
    const controls = window.controlsManager;
    const modalOpen = !!document.querySelector('.modal-overlay.active');

    if (this.inGame && !this.isPlayerOnCourt(2.5)) {
      this.drop('Sahadan çıktın, top yerine bırakıldı.');
    }

    switch (this.ballState) {
      case 'held':
        this.updateHeld(delta, controls, modalOpen);
        break;
      case 'flying':
        this.simulate(delta);
        this.flightTime += delta;
        if (this.shot && !this.shot.resolved && this.flightTime > 7) this.resolveMiss();
        if (this.shot?.resolved && this.flightTime - this.shot.resolvedAt > 1.4) {
          this.startReturn(this.inGame);
        }
        break;
      case 'returning':
        this.updateReturn(delta, controls);
        break;
      default:
        break;
    }

    // File sallanması
    if (this.netWobble > 0) {
      this.netWobble = Math.max(0, this.netWobble - delta * 1.8);
      const s = 1 + Math.sin(this.clock * 28) * 0.12 * this.netWobble;
      this.court.net.scale.set(1 / s, s + 0.15 * this.netWobble, 1 / s);
    } else {
      this.court.net.scale.set(1, 1, 1);
    }

    if (this.inGame) this.renderMeter();
  }

  updateHeld(delta, controls, modalOpen) {
    const held = !!controls?.interactHeld && !modalOpen;

    if (modalOpen && this.charging) {
      // Pencere açılınca şarj iptal, top elde kalır
      this.charging = false;
      this.power = 0;
      this.awaitRelease = true;
    }

    if (this.awaitRelease) {
      if (!held) this.awaitRelease = false;
    } else if (held) {
      if (!this.charging) {
        this.charging = true;
        this.chargeTime = 0;
      }
      this.chargeTime += delta;
      const phase = (this.chargeTime % METER_PERIOD) / METER_PERIOD;
      this.power = phase < 0.5 ? phase * 2 : 2 - phase * 2;
    } else if (this.charging) {
      this.charging = false;
      this.shoot();
      return;
    }

    this.placeBallInHands();
  }

  placeBallInHands() {
    const p = this.player.position;
    const r = this.player.rotation;
    const fx = Math.sin(r), fz = Math.cos(r);
    const rx = Math.cos(r), rz = -Math.sin(r);
    const pos = this.ball.position;

    if (this.charging) {
      // Atışa hazırlan: potaya dön, topu başın üstüne kaldır
      const rim = this.court.rimCenter;
      const face = Math.atan2(rim.x - p.x, rim.z - p.z);
      this.player.rotation = face;
      this.player.targetRotation = face;
      pos.set(p.x + Math.sin(face) * 0.25, p.y + 2.05 + this.power * 0.15, p.z + Math.cos(face) * 0.25);
      return;
    }

    const moving = Math.hypot(this.player.velocity.x, this.player.velocity.z) > 0.6;
    if (moving) {
      // Top sektirme
      const s = Math.sin(this.clock * 9);
      if (Math.sign(s) !== Math.sign(this.lastDribbleSin)) this.playBounce(0.08);
      this.lastDribbleSin = s;
      pos.set(p.x + fx * 0.45 + rx * 0.28, p.y + 0.26 + Math.abs(s) * 0.72, p.z + fz * 0.45 + rz * 0.28);
      this.ball.rotation.x += 0.2;
    } else {
      pos.set(p.x + fx * 0.42, p.y + 1.15, p.z + fz * 0.42);
    }
  }

  /**
   * ATIŞ
   */
  shoot() {
    const rim = this.court.rimCenter;
    const start = this.ball.position.clone();
    const dx = rim.x - start.x;
    const dz = rim.z - start.z;
    const d = Math.hypot(dx, dz);
    const playerDistance = this.distanceToRim();

    if (playerDistance < 0.9) {
      this.gameplay.showToast('Potanın tam altından atış olmaz, biraz geri çekil.');
      this.power = 0;
      return;
    }

    const h = rim.y - start.y;
    const zone = this.zoneWidth(playerDistance);
    const dp = this.power - PERFECT_POWER;
    const inZone = Math.abs(dp) <= zone / 2;
    const perfect = Math.abs(dp) <= zone * 0.18;

    // Yeşil bölge içinde hata yumuşatılır; dışında olduğu gibi yansır.
    // Ortadan bırakış swish, kenardan bırakış çembere değebilir.
    const effective = inZone ? dp * 0.55 : dp;
    const speedFactor = 1 + effective * 0.5;

    const theta = clamp(Math.atan2(h, d) + 0.55, 0.9, 1.35);
    const cos = Math.cos(theta);
    const denom = 2 * cos * cos * (d * Math.tan(theta) - h);
    const idealSpeed = Math.sqrt((GRAVITY * d * d) / Math.max(denom, 0.01));
    const speed = idealSpeed * speedFactor;

    const lowEnergy = this.gameplay.studentData.energy < 15;
    const spread = (0.05 + d * 0.012) * (lowEnergy ? 2.2 : 1);
    const lateral = perfect ? 0 : (Math.random() - 0.5) * spread;
    const aimX = dx + (-dz / d) * lateral;
    const aimZ = dz + (dx / d) * lateral;
    const aimLen = Math.hypot(aimX, aimZ);

    this.velocity.set(
      (aimX / aimLen) * speed * cos,
      speed * Math.sin(theta),
      (aimZ / aimLen) * speed * cos
    );

    this.shot = {
      points: playerDistance >= this.court.threePointRadius ? 3 : 2,
      distance: playerDistance,
      dp,
      zone,
      inZone,
      perfect,
      touchedRim: false,
      touchedBoard: false,
      rimHits: 0,
      grounded: false,
      scored: false,
      resolved: false,
      resolvedAt: 0
    };

    this.stats.attempts++;
    this.gameplay.changeEnergy(-1.5);
    if (lowEnergy && !this.warnedLowEnergy) {
      this.warnedLowEnergy = true;
      this.gameplay.showToast('Enerjin düşük, atışların dağılıyor. Kantinden bir şey al!');
    }

    this.power = 0;
    this.flightTime = 0;
    this.ballState = 'flying';
    soundEngine.playJump();
    this.renderStats();
  }

  /**
   * FİZİK
   */
  simulate(delta) {
    const steps = Math.min(24, Math.ceil(delta / PHYSICS_STEP));
    const dt = delta / steps;
    const pos = this.ball.position;
    const prev = new THREE.Vector3();

    for (let i = 0; i < steps; i++) {
      prev.copy(pos);
      this.velocity.y -= GRAVITY * dt;
      pos.addScaledVector(this.velocity, dt);

      this.collideBoard(prev);
      this.collidePost();
      this.checkRim(prev);
      this.collideGround(dt);
      this.collideYard();
    }

    // Top dönerek uçar
    this.ball.rotation.z -= this.velocity.x * delta * 2.5;
    this.ball.rotation.x += this.velocity.z * delta * 2.5;
  }

  collideBoard(prev) {
    const bd = this.court.board;
    const r = this.court.ballRadius;
    const pos = this.ball.position;
    if (this.velocity.x <= 0) return;
    if (pos.x + r < bd.x || prev.x + r > bd.x + 0.06) return;
    if (pos.y < bd.yMin - r * 0.5 || pos.y > bd.yMax + r * 0.5) return;
    if (pos.z < bd.zMin - r * 0.5 || pos.z > bd.zMax + r * 0.5) return;

    pos.x = bd.x - r;
    // 0.55'te uzun giden her atış panyadan dönüp çembere düşüyordu; 0.75 gerçekçi sektiriyor
    this.velocity.x = -Math.abs(this.velocity.x) * 0.75;
    this.velocity.y *= 0.85;
    this.velocity.z *= 0.85;
    if (this.shot) this.shot.touchedBoard = true;
    this.playBounce(0.05);
  }

  collidePost() {
    const post = this.court.post;
    const pos = this.ball.position;
    const r = this.court.ballRadius;
    if (pos.y > post.height) return;
    const dx = pos.x - post.x;
    const dz = pos.z - post.z;
    const dist = Math.hypot(dx, dz);
    const min = r + post.radius;
    if (dist >= min || dist === 0) return;

    const nx = dx / dist, nz = dz / dist;
    pos.x = post.x + nx * min;
    pos.z = post.z + nz * min;
    const vn = this.velocity.x * nx + this.velocity.z * nz;
    if (vn < 0) {
      this.velocity.x -= 1.6 * vn * nx;
      this.velocity.z -= 1.6 * vn * nz;
      soundEngine.playRim();
    }
  }

  checkRim(prev) {
    const rim = this.court.rimCenter;
    const R = this.court.rimRadius;
    const r = this.court.ballRadius;
    const pos = this.ball.position;
    const shot = this.shot;
    if (!shot || !(prev.y >= rim.y && pos.y < rim.y && this.velocity.y < 0)) return;

    const hd = Math.hypot(pos.x - rim.x, pos.z - rim.z);
    if (!shot.scored && hd <= R - r * 0.5) {
      this.score();
      return;
    }
    if (hd > R + r) return;

    // Çembere çarptı
    shot.touchedRim = true;
    shot.rimHits++;
    soundEngine.playRim();

    if (!shot.scored && hd <= R && shot.rimHits <= 3 && Math.random() < 0.4) {
      this.score();
      return;
    }

    let nx = pos.x - rim.x;
    let nz = pos.z - rim.z;
    if (hd < 0.05) {
      const a = Math.random() * Math.PI * 2;
      nx = Math.cos(a); nz = Math.sin(a);
    } else {
      nx /= hd; nz /= hd;
    }
    const kick = shot.rimHits > 3 ? 2.2 : 0.9 + Math.random() * 1.2;
    pos.y = rim.y + 0.01;
    this.velocity.set(nx * kick, Math.abs(this.velocity.y) * 0.45 + 0.6, nz * kick);
  }

  collideGround(dt) {
    const r = this.court.ballRadius;
    const pos = this.ball.position;
    if (pos.y > r) return;

    pos.y = r;
    if (this.velocity.y < -1.0) {
      this.velocity.y = -this.velocity.y * 0.62;
      this.velocity.x *= 0.82;
      this.velocity.z *= 0.82;
      this.playBounce(0.12);
    } else {
      this.velocity.y = 0;
      const friction = Math.max(0, 1 - 1.8 * dt);
      this.velocity.x *= friction;
      this.velocity.z *= friction;
    }

    if (this.shot && !this.shot.grounded) {
      this.shot.grounded = true;
      if (!this.shot.scored) this.resolveMiss();
    }
  }

  collideYard() {
    const pos = this.ball.position;
    if (pos.x > 37.5) { pos.x = 37.5; this.velocity.x = -Math.abs(this.velocity.x) * 0.5; }
    if (pos.x < -37.5) { pos.x = -37.5; this.velocity.x = Math.abs(this.velocity.x) * 0.5; }
    if (pos.z > 47.5) { pos.z = 47.5; this.velocity.z = -Math.abs(this.velocity.z) * 0.5; }
    // Okul binasının ön duvarı
    if (pos.z < 4.6) { pos.z = 4.6; this.velocity.z = Math.abs(this.velocity.z) * 0.5; }
  }

  /**
   * SONUÇ
   */
  score() {
    const shot = this.shot;
    const rim = this.court.rimCenter;
    const pos = this.ball.position;
    shot.scored = true;

    // File topu yavaşlatıp ortalar
    pos.x = THREE.MathUtils.lerp(pos.x, rim.x, 0.6);
    pos.z = THREE.MathUtils.lerp(pos.z, rim.z, 0.6);
    this.velocity.x *= 0.2;
    this.velocity.z *= 0.2;
    this.velocity.y = Math.min(this.velocity.y * 0.5, -1.2);
    this.netWobble = 1;
    soundEngine.playSwish();

    const stats = this.stats;
    stats.points += shot.points;
    stats.total += shot.points;
    stats.made++;
    stats.streak++;
    const newRecord = stats.streak > stats.best;
    if (newRecord) stats.best = stats.streak;

    const swish = !shot.touchedRim && !shot.touchedBoard;
    const bank = shot.touchedBoard && !shot.touchedRim;
    const title = swish ? `SWISH! +${shot.points}` : bank ? `Panyadan! +${shot.points}` : `Çemberden girdi! +${shot.points}`;
    let sub = shot.perfect ? 'Mükemmel bırakış' : shot.points === 3 ? 'Üç sayı çizgisinin dışından' : 'Güzel atış';
    if (newRecord && stats.streak > 1) sub = `Yeni rekor seri: ${stats.streak}`;
    else if (stats.streak >= 3) sub = `${stats.streak} atışlık seri!`;
    this.showCallout(title, sub, 'ok');

    this.player.triggerCheer();
    this.resolve();
    this.gameplay.persistProgress();
  }

  resolveMiss() {
    const shot = this.shot;
    this.stats.streak = 0;

    let title;
    let sub = '';
    if (shot.touchedRim) {
      title = 'Çemberden sekti';
    } else if (shot.touchedBoard) {
      title = 'Panyadan döndü';
    } else if (!shot.inZone) {
      title = shot.dp < 0 ? 'Kısa kaldı' : 'Uzun gitti';
      sub = shot.dp < 0 ? 'Biraz daha geç bırak' : 'Biraz daha erken bırak';
    } else {
      title = 'Az farkla kaçtı';
    }
    if (!sub) sub = shot.inZone ? 'Bırakış iyiydi, tekrar dene' : 'Yeşil bölgede bırakmayı dene';
    this.showCallout(title, sub, 'miss');
    this.resolve();
  }

  resolve() {
    this.shot.resolved = true;
    this.shot.resolvedAt = this.flightTime;
    this.renderStats();
  }

  /**
   * TOPUN GERİ DÖNÜŞÜ
   */
  startReturn(toPlayer) {
    this.returnState = {
      from: this.ball.position.clone(),
      t: 0,
      toPlayer
    };
    this.ballState = 'returning';
    this.velocity.set(0, 0, 0);
  }

  updateReturn(delta, controls) {
    const state = this.returnState;
    if (state.toPlayer && !this.inGame) {
      // Dönüş sırasında sahadan çıkıldı: hedef topun yeri
      state.toPlayer = false;
      state.from.copy(this.ball.position);
      state.t = 0;
    }

    state.t = Math.min(1, state.t + delta / RETURN_DURATION);
    const ease = state.t * state.t * (3 - 2 * state.t);
    const target = state.toPlayer
      ? new THREE.Vector3(
        this.player.position.x + Math.sin(this.player.rotation) * 0.42,
        this.player.position.y + 1.15,
        this.player.position.z + Math.cos(this.player.rotation) * 0.42)
      : this.court.restPosition;

    this.ball.position.lerpVectors(state.from, target, ease);
    this.ball.position.y += Math.sin(Math.PI * state.t) * 1.2;

    if (state.t >= 1) {
      if (state.toPlayer) {
        this.ballState = 'held';
        this.awaitRelease = !!controls?.interactHeld;
      } else {
        this.ballState = 'rest';
        this.ball.position.copy(this.court.restPosition);
      }
      this.returnState = null;
    }
  }

  /**
   * ARAYÜZ
   */
  renderMeter() {
    const distance = this.distanceToRim();
    const points = distance >= this.court.threePointRadius ? 3 : 2;
    const zone = this.zoneWidth(distance);
    this.shotTypeEl.textContent = `${points} sayı · ${distance.toFixed(1)} m`;
    this.shotTypeEl.classList.toggle('three', points === 3);

    this.meterZone.style.left = `${(PERFECT_POWER - zone / 2) * 100}%`;
    this.meterZone.style.width = `${zone * 100}%`;
    const shown = this.charging ? this.power : 0;
    this.meterFill.style.width = `${shown * 100}%`;
    this.meterNeedle.style.left = `${shown * 100}%`;
    this.meterFill.classList.toggle('in-zone', this.charging && Math.abs(this.power - PERFECT_POWER) <= zone / 2);

    const help = this.ballState === 'flying' || this.ballState === 'returning'
      ? 'Top havada…'
      : this.charging
        ? 'Yeşil bölgede bırak!'
        : '[E] veya ⚡ basılı tut, yeşil bölgede bırak · [Q] topu bırak';
    if (this.helpEl.textContent !== help) this.helpEl.textContent = help;
  }

  renderStats() {
    const s = this.stats;
    document.getElementById('basket-points').textContent = s.points;
    document.getElementById('basket-made').textContent = `${s.made}/${s.attempts}`;
    document.getElementById('basket-streak').textContent = s.streak;
    document.getElementById('basket-best').textContent = s.best;
  }

  showCallout(title, sub, kind) {
    const el = this.calloutEl;
    el.replaceChildren();
    const strong = document.createElement('strong');
    strong.textContent = title;
    const span = document.createElement('span');
    span.textContent = sub;
    el.append(strong, span);
    el.className = `basket-callout ${kind}`;
    el.hidden = false;
    // Animasyonu yeniden başlat
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(this.calloutTimer);
    this.calloutTimer = setTimeout(() => { el.hidden = true; }, 1700);
  }

  playBounce(minGap) {
    if (this.clock - this.lastBounceSound < minGap) return;
    this.lastBounceSound = this.clock;
    soundEngine.playBasketballBounce();
  }
}
