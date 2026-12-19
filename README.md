# emberwing-vale-courier

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/PitayaBox/emberwing-vale-courier/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/PitayaBox/emberwing-vale-courier/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Emberwing Vale Courier: an original flight game in a hand-rendered 3D vale — take off from the grass-strip airfield, thread eight glowing gates over river, ridge and lake, drop parachute mail over three villages, then land home on runway 36. Chase and cockpit cameras, lit instruments (airspeed, attitude, altimeter, heading, fuel), speed/altitude tapes, compass, minimap, wind, stalls, damage and a graded debrief. Keyboard and mouse, synthesised engine/wind/chime audio, no assets and no network requests: every mountain, pine, house and cloud is generated in code.

## Run it

Open `game/index.html` in a desktop browser, or serve the folder:

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

Controls: mouse or WASD/arrows to fly (S pulls up, W pushes down), Shift/Ctrl throttle, Space airbrake, F drop mail, G gear, C cockpit/chase camera, P pause, M sound, R restart.

Hand-in program (Node 22): `MAKEFUN_OUTPUT_DIR=out node main.ts` copies `game/` and `screenshots/` to `out/` and writes `out/dossier.json`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
