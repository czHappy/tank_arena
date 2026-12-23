/// <reference path="../agent.d.ts" />
registerAgent(
  class Echo extends TankAgent {
    static meta = { id: "echo", name: "Echo", color: "#39e5ff", style: "预判追击", version: "1.0" };
    tactics = new Tactics(this.random);

    /** @param {Observation} view */
    decide(view) {
      const target = this.tactics.selectTarget(view);
      return this.tactics.engage(view, target, {
        range: 148,
        strafe: 0.38,
        lead: 1,
        dodge: 0.24,
      });
    }
  },
);
