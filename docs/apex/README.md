# Apex International Motorsport Park

Select **APEX Grand Prix**, then open **Events**. Each timed event covers one lap in clear daylight.

| Event | Length |
|---|---:|
| Endurance Loop | 8.192 km |
| Grand Prix Loop | 5.879 km |
| Stadium Loop | 2.737 km |

Free Roam opens the entire venue, including the mountain and academy roads. The three timed loops use the existing circuit geometry and share a pit straight. To change tyres, stop inside a marked working box beside the garages for five seconds. Pulling away interrupts the change. Fresh dry tyres restore their grip and starting temperature.

Dry rubber on the racing line, braking marks and pit-box scuffs are baked into the scene. The timing pylon displays elapsed time and speed. Distant forest tiles use fewer tree instances, and Low and Medium quality can reduce the 3D render resolution under sustained load.

## Race weekend (opt-in)

The three solo loops stay the default. **Events → Race weekend setup** opens the optional meeting that
`src/game/ApexMeeting.js` runs: any of the six layouts (Endurance, Grand Prix, Mountain, International Sprint,
Stadium, Academy), a session type (practice → qualifying → race, a single grid race, qualifying, time trial,
driving school, practice, or a three-round cup), 0–7 AI opponents (`ApexGrid`), difficulty, weather including
rain and drying track (`ApexCircuitSurface.setWet`), start time, pit limiter, track-limit strictness and GT
handling (no nitrous). Pit service, flags, sector times, race replay and trackside cameras work as before.
Weekend sessions keep their own timing and ghosts and pay no career rewards. After a session the circuit
returns to the solo setup (dry, daylight). The AI grid models (~0.5 MB) load in the background with the map.

Run `npm test` for circuit and vehicle regressions. Run `npm run build` followed by `node tools/apex/capture.mjs --production` to check the event list, launch each loop, exercise tyre service and sample the grid in Chrome.

[Track survey](../../artifacts/apex/circuit-survey.svg) · [Layout measurements](../../artifacts/apex/survey.json) · [Circuit references](research.md)
