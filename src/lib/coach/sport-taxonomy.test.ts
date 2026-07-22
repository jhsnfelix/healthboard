import { describe, expect, it } from "vitest";
import { classifySport } from "./sport-taxonomy";

describe("classifySport", () => {
  it("maps endurance sports", () => {
    expect(classifySport("Run").loadModel).toBe("endurance");
    expect(classifySport("VirtualRide").loadModel).toBe("endurance");
    expect(classifySport("open_water_swim").loadModel).toBe("endurance");
  });

  it("maps intermittent racquet/team sports", () => {
    expect(classifySport("Padel").loadModel).toBe("intermittent");
    expect(classifySport("tennis").loadModel).toBe("intermittent");
    expect(classifySport("Soccer").loadModel).toBe("intermittent");
  });

  it("maps strength work", () => {
    const c = classifySport("WeightTraining");
    expect(c.loadModel).toBe("strength");
    expect(c.family).toBe("strength");
  });

  it("maps skill/low-load", () => {
    expect(classifySport("Yoga").loadModel).toBe("skill_low_load");
    expect(classifySport("Golf").loadModel).toBe("skill_low_load");
  });

  it("falls back to skill_low_load with confident=false for unknowns", () => {
    const c = classifySport("Kabaddi");
    expect(c.loadModel).toBe("skill_low_load");
    expect(c.confident).toBe(false);
  });

  it("handles null/empty", () => {
    expect(classifySport(null).confident).toBe(false);
    expect(classifySport("").family).toBe("other");
  });
});
