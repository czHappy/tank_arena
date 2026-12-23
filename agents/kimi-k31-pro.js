/// <reference path="../agent.d.ts" />
// Kimi-K31-Pro · 蛇形缠斗
// 与候选方向枚举不同，本角色用连续力场合成移动：环绕向量、弹道规避力、
// 墙面滑动、圈心拉力和防角落推力。瞄准使用指数平滑后的敌人速度做截击。
registerAgent(
  class KimiK31Pro extends TankAgent {
    static meta = {
      id: "kimi-k31-pro",
      name: "Kimi-K31-Pro",
      color: "#10b981",
      style: "蛇形缠斗",
      version: "1.0",
    };
    side = this.random() < 0.5 ? -1 : 1;
    focus = "";
    lastHp = 0;
    /** @type {Map<string,{vx:number,vy:number}>} 敌人速度的指数滑动平均 */
    track = new Map();
    /** @type {{x:number,y:number}[]|null} 静态绕行角点 */
    corners = null;
    /** @type {{x:number,y:number}|null} 已承诺的路径点，避免来回摇摆 */
    wp = null;
    wpTtl = 0;
    /** 闪避方向承诺：穿过弹道线后方向会翻转，必须锁定一段时间才真正躲开 */
    dodgeX = 0;
    dodgeY = 0;
    dodgeTtl = 0;
    dodgeW = 0;
    /** 交战距离平滑，避免随装填状态跳变而来回往返 */
    rangeS = 0;
    /** 视线迟滞：目标不可见后持续绕行接近 0.6 秒，避免在墙边来回抖动 */
    lostTtl = 0;
    /** @param {Observation} view */
    decide({ self: s, enemies, bullets, walls, zone, rules: r }) {
      const W = r.width,
        H = r.height,
        R = r.radius,
        SR = r.shotRadius;
      const V = r.speed,
        BV = r.shotSpeed,
        HZ = r.hz;
      const HIT = R + SR;
      const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      const len = (x, y) => Math.hypot(x, y);

      const solid = (x, y, pad) => {
        if (x < pad || y < pad || x > W - pad || y > H - pad) return true;
        for (const w of walls)
          if (x > w[0] - pad && x < w[0] + w[2] + pad && y > w[1] - pad && y < w[1] + w[3] + pad) return true;
        return false;
      };
      // 射线求交：从 (x,y) 沿单位向量 (ux,uy) 前进，返回最近命中距离与反射轴。
      // 轴 0 表示竖直面（翻转 x 分量），轴 1 表示水平面。
      const rayHit = (x, y, ux, uy, pad) => {
        let best = Infinity,
          axis = 0;
        if (ux > 1e-9) {
          const t = (W - pad - x) / ux;
          if (t > 1e-6 && t < best) ((best = t), (axis = 0));
        } else if (ux < -1e-9) {
          const t = (pad - x) / ux;
          if (t > 1e-6 && t < best) ((best = t), (axis = 0));
        }
        if (uy > 1e-9) {
          const t = (H - pad - y) / uy;
          if (t > 1e-6 && t < best) ((best = t), (axis = 1));
        } else if (uy < -1e-9) {
          const t = (pad - y) / uy;
          if (t > 1e-6 && t < best) ((best = t), (axis = 1));
        }
        for (const w of walls) {
          const x0 = w[0] - pad,
            x1 = w[0] + w[2] + pad,
            y0 = w[1] - pad,
            y1 = w[1] + w[3] + pad;
          let lo = 0,
            hi = Infinity,
            ax = 0;
          if (Math.abs(ux) < 1e-9) {
            if (x < x0 || x > x1) continue;
          } else {
            let a = (x0 - x) / ux,
              b = (x1 - x) / ux;
            if (a > b) [a, b] = [b, a];
            if (a > lo) ((lo = a), (ax = 0));
            if (b < hi) hi = b;
          }
          if (Math.abs(uy) < 1e-9) {
            if (y < y0 || y > y1) continue;
          } else {
            let a = (y0 - y) / uy,
              b = (y1 - y) / uy;
            if (a > b) [a, b] = [b, a];
            if (a > lo) ((lo = a), (ax = 1));
            if (b < hi) hi = b;
          }
          if (hi > 1e-6 && lo <= hi && lo < best) ((best = lo), (axis = ax));
        }
        return { t: best, axis };
      };
      // 两点间是否通畅（对膨胀墙与边界）。
      const los = (x0, y0, x1, y1, pad) => {
        const dx = x1 - x0,
          dy = y1 - y0,
          L = len(dx, dy);
        if (L < 1e-6) return true;
        return rayHit(x0, y0, dx / L, dy / L, pad).t >= L - 1e-6;
      };

      // 平滑敌人速度：抖动变向的目标用均值预判，比瞬时速度更稳。
      for (const e of enemies) {
        const rec = this.track.get(e.id);
        if (rec) {
          rec.vx = rec.vx * 0.72 + e.vx * 0.28;
          rec.vy = rec.vy * 0.72 + e.vy * 0.28;
        } else this.track.set(e.id, { vx: e.vx, vy: e.vy });
      }

      // 选敌：距离、视线、残血收割、转向成本与目标连续性。
      const info = enemies.map((e) => {
        const d = len(e.x - s.x, e.y - s.y);
        const vis = los(s.x, s.y, e.x, e.y, SR);
        const bearing = Math.atan2(e.y - s.y, e.x - s.x);
        const cost =
          d +
          (vis ? 0 : 250) +
          e.hp * 0.9 -
          (e.hp <= r.damage ? 90 : 0) +
          24 * Math.abs(wrap(bearing - s.angle)) -
          (this.focus === e.id ? 35 : 0);
        return { e, d, vis, bearing, cost };
      });
      const pick = info.reduce((a, b) => (a.cost <= b.cost ? a : b));
      const { e, d, vis, bearing } = pick;
      this.focus = e.id;
      // 受击立即反转环绕方向，打断对手的预判节奏。
      if (this.lastHp && s.hp < this.lastHp) this.side *= -1;
      this.lastHp = s.hp;
      if (this.random() < 0.03) this.side *= -1;

      // 静态角点：墙外一圈可通行点，用于贪心绕行。
      if (!this.corners) {
        const pad = R + 9,
          pts = [];
        for (const [x, y, w, h] of walls)
          for (const px of [x - pad, x + w + pad])
            for (const py of [y - pad, y + h + pad]) if (!solid(px, py, R)) pts.push({ x: px, y: py });
        this.corners = pts;
      }
      // 承诺一个路径点 1 秒，到达或超时后重选，避免在墙前来回抖动。
      const route = (gx, gy) => {
        // 已选路径点优先走完；不能因墙角视线短暂恢复就取消，否则会逐帧折返。
        if (this.wp) {
          if (this.wpTtl > 0 && len(this.wp.x - s.x, this.wp.y - s.y) > 16) {
            this.wpTtl--;
            return this.wp;
          }
          this.wp = null;
        }
        if (los(s.x, s.y, gx, gy, R)) return { x: gx, y: gy };
        let best = null,
          bestCost = Infinity;
        for (const c of this.corners) {
          if (!los(s.x, s.y, c.x, c.y, R)) continue;
          const cost =
            len(c.x - s.x, c.y - s.y) + len(gx - c.x, gy - c.y) + (los(c.x, c.y, gx, gy, R) ? 0 : 240);
          if (cost < bestCost) ((bestCost = cost), (best = c));
        }
        this.wp = best;
        this.wpTtl = 10;
        return best ?? { x: gx, y: gy };
      };

      // 交战距离：敌装填我就绪则贴近缠斗；我装填敌就绪稍拉开；圈内压缩距离。
      const duel = enemies.length === 1;
      const ready = s.cooldown <= 6;
      let range = duel ? 185 : 240;
      if (e.cooldown > 22 && ready) range = 95;
      else if (!ready && e.cooldown <= 10) range = duel ? 235 : 265;
      if (zone.active) range = Math.min(range, Math.max(70, zone.radius * 0.55));
      this.rangeS = this.rangeS ? this.rangeS * 0.8 + range * 0.2 : range;
      range = this.rangeS;

      // 环绕向量：径向控距 + 切向绕行；目标不可见时改为绕路接近。
      const radial = clamp((d - range) / 70, -1, 1);
      let gx = e.x,
        gy = e.y;
      const zd = len(s.x - zone.x, s.y - zone.y);
      const zoneOut = zone.active && zd > zone.radius - 95;
      if (zoneOut) {
        gx = zone.x;
        gy = zone.y;
        if (solid(gx, gy, R)) {
          outer: for (const ring of [45, 90, 135])
            for (let k = 0; k < 8; k++) {
              const a = (k * Math.PI) / 4,
                x = zone.x + Math.cos(a) * ring,
                y = zone.y + Math.sin(a) * ring;
              if (!solid(x, y, R)) {
                gx = x;
                gy = y;
                break outer;
              }
            }
        }
      }
      let mx, my;
      if (!vis) this.lostTtl = 6;
      else if (this.lostTtl > 0) this.lostTtl--;
      if (zoneOut || this.lostTtl > 0) {
        const p = route(gx, gy),
          L = len(p.x - s.x, p.y - s.y) || 1;
        mx = (p.x - s.x) / L;
        my = (p.y - s.y) / L;
      } else {
        mx = Math.cos(bearing) * radial - Math.sin(bearing) * this.side * 0.9;
        my = Math.sin(bearing) * radial + Math.cos(bearing) * this.side * 0.9;
        // 圈内的持续软拉力，防止残局还停在外围。
        if (zone.active && zd > zone.radius * 0.45 && zd > 1) {
          mx += ((zone.x - s.x) / zd) * 0.5;
          my += ((zone.y - s.y) / zd) * 0.5;
        }
      }

      // 防角落推力：同时贴近两条边时往场心挤，保留闪避空间。
      const edgeX = Math.min(s.x, W - s.x),
        edgeY = Math.min(s.y, H - s.y);
      if (edgeX < 130 && edgeY < 130) {
        const L = len(W / 2 - s.x, H / 2 - s.y) || 1;
        const w = (1 - Math.min(edgeX, edgeY) / 130) * 1.3;
        mx += ((W / 2 - s.x) / L) * w;
        my += ((H / 2 - s.y) / L) * w;
      }

      // 墙面间隙：贴墙太近会被切断视线，也容易卡住，轻轻往外推。
      for (const w of walls) {
        const nx = clamp(s.x, w[0], w[0] + w[2]),
          ny = clamp(s.y, w[1], w[1] + w[3]);
        const gap = len(s.x - nx, s.y - ny) - R;
        if (gap < 20) {
          const L = len(s.x - nx, s.y - ny) || 1;
          const f = (1 - Math.max(0, gap) / 20) * 0.9;
          mx += ((s.x - nx) / L) * f;
          my += ((s.y - ny) / L) * f;
        }
      }

      // 相对运动避弹：把我自己的速度也算进最近接近点，才知道是否真的会被追上。
      let alarm = 0,
        bestW = 0,
        bestX = 0,
        bestY = 0;
      for (const b of bullets) {
        if (b.owner === s.id) continue;
        const spd = len(b.vx, b.vy) || BV;
        let ux = b.vx / spd,
          uy = b.vy / spd,
          px = b.x,
          py = b.y;
        if (len(s.x - px, s.y - py) > spd * 0.85 + V * 0.85 + HIT + 30) continue;
        let left = Math.min(0.85, (r.shotLife - b.age) / HZ),
          bounced = b.bounces,
          t0 = 0;
        for (let leg = 0; leg < 2 && left > 0; leg++) {
          const hitInfo = rayHit(px, py, ux, uy, SR);
          const legTime = Math.min(left, hitInfo.t / spd);
          const bvx = ux * spd,
            bvy = uy * spd;
          const rx = s.x - px,
            ry = s.y - py;
          const rvx = s.vx - bvx,
            rvy = s.vy - bvy;
          const den = rvx * rvx + rvy * rvy || 1;
          const tt = clamp(-(rx * rvx + ry * rvy) / den, t0, t0 + legTime);
          const gap = len(rx + rvx * tt, ry + rvy * tt);
          if (gap < HIT + 14 && tt < 0.55) {
            const w = (1 - tt / 0.55) * (1 - gap / (HIT + 14));
            alarm = Math.max(alarm, w);
            if (w > bestW) {
              // 在这条弹道的几个逃逸方向里，选预期间隙最大且不会撞墙的一个。
              const te = clamp(tt, 0.1, 0.45);
              const cands = [
                [-uy, ux],
                [uy, -ux],
              ];
              if (len(s.vx, s.vy) > 12) cands.push([s.vx / V, s.vy / V], [-s.vx / V, -s.vy / V]);
              let gain = -Infinity;
              for (const [cx, cy] of cands) {
                if (solid(s.x + cx * V * 0.12, s.y + cy * V * 0.12, R)) continue;
                const g = len(rx + (cx * V - bvx) * te, ry + (cy * V - bvy) * te);
                if (g > gain) {
                  gain = g;
                  bestX = cx;
                  bestY = cy;
                }
              }
              if (gain > -Infinity) bestW = w;
            }
          }
          const tHit = hitInfo.t / spd;
          if (tHit <= left && bounced < r.bounces && hitInfo.t < Infinity) {
            px += ux * hitInfo.t;
            py += uy * hitInfo.t;
            if (hitInfo.axis === 0) ux = -ux;
            else uy = -uy;
            px += ux * 0.5;
            py += uy * 0.5;
            left -= tHit;
            t0 += tHit;
            bounced++;
          } else break;
        }
      }
      // 方向承诺：锁定 0.3 秒，只有明显更紧急的威胁才打断。
      if (this.dodgeTtl > 0) this.dodgeTtl--;
      if (bestW > 0.2 && (this.dodgeTtl <= 0 || bestW > this.dodgeW * 1.5)) {
        this.dodgeX = bestX;
        this.dodgeY = bestY;
        this.dodgeTtl = 3;
      }
      this.dodgeW = bestW;
      if (this.dodgeTtl > 0 && alarm > 0.15) {
        // 紧急时闪避让环绕让位，避免两股力互相抵消原地不动。
        const k = 1.2 + 2.6 * alarm;
        mx = mx * (1 - Math.min(0.85, alarm)) + this.dodgeX * k;
        my = my * (1 - Math.min(0.85, alarm)) + this.dodgeY * k;
      }

      // 混战排斥：非目标敌人靠得太近就轻轻推开，避免被两车夹住。
      for (const c of info) {
        if (c.e.id === e.id || c.d > 340) continue;
        const w = (1 - c.d / 340) * (c.vis ? 0.8 : 0.3);
        mx += ((s.x - c.e.x) / (c.d || 1)) * w;
        my += ((s.y - c.e.y) / (c.d || 1)) * w;
      }

      // 墙面滑动：前方被堵时投影到切线，两个方向都堵就掉头；最后统一归一化。
      const step = V * 0.12,
        L0 = len(mx, my);
      if (L0 > 1e-6) {
        let ux = mx / L0,
          uy = my / L0;
        const mag = Math.min(1, L0);
        if (solid(s.x + ux * step, s.y + uy * step, R)) {
          if (!solid(s.x + ux * step, s.y, R)) uy = 0;
          else if (!solid(s.x, s.y + uy * step, R)) ux = 0;
          else {
            // 两轴都受阻时选择固定侧切线，绝不直接反向造成逐帧振荡。
            const tx = -uy * this.side,
              ty = ux * this.side;
            if (!solid(s.x + tx * step, s.y + ty * step, R)) {
              ux = tx;
              uy = ty;
            } else if (!solid(s.x - tx * step, s.y - ty * step, R)) {
              ux = -tx;
              uy = -ty;
            } else {
              ux = 0;
              uy = 0;
            }
          }
        }
        mx = ux * mag;
        my = uy * mag;
      } else {
        mx = 0;
        my = 0;
      }

      // 瞄准：远距离用平滑速度抑制抖动，近距离用瞬时速度避免滤波延迟。
      const rec = this.track.get(e.id) ?? { vx: e.vx, vy: e.vy };
      const mix = clamp((d - 140) / 120, 0, 1);
      const pvx = e.vx * (1 - mix) + rec.vx * mix,
        pvy = e.vy * (1 - mix) + rec.vy * mix;
      const rx = e.x - s.x,
        ry = e.y - s.y;
      let t = d / BV;
      for (let i = 0; i < 4; i++) t = Math.min(0.75, len(rx + pvx * t, ry + pvy * t) / BV);
      const ax = e.x + pvx * t * 0.95,
        ay = e.y + pvy * t * 0.95;
      let aimX = ax,
        aimY = ay,
        canFire = vis;
      if (vis && !los(s.x, s.y, ax, ay, SR)) {
        let lo = 0,
          hi = 1;
        for (let i = 0; i < 5; i++) {
          const mid = (lo + hi) / 2,
            x = e.x + (ax - e.x) * mid,
            y = e.y + (ay - e.y) * mid;
          if (los(s.x, s.y, x, y, SR)) lo = mid;
          else hi = mid;
        }
        aimX = e.x + (ax - e.x) * lo;
        aimY = e.y + (ay - e.y) * lo;
      }
      const aim = Math.atan2(aimY - s.y, aimX - s.x);
      const span = Math.max(40, len(aimX - s.x, aimY - s.y));
      const tol = r.turn / HZ + Math.min(0.2, (HIT * 0.8) / span);
      const fire = canFire && Math.abs(wrap(aim - s.angle)) < tol;
      return { dx: mx || 0, dy: my || 0, aim, fire };
    }
  },
);