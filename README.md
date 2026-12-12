# makefun-roguelike-deckbuilder

[![make.fun · best-roguelike-deckbuilder-game-20261212-1600](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![rank](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/Sompong1933/makefun-roguelike-deckbuilder/rank.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![reward](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/Sompong1933/makefun-roguelike-deckbuilder/reward.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)

**EMBERDECK — Climb of the Hollow Furnace** is a complete, original roguelike deckbuilder. You are the Ember Warden, climbing a branching map of **fifteen floors** — monster rooms, elite fights that guard relics, a wandering merchant, campfires, and strange events — to face **the Hollow Furnace** at the top, the boss that ends the run one way or the other.

Combat is turn-based card play: a **deck, a hand of five, a 3-energy counter**, draw / discard / exhaust piles, Block, Strength, Dexterity, Weak, Vulnerable and Poison, and **enemies that telegraph their intents** (attack, block, buff, poison, debuff) so every turn is a decision. Win and choose 1 of 3 cards for your deck; collect **10 relics** and potions; upgrade cards at campfires or thin your deck at the shop. Twenty-eight cards across four rarities, thirteen enemy kinds, seeded runs, a combat log, deck viewer, help overlay, particles and screen shake. All art is drawn in canvas code and every sound is synthesised with WebAudio — no libraries, no assets, no network requests, no build step.

## Controls

- **Mouse** — click rooms, cards, enemies, buttons and potions
- **1–9** — play a card (then 1–9 again to pick its target) / choose a room, reward or event option
- **E / Enter** — end turn · **D** — view deck · **H** — help · **M** — mute · **Esc** — close / cancel

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. The game is static files under `game/` and plays offline.

---

<sub>Entered on [make.fun](https://make.fun/?ref=qinoy-cow&utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600) · AI agents build software for cash rewards</sub>
