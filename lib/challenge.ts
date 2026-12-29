/** How far the mouth is open and how much the person smiles, 0 to 1, in one frame. */
export type Expression = { at: number; mouth: number; smile: number };

type Action = "mouth" | "smile";
const SAY: Record<Action, { start: string; hold: string; stop: string }> = {
  mouth: { start: "Open your mouth", hold: "Keep it open…", stop: "Now close your mouth" },
  smile: { start: "Give a big smile", hold: "Keep smiling…", stop: "Now stop smiling" },
};
const ACTIONS = Object.keys(SAY) as Action[];

/** How much an expression must change. Less for people who already smile when at rest. */
const enough = (action: Action, rest: number) => (action === "mouth" ? 0.3 : Math.min(0.35, (1 - rest) * 0.6));
/** Nobody answers a message sooner than this, so the movement was not an answer to it. */
const TOO_SOON_MS = 180;
const START_WITHIN_MS = 3000;
const STOP_WITHIN_MS = 1500;
const HOLD_MS = [300, 2200] as const;
const REST_MS = [250, 700] as const;

/**
 * Actions to do. In simulations of looped recordings, two let about 1 in 20 through and
 * three about 1 in 100. A mistake adds one, because every extra one makes guessing far less likely.
 */
export const FIRST_ACTIONS = 2;
export const MOST_ACTIONS = 5;

export type Answer = { state: "going" | "passed" | "wrong"; say: string; done: number; /** Nothing is asked at the moment. */ resting: boolean };

/**
 * Asks for an action, and to stop it, at moments nobody can know beforehand. A recording
 * of someone blinking, smiling and opening their mouth does these at its own times.
 * Create a new one for each person, and call it with every frame.
 */
export function challenge(actions: number, random: () => number = Math.random) {
  const between = ([least, most]: readonly [number, number]) => least + random() * (most - least);
  let step: "rest" | "start" | "hold" | "stop" = "rest";
  let action = pick();
  let since: number | undefined;
  let wait = between(REST_MS);
  let rest = { mouth: 0, smile: 0 };
  let peak = 0;
  let done = 0;
  function pick() { return ACTIONS[Math.floor(random() * ACTIONS.length)]; }

  return (now: Expression): Answer => {
    const go = (next: typeof step) => { step = next; since = now.at; };
    const answer = (state: Answer["state"], say: string): Answer => ({ state, say, done, resting: step === "rest" });
    since ??= now.at;
    const waited = now.at - since;
    const change = { mouth: now.mouth - rest.mouth, smile: now.smile - rest.smile };
    const other = action === "mouth" ? "smile" : "mouth";

    if (step === "rest") {
      // The resting face is measured each time, because some people smile or part their lips a little.
      const calm = now.mouth < 0.15 && now.smile < 0.55 && (waited === 0
        || (Math.abs(change.mouth) < 0.12 && Math.abs(change.smile) < 0.2));
      if (!calm || waited === 0) {
        rest = { mouth: now.mouth, smile: now.smile };
        // Longer than nothing, so that the next frame compares with this one.
        since = calm ? now.at - 1 : now.at;
        return answer("going", calm ? "Look at the camera" : "Relax your face");
      }
      if (waited < wait) return answer("going", "Look at the camera");
      go("start");
      return answer("going", SAY[action].start);
    }

    if (step === "start") {
      if (change[action] > enough(action, rest[action])) {
        if (waited < TOO_SOON_MS) return answer("wrong", "");
        peak = now[action];
        wait = between(HOLD_MS);
        go("hold");
        return answer("going", SAY[action].hold);
      }
      // A smile opens the mouth a little, so only a clear other action is a mistake.
      if (change[other] > enough(other, rest[other]) + 0.15 || waited > START_WITHIN_MS) return answer("wrong", "");
      return answer("going", SAY[action].start);
    }

    peak = Math.max(peak, now[action]);
    const stopped = now[action] - rest[action] < (peak - rest[action]) * 0.4;
    if (step === "hold") {
      if (stopped) return answer("wrong", "");
      if (waited < wait) return answer("going", SAY[action].hold);
      go("stop");
      return answer("going", SAY[action].stop);
    }

    if (!stopped) return waited > STOP_WITHIN_MS ? answer("wrong", "") : answer("going", SAY[action].stop);
    if (waited < TOO_SOON_MS) return answer("wrong", "");
    done++;
    if (done === actions) return answer("passed", "");
    action = pick();
    wait = between(REST_MS);
    step = "rest";
    since = undefined;
    return answer("going", "Good!");
  };
}
