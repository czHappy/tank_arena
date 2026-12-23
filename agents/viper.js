/// <reference path="../agent.d.ts" />
registerAgent(
  class Viper extends TankAgent {
    static meta = { id: "viper", name: "Viper", color: "#39f6ba", style: "灵活游击", version: "1.0" };
    tactics = new Tactics(this.random);

    /** @param {Observation} view */
    decide(view) {
      const target = this.tactics.selectTarget(view);
      return this.tactics.engage(view, target, {
        range: 190,
        strafe: 0.78,
        lead: 0.75,
        dodge: 0.38,
      });
    }
  },
);
