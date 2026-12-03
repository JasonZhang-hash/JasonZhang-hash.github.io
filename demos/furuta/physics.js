import { balanceGains, swingPlan } from "./model-data.js";

// Single-link model ported from Furuta Lab's physics.py.
// The rod angle is measured from down; the motor acts on the horizontal arm.
export const DT = 0.004;
const ARM = 0.16;
const ROD = 0.18;
const CENTER_OF_MASS = 0.151;
const MASS = 0.016;
const INERTIA = 0.003;
const GRAVITY = 9.80665;
const MOTOR_LAG = 0.08;
const NO_LOAD_SPEED = 620 * 2 * Math.PI / 60;
const NOMINAL_LIMIT = 0.074;
const GOAL = 2 * GRAVITY * MASS * CENTER_OF_MASS;
const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));
const dot = (left, right) => left.reduce((sum, value, index) => sum + value * right[index], 0);
export const wrap = angle => ((angle + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;

export class SingleFuruta {
  constructor(mode) {
    this.mode = mode;
    this.limit = mode === "swing" ? swingPlan.limit : NOMINAL_LIMIT;
    this.gain = mode === "swing" ? balanceGains.swing : balanceGains.balance;
    this.captured = mode === "balance";
    const angle = this.captured ? Math.PI + Math.PI / 90 : mode === "passive" ? 35 * Math.PI / 180 : 0;
    this.state = [0, angle, 0, 0, 0];
    this.time = 0;
    this.phase = "READY";
    this.attempt = 1;
    this.swingStep = this.swingCommand = this.quietSteps = 0;
    this.balanceLost = this.homing = false;
  }

  kick() {
    this.state[3] += this.captured ? 0.72 : 1.2;
  }

  recoverSwing() {
    const [arm, rod, armRate, rodRate, torque] = this.state;
    const down = Math.abs(wrap(rod)) < 0.045;
    const quiet = Math.max(Math.abs(armRate), Math.abs(rodRate)) < 0.08 && Math.abs(torque) < 0.003;
    this.phase = "WAIT";
    if ((down && quiet && Math.abs(arm) > 0.035) || this.homing) {
      this.homing = Math.abs(arm) > 0.022;
      this.quietSteps = 0;
      if (this.homing) {
        this.phase = "HOME";
        return clamp(-0.035 * arm - 0.028 * armRate, 0.018);
      }
    }
    if (down && quiet && Math.abs(arm) <= 0.035) {
      if (++this.quietSteps >= Math.round(0.65 / DT)) {
        this.state[1] = wrap(rod);
        this.swingStep = this.quietSteps = 0;
        this.balanceLost = false;
        this.attempt++;
        return this.command();
      }
    } else {
      this.quietSteps = 0;
    }
    return clamp(-0.028 * armRate, 0.028);
  }

  command() {
    if (this.mode === "passive") {
      this.phase = "PASSIVE";
      return 0;
    }
    const [arm, rod, armRate, rodRate, torque] = this.state;
    const error = wrap(rod - Math.PI);
    if (this.captured && Math.abs(error) > 0.35) {
      this.captured = false;
      this.balanceLost = true;
    }
    if (this.captured) {
      this.phase = "BALANCE";
      return -dot(this.gain, [arm, error, armRate, rodRate, torque]);
    }
    if (this.mode !== "swing") {
      this.phase = "LOST";
      return 0;
    }
    if (this.balanceLost) return this.recoverSwing();

    const { block, samples } = swingPlan;
    const sample = samples[Math.floor(this.swingStep / block)];
    if (!sample) {
      this.captured = Math.abs(error) < 0.07 && Math.abs(rodRate) < 0.45 &&
        Math.abs(armRate) < 0.6 && Math.abs(arm) < 0.4 && Math.abs(torque) < 0.15 * this.limit;
      this.balanceLost = !this.captured;
      return this.command();
    }
    if (this.swingStep % block === 0) {
      const [command, reference, gain] = sample;
      const error = this.state.map((value, index) => value - reference[index]);
      this.swingCommand = this.limit * (command - dot(gain, error));
    }
    this.swingStep++;
    this.phase = this.swingStep <= block ? "SEED" : torque * armRate < -0.002 ? "BRAKE" : "SWING";
    return this.swingCommand;
  }

  step() {
    let command = this.command();
    const [arm, , armRate] = this.state;
    const active = this.mode !== "passive" && this.phase !== "LOST";
    if (active && Math.abs(arm) > 2.6 && (arm * armRate > 0 || arm * command > 0)) {
      command = -Math.sign(arm) * this.limit;
      this.phase = "LIMIT";
    }
    const target = active ? clamp(clamp(command, this.limit) - this.limit * armRate / NO_LOAD_SPEED, this.limit) : 0;
    const rhs = ([, angle, armRate, rodRate, torque]) => {
      const s = CENTER_OF_MASS * Math.sin(angle);
      const c = CENTER_OF_MASS * Math.cos(angle);
      const biasX = -ARM * armRate ** 2 - 2 * armRate * c * rodRate;
      const biasY = -s * (rodRate ** 2 + armRate ** 2);
      const biasZ = c * rodRate ** 2 + GRAVITY;
      const m00 = INERTIA + MASS * (s * s + ARM * ARM);
      const m01 = MASS * ARM * c;
      const m11 = MASS * (c * c + s * s);
      const f0 = torque - 0.0015 * armRate - MASS * (-s * biasX + ARM * biasY);
      const f1 = -0.00030 * rodRate - MASS * (c * biasY + s * biasZ);
      const determinant = m00 * m11 - m01 * m01;
      return [armRate, rodRate, (m11 * f0 - m01 * f1) / determinant,
        (m00 * f1 - m01 * f0) / determinant, (target - torque) / MOTOR_LAG];
    };

    const state = this.state;
    const offset = (rate, duration) => state.map((value, index) => value + rate[index] * duration);
    const k1 = rhs(state);
    const k2 = rhs(offset(k1, DT / 2));
    const k3 = rhs(offset(k2, DT / 2));
    const k4 = rhs(offset(k3, DT));
    this.state = state.map((value, index) =>
      value + DT * (k1[index] + 2 * k2[index] + 2 * k3[index] + k4[index]) / 6);
    this.time += DT;
  }

  snapshot() {
    const [arm, angle, armRate, rodRate, torque] = this.state;
    const energy = MASS * (0.5 * (CENTER_OF_MASS * rodRate) ** 2 +
      GRAVITY * CENTER_OF_MASS * (1 - Math.cos(angle)));
    return { q:[arm, angle], v:[armRate, rodRate], torque, t:this.time, energy, goal:GOAL,
      phase:this.phase, lengths:[ROD], arm:ARM, limit:this.limit, nominal_limit:NOMINAL_LIMIT, attempt:this.attempt };
  }
}
