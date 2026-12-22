# Tick Tock Extinct

**Play: https://luxipux.github.io/advent-of-slop-22-pocket-ecosystem/**

Somebody took the dial out of this pocket watch and put an island in. It has six species, one mountain and no plan. Set
the sun, the sea and a few questionable laws, bet on who disappears first, and wind it up. The hour hand goes round
once. That is twelve years. Then we count who is left, and the rest get engraved on the lid.

Made for day 22 of [Advent of AI Slop](https://advent-of-slop.quesma.com/day/22/), "Pocket ecosystem".

![An open brass pocket watch with a living island for a dial, and two extinct species engraved on the lid](public/preview.png)

## How to play

1. **Bet** on the species you think goes first. "Nobody" is also a bet, just not a good one.
2. **Set the rules.** Three dials (sun, sea, greenery) and six laws, from "No hunting" to "Everything is huge".
3. **Wind it up** and watch. You can change any rule while it runs, or drop the watch. That works once.
4. **Read the report:** who went, when, and of what. It also plays the same island again without your rules, so you know
   exactly which species are your fault.

**Slow phone?** The button in the corner swaps the 3D watch for a flat map of the same island, also in the middle of a
run, and remembers your choice. The 3D code is not even downloaded while you stay on the map.

Drag to turn the watch, scroll or pinch to zoom, click an animal to follow it. Everybody has a name. Keys: arrows turn,
plus and minus zoom, space pauses, 1 to 3 set the speed, Escape lets go.

"Copy link" shares the whole run, with every rule you changed on the way. "Postcard" saves a picture of the losses.

## The six

| Species | Eats | Trouble |
|---|---|---|
| Nibblets | grass | everybody else's lunch |
| Puffalo | grass | heat, they are mostly wool |
| Stiltnecks | leaves, nothing else | cold, and a lack of trees |
| Damp Geralds | shore bugs | drought and frost |
| Grumblefoxes | the others | running out of the others |
| Gullibles | leftovers | a world where nobody dies |

## What is real and what is not

- The ending is not scripted. Every animal has a place, energy, an age and three genes (size, fur, legs) that its
  young inherit with small changes. It eats what is really there, so a meadow can be eaten bare. The cause of death in
  the report is what actually took its energy.
- The grass on screen is as tall as the grass in the simulation, and a tree with few leaves has been eaten.
- The same link gives the same world. The simulation uses its own seeded random numbers and only `+ - * /` and square
  roots, and there are tests for that.
- With no rules touched, about three worlds in four lose one to three species. That was measured over many seeds and
  tuned on purpose, because an island where nothing happens is a paperweight.
- It is a toy, not an ecological model. The numbers were picked for a good twelve years, not taken from field studies.

## Sources

- Drawn with [Three.js](https://threejs.org/) (MIT licence).
- No outside models, pictures, fonts or sounds. The watch, the island, the fur and the animals are built in code, the
  fonts are the ones already on your device, and the sounds are made with the Web Audio API.

## How it was made

- **Brainstorm, design, simulation, 3D, checks and publishing:** Claude Opus 5.6, high effort.
- **The switch between 3D and the flat map, added after release:** Claude Sonnet 5.6.
- **Review of the plan before any code:** Claude Sonnet 5.6, as a subagent. The "same island without you" comparison was
  its idea.
- **Agent:** Claude Code, running in OpenBot.
- **Tokens:** the number was not recorded, so it is not given here.

## Development

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm test     # the simulation, the balance, the links and the report
pnpm build    # typecheck and build to dist/
node tools/balance.ts 40   # who dies under which law, without graphics
```

Add `?flat` to the address to start on the map. It is also what you get without WebGL. The simulation is in
`src/sim.ts` and knows nothing about the picture. The picture is in `src/view/`.
