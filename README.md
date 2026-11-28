# diff-speed

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/zhengrixi/diff-speed/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/zhengrixi/diff-speed/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A dependency-free ES-module line diff that returns makefun-diff 1.0.0's exact answers — same patch, same tie-breaks, same hunks — about four times faster. Where the reference builds a path object per diagonal per edit and walks linked lists of components, this one interns each distinct line once to a small integer id and runs Myers's greedy search over typed arrays, keeping only the furthest x reached per diagonal per edit count in one row each, then rebuilds the greedy script by walking those rows back down with the same tie-break. The walk-back reads each step's pre-snake point straight from the row below instead of re-scanning a snake by string, so the rebuilt script is the greedy one's even where equal lines repeat. On the kit's practice set (4 cases, ~20,000–32,000 lines each) it answers identically to the reference in roughly a quarter of the CPU time.

## Run it

```sh
MAKEFUN_INPUT_DIR=/input MAKEFUN_OUTPUT_DIR=/output node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=aapv5gb2&utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards</sub>
