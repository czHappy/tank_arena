/** 浏览器全局接口 v2。所有时间均以逻辑帧计，速度以地图单位/秒计。 */
interface TankState {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 炮塔实际方向，弧度。从右方开始，顺时针增加。 */
  angle: number;
  hp: number;
  kills: number;
  damage: number;
  /** 本帧更新之前的装填倒计时 */
  cooldown: number;
}
interface Shot {
  owner: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  bounces: number;
}
interface ArenaRules {
  width: number;
  height: number;
  radius: number;
  hz: number;
  decisionHz: number;
  speed: number;
  turn: number;
  shotSpeed: number;
  shotRadius: number;
  shotLife: number;
  bounces: number;
  damage: number;
  reload: number;
  hp: number;
  /** shrinkAt 和 closeAt 单位为秒，zoneDps 为每秒伤害。 */
  shrinkAt: number;
  closeAt: number;
  zoneDps: number;
}
interface Observation {
  tick: number;
  /** 全场统一的性能上限和对战规则。角色只能提交 Action。 */
  readonly rules: Readonly<ArenaRules>;
  self: TankState;
  enemies: TankState[];
  walls: [left: number, top: number, width: number, height: number][];
  bullets: Shot[];
  zone: { x: number; y: number; radius: number; active: boolean };
}
interface Action {
  /** 世界坐标系的速度比例，向右、向下为正。向量长度上限为 1。 */
  dx: number;
  dy: number;
  /** 炮塔期望方向，弧度。 */
  aim: number;
  /** 在本次指令生效期间一旦装填完成即开火。 */
  fire: boolean;
}
interface AgentMeta {
  id: string;
  name: string;
  color: string;
  style: string;
  version?: string;
}
interface AgentContext {
  random: () => number;
}
declare abstract class TankAgent {
  constructor(context: AgentContext);
  readonly random: () => number;
  abstract decide(view: Observation): Action;
}
interface AgentClass {
  readonly meta: AgentMeta;
  new (context: AgentContext): TankAgent;
}
declare function registerAgent(agent: AgentClass): void;
/** 可选战术工具。range 为交战距离，strafe 为横向速度比例，lead 为预判系数，dodge 为提前避弹秒数。 */
declare class Tactics {
  constructor(random: () => number);
  selectTarget(view: Observation, hpWeight?: number): TankState;
  engage(
    view: Observation,
    target: TankState,
    options: {
      range: number;
      strafe: number;
      lead: number;
      dodge: number;
    },
  ): Action;
}
/** 兼容 v1 工厂式策略。 */
interface AgentSpec extends AgentMeta {
  create(context: AgentContext): (view: Observation) => Action;
}
declare function registerAgent(spec: AgentSpec): void;
