/* =========================================================
 *  像素生存 - Pixel Survival
 *  HTML5 + Canvas + 原生 JS
 *  ========================================================= */

(() => {
  'use strict';

  // ===== Canvas =====
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const W = canvas.width;   // 800
  const H = canvas.height;  // 600

  // ===== 工具函数 =====
  const rand  = (a, b) => a + Math.random() * (b - a);
  const irand = (a, b) => Math.floor(rand(a, b + 1));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
  const aabb  = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const len   = (x, y) => Math.hypot(x, y) || 1;

  // ===== 输入 =====
  const keys = Object.create(null);
  const KEYMAP = {
    'w': 'up',    'arrowup':    'up',
    's': 'down',  'arrowdown':  'down',
    'a': 'left',  'arrowleft':  'left',
    'd': 'right', 'arrowright': 'right'
  };
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (KEYMAP[k]) { keys[KEYMAP[k]] = true; e.preventDefault(); }
  }, { passive: false });
  window.addEventListener('keyup', e => {
    const k = e.key.toLowerCase();
    if (KEYMAP[k]) { keys[KEYMAP[k]] = false; e.preventDefault(); }
  }, { passive: false });

  // ===== 玩家 =====
  const player = {
    x: W / 2, y: H / 2,
    w: 28, h: 28,
    speed: 1.3,
    hp: 5, maxHp: 5,         // HP 上限仅在拾取时突破,但升级回满固定 5
    lv: 1,
    xp: 0, xpToNext: 10,
    weapon: 'knife',          // 'knife' | 'laser'
    damage: 1,                // 基础伤害(随强化叠加)
    range:  1,                // 攻击范围(随强化叠加)
    directions: 1,            // 1 / 2 / 4
    facing: { x: 1, y: 0 },   // 最近一次移动方向
    moveDir:  { x: 0, y: 0 }, // 当前输入方向
    attackTimer: 0,           // 距下次开火剩余帧
    hitsTaken: 0,
    kills: 0,
    invuln: 0                 // 受击后短暂无敌
  };

  // ===== 状态 =====
  let monsters = [];
  let monsterBullets = [];
  let laserBullets = [];
  let slashes = [];
  let pickups = [];
  let particles = [];          // 视觉粒子(受击 / 拾取 / 升级)
  let gameTime = 0;
  let spawnTimer = 60;
  let pickupTimer = 360;
  let state = 'start';         // 'start' | 'playing' | 'levelup' | 'gameover'
  let shake = 0;               // 屏幕抖动剩余帧

  // ===== 武器参数 =====
  const WEAPONS = {
    knife: {
      name: '像素小刀',
      cooldown: 26,            // 帧
      slashBase: 26,           // 刀光基准边长
      slashGrowth: 8,          // 每级 range 增长 (切割尺寸)
      reachBase: 28,           // 初始伸长距离 (玩家中心到刀光中心)
      reachGrowth: 8,          // 每级 range 增加的伸长
      slashLife: 12            // 刀光存在帧
    },
    laser: {
      name: '激光枪',
      cooldown: 14,
      bulletBase: 4,           // 子弹基准边长
      bulletGrowth: 2,
      bulletSpeed: 3.8,
      bulletLife: 90
    }
  };

  // ===== 怪物配置 =====
  // 体型基准 + 每级放大
  const MONSTER_BASE = {
    1: { size: 17, hp: 1,  xp: 1,  speed: 0.5,  color: '#9bd96c', dark: '#5a8a3a', fire: null,            bulletColor: null,        name: '小史莱姆' },
    2: { size: 22, hp: 3,  xp: 2,  speed: 0.6,  color: '#ff9aa2', dark: '#c97379', fire: null,            bulletColor: null,        name: '粉团子' },
    3: { size: 28, hp: 6,  xp: 4,  speed: 0.7,  color: '#ffd28a', dark: '#c79655', fire: { rate: 110, dirs: 1, speed: 1.0, size: 7  }, bulletColor: '#ffb84a', name: '黄蜂' },
    4: { size: 34, hp: 12, xp: 8,  speed: 0.7,  color: '#cba6f7', dark: '#8a6cb0', fire: { rate: 80,  dirs: 3, speed: 1.2, size: 10 }, bulletColor: '#b8a0e0', name: '紫灵' },
    5: { size: 42, hp: 22, xp: 16, speed: 0.8,  color: '#ffb480', dark: '#c87a4a', fire: { rate: 55,  dirs: 8, speed: 1.4, size: 13 }, bulletColor: '#ff8a5c', name: '暖焰' },
    6: { size: 50, hp: 36, xp: 28, speed: 0.85, color: '#7adcd6', dark: '#3a8a85', fire: { rate: 45,  dirs: 6, speed: 1.5, size: 14 }, bulletColor: '#4ad0c8', name: '冰棘', isBoss: true },
    7: { size: 60, hp: 60, xp: 48, speed: 0.9,  color: '#e64a4a', dark: '#8a1a1a', fire: { rate: 35,  dirs: 12,speed: 1.6, size: 16 }, bulletColor: '#ff4040', name: '熔岩巨像', isBoss: true }
  };

  // 难度阶梯:高等级需要玩家等级或存活时间达标才解锁;解锁后权重随等级+时间递增
  // 阈值: (lv 阈值, 时间阈值秒)
  const LV_UNLOCK = {
    1: { lv: 1, t: 0   },
    2: { lv: 2, t: 25  },
    3: { lv: 3, t: 60  },
    4: { lv: 4, t: 120 },
    5: { lv: 5, t: 200 },
    6: { lv: 13, t: 240 },
    7: { lv: 19, t: 320 }
  };

  // BOSS 等级同屏上限: Lv6 ≤ 3, Lv7 ≤ 1
  const BOSS_LIMITS = { 6: 3, 7: 1 };

  // ===== 5 级一档的怪物阶梯系统 =====
  // 玩家每 5 级开放下一档怪物,每档内高等级比例随本档进度递增
  // Lv 1-4: 仅 Lv1   | Lv 5: 引入 Lv2(少量)
  // Lv 6-9: Lv1+2,Lv2 比例上升 | Lv 10: 引入 Lv3
  // 每 3 玩家等级升一档, 封顶 7
  // tier 1: Lv1-3 (只 Lv1) | tier 2: Lv4-6 (Lv1+2) | tier 3: Lv7-9 (Lv2+3)
  // tier 4: Lv10-12 (Lv3+4) | tier 5: Lv13-15 (Lv4+5) | tier 6: Lv16-18 (Lv5+6)
  // tier 7: Lv19+ (Lv6+7)
  const TIER_LV = 3;   // 每 3 级一档
  const MAX_TIER = 7;
  function getMonsterTier() {
    return Math.min(MAX_TIER, Math.floor((player.lv - 1) / TIER_LV) + 1);
  }

  // 数量: Lv1=10, 每级 +1, Lv5 封顶 30
  // Lv15 → 30, Lv20 → 50, 中间 Lv15-20 每级 +4 (Lv15=30, Lv16=34, Lv17=38, Lv18=42, Lv19=46, Lv20=50)
  // 用户原话: 30→50 大约需要 5 级
  function getMaxMonsters() {
    if (player.lv >= 15) {
      return Math.min(50, 30 + (player.lv - 15) * 4);
    }
    if (player.lv >= 5) return 30;
    return 10 + (player.lv - 1);
  }

  // 玩家可刷的最高等级 = 当前 tier 上限
  // 已开放等级范围: 1..maxLv (tier 1 只能 1, tier 2 只能 1-2, ...)
  // 但高 tier 时, 1..maxLv 全部都能出现 (低等级占大头)
  function getMaxMonsterLv() {
    return getMonsterTier();
  }

  function pickMonsterLevel() {
    const maxLv = getMaxMonsterLv();
    if (maxLv === 1) return 1;                          // 玩家 Lv1-3 只刷 Lv1
    // 在 1..maxLv 中按权重抽取: 等级越高权重越小 (低等级占大头)
    // weight(i) = (maxLv + 1 - i), i 从 1..maxLv
    let total = 0;
    for (let i = 1; i <= maxLv; i++) total += (maxLv + 1 - i);
    let r = Math.random() * total;
    for (let i = 1; i <= maxLv; i++) {
      r -= (maxLv + 1 - i);
      if (r <= 0) return i;
    }
    return maxLv;
  }

  function spawnMonster() {
    // 屏幕外边缘刷怪
    const side = irand(0, 3);
    let x, y;
    if (side === 0)      { x = -30;  y = rand(0, H); }
    else if (side === 1) { x = W+30; y = rand(0, H); }
    else if (side === 2) { x = rand(0, W); y = -30; }
    else                 { x = rand(0, W); y = H+30; }

    let lv = pickMonsterLevel();
    // BOSS (Lv6/7) 同屏上限: Lv6 ≤ 3, Lv7 ≤ 1
    // 超过时降级到该 BOSS 等级低一档 (Lv6→Lv5, Lv7→Lv6)
    // 不再限制 Lv4/5 数量
    const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
    for (const mm of monsters) counts[mm.lv]++;
    while (lv >= 6 && BOSS_LIMITS[lv] != null && counts[lv] >= BOSS_LIMITS[lv]) {
      lv -= 1;
    }
    if (lv < 1) lv = 1;
    const cfg = MONSTER_BASE[lv];
    const m = {
      x, y, lv,
      w: cfg.size, h: cfg.size,
      hp: cfg.hp, maxHp: cfg.hp,
      speed: cfg.speed + rand(-0.1, 0.15),
      color: cfg.color, dark: cfg.dark,
      xp: cfg.xp,
      fireCfg: cfg.fire,
      fireT: irand(0, cfg.fire ? cfg.fire.rate : 0),
      walk: rand(0, Math.PI * 2),
      name: cfg.name,
      isBoss: !!cfg.isBoss,
      hitFlash: 0
    };
    monsters.push(m);
  }

  function spawnPickup() {
    // 道具寿命 10s (600 帧), 后期消失, 强制玩家抢
    pickups.push({
      x: rand(40, W - 40),
      y: rand(40, H - 40),
      w: 17, h: 17,
      life: 600,
      maxLife: 600,
      bob: rand(0, Math.PI * 2)
    });
  }

  // ===== 攻击方向 =====
  function getAttackDirs(p) {
    if (p.directions >= 4) {
      return [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
    }
    if (p.directions >= 2) {
      return [
        { x: p.facing.x, y: p.facing.y },
        { x: -p.facing.x, y: -p.facing.y }
      ];
    }
    return [{ x: p.facing.x, y: p.facing.y }];
  }

  // ===== 攻击触发 =====
  function fireKnife() {
    const dirs = getAttackDirs(player);
    const cfg = WEAPONS.knife;
    const size = cfg.slashBase + (player.range - 1) * cfg.slashGrowth;
    const reach = cfg.reachBase + (player.range - 1) * cfg.reachGrowth; // range 同时影响伸长
    for (const d of dirs) {
      slashes.push({
        x: player.x + player.w / 2 - size / 2 + d.x * reach,
        y: player.y + player.h / 2 - size / 2 + d.y * reach,
        w: size, h: size,
        life: cfg.slashLife,
        maxLife: cfg.slashLife,
        dir: d
      });
    }
    player.attackTimer = cfg.cooldown;
  }

  function fireLaser() {
    // 每条弹道独立锁定最近的怪物(不共享中心)
    // 先按距离排序所有活着的怪, 弹道依次挑最近的不同目标
    const pcx = player.x + player.w / 2, pcy = player.y + player.h / 2;
    const alive = monsters.filter(m => !m.dead);
    const sorted = alive.slice().sort((a, b) =>
      dist2(a.x + a.w/2, a.y + a.h/2, pcx, pcy) - dist2(b.x + b.w/2, b.y + b.h/2, pcx, pcy)
    );
    const cfg = WEAPONS.laser;
    const dirs = getAttackDirs(player);
    const size = cfg.bulletBase + (player.range - 1) * cfg.bulletGrowth;
    if (sorted.length === 0) {
      // 无目标:按当前朝向发射
      for (const d of dirs) {
        const ang = Math.atan2(d.y, d.x);
        laserBullets.push({
          x: pcx - size / 2,
          y: pcy - size / 2,
          w: size, h: size,
          vx: Math.cos(ang) * cfg.bulletSpeed,
          vy: Math.sin(ang) * cfg.bulletSpeed,
          damage: player.damage,
          life: cfg.bulletLife
        });
      }
    } else {
      for (let i = 0; i < dirs.length; i++) {
        // 第 i 条弹道选第 i 远的怪, 没有就用最远的那个
        const tgt = sorted[Math.min(i, sorted.length - 1)];
        const ang = Math.atan2(
          tgt.y + tgt.h / 2 - pcy,
          tgt.x + tgt.w / 2 - pcx
        );
        laserBullets.push({
          x: pcx - size / 2,
          y: pcy - size / 2,
          w: size, h: size,
          vx: Math.cos(ang) * cfg.bulletSpeed,
          vy: Math.sin(ang) * cfg.bulletSpeed,
          damage: player.damage,
          life: cfg.bulletLife
        });
      }
    }
    player.attackTimer = cfg.cooldown;
  }

  // ===== 玩家更新 =====
  function updatePlayer() {
    // 移动
    let mx = 0, my = 0;
    if (keys.left)  mx -= 1;
    if (keys.right) mx += 1;
    if (keys.up)    my -= 1;
    if (keys.down)  my += 1;
    if (mx || my) {
      const L = len(mx, my);
      mx /= L; my /= L;
      player.facing = { x: mx, y: my };
    }
    player.moveDir = { x: mx, y: my };
    player.x += mx * player.speed;
    player.y += my * player.speed;
    // 边界
    player.x = clamp(player.x, 0, W - player.w);
    player.y = clamp(player.y, 0, H - player.h);

    if (player.invuln > 0) player.invuln--;

    // 自动攻击 (调试: silent 模式不下达)
    if (player.attackTimer > 0) player.attackTimer--;
    if (player.attackTimer <= 0 && !player.silent) {
      if (player.weapon === 'knife') fireKnife();
      else fireLaser();
    }
  }

  // ===== 怪物更新 =====
  function updateMonsters() {
    for (const m of monsters) {
      // 简单寻路:直接朝玩家
      const dx = (player.x + player.w / 2) - (m.x + m.w / 2);
      const dy = (player.y + player.h / 2) - (m.y + m.h / 2);
      const L = len(dx, dy);
      const nx = dx / L, ny = dy / L;
      m.x += nx * m.speed;
      m.y += ny * m.speed;
      m.walk += 0.1;

      if (m.hitFlash > 0) m.hitFlash--;

      // 远程攻击
      if (m.fireCfg) {
        m.fireT--;
        if (m.fireT <= 0) {
          m.fireT = m.fireCfg.rate;
          const cx = m.x + m.w / 2;
          const cy = m.y + m.h / 2;
          if (m.fireCfg.dirs === 1) {
            // 朝玩家单发
            const a = Math.atan2(dy, dx);
            spawnMonsterBullet(m, cx, cy, a);
          } else if (m.fireCfg.dirs === 3) {
            // 扇形 3 方向
            const a = Math.atan2(dy, dx);
            for (let i = -1; i <= 1; i++) {
              spawnMonsterBullet(m, cx, cy, a + i * 0.35);
            }
          } else if (m.fireCfg.dirs === 8) {
            // 全环形
            for (let i = 0; i < 8; i++) {
              spawnMonsterBullet(m, cx, cy, (i / 8) * Math.PI * 2);
            }
          }
        }
      }
    }
  }

  function spawnMonsterBullet(m, cx, cy, ang) {
    const fc = m.fireCfg;
    // 怪物子弹用深紫蓝+亮高光,跟暖背景形成强烈对比
    const palette = {
      3: { color: '#6a3aff', inner: '#a890ff' },  // 黄蜂
      4: { color: '#4a1ec0', inner: '#9870ff' },  // 紫灵
      5: { color: '#2a0a90', inner: '#7050e0' }   // 暖焰
    };
    const p = palette[m.lv] || palette[3];
    monsterBullets.push({
      x: cx - fc.size / 2,
      y: cy - fc.size / 2,
      w: fc.size, h: fc.size,
      vx: Math.cos(ang) * fc.speed,
      vy: Math.sin(ang) * fc.speed,
      color: p.color,
      inner: p.inner,
      life: 200
    });
  }

  // ===== 子弹 / 刀光 / 拾取更新 =====
  function updateBullets() {
    for (const b of monsterBullets) {
      b.x += b.vx; b.y += b.vy;
      b.life--;
    }
    for (const b of laserBullets) {
      b.x += b.vx; b.y += b.vy;
      b.life--;
    }
    for (const s of slashes) s.life--;

    monsterBullets = monsterBullets.filter(b =>
      b.life > 0 && b.x > -50 && b.x < W + 50 && b.y > -50 && b.y < H + 50
    );
    laserBullets = laserBullets.filter(b =>
      b.life > 0 && b.x > -50 && b.x < W + 50 && b.y > -50 && b.y < H + 50
    );
    slashes = slashes.filter(s => s.life > 0);
  }

  function updatePickups() {
    for (const p of pickups) {
      p.bob += 0.08;
      p.life -= 1;                   // 10s 后自动消失
    }
    pickups = pickups.filter(p => p.life > 0);
  }

  // ===== 粒子更新 =====
  function updateParticles() {
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.92;
      p.vy *= 0.92;
      p.life--;
    }
    particles = particles.filter(p => p.life > 0);
  }

  function spawnHitParticles(x, y, color, n = 6) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(0.8, 2.4);
      particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: irand(8, 16), max: 16, color, size: irand(2, 4)
      });
    }
  }

  // ===== 碰撞 =====
  function checkCollisions() {
    // 1) 怪物子弹 vs 玩家
    for (const b of monsterBullets) {
      if (aabb(b, player) && player.invuln <= 0) {
        hurtPlayer();
        b.life = 0;
        spawnHitParticles(b.x + b.w / 2, b.y + b.h / 2, '#e63946', 6);
        break;
      }
    }

    // 2) 玩家激光 vs 怪物
    for (const b of laserBullets) {
      for (const m of monsters) {
        if (aabb(b, m)) {
          m.hp -= b.damage;
          m.hitFlash = 6;
          b.life = 0;
          spawnHitParticles(b.x + b.w / 2, b.y + b.h / 2, '#a8dadc', 4);
          if (m.hp <= 0) killMonster(m);
          break;
        }
      }
    }

    // 3) 刀光 vs 怪物
    for (const s of slashes) {
      // 伤害判定只在刀光"激活"前半段
      if (s.life < s.maxLife - 3) continue;
      for (const m of monsters) {
        if (aabb(s, m)) {
          m.hp -= player.damage;
          m.hitFlash = 6;
          spawnHitParticles(m.x + m.w / 2, m.y + m.h / 2, '#ffd166', 3);
          // 推开一点,避免一帧多次判定
          const dx = (m.x + m.w / 2) - (player.x + player.w / 2);
          const dy = (m.y + m.h / 2) - (player.y + player.h / 2);
          const L = len(dx, dy);
          m.x += (dx / L) * 6;
          m.y += (dy / L) * 6;
          if (m.hp <= 0) killMonster(m);
        }
      }
    }

    // 4) 怪物 vs 玩家(近身)
    for (const m of monsters) {
      if (aabb(m, player) && player.invuln <= 0) {
        hurtPlayer();
        spawnHitParticles(m.x + m.w / 2, m.y + m.h / 2, '#e63946', 4);
        break;
      }
    }
  }

  // ===== 拾取收集(单独函数,避免重复) =====
  function collectPickups() {
    for (const p of pickups) {
      if (!p.dead && aabb(p, player)) {
        // 满血时吃道具不增加 (修复 bug: 之前会突破 maxHp)
        if (player.hp >= player.maxHp) {
          // 仍然标记已吃, 避免卡住; 但不掉血不触发粒子
          p.dead = true;
          continue;
        }
        p.dead = true;
        player.hp = Math.min(player.hp + 1, player.maxHp);
        spawnHitParticles(p.x + p.w / 2, p.y + p.h / 2, '#06d6a0', 10);
      }
    }
    pickups = pickups.filter(p => !p.dead);
  }

  function hurtPlayer() {
    if (player.invuln > 0) return;
    if (player.god) return;             // 调试用: 无敌
    player.hp -= 1;
    player.invuln = 36;          // 短暂无敌
    shake = 8;
    if (player.hp <= 0) {
      state = 'gameover';
      showGameOver();
    }
  }

  function killMonster(m) {
    player.xp += m.xp;
    player.kills += 1;
    spawnHitParticles(m.x + m.w / 2, m.y + m.h / 2, m.color, 12);
    m.dead = true;
    // 检查升级
    while (player.xp >= player.xpToNext) {
      player.xp -= player.xpToNext;
      player.lv += 1;
      // 用等级直接算下一级所需经验(避免累乘爆炸)
      // Lv1=10, Lv2=20, Lv3=40, Lv4=75, Lv5=130, Lv6=215 ...
      player.xpToNext = xpForLevel(player.lv);
      player.hp = 5;             // 升级回满至 5
      state = 'levelup';
      showLevelUp();
      // 升级只触发一次,避免连锁弹窗
      break;
    }
  }
  // 经验曲线: 基础 30, 每级 *1.5 累乘 (旧版 8*1.6^N 太慢)
  // Lv1=30, Lv5=152, Lv10=1155, Lv15=8767
  function xpForLevel(lv) {
    return Math.floor(20 * Math.pow(1.5, lv - 1)) + lv * 2;
  }
  monsters = [];
  // 重新定义 monsters 数组,确保过滤能正常
  function pruneMonsters() {
    monsters = monsters.filter(m => !m.dead);
  }

  // ===== 生成节奏 =====
  function spawnLogic() {
    spawnTimer--;
    if (spawnTimer <= 0) {
      // 数量未达上限才刷
      if (monsters.length < getMaxMonsters()) {
        spawnMonster();
      }
      const t = Math.min(gameTime / 60, 30);
      spawnTimer = irand(40, 70) - irand(0, t);
      if (spawnTimer < 12) spawnTimer = 12;
    }
    pickupTimer--;
    if (pickupTimer <= 0) {
      spawnPickup();
      // 10-20s 刷新一个 (60fps: 600-1200 帧)
      pickupTimer = irand(600, 1200);
    }
  }

  // ===== 升级选项 =====
  const UPGRADES = [
    { key: 'range',     title: '增大攻击范围', desc: '刀光 / 弹道 命中区域扩大' },
    { key: 'damage',    title: '提升基础伤害', desc: '当前武器攻击力 +1' },
    { key: 'direction', title: '增加攻击方向', desc: '解锁 2 向 / 4 向 同步攻击' },
    { key: 'weapon',    title: '切换武器类型', desc: '近战小刀 ⇄ 远程激光枪(强化保留)', weapon: true }
  ];

  function showLevelUp() {
    const modal = document.getElementById('levelup-modal');
    const choices = document.getElementById('choices');
    choices.innerHTML = '';

    // 随机打乱 4 个选项
    const pool = [...UPGRADES].sort(() => Math.random() - 0.5).slice(0, 4);
    for (const u of pool) {
      const btn = document.createElement('button');
      btn.className = 'choice' + (u.weapon ? ' weapon' : '');
      btn.innerHTML = `<span class="c-title">${u.title}</span><span class="c-desc">${u.desc}</span>`;
      btn.onclick = () => applyUpgrade(u.key);
      choices.appendChild(btn);
    }
    modal.classList.remove('hidden');
  }

  function applyUpgrade(key) {
    switch (key) {
      case 'range':
        player.range += 1;
        break;
      case 'damage':
        player.damage += 1;
        break;
      case 'direction':
        // 1 -> 2 -> 4
        player.directions = player.directions >= 2 ? 4 : 2;
        break;
      case 'weapon':
        player.weapon = player.weapon === 'knife' ? 'laser' : 'knife';
        // 保留所有强化
        break;
    }
    document.getElementById('levelup-modal').classList.add('hidden');
    state = 'playing';
  }

  // ===== UI 更新 =====
  const $ = id => document.getElementById(id);
  function updateUI() {
    $('hp-text').textContent  = `${player.hp}/5+`;
    $('level-text').textContent = `Lv ${player.lv}`;
    $('xp-fill').style.width = `${(player.xp / player.xpToNext) * 100}%`;
    $('hp-fill').style.width = `${Math.min(player.hp / 5, 1) * 100}%`;
    $('weapon-text').textContent = WEAPONS[player.weapon].name;
    $('damage-text').textContent = player.damage;
    $('range-text').textContent  = player.range;
    $('dirs-text').textContent   = player.directions;
    $('kill-text').textContent   = player.kills;
    $('time-text').textContent   = `${Math.floor(gameTime / 60)}s`;
  }

  function showGameOver() {
    $('final-level').textContent = player.lv;
    $('final-kills').textContent = player.kills;
    $('final-time').textContent  = `${Math.floor(gameTime / 60)}s`;
    $('gameover-modal').classList.remove('hidden');
  }

  // ===== 重置 =====
  function resetGame() {
    player.x = W / 2; player.y = H / 2;
    player.hp = 5; player.maxHp = 5;
    player.lv = 1; player.xp = 0; player.xpToNext = xpForLevel(1);
    player.weapon = 'knife';
    player.damage = 1; player.range = 1; player.directions = 1;
    player.facing = { x: 1, y: 0 };
    player.attackTimer = 0;
    player.kills = 0; player.invuln = 0;
    monsters = [];
    monsterBullets = [];
    laserBullets = [];
    slashes = [];
    pickups = [];
    particles = [];
    gameTime = 0;
    spawnTimer = 60;
    pickupTimer = 600;
    shake = 0;
    state = 'playing';
  }

  // ===== 渲染 =====
  function drawBackground() {
    // 暖奶油色棋盘格地面(卡通温馨)
    ctx.fillStyle = '#fff3e0';
    ctx.fillRect(0, 0, W, H);
    const ts = 40;
    for (let y = 0; y < H; y += ts) {
      for (let x = 0; x < W; x += ts) {
        if (((x / ts) + (y / ts)) % 2 === 0) {
          ctx.fillStyle = '#ffe6c0';
          ctx.fillRect(x, y, ts, ts);
        }
      }
    }
    // 网格点(暖棕色)
    ctx.fillStyle = '#e8c89a';
    for (let x = ts; x < W; x += ts) {
      for (let y = ts; y < H; y += ts) {
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }
  }

  // ===== BOSS 全屏血条 =====
  function drawBossBar() {
    // 任意 isBoss 怪 (Lv5/6/7) 都显示全屏血条
    // BOSS = Lv6/7 (isBoss 字段)
    const boss = monsters.find(m => m.isBoss && !m.dead);
    if (!boss) return;
    const ratio = Math.max(0, boss.hp / boss.maxHp);
    const barX = 30, barY = 18, barW = W - 60, barH = 22;
    // 外框
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(barX - 4, barY - 4, barW + 8, barH + 14);
    ctx.fillStyle = '#3a1a0a';
    ctx.fillRect(barX - 2, barY - 2, barW + 4, barH + 10);
    // 名字区
    ctx.fillStyle = '#1a0a05';
    ctx.fillRect(barX, barY, 200, barH);
    // 血条背景
    ctx.fillStyle = '#1a0a05';
    ctx.fillRect(barX + 210, barY, barW - 210, barH);
    // 血条主体: 深红渐变
    const fillW = Math.floor((barW - 210) * ratio);
    if (fillW > 0) {
      const grad = ctx.createLinearGradient(barX + 210, 0, barX + 210 + fillW, 0);
      grad.addColorStop(0, '#ff6a3a');
      grad.addColorStop(0.5, '#ff2a1a');
      grad.addColorStop(1, '#c41a0a');
      ctx.fillStyle = grad;
      ctx.fillRect(barX + 210, barY, fillW, barH);
    }
    // 名字 + 百分比
    ctx.fillStyle = '#fff5d6';
    ctx.font = 'bold 14px "Courier New", monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(`★ BOSS · ${boss.name}`, barX + 6, barY + barH / 2);
    ctx.textAlign = 'right';
    ctx.fillText(`${(ratio * 100).toFixed(0)}%`, barX + barW - 6, barY + barH / 2);
    // 顶端闪光(满血时)
    if (ratio > 0.5) {
      ctx.fillStyle = 'rgba(255, 200, 100, 0.25)';
      ctx.fillRect(barX + 210, barY, fillW, 4);
    }
  }

  function drawPlayer() {
    const blink = player.invuln > 0 && Math.floor(player.invuln / 4) % 2 === 0;
    if (blink) return;

    const cx = Math.round(player.x);
    const cy = Math.round(player.y);
    const w = player.w, h = player.h;
    // 阴影(暖棕半透明)
    ctx.fillStyle = 'rgba(180, 120, 60, 0.35)';
    ctx.fillRect(cx + 3, cy + h - 2, w - 6, 2);

    // 身体 - 暖橙红卡通
    ctx.fillStyle = '#ff6f4a';
    ctx.fillRect(cx + 3, cy + 8, w - 6, h - 8);
    // 身体深色腰带
    ctx.fillStyle = '#c44a2a';
    ctx.fillRect(cx + 3, cy + h - 5, w - 6, 2);
    // 头 - 奶油肤色
    ctx.fillStyle = '#ffe0c2';
    ctx.fillRect(cx + 4, cy + 2, w - 8, 7);
    // 头发 - 暖棕
    ctx.fillStyle = '#a8623a';
    ctx.fillRect(cx + 4, cy + 2, w - 8, 3);
    // 刘海(中央一撮)
    ctx.fillStyle = '#a8623a';
    ctx.fillRect(cx + Math.floor(w/2) - 1, cy + 4, 2, 1);
    // 红润脸颊
    ctx.fillStyle = '#ff9a8a';
    ctx.fillRect(cx + 3, cy + 7, 2, 1);
    ctx.fillRect(cx + w - 5, cy + 7, 2, 1);
    // 眼睛(朝向)
    const ex = cx + (player.facing.x > 0 ? 11 : (player.facing.x < 0 ? 5 : 8));
    const ey = cy + (player.facing.y > 0 ? 6 : (player.facing.y < 0 ? 3 : 5));
    ctx.fillStyle = '#3a2010';
    ctx.fillRect(ex, ey, 2, 2);
    // 嘴巴(微笑)
    ctx.fillStyle = '#c44a2a';
    if (Math.abs(player.facing.x) > 0 || Math.abs(player.facing.y) > 0) {
      ctx.fillRect(cx + Math.floor(w/2) - 1, cy + 8, 2, 1);
    }
    // 武器握持方向(暖金,放大)
    ctx.fillStyle = '#f0c050';
    ctx.fillStyle = '#a8782a';
    if (player.facing.x > 0)      ctx.fillRect(cx + w,     cy + 10, 4, 2);
    else if (player.facing.x < 0) ctx.fillRect(cx - 4,     cy + 10, 4, 2);
    else if (player.facing.y > 0) ctx.fillRect(cx + 8,     cy + h,    2, 4);
    else                          ctx.fillRect(cx + 8,     cy - 4,    2, 4);
  }

  function drawMonsters() {
    for (const m of monsters) {
      const cx = Math.round(m.x);
      const cy = Math.round(m.y);
      const w = m.w, h = m.h;
      const flash = m.hitFlash > 0;
      // 阴影(暖棕)
      ctx.fillStyle = 'rgba(180, 120, 60, 0.3)';
      ctx.fillRect(cx + 2, cy + h - 2, w - 4, 2);

      // 主体
      ctx.fillStyle = flash ? '#ffffff' : m.color;
      ctx.fillRect(cx, cy, w, h);
      // 暗边(柔色)
      ctx.fillStyle = m.dark;
      ctx.fillRect(cx, cy, w, 2);
      ctx.fillRect(cx, cy + h - 2, w, 2);
      ctx.fillRect(cx, cy, 2, h);
      ctx.fillRect(cx + w - 2, cy, 2, h);
      // 眼睛 - 白色高光 + 黑瞳
      ctx.fillStyle = '#fff';
      const ey1x = cx + 3, ey2x = cx + w - 5;
      const eyy = cy + 4 + (Math.sin(m.walk) > 0 ? 0 : 1);
      ctx.fillRect(ey1x, eyy, 2, 2);
      ctx.fillRect(ey2x, eyy, 2, 2);
      ctx.fillStyle = '#3a2010';
      ctx.fillRect(ey1x + (m.lv >= 3 ? 1 : 0), eyy, 1, 1);
      ctx.fillRect(ey2x + (m.lv >= 3 ? 1 : 0), eyy, 1, 1);
      // 微笑(卡通)
      if (m.lv <= 2) {
        ctx.fillStyle = m.dark;
        ctx.fillRect(cx + Math.floor(w/2) - 1, cy + h - 4, 2, 1);
      }

      // 等级标识(高等级用奶白小角)
      if (m.lv >= 3) {
        ctx.fillStyle = flash ? '#ffffff' : '#fff5d6';
        ctx.fillRect(cx + w / 2 - 1, cy - 3, 2, 3);
      }
      if (m.lv >= 5) {
        ctx.fillStyle = flash ? '#ffffff' : '#fff5d6';
        ctx.fillRect(cx - 2, cy + 2, 2, 2);
        ctx.fillRect(cx + w, cy + 2, 2, 2);
      }

      // 血条(暖色)
      const hpRatio = m.hp / m.maxHp;
      ctx.fillStyle = '#5a3a1c';
      ctx.fillRect(cx, cy - 6, w, 3);
      ctx.fillStyle = hpRatio > 0.5 ? '#6dd1b3' : (hpRatio > 0.25 ? '#f0c050' : '#ff6f6f');
      ctx.fillRect(cx, cy - 6, Math.floor(w * hpRatio), 3);
    }
  }

  function drawSlashes() {
    for (const s of slashes) {
      const t = s.life / s.maxLife;
      const a = t > 0.6 ? 1 : t / 0.6;
      const size = s.w;
      const x = Math.round(s.x);
      const y = Math.round(s.y);
      // 渐隐暖光晕
      const layers = 3;
      for (let i = layers; i >= 0; i--) {
        const pad = i * 2;
        const al = a * (1 - i / (layers + 1));
        ctx.fillStyle = `rgba(255, 240, 200, ${al * 0.55})`;
        ctx.fillRect(x - pad, y - pad, size + pad * 2, size + pad * 2);
      }
      // 刀光主体
      ctx.fillStyle = `rgba(255, 248, 230, ${a})`;
      ctx.fillRect(x, y, size, size);
      ctx.fillStyle = `rgba(255, 200, 120, ${a})`;
      ctx.fillRect(x + 3, y + 3, size - 6, size - 6);
      // 方向性条纹
      ctx.fillStyle = `rgba(255, 255, 255, ${a})`;
      if (Math.abs(s.dir.x) > Math.abs(s.dir.y)) {
        for (let i = 4; i < size - 4; i += 4) {
          ctx.fillRect(x + i, y + size / 2 - 1, 2, 2);
        }
      } else {
        for (let i = 4; i < size - 4; i += 4) {
          ctx.fillRect(x + size / 2 - 1, y + i, 2, 2);
        }
      }
      // 边框(暖金)
      ctx.fillStyle = `rgba(255, 170, 80, ${a})`;
      ctx.fillRect(x, y, size, 2);
      ctx.fillRect(x, y + size - 2, size, 2);
      ctx.fillRect(x, y, 2, size);
      ctx.fillRect(x + size - 2, y, 2, size);
    }
  }

  function drawLaserBullets() {
    for (const b of laserBullets) {
      const x = Math.round(b.x), y = Math.round(b.y), s = b.w;
      // 红色外光晕
      ctx.fillStyle = 'rgba(255, 60, 60, 0.45)';
      ctx.fillRect(x - 3, y - 3, s + 6, s + 6);
      // 黑边(让弹道在暖背景上更突兀)
      ctx.fillStyle = '#1a0a0a';
      ctx.fillRect(x - 1, y - 1, s + 2, s + 2);
      // 主体 - 鲜红
      ctx.fillStyle = '#ff2a2a';
      ctx.fillRect(x, y, s, s);
      // 内部亮红
      ctx.fillStyle = '#ff6f6f';
      ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
      // 白心(高对比)
      ctx.fillStyle = '#ffffff';
      const c = Math.max(1, Math.floor(s / 3));
      ctx.fillRect(x + Math.floor(s/2), y + Math.floor(s/2), c, c);
      // 弹道尾迹
      const sp = len(b.vx, b.vy);
      const tx = -b.vx / sp * 5;
      const ty = -b.vy / sp * 5;
      ctx.fillStyle = 'rgba(255, 80, 80, 0.6)';
      ctx.fillRect(x + tx, y + ty, s, s);
    }
  }

  function drawMonsterBullets() {
    for (const b of monsterBullets) {
      const x = Math.round(b.x), y = Math.round(b.y), s = b.w;
      // 外光晕(亮蓝紫)
      ctx.fillStyle = 'rgba(80, 60, 200, 0.5)';
      ctx.fillRect(x - 2, y - 2, s + 4, s + 4);
      // 黑边
      ctx.fillStyle = '#0a0a1a';
      ctx.fillRect(x - 1, y - 1, s + 2, s + 2);
      // 主体 - 深紫蓝(每级略有差异)
      ctx.fillStyle = b.color;
      ctx.fillRect(x, y, s, s);
      // 内层亮色
      ctx.fillStyle = b.inner || '#a890ff';
      ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
      // 白心高光
      ctx.fillStyle = '#ffffff';
      const c = Math.max(1, Math.floor(s / 3));
      ctx.fillRect(x + Math.floor(s/2), y + Math.floor(s/2), c, c);
    }
  }

  function drawPickups() {
    for (const p of pickups) {
      // 寿命 < 2s 时闪烁提醒玩家
      if (p.life < 120 && (Math.floor(p.life / 8) % 2 === 0)) continue;
      const x = Math.round(p.x);
      const y = Math.round(p.y) + Math.sin(p.bob) * 2;
      const s = p.w;
      // 翠绿光晕
      ctx.fillStyle = 'rgba(0, 180, 90, 0.45)';
      ctx.fillRect(x - 4, y - 4, s + 8, s + 8);
      // 黑描边(让十字在浅背景上更醒目)
      ctx.fillStyle = '#0a2010';
      ctx.fillRect(x - 1, y, s + 2, s);
      ctx.fillRect(x, y - 1, s, s + 2);
      // 翠绿主体
      ctx.fillStyle = '#0a8a3a';
      ctx.fillRect(x, y, s, s);
      // 深绿阴影边
      ctx.fillStyle = '#075a25';
      ctx.fillRect(x, y, s, 1);
      ctx.fillRect(x, y, 1, s);
      ctx.fillRect(x + s - 1, y, 1, s);
      ctx.fillRect(x, y + s - 1, s, 1);
      // 白色十字(生命药水标志)
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 4, y + 2, s - 8, s - 4);
      ctx.fillRect(x + 2, y + 4, s - 4, s - 8);
      // 高光
      ctx.fillStyle = '#bff5d4';
      ctx.fillRect(x + 4, y + 2, 2, 2);
    }
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  // ===== 主循环 =====
  function loop() {
    // 屏幕抖动
    ctx.save();
    if (shake > 0) {
      ctx.translate(irand(-2, 2), irand(-2, 2));
      shake--;
    }

    drawBackground();

    if (state === 'playing' || state === 'levelup') {
      gameTime++;
      if (state === 'playing') {
        updatePlayer();
        updateMonsters();
        updateBullets();
        updatePickups();
        updateParticles();
        checkCollisions();
        collectPickups();
        pruneMonsters();
        spawnLogic();
      } else {
        // 暂停时也保持渲染但不前进
        updateBullets();
        updatePickups();
        updateParticles();
        collectPickups();
        pruneMonsters();
      }
    }

    // 渲染层
    drawPickups();
    drawMonsters();
    drawMonsterBullets();
    drawSlashes();
    drawLaserBullets();
    drawParticles();
    drawPlayer();
    drawBossBar();   // BOSS 血条最后画,保证在所有元素之上

    ctx.restore();

    // HUD
    updateUI();

    requestAnimationFrame(loop);
  }

  // ===== 启动 =====

  // 暴露给 e2e 自检的只读探针(不影响游戏运行)
  window.__game = {
    get player()         { return { ...player }; },
    set hp(v)            { player.hp = v; },
    set maxHp(v)         { player.maxHp = v; },
    get state()          { return state; },
    get gameTime()       { return gameTime; },
    get monsterCount()   { return monsters.length; },
    get monsterBullets() { return monsterBullets.length; },
    get laserBullets()   { return laserBullets.length; },
    get slashes()        { return slashes.length; },
    get pickupCount()    { return pickups.length; },
    get monsterLevels()  {
      const c = { 1:0, 2:0, 3:0, 4:0, 5:0, 6:0, 7:0 };
      for (const m of monsters) c[m.lv]++;
      return c;
    },
    get tier()           { return getMonsterTier(); },
    get maxMonsters()    { return getMaxMonsters(); },
    // 详细子弹快照 (调试用, 返回当前所有激光子弹的速度向量)
    get laserSnapshot()  { return laserBullets.map(b => ({ vx: b.vx, vy: b.vy, x: b.x, y: b.y })); },
    get slashSnapshot()  { return slashes.map(s => ({ x: s.x, y: s.y, w: s.w, h: s.h })); },
    setWeapon(w)         { player.weapon = (w === 'laser' ? 'laser' : 'knife'); },
    set directions(v)    { player.directions = v; },
    set range(v)         { player.range = v; },
    fireKnifeNow()       { if (player.weapon === 'knife') fireKnife(); },
    forceLevelUp() {
      // 调试用: 直接让玩家升级
      document.getElementById('gameover-modal').classList.add('hidden');
      player.xp = player.xpToNext;
      const dummy = { xp: 0, dead: false, x: -100, y: -100, w: 1, h: 1, color: '#000' };
      killMonster(dummy);
    },
    setLevel(lv) {
      // 调试用: 直接跳到指定等级
      document.getElementById('levelup-modal').classList.add('hidden');
      document.getElementById('gameover-modal').classList.add('hidden');
      player.lv = Math.max(1, lv);
      player.xp = 0;
      player.xpToNext = xpForLevel(player.lv);
      // 清场: 避免上一阶段的怪残留
      monsters.length = 0;
      monsterBullets.length = 0;
      laserBullets.length = 0;
      pickups.length = 0;
      state = 'playing';
    },
    setGodMode(on) {
      // 调试用: 无敌, 用于截图 / 长流程验证
      player.god = !!on;
    },
    setSilent(on) {
      // 调试用: 玩家不下达攻击, 避免怪被打死影响统计
      player.silent = !!on;
    },
    get pickupTimer() { return pickupTimer; },
    get pickupLife() { return pickups.length > 0 ? pickups[0].life : -1; },
    spawnPickupAtPlayer() {
      // 调试: 在玩家身上生成一个道具, 用于测试拾取
      pickups.push({
        x: player.x + player.w / 2 - 8,
        y: player.y + player.h / 2 - 8,
        w: 17, h: 17,
        life: 600, maxLife: 600,
        bob: 0
      });
    },
    spawnPickupAtFar() {
      // 调试: 在远离玩家的地方生成一个道具
      pickups.push({
        x: 50, y: 50, w: 17, h: 17,
        life: 600, maxLife: 600,
        bob: 0
      });
    },
    forcePickup() {
      // 调试: 立即触发一次 pickup 刷新
      spawnPickup();
      pickupTimer = irand(600, 1200);
    },
    clearPickups() {
      // 调试: 清空所有 pickup, 计时器设大防止自然刷新干扰
      pickups.length = 0;
      pickupTimer = 100000;
    }
  };

  document.getElementById('btn-start').addEventListener('click', () => {
    document.getElementById('start-modal').classList.add('hidden');
    resetGame();
  });
  document.getElementById('btn-restart').addEventListener('click', () => {
    document.getElementById('gameover-modal').classList.add('hidden');
    resetGame();
  });

  // 第一次进入:先渲染一帧再启动
  loop();
})();
