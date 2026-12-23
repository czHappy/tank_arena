/// <reference path="../agent.d.ts" />
registerAgent(
  class Flash extends TankAgent {
    static meta = { id: "flash", name: "Flash", color: "#ffda4d", style: "高速绕袭", version: "1.0" };
    tactics = new Tactics(this.random);

    /** @param {Observation} view */
    decide(view) {
      const target = this.tactics.selectTarget(view);
      return this.tactics.engage(view, target, {
        range: 120,
        strafe: 1,
        lead: 0.5,
        dodge: 0.34,
      });
    }
  },
);
