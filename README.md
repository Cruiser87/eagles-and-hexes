# Eagles & Hexes

Six Napoleonic battles, twelve scenarios, 1800 to 1815.

A turn-based hex wargame for the browser, against the computer or with two players on one screen. It has rigid zones of control, mandatory adjacent combat, one unit per hex and an odds-based combat results table.

## Play

Open `index.html` in a browser. There is nothing to install or build. The full rules are behind the **Rules** button in the game.

New to it? Start with Borodino, then Shevardino: four turns and 19 units.

## Scenarios

| Battle | Scenarios |
|---|---|
| Marengo, 14 June 1800 | The full battle |
| Austerlitz, 2 December 1805 | The full battle |
| Wagram, 5–6 July 1809 | Both days |
| Borodino, 5–7 September 1812 | Shevardino, 6 September what-if, 7 September, the whole battle |
| Leipzig, 16–19 October 1813 | 16 October, 18 October, the whole battle |
| Waterloo, 18 June 1815 | Historical, Grouchy variant |

## Files

| File | What it holds |
|---|---|
| `index.html` | Page layout and styles |
| `engine.js` | Rules, map building and the computer opponent. No page code, so it also runs in Node |
| `battles.js` | Maps, orders of battle, reinforcements and victory conditions |
| `ui.js` | Drawing, input, saves and turn flow |

**Save game** keeps up to four games in the browser you play in. **Download save** and **Load save file** move a game between computers or copies of the site. See [SOURCES.md](SOURCES.md) for where the armies and maps come from and what is estimated.
