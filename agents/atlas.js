/// <reference path="../agent.d.ts" />
registerAgent(
  class Atlas extends TankAgent {
    static meta = { id: "atlas", name: "Atlas", color: "#ff994d", style: "稳守反击", version: "1.0" };
    tactics = new Tactics(this.random);

    /** @param {Observation} view */
    decide(view) {
      const target = this.tactics.selectTarget(view);
      return this.tactics.engage(view, target, {
        range: 262,
        strafe: 0.14,
        lead: 0.85,
        dodge: 0.4,
      });
    }
  },
);
