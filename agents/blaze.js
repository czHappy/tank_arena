/// <reference path="../agent.d.ts" />
registerAgent(
  class Blaze extends TankAgent {
    static meta = { id: "blaze", name: "Blaze", color: "#ff6861", style: "近身突击", version: "1.0" };
    tactics = new Tactics(this.random);

    /** @param {Observation} view */
    decide(view) {
      const target = this.tactics.selectTarget(view);
      return this.tactics.engage(view, target, {
        range: 65,
        strafe: 0.22,
        lead: 0.55,
        dodge: 0.14,
      });
    }
  },
);
