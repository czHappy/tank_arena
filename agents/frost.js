/// <reference path="../agent.d.ts" />
registerAgent(
  class Frost extends TankAgent {
    static meta = { id: "frost", name: "Frost", color: "#609dff", style: "极限闪避", version: "1.0" };
    tactics = new Tactics(this.random);

    /** @param {Observation} view */
    decide(view) {
      const target = this.tactics.selectTarget(view);
      return this.tactics.engage(view, target, {
        range: 228,
        strafe: 0.58,
        lead: 0.6,
        dodge: 0.56,
      });
    }
  },
);
