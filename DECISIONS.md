# Design calls made in the first full build

All of these are drafts, made so the game could be played from start to finish. Change any of them.
Values live in `src/game/data/*.json`. Items marked (code) need a code change.

## Questions the design doc left open

| Question                           | What the build does                                                                                                                | Where                  |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| What to call an "expedition"       | You "send out a party". The word expedition isn't used                                                                             | (code) text            |
| Death                              | Anyone at 0 health falls. 20% die if the party won, 55% if it lost. Survivors keep 12% health and earn Scarred. Death is permanent | `balance.json` fall    |
| Managing many parties              | One day at a time. Each party has standing orders: Ask me, Careful or Bold. The last two camp on their own                         | (code)                 |
| Learning a spell                   | Needs a tome, scroll or tablet in the party's pack, and uses it up. Two spells each, three if Intelligent                          | `balance.json` party   |
| Does history stop when play starts | No. Each week has a 40% chance of a new event                                                                                      | `balance.json` history |
| Does history track people          | Yes. Famous dead become tomb bosses carrying named weapons. Famous living can be hired if their faction likes you                  | (code)                 |
| Which faction effects to keep      | All of them: fighting style, culture traits, grudges and kinship, reputation, jobs, markets, history                               | (code)                 |

## New rules that weren't in the doc

- **Escape:** three strands of Ariadne's thread, each held by a guardian (Hydra, Euryale, Talos), then Asterion the Minotaur at the Gate.
- **The labyrinth's mood** rises with days, chambers explored, strands won and parties above 5. Every 20 points the walls move. At 100 it attacks the guild hall.
- **The tide:** each week creatures harden against the damage type you used most, and soften to another.
- **Camp actions:** Tend and Scout were added to Sharpen, Learn and Enchant.
- **Enchanting** pours a known spell into the weapon for 3 fights. That spell can't be cast meanwhile. Matching weapon and element is stronger.
- **Sharpening** gives 30% damage, losing 10% each fight. It can't stack higher.
- **Promotion:** after 4 and 11 fights, pay gold for 20% health or a new trait.
- **Unpaid wage mercenaries** may walk out. Loyal ones stay.

## Content that is entirely draft

Names, titles, class health and descriptions, 16 traits, 6 factions, 8 regions, 11 monsters, 3 guardians, 6 weapons, 4 armours, 10 baubles, 9 spells, and every price and chance.

## Balance (60 simulated games per strategy, simple bots)

- Two parties of 3, mixed camp actions: escaped 63%. Two parties of 5: 68%.
- The same two parties of 3 always picking one action: 15% to 33%. No single action wins on its own.
- Lone members only: 5%. One party of 9: 22%.

Re-run with `npm run balance`. Try a value without editing files: `npm run balance -- 40 danger.base=0.95`
