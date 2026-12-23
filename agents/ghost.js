/// <reference path="../agent.d.ts" />
registerAgent(
  class Ghost extends TankAgent {
    static meta = { id: "ghost", name: "Ghost", color: "#bc91ff", style: "远程狙击", version: "1.0" };
    tactics = new Tactics(this.random);

    /** @param {Observation} view */
    decide(view) {
      const target = this.tactics.selectTarget(view);
      return this.tactics.engage(view, target, {
        range: 390,
        strafe: 0.26,
        lead: 1,
        dodge: 0.29,
      });
    }
  },
);
