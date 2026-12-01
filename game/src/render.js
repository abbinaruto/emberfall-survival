// EMBERFALL — render.js: every pixel is drawn in code.
// Terrain, resources, buildings, creatures, the player, night lighting with
// fire glow, weather, the HUD (bars, day dial, hotbar, inventory, quests,
// build/craft menus) and the title / pause / game-over / win screens.
'use strict';

/* global CFG, ITEMS, SOURCES, RECIPES, BUILDINGS, HOTBAR, BIOMES, QUESTS,
   phaseOf, clockString, biomeAtPx, hash2, fbm2, clamp, lerp, dist */

const Render = {
  _light: null,

  draw(S, canvas) {
    const ctx = canvas.getContext('2d');
    const W = CFG.canvasW, H = CFG.canvasH;
    ctx.clearRect(0, 0, W, H);
    if (!S) return;
    if (S.mode === 'title') { this.drawTitle(S, ctx); return; }

    const camX = S.cam.x, camY = S.cam.y;
    ctx.save();
    ctx.translate(-camX, -camY);
    this.drawTerrain(S, ctx);
    this.drawBuildings(S, ctx);
    this.drawResources(S, ctx);
    this.drawRabbits(S, ctx);
    this.drawWolves(S, ctx);
    this.drawPlayer(S, ctx);
    this.drawParticles(S, ctx);
    ctx.restore();

    this.drawLighting(S, ctx);
    this.drawWeather(S, ctx);
    this.drawHUD(S, ctx);
    if (S.buildMenu) this.drawBuildMenu(S, ctx);
    if (S.craftMenu) this.drawCraftMenu(S, ctx);
    this.drawToasts(S, ctx);
    if (S.sleeping) {
      ctx.fillStyle = 'rgba(4,4,14,' + clamp(S.sleepFade, 0, 1) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    if (S.mode === 'pause') this.drawPause(S, ctx);
    if (S.mode === 'over') this.drawGameOver(S, ctx);
    if (S.mode === 'win') this.drawWin(S, ctx);
    this.updateStatus(S);
  },

  // ---- world ----
  drawTerrain(S, ctx) {
    const t = CFG.tile;
    const x0 = Math.max(0, Math.floor(S.cam.x / t)), x1 = Math.min(S.world.W - 1, Math.ceil((S.cam.x + CFG.canvasW) / t));
    const y0 = Math.max(0, Math.floor(S.cam.y / t)), y1 = Math.min(S.world.H - 1, Math.ceil((S.cam.y + CFG.canvasH) / t));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const tile = S.world.tiles[y * S.world.W + x];
        const px = x * t, py = y * t;
        if (tile.water) {
          const wob = Math.sin((S.elapsed || 0) * 1.4 + x * 0.8 + y * 0.6) * 6;
          ctx.fillStyle = '#3f6d80';
          ctx.fillRect(px, py, t, t);
          ctx.fillStyle = '#54869b';
          ctx.fillRect(px + 6, py + 10 + wob * 0.3, t - 12, 3);
          ctx.fillRect(px + 10, py + 30 - wob * 0.3, t - 20, 3);
          continue;
        }
        const cols = BIOMES[tile.biome].ground;
        ctx.fillStyle = cols[tile.ground];
        ctx.fillRect(px, py, t, t);
        // Speckles for texture.
        const h = hash2(x, y, S.seed + 51);
        if (h > 0.55) {
          ctx.fillStyle = 'rgba(0,0,0,0.10)';
          ctx.fillRect(px + (h * 37) % 34, py + (h * 53) % 34, 5, 3);
        }
        if (tile.biome === 'crater') {
          ctx.fillStyle = 'rgba(255,120,40,0.10)';
          ctx.beginPath();
          ctx.arc(px + t / 2, py + t / 2, 6 + h * 8, 0, Math.PI * 2);
          ctx.fill();
        }
        if (tile.biome === 'meadow' && h > 0.8) {
          // Wildflowers.
          ctx.fillStyle = h > 0.9 ? '#e8d44d' : '#d64570';
          ctx.fillRect(px + 12 + (h * 20) % 20, py + 12 + (h * 29) % 20, 3, 3);
        }
      }
    }
  },

  drawResources(S, ctx) {
    const now = S.elapsed || 0;
    for (const r of S.world.resources) {
      if (r.hits <= 0) continue;
      if (r.x < S.cam.x - 80 || r.x > S.cam.x + CFG.canvasW + 80) continue;
      if (r.y < S.cam.y - 80 || r.y > S.cam.y + CFG.canvasH + 80) continue;
      const sway = Math.sin(now * 0.9 + r.sway) * 2;
      const hpFrac = r.hits / r.maxHits;
      ctx.save();
      ctx.translate(r.x, r.y);
      if (r.type === 'pine') {
        ctx.fillStyle = '#6b4a2a';
        ctx.fillRect(-4, -2, 8, 16);
        ctx.fillStyle = hpFrac > 0.5 ? '#2f6b34' : '#3a7a3e';
        ctx.beginPath();
        ctx.moveTo(-20 + sway, 2); ctx.lineTo(0, -34); ctx.lineTo(20 + sway, 2);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#357a3a';
        ctx.beginPath();
        ctx.moveTo(-15 + sway, -12); ctx.lineTo(0, -44); ctx.lineTo(15 + sway, -12);
        ctx.closePath(); ctx.fill();
      } else if (r.type === 'rock') {
        ctx.fillStyle = '#8b939e';
        ctx.beginPath();
        ctx.moveTo(-18, 8); ctx.lineTo(-12, -14); ctx.lineTo(6, -18); ctx.lineTo(18, 4); ctx.lineTo(10, 10);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#a8b0ba';
        ctx.beginPath();
        ctx.moveTo(-12, -14); ctx.lineTo(6, -18); ctx.lineTo(10, -6); ctx.lineTo(-4, -4);
        ctx.closePath(); ctx.fill();
      } else if (r.type === 'bush') {
        ctx.fillStyle = '#3f6b34';
        ctx.beginPath(); ctx.arc(-6, 0, 12, 0, Math.PI * 2); ctx.arc(8, -4, 11, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#d64570';
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.arc(-12 + i * 6 + sway * 0.3, -6 + (i % 2) * 8, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (r.type === 'herb') {
        ctx.strokeStyle = '#7bc96f';
        ctx.lineWidth = 3;
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(i * 7, 8);
          ctx.quadraticCurveTo(i * 7 + sway, -6, i * 9 + sway, -14);
          ctx.stroke();
        }
        ctx.fillStyle = '#c9f2b8';
        ctx.beginPath(); ctx.arc(0, -14, 3, 0, Math.PI * 2); ctx.fill();
      } else if (r.type === 'log') {
        ctx.fillStyle = '#8a6a42';
        ctx.fillRect(-22, -7, 44, 14);
        ctx.fillStyle = '#a8845a';
        ctx.beginPath(); ctx.arc(22, 0, 7, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(22, 0, 4, 0, Math.PI * 2); ctx.stroke();
      } else if (r.type === 'shroom') {
        ctx.fillStyle = '#e8e4d8';
        ctx.fillRect(-2, -4, 4, 12);
        ctx.fillStyle = '#8f7bd8';
        ctx.beginPath(); ctx.arc(0, -6, 10, Math.PI, 0); ctx.fill();
        ctx.fillStyle = '#c9b8ff';
        ctx.fillRect(-6, -12, 3, 3); ctx.fillRect(3, -10, 3, 3);
      }
      ctx.restore();
      // Damage ticks.
      if (hpFrac < 1) {
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(r.x - 14, r.y - 52, 28, 5);
        ctx.fillStyle = '#ffd76a';
        ctx.fillRect(r.x - 14, r.y - 52, 28 * hpFrac, 5);
      }
    }
  },

  drawBuildings(S, ctx) {
    for (const b of S.buildings) {
      ctx.save();
      ctx.translate(b.x, b.y);
      if (b.id === 'campfire') {
        ctx.fillStyle = '#7a7d84';
        ctx.beginPath(); ctx.arc(-10, 6, 7, 0, Math.PI * 2); ctx.arc(10, 6, 7, 0, Math.PI * 2); ctx.arc(0, 10, 7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#8a6a42';
        ctx.fillRect(-16, 2, 32, 4);
        ctx.fillRect(-14, -2, 30, 4);
        const fl = 1 + Math.sin((S.elapsed || 0) * 9 + b.x) * 0.15;
        ctx.fillStyle = '#ff7a2a';
        ctx.beginPath(); ctx.moveTo(-9, 4); ctx.quadraticCurveTo(-14, -16 * fl, 0, -26 * fl); ctx.quadraticCurveTo(14, -16 * fl, 9, 4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffd76a';
        ctx.beginPath(); ctx.moveTo(-5, 4); ctx.quadraticCurveTo(-7, -8 * fl, 0, -14 * fl); ctx.quadraticCurveTo(7, -8 * fl, 5, 4); ctx.closePath(); ctx.fill();
      } else if (b.id === 'shelter') {
        ctx.fillStyle = '#8a6a42';
        ctx.beginPath(); ctx.moveTo(-30, 14); ctx.lineTo(0, -26); ctx.lineTo(30, 14); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#a8845a';
        ctx.beginPath(); ctx.moveTo(-22, 14); ctx.lineTo(0, -18); ctx.lineTo(22, 14); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#2a1f14';
        ctx.beginPath(); ctx.moveTo(-10, 14); ctx.lineTo(0, -4); ctx.lineTo(10, 14); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#7bc96f';
        ctx.fillRect(-30, 14, 60, 4);
      } else if (b.id === 'wall') {
        ctx.fillStyle = '#8a6a42';
        ctx.fillRect(-20, -16, 40, 32);
        ctx.fillStyle = '#a8845a';
        for (let i = -1; i <= 1; i++) ctx.fillRect(i * 13 - 3, -16, 6, 32);
        ctx.fillStyle = '#6b4a2a';
        ctx.fillRect(-20, -16, 40, 5);
      } else if (b.id === 'trap') {
        ctx.fillStyle = '#5e4a3a';
        ctx.fillRect(-18, -14, 36, 28);
        ctx.fillStyle = '#d8d4c8';
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath(); ctx.moveTo(i * 12 - 3, 8); ctx.lineTo(i * 12, -12); ctx.lineTo(i * 12 + 3, 8); ctx.closePath(); ctx.fill();
        }
      } else if (b.id === 'workbench') {
        ctx.fillStyle = '#6b4a2a';
        ctx.fillRect(-22, -6, 44, 10);
        ctx.fillRect(-18, 4, 5, 12); ctx.fillRect(13, 4, 5, 12);
        ctx.fillStyle = '#c9a35c';
        ctx.fillRect(-14, -14, 10, 6);
        ctx.fillStyle = '#9aa0a8';
        ctx.fillRect(6, -14, 12, 6);
      } else if (b.id === 'torchpost') {
        ctx.fillStyle = '#6b4a2a';
        ctx.fillRect(-3, -6, 6, 22);
        ctx.fillStyle = '#ff7a2a';
        ctx.beginPath(); ctx.arc(0, -10, 6 + Math.sin((S.elapsed || 0) * 8) * 1.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffd76a';
        ctx.beginPath(); ctx.arc(0, -10, 3, 0, Math.PI * 2); ctx.fill();
      } else if (b.id === 'bedroll2') {
        ctx.fillStyle = '#6b4a2a';
        ctx.fillRect(-20, -14, 4, 28); ctx.fillRect(16, -14, 4, 28);
        ctx.strokeStyle = '#cbb37a'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-16, -8); ctx.lineTo(16, -8); ctx.moveTo(-16, 4); ctx.lineTo(16, 4); ctx.stroke();
        ctx.fillStyle = '#7bc96f';
        ctx.fillRect(-12, -14, 5, 8); ctx.fillRect(2, -2, 5, 8);
      }
      ctx.restore();
      if (b.hp < 60 && b.id !== 'campfire') {
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(b.x - 16, b.y - 34, 32, 4);
        ctx.fillStyle = '#ff8a6a';
        ctx.fillRect(b.x - 16, b.y - 34, 32 * (b.hp / 120), 4);
      }
    }
    // Build ghost.
    if (S.buildMenu && window.EmberfallBuildGhost) {
      const g = window.EmberfallBuildGhost();
      if (g) {
        ctx.save();
        ctx.globalAlpha = 0.65;
        ctx.fillStyle = g.ok ? '#9fe08a' : '#ff6a5e';
        ctx.fillRect(g.x - 20, g.y - 20, 40, 40);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = g.ok ? '#9fe08a' : '#ff6a5e';
        ctx.lineWidth = 2;
        ctx.strokeRect(g.x - 20, g.y - 20, 40, 40);
        ctx.restore();
      }
    }
  },

  drawRabbits(S, ctx) {
    for (const r of S.rabbits) {
      if (r.hp <= 0) continue;
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.fillStyle = '#c9b8a3';
      ctx.beginPath(); ctx.ellipse(0, 0, 11, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(9, -4, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(6, -16, 3, 10);
      ctx.fillRect(10, -16, 3, 10);
      ctx.fillStyle = '#2a2a2a';
      ctx.beginPath(); ctx.arc(11, -5, 1.4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  },

  drawWolves(S, ctx) {
    for (const w of S.wolves) {
      if (w.hp <= 0) continue;
      // A faint red rim so a wolf reads even in the dark.
      ctx.fillStyle = 'rgba(255,70,50,0.14)';
      ctx.beginPath(); ctx.arc(w.x, w.y, 32, 0, Math.PI * 2); ctx.fill();
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.rotate(w.dir);
      ctx.fillStyle = '#5a5f6b';
      ctx.beginPath(); ctx.ellipse(0, 0, 22, 12, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-22, 0, 10, 5, 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(20, 0, 9, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(16, -8); ctx.lineTo(19, -17); ctx.lineTo(23, -8); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(22, -6); ctx.lineTo(26, -14); ctx.lineTo(28, -5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3a3e48';
      ctx.beginPath(); ctx.moveTo(26, -4); ctx.lineTo(36, 0); ctx.lineTo(26, 4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff3b30';
      ctx.beginPath(); ctx.arc(22, -3, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      // HP pips.
      ctx.fillStyle = '#ff6a5e';
      for (let i = 0; i < w.hp; i++) ctx.fillRect(w.x - 12 + i * 9, w.y - 30, 7, 4);
    }
  },

  drawPlayer(S, ctx) {
    const p = S.player;
    ctx.save();
    ctx.translate(p.x, p.y);
    // Torch glow handled by lighting; draw the torch in hand.
    ctx.rotate(p.dir + Math.PI / 2);
    if (p.hurtFlash > 0) ctx.globalAlpha = 0.6 + 0.4 * Math.sin(p.hurtFlash * 40);
    // Cloak.
    ctx.fillStyle = '#2e5d4f';
    ctx.beginPath(); ctx.moveTo(-13, 10); ctx.quadraticCurveTo(-15, -8, 0, -14); ctx.quadraticCurveTo(15, -8, 13, 10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#24473d';
    ctx.fillRect(-13, 6, 26, 6);
    // Hood + face.
    ctx.fillStyle = '#2e5d4f';
    ctx.beginPath(); ctx.arc(0, -6, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8c39a';
    ctx.beginPath(); ctx.arc(0, -4, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2a2a2a';
    ctx.beginPath(); ctx.arc(-2.4, -5, 1.2, 0, Math.PI * 2); ctx.arc(2.4, -5, 1.2, 0, Math.PI * 2); ctx.fill();
    // Axe swing arc.
    if (p.swing > 0) {
      ctx.rotate(-p.dir - Math.PI / 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 34, p.dir - 1.1, p.dir + 0.4); ctx.stroke();
      ctx.fillStyle = '#c9a35c';
      ctx.fillRect(30, -3, 16, 5);
      ctx.fillStyle = '#d8d4c8';
      ctx.fillRect(44, -7, 8, 12);
    } else if (S.inv.axe > 0) {
      ctx.rotate(-p.dir - Math.PI / 2);
      ctx.fillStyle = '#8a6a42';
      ctx.fillRect(14, -2, 12, 4);
      ctx.fillStyle = '#d8d4c8';
      ctx.fillRect(24, -5, 6, 10);
    }
    ctx.restore();
    // Gather progress ring.
    if (S.gather) {
      const g = S.gather;
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(g.res.x, g.res.y - 40, 14, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#ffd76a';
      ctx.beginPath(); ctx.arc(g.res.x, g.res.y - 40, 14, -Math.PI / 2, -Math.PI / 2 + g.progress * Math.PI * 2); ctx.stroke();
    }
    // Torch flame in hand.
    if (p.torchLit && (S.inv.torch || 0) > 0) {
      const fx = p.x + Math.cos(p.dir + 0.9) * 18, fy = p.y + Math.sin(p.dir + 0.9) * 18;
      ctx.fillStyle = '#ff7a2a';
      ctx.beginPath(); ctx.arc(fx, fy, 5 + Math.sin((S.elapsed || 0) * 10) * 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd76a';
      ctx.beginPath(); ctx.arc(fx, fy, 2.5, 0, Math.PI * 2); ctx.fill();
    }
  },

  drawParticles(S, ctx) {
    for (const pt of S.particles) {
      const a = 1 - pt.t / pt.life;
      if (pt.kind === 'text') {
        ctx.globalAlpha = a;
        ctx.font = 'bold 15px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = pt.color;
        ctx.fillText(pt.text, pt.x, pt.y - pt.t * 34);
        ctx.globalAlpha = 1;
      } else if (pt.kind === 'chips') {
        ctx.globalAlpha = a;
        ctx.fillStyle = '#c9a35c';
        for (let i = 0; i < 6; i++) {
          ctx.fillRect(pt.x + Math.sin(i * 2.4) * pt.t * 30, pt.y + Math.cos(i * 1.7) * pt.t * 24, 3, 3);
        }
        ctx.globalAlpha = 1;
      } else if (pt.kind === 'ember') {
        ctx.globalAlpha = a;
        ctx.fillStyle = '#ffb03c';
        ctx.beginPath(); ctx.arc(pt.x, pt.y - pt.t * 60, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      } else if (pt.kind === 'ring') {
        ctx.globalAlpha = a;
        ctx.strokeStyle = '#9fe08a';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 10 + pt.t * 60, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  },

  // ---- night lighting: darkness with holes cut around every light ----
  drawLighting(S, ctx) {
    const ph = phaseOf(S.time);
    let dark = 0;
    if (ph === 'dusk') dark = 0.28;
    else if (ph === 'night') dark = 0.55;
    else if (ph === 'dawn') dark = 0.12;
    if (dark <= 0) return;
    if (!this._light) {
      this._light = document.createElement('canvas');
      this._light.width = CFG.canvasW; this._light.height = CFG.canvasH;
    }
    const lc = this._light.getContext('2d');
    lc.clearRect(0, 0, CFG.canvasW, CFG.canvasH);
    lc.fillStyle = 'rgba(6,8,28,' + dark + ')';
    lc.fillRect(0, 0, CFG.canvasW, CFG.canvasH);
    lc.globalCompositeOperation = 'destination-out';
    const hole = (wx, wy, r, strength) => {
      const sx = wx - S.cam.x, sy = wy - S.cam.y;
      if (sx < -r || sx > CFG.canvasW + r || sy < -r || sy > CFG.canvasH + r) return;
      const g = lc.createRadialGradient(sx, sy, 0, sx, sy, r);
      g.addColorStop(0, 'rgba(0,0,0,' + strength + ')');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lc.fillStyle = g;
      lc.beginPath(); lc.arc(sx, sy, r, 0, Math.PI * 2); lc.fill();
    };
    for (const b of S.buildings) {
      if (b.id === 'campfire') hole(b.x, b.y, CFG.fireRadius + 40, 0.95);
      if (b.id === 'torchpost') hole(b.x, b.y, CFG.torchRadius + 20, 0.9);
    }
    if (S.player.torchLit && (S.inv.torch || 0) > 0) hole(S.player.x, S.player.y, CFG.torchRadius + 30, 0.9);
    hole(S.player.x, S.player.y, 90, 0.55); // the player is always faintly lit
    lc.globalCompositeOperation = 'source-over';
    ctx.drawImage(this._light, 0, 0);
  },

  drawWeather(S, ctx) {
    if (S.weather.rain <= 0) return;
    ctx.strokeStyle = 'rgba(180,200,230,0.45)';
    ctx.lineWidth = 1.5;
    const n = Math.floor(S.weather.rain * 90);
    for (let i = 0; i < n; i++) {
      const x = (hash2(i, 7, S.seed) * CFG.canvasW + (S.elapsed || 0) * 120) % CFG.canvasW;
      const y = (hash2(i, 13, S.seed) * CFG.canvasH + (S.elapsed || 0) * 520) % CFG.canvasH;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 14); ctx.stroke();
    }
  },

  // ---- HUD ----
  bar(ctx, x, y, w, label, frac, color, text) {
    ctx.fillStyle = 'rgba(8,10,16,0.62)';
    ctx.fillRect(x, y, w, 20);
    ctx.fillStyle = color;
    ctx.fillRect(x + 2, y + 2, (w - 4) * clamp(frac, 0, 1), 16);
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff';
    ctx.fillText(label, x + 6, y + 14);
    ctx.textAlign = 'right';
    ctx.fillText(text, x + w - 6, y + 14);
    ctx.textAlign = 'left';
  },

  drawHUD(S, ctx) {
    const W = CFG.canvasW;
    // Stat bars, top-left.
    const st = S.stats;
    this.bar(ctx, 14, 14, 250, 'HEALTH', st.health / 100, '#e0483e', Math.round(st.health) + '');
    this.bar(ctx, 14, 38, 250, 'HUNGER', st.hunger / 100, '#e08a3c', Math.round(st.hunger) + '');
    this.bar(ctx, 14, 62, 250, 'WARMTH', st.warmth / 100, '#4a90d8', Math.round(st.warmth) + '');
    this.bar(ctx, 14, 86, 250, 'STAMINA', st.stamina / 100, '#7bc96f', Math.round(st.stamina) + '');
    // Day dial, top-centre. The sun/moon is drawn, never a glyph (fonts vary).
    const ph = phaseOf(S.time);
    ctx.fillStyle = 'rgba(8,10,16,0.62)';
    ctx.fillRect(W / 2 - 190, 12, 380, 46);
    ctx.fillStyle = ph === 'night' ? '#d8dcff' : ph === 'dusk' ? '#ff9a5e' : ph === 'dawn' ? '#ffb08a' : '#ffd76a';
    ctx.beginPath(); ctx.arc(W / 2 - 158, 35, 9, 0, Math.PI * 2); ctx.fill();
    if (ph === 'night') { ctx.fillStyle = 'rgba(8,10,16,0.9)'; ctx.beginPath(); ctx.arc(W / 2 - 154, 32, 7, 0, Math.PI * 2); ctx.fill(); }
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText('DAY ' + S.day + '  ·  ' + clockString(S.time) + '  ·  ' + phaseLabel(S.time), W / 2 + 12, 34);
    ctx.font = '13px sans-serif';
    ctx.fillStyle = '#cfe8b0';
    const biome = BIOMES[biomeAtPx(S.world, S.player.x, S.player.y)].name;
    const weather = S.weather.storm ? ' · Storm' : S.weather.rain > 0 ? ' · Rain' : '';
    ctx.fillText(biome + weather + '  ·  ' + S.packName + ' prowls at night', W / 2, 52);
    // Score, top-right.
    ctx.textAlign = 'right';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillStyle = '#ffd76a';
    ctx.fillText('SCORE ' + S.score, W - 16, 32);
    ctx.font = '13px sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('Days survived: ' + (S.day - 1) + '   Best: ' + S.bestDays + '   Wolves driven off: ' + S.kills, W - 16, 52);
    ctx.fillText('Gathered ' + S.gathered + ' · Crafted ' + S.crafted + ' · Built ' + S.built, W - 16, 70);
    ctx.textAlign = 'left';

    // Quests, left edge.
    ctx.fillStyle = 'rgba(8,10,16,0.55)';
    ctx.fillRect(14, 122, 250, 22 + S.quests.filter((q) => !q.done).slice(0, 4).length * 20);
    ctx.font = 'bold 13px sans-serif';
    ctx.fillStyle = '#ffd76a';
    ctx.fillText('QUESTS  (' + S.quests.filter((q) => q.done).length + '/' + S.quests.length + ')', 22, 138);
    ctx.font = '13px sans-serif';
    let qy = 158;
    for (const q of S.quests.filter((x) => !x.done).slice(0, 4)) {
      ctx.fillStyle = '#fff';
      ctx.fillText('○  ' + q.text, 22, qy);
      qy += 20;
    }

    // Inventory, right edge.
    if (S.showInv) {
      const items = Object.keys(ITEMS).filter((k) => (S.inv[k] || 0) > 0);
      const h = 30 + items.length * 22;
      ctx.fillStyle = 'rgba(8,10,16,0.62)';
      ctx.fillRect(W - 214, 96, 200, h);
      ctx.font = 'bold 13px sans-serif';
      ctx.fillStyle = '#ffd76a';
      ctx.fillText('INVENTORY  [I]', W - 206, 116);
      ctx.font = '13px sans-serif';
      let iy = 138;
      for (const k of items) {
        this.drawItemIcon(ctx, k, W - 206, iy - 11, 15);
        ctx.fillStyle = '#fff';
        ctx.fillText(ITEMS[k].name, W - 186, iy);
        ctx.textAlign = 'right';
        ctx.fillText('x' + S.inv[k], W - 24, iy);
        ctx.textAlign = 'left';
        iy += 22;
      }
    }

    // Hotbar, bottom-centre.
    const slot = 58, gap = 8;
    const total = HOTBAR.length * slot + (HOTBAR.length - 1) * gap;
    let hx = W / 2 - total / 2;
    const hy = CFG.canvasH - slot - 14;
    for (let i = 0; i < HOTBAR.length; i++) {
      const id = HOTBAR[i];
      ctx.fillStyle = i === S.hotbarSel ? 'rgba(255,215,106,0.85)' : 'rgba(8,10,16,0.66)';
      ctx.fillRect(hx, hy, slot, slot);
      ctx.strokeStyle = i === S.hotbarSel ? '#ffd76a' : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      ctx.strokeRect(hx + 1, hy + 1, slot - 2, slot - 2);
      this.drawItemIcon(ctx, id, hx + 9, hy + 8, 40);
      ctx.font = 'bold 11px sans-serif';
      ctx.fillStyle = '#fff';
      ctx.fillText(String(i + 1), hx + 5, hy + 14);
      ctx.textAlign = 'right';
      const n = S.inv[id] || 0;
      ctx.fillText(n > 0 ? 'x' + n : '—', hx + slot - 6, hy + slot - 6);
      ctx.textAlign = 'left';
      hx += slot + gap;
    }
    // Controls hint, bottom-left.
    ctx.font = '12px sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText('WASD move · E gather · Space swing · 1-5 use · B build · C craft · P pause · M mute', 14, CFG.canvasH - 18);
    // Low-stat warnings.
    if (st.health < 30) this.flashText(ctx, 'LOW HEALTH — eat or bandage!', '#ff6a5e', 120);
    else if (st.hunger < 20) this.flashText(ctx, 'STARVING — eat something!', '#ff9a3c', 120);
    else if (st.warmth < 20 && phaseOf(S.time) === 'night') this.flashText(ctx, 'FREEZING — get to the fire!', '#6ab8ff', 120);
    // Context prompt.
    const near = this.nearestPrompt(S);
    if (near) {
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffe9b0';
      ctx.fillText(near, W / 2, CFG.canvasH - 96);
      ctx.textAlign = 'left';
    }
  },

  flashText(ctx, text, color, y) {
    if (Math.floor((S.elapsed || 0) * 2) % 2 === 0) return;
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    ctx.fillText(text, CFG.canvasW / 2, y);
    ctx.textAlign = 'left';
  },

  nearestPrompt(S) {
    const shelter = S.buildings.find((b) => b.id === 'shelter' && dist(S.player.x, S.player.y, b.x, b.y) < 90);
    if (shelter && phaseOf(S.time) === 'night') return 'Press E to sleep in the shelter until dawn';
    const res = S.world.resources.find((r) => r.hits > 0 && dist(S.player.x, S.player.y, r.x, r.y) < CFG.gatherRange);
    if (res) return 'Hold E to gather ' + SOURCES[res.type].name + '  ·  or swing with Space';
    return null;
  },

  drawItemIcon(ctx, id, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    const u = s / 40;
    ctx.scale(u, u);
    if (id === 'wood') { ctx.fillStyle = '#8a6a42'; ctx.fillRect(4, 14, 32, 12); ctx.fillStyle = '#a8845a'; ctx.beginPath(); ctx.arc(36, 20, 6, 0, Math.PI * 2); ctx.fill(); }
    else if (id === 'stone') { ctx.fillStyle = '#8b939e'; ctx.beginPath(); ctx.moveTo(6, 30); ctx.lineTo(12, 10); ctx.lineTo(28, 8); ctx.lineTo(34, 28); ctx.closePath(); ctx.fill(); }
    else if (id === 'flint') { ctx.fillStyle = '#6b7280'; ctx.beginPath(); ctx.moveTo(20, 6); ctx.lineTo(32, 20); ctx.lineTo(20, 34); ctx.lineTo(8, 20); ctx.closePath(); ctx.fill(); }
    else if (id === 'berries') { ctx.fillStyle = '#d64570'; [[14, 16], [26, 14], [20, 26]].forEach(([a, b]) => { ctx.beginPath(); ctx.arc(a, b, 6, 0, Math.PI * 2); ctx.fill(); }); }
    else if (id === 'herbs') { ctx.strokeStyle = '#7bc96f'; ctx.lineWidth = 3; [[12, 30, 10, 12], [20, 30, 20, 8], [28, 30, 30, 12]].forEach(([a, b, c, d]) => { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); }); }
    else if (id === 'fiber') { ctx.strokeStyle = '#d8c27a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(8, 30); ctx.quadraticCurveTo(20, 8, 32, 30); ctx.moveTo(8, 22); ctx.quadraticCurveTo(20, 6, 32, 22); ctx.stroke(); }
    else if (id === 'meat') { ctx.fillStyle = '#c96a5e'; ctx.beginPath(); ctx.ellipse(20, 22, 11, 8, 0.4, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#e8e4d8'; ctx.beginPath(); ctx.arc(30, 12, 3, 0, Math.PI * 2); ctx.arc(33, 15, 3, 0, Math.PI * 2); ctx.fill(); }
    else if (id === 'cooked') { ctx.fillStyle = '#e08a3c'; ctx.beginPath(); ctx.ellipse(20, 22, 11, 8, 0.4, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#8a6a42'; ctx.fillRect(28, 8, 4, 10); }
    else if (id === 'axe') { ctx.fillStyle = '#8a6a42'; ctx.fillRect(18, 10, 4, 24); ctx.fillStyle = '#d8d4c8'; ctx.beginPath(); ctx.arc(20, 12, 9, Math.PI, 0); ctx.fill(); }
    else if (id === 'torch') { ctx.fillStyle = '#8a6a42'; ctx.fillRect(18, 16, 4, 18); ctx.fillStyle = '#ff7a2a'; ctx.beginPath(); ctx.arc(20, 12, 8, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(20, 12, 4, 0, Math.PI * 2); ctx.fill(); }
    else if (id === 'bandage') { ctx.fillStyle = '#e8e4d8'; ctx.fillRect(8, 14, 24, 12); ctx.fillStyle = '#e0483e'; ctx.fillRect(18, 16, 4, 8); ctx.fillRect(16, 18, 8, 4); }
    else if (id === 'rope') { ctx.strokeStyle = '#cbb37a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(20, 20, 11, 0, Math.PI * 1.6); ctx.stroke(); }
    else if (id === 'bedroll') { ctx.fillStyle = '#7a5a8a'; ctx.fillRect(8, 14, 24, 12); ctx.fillStyle = '#9a7aba'; ctx.fillRect(8, 14, 24, 4); }
    ctx.restore();
  },

  drawBuildMenu(S, ctx) {
    const W = CFG.canvasW;
    const rows = BUILDINGS.length;
    const panelH = 56 + rows * 30;
    const y0 = CFG.canvasH - panelH - 84;
    ctx.fillStyle = 'rgba(8,10,16,0.82)';
    ctx.fillRect(W / 2 - 330, y0, 660, panelH);
    ctx.font = 'bold 16px sans-serif';
    ctx.fillStyle = '#ffd76a';
    ctx.textAlign = 'center';
    ctx.fillText('BUILD  —  press 1-' + rows + ' to pick, Enter or click to place, B / Esc to close', W / 2, y0 + 24);
    ctx.textAlign = 'left';
    ctx.font = '14px sans-serif';
    BUILDINGS.forEach((b, i) => {
      const y = y0 + 46 + i * 30;
      if (i === S.buildSel) { ctx.fillStyle = 'rgba(255,215,106,0.25)'; ctx.fillRect(W / 2 - 320, y - 18, 640, 26); }
      const afford = Object.keys(b.cost).every((k) => (S.inv[k] || 0) >= b.cost[k]);
      ctx.fillStyle = afford ? '#fff' : '#ff9a8a';
      ctx.fillText((i + 1) + '. ' + b.name, W / 2 - 310, y);
      ctx.fillStyle = '#cfe8b0';
      ctx.fillText(b.desc, W / 2 - 140, y);
      ctx.textAlign = 'right';
      ctx.fillText(Object.keys(b.cost).map((k) => ITEMS[k].name + ' ' + b.cost[k]).join(' · '), W / 2 + 320, y);
      ctx.textAlign = 'left';
    });
  },

  drawCraftMenu(S, ctx) {
    const W = CFG.canvasW;
    const rows = RECIPES.length;
    const panelH = 56 + rows * 30;
    const y0 = CFG.canvasH - panelH - 84;
    ctx.fillStyle = 'rgba(8,10,16,0.82)';
    ctx.fillRect(W / 2 - 330, y0, 660, panelH);
    ctx.font = 'bold 16px sans-serif';
    ctx.fillStyle = '#ffd76a';
    ctx.textAlign = 'center';
    ctx.fillText('CRAFT  —  press 1-' + rows + ' to pick, Enter to craft, C / Esc to close', W / 2, y0 + 24);
    ctx.textAlign = 'left';
    ctx.font = '14px sans-serif';
    RECIPES.forEach((r, i) => {
      const y = y0 + 46 + i * 30;
      if (i === S.craftSel) { ctx.fillStyle = 'rgba(255,215,106,0.25)'; ctx.fillRect(W / 2 - 320, y - 18, 640, 26); }
      const afford = Object.keys(r.cost).every((k) => (S.inv[k] || 0) >= r.cost[k]);
      ctx.fillStyle = afford ? '#fff' : '#ff9a8a';
      ctx.fillText((i + 1) + '. ' + r.name, W / 2 - 310, y);
      ctx.fillStyle = '#cfe8b0';
      ctx.fillText(r.desc, W / 2 - 140, y);
      ctx.textAlign = 'right';
      ctx.fillText(Object.keys(r.cost).map((k) => ITEMS[k].name + ' ' + r.cost[k]).join(' · '), W / 2 + 320, y);
      ctx.textAlign = 'left';
    });
  },

  drawToasts(S, ctx) {
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    let y = 84;
    for (const t of S.toasts) {
      ctx.globalAlpha = clamp(5 - t.t, 0, 1);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, CFG.canvasW / 2, y);
      y += 22;
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  },

  // ---- screens ----
  drawTitle(S, ctx) {
    const W = CFG.canvasW, H = CFG.canvasH;
    // Painted backdrop: dusk gradient, pines, a campfire glow.
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#2a1e4a'); g.addColorStop(0.55, '#7a3a4a'); g.addColorStop(1, '#1c2a1e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath(); ctx.arc(W - 220, 130, 46, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,215,106,0.25)';
    ctx.beginPath(); ctx.arc(W - 220, 130, 80, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 26; i++) {
      const x = hash2(i, 3, 5) * W;
      const h = 90 + hash2(i, 9, 5) * 160;
      ctx.fillStyle = i % 3 ? '#1d2f1e' : '#243d24';
      ctx.beginPath();
      ctx.moveTo(x - 34, H); ctx.lineTo(x, H - h); ctx.lineTo(x + 34, H);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,122,42,0.25)';
    ctx.beginPath(); ctx.arc(W / 2, H - 60, 180, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff7a2a';
    ctx.beginPath(); ctx.moveTo(W / 2 - 26, H - 40); ctx.quadraticCurveTo(W / 2 - 40, H - 120, W / 2, H - 150); ctx.quadraticCurveTo(W / 2 + 40, H - 120, W / 2 + 26, H - 40); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath(); ctx.moveTo(W / 2 - 14, H - 40); ctx.quadraticCurveTo(W / 2 - 20, H - 90, W / 2, H - 110); ctx.quadraticCurveTo(W / 2 + 20, H - 90, W / 2 + 14, H - 40); ctx.closePath(); ctx.fill();

    ctx.textAlign = 'center';
    ctx.font = 'bold 92px sans-serif';
    ctx.fillStyle = '#ff9a3c';
    ctx.fillText('EMBERFALL', W / 2, 210);
    ctx.font = 'bold 30px sans-serif';
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText('Survive the long night', W / 2, 258);
    ctx.font = '17px sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('An ember fell from the sky and the forest changed. Gather by day, build by dusk,', W / 2, 306);
    ctx.fillText('keep the fire lit — and when the wolves of the Ashpack howl, do not run from the light.', W / 2, 330);
    ctx.font = 'bold 16px sans-serif';
    ctx.fillStyle = '#cfe8b0';
    ctx.fillText('6 biomes · day & night · hunger, warmth & health · 12 gatherable items · 6 recipes · 7 buildings · wolves, rabbits & storms', W / 2, 372);
    ctx.font = '15px sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('WASD / arrows move · E gather & interact · Space / click swing the axe · 1-5 use items', W / 2, 420);
    ctx.fillText('B build · C craft · P pause · M mute · Shift sprint', W / 2, 444);
    if (Math.floor((performance.now() / 500)) % 2 === 0) {
      ctx.font = 'bold 24px sans-serif';
      ctx.fillStyle = '#ffd76a';
      ctx.fillText('— Press ENTER or click to begin —', W / 2, 500);
    }
    if (S.bestDays > 0) {
      ctx.font = '15px sans-serif';
      ctx.fillStyle = '#cfe8b0';
      ctx.fillText('Best run: ' + S.bestDays + ' day' + (S.bestDays === 1 ? '' : 's') + ' survived', W / 2, 540);
    }
    ctx.textAlign = 'left';
  },

  drawPause(S, ctx) {
    ctx.fillStyle = 'rgba(4,6,14,0.66)';
    ctx.fillRect(0, 0, CFG.canvasW, CFG.canvasH);
    ctx.textAlign = 'center';
    ctx.font = 'bold 48px sans-serif';
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText('PAUSED', CFG.canvasW / 2, 300);
    ctx.font = '18px sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('Day ' + S.day + ' · ' + clockString(S.time) + ' · Score ' + S.score, CFG.canvasW / 2, 344);
    ctx.fillText('Press P to keep surviving', CFG.canvasW / 2, 378);
    ctx.textAlign = 'left';
  },

  drawGameOver(S, ctx) {
    ctx.fillStyle = 'rgba(10,4,8,0.72)';
    ctx.fillRect(0, 0, CFG.canvasW, CFG.canvasH);
    ctx.textAlign = 'center';
    ctx.font = 'bold 56px sans-serif';
    ctx.fillStyle = '#ff6a5e';
    ctx.fillText('THE EMBERFALL CLAIMS YOU', CFG.canvasW / 2, 280);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('You survived ' + (S.day - 1) + ' day' + (S.day - 1 === 1 ? '' : 's') + '  ·  Score ' + S.score + '  ·  Wolves driven off: ' + S.kills, CFG.canvasW / 2, 330);
    ctx.fillText('Gathered ' + S.gathered + ' · Crafted ' + S.crafted + ' · Built ' + S.built, CFG.canvasW / 2, 360);
    if (S.day - 1 >= S.bestDays && S.day > 1) {
      ctx.fillStyle = '#ffd76a';
      ctx.fillText('A new best run!', CFG.canvasW / 2, 396);
    }
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('Press R to try again', CFG.canvasW / 2, 440);
    ctx.textAlign = 'left';
  },

  drawWin(S, ctx) {
    ctx.fillStyle = 'rgba(8,14,8,0.7)';
    ctx.fillRect(0, 0, CFG.canvasW, CFG.canvasH);
    ctx.textAlign = 'center';
    ctx.font = 'bold 56px sans-serif';
    ctx.fillStyle = '#ffd76a';
    ctx.fillText('YOU SURVIVED THE EMBERFALL', CFG.canvasW / 2, 280);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('Five nights by the fire, and the forest is yours. Score ' + S.score, CFG.canvasW / 2, 330);
    ctx.fillText('The ember still burns — keep playing as long as you like.', CFG.canvasW / 2, 360);
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('Press R to begin a new run', CFG.canvasW / 2, 420);
    ctx.textAlign = 'left';
  },

  updateStatus(S) {
    const el = document.getElementById('status');
    if (!el) return;
    el.textContent = 'mode=' + S.mode + ' day=' + S.day + ' time=' + clockString(S.time) + ' phase=' + phaseOf(S.time) +
      ' hp=' + Math.round(S.stats.health) + ' hunger=' + Math.round(S.stats.hunger) +
      ' warmth=' + Math.round(S.stats.warmth) + ' score=' + S.score +
      ' wood=' + (S.inv.wood || 0) + ' buildings=' + S.buildings.length + ' wolves=' + S.wolves.filter((w) => w.hp > 0).length;
  },
};

if (typeof module !== 'undefined') module.exports = { Render };
