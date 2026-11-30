import assert from "node:assert/strict";
import { test } from "node:test";
import { cardWindow, fullCardWindow, hudLine, hudOpenCode2Note } from "../src/cli/hud-line.ts";
import { hudLook } from "../src/tui/mission-text.ts";

const dark = { COLORTERM: "truecolor", TERM: "xterm-256color" };
const line = (env, columns, isTTY = true) => hudLine({ env, stream: { isTTY, columns } });

test("HUD: names the form of the card this terminal gets and, when it is not the full one, why", () => {
  assert.equal(line(dark, 120), "HUD: full card (truecolor)");
  assert.equal(line({ TERM: "xterm-256color" }, 120), "HUD: full card (256 colours)");
  assert.equal(line(dark, fullCardWindow), "HUD: full card (truecolor)");
  assert.equal(line(dark, fullCardWindow - 1), `HUD: plain card (window is ${fullCardWindow - 1} columns; the full card needs ${fullCardWindow})`);
  assert.equal(line(dark, cardWindow), `HUD: plain card (window is ${cardWindow} columns; the full card needs ${fullCardWindow})`);
  assert.equal(line(dark, cardWindow - 1), `HUD: one line (window is ${cardWindow - 1} columns; the card needs ${cardWindow})`);
  assert.match(line({ ...dark, NO_COLOR: "1" }, 120), /^HUD: plain card \(NO_COLOR is set; unset it\)$/u);
  assert.match(line({ TERM: "dumb" }, 120), /^HUD: plain card \(TERM=dumb; /u);
  assert.match(line({ TERM: "xterm" }, 120), /^HUD: plain card \(no colour depth announced; set COLORTERM=truecolor or TERM=xterm-256color\)$/u);
  assert.match(line({ ...dark, COLORFGBG: "0;15" }, 120), /^HUD: plain card \(light ground; use a dark theme\)$/u);
  assert.match(line({ TERM: "xterm-256color", TERM_PROGRAM: "Apple_Terminal" }, 120), /^HUD: plain card \(Apple Terminal with no background hint; if dark, set COLORFGBG=15;0\)$/u);
  assert.equal(line({ TERM: "xterm-256color", TERM_PROGRAM: "Apple_Terminal", COLORFGBG: "15;0" }, 120), "HUD: full card (256 colours)");
  assert.equal(line({ TERM: "xterm-256color", TERM_PROGRAM: "Apple_Terminal", COLORFGBG: "0;15" }, 120), "HUD: plain card (light ground; use a dark theme)");
});

test("the window's width decides before the colours: below the card's limit it is one line whatever the terminal says", () => {
  for (const env of [dark, { TERM: "xterm" }, { NO_COLOR: "1" }, { TERM: "dumb" }]) {
    assert.equal(line(env, cardWindow - 1), `HUD: one line (window is ${cardWindow - 1} columns; the card needs ${cardWindow})`, JSON.stringify(env));
  }
});

test("doctor and the renderer decide through the same function: the line follows hudLook for every environment", () => {
  const envs = [{}, dark, { TERM: "xterm-256color" }, { TERM: "xterm" }, { NO_COLOR: "1", TERM: "xterm-256color" }, { TERM: "dumb" }, { TERM: "xterm-256color", TERM_PROGRAM: "Apple_Terminal" }, { TERM: "xterm-256color", TERM_PROGRAM: "Apple_Terminal", COLORFGBG: "15;0" }, { ...dark, COLORFGBG: "0;15" }];
  for (const env of envs) {
    const light = /;(7|15)$/u.test(env.COLORFGBG ?? "");
    const look = hudLook(env, light ? "light" : "dark");
    const shown = line(env, 120);
    if (look.plain === undefined) assert.match(shown, /^HUD: full card \(/u, JSON.stringify(env));
    else assert.equal(shown, `HUD: plain card (${look.plain})`, JSON.stringify(env));
  }
});

test("an agent's shell gets the requirements, not a verdict about a window it cannot see", () => {
  const shown = line({ TERM: "xterm" }, 20, false);
  assert.equal(shown, `HUD: full card needs a dark 256-colour or truecolor window of ${fullCardWindow}+ columns; plain from ${cardWindow}`);
  for (const env of [{}, dark, { NO_COLOR: "1" }]) assert.equal(line(env, 20, false), shown);
});

test("every HUD line is one line that fits 100 columns, and the OpenCode 2 note says where the card lives", () => {
  for (const env of [{}, dark, { TERM: "dumb" }, { NO_COLOR: "1" }, { TERM: "xterm-256color" }, { TERM: "xterm-256color", TERM_PROGRAM: "Apple_Terminal" }]) {
    for (const columns of [20, cardWindow, 60, 120]) for (const isTTY of [true, false]) assert.match(line(env, columns, isTTY), /^HUD: [^\n]{1,95}$/u);
  }
  assert.match(hudOpenCode2Note, /slot `app`/u);
  assert.match(hudOpenCode2Note, /band:false/u);
  assert.match(hudOpenCode2Note, /footer line draws nothing below about 70 columns/u);
});
