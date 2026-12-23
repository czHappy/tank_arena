"use strict";

// One instance per tank per match. Subclasses own all mutable strategy state.
class TankAgent {
  constructor({ random }) {
    if (new.target === TankAgent) throw Error("TankAgent 是抽象基类，请使用子类");
    this.random = random;
  }

  decide(view) {
    throw Error("请实现同步 decide(view) 方法");
  }
}

function classToSpec(Agent) {
  const decide = Agent.prototype?.decide;
  if (
    !(Agent.prototype instanceof TankAgent) ||
    !Agent.meta ||
    typeof decide !== "function" ||
    decide === TankAgent.prototype.decide ||
    decide.constructor.name !== "Function"
  ) {
    throw Error("角色类须继承 TankAgent、声明 static meta 并实现同步 decide(view)");
  }
  return {
    ...Agent.meta,
    create(context) {
      const instance = new Agent(context);
      return instance.decide.bind(instance);
    },
  };
}
