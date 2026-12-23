/// <reference path="../agent.d.ts" />
registerAgent(
  class Nova extends TankAgent {
    static meta = { id: "nova", name: "Nova", color: "#ff7ac2", style: "残血收割", version: "1.0" };
    tactics = new Tactics(this.random);

    /** @param {Observation} view */
    decide(view) {
      const target = this.tactics.selectTarget(view, 4);
      return this.tactics.engage(view, target, {
        range: 176,
        strafe: 0.45,
        lead: 0.8,
        dodge: 0.27,
      });
    }
  },
);
