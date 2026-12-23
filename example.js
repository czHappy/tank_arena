/// <reference path="./agent.d.ts" />
// 复制为 agents/rook.js 时，将上面的路径改成 ../agent.d.ts。
registerAgent(
  class Rook extends TankAgent {
    static meta = { id: "rook", name: "Rook", color: "#c5f878", style: "最近追击", version: "1.0" };

    /** @param {Observation} view */
    decide({ self, enemies }) {
      /** @param {TankState} t */
      const distance = (t) => Math.hypot(t.x - self.x, t.y - self.y);
      const target = enemies.reduce((a, b) => (distance(a) < distance(b) ? a : b));
      const aim = Math.atan2(target.y - self.y, target.x - self.x);
      return { dx: Math.cos(aim), dy: Math.sin(aim), aim, fire: Math.cos(aim - self.angle) > 0.99 };
    }
  },
);
