# Labyrinth Guildmasters

Needs Node 22 or newer.

- `npm install`, then `npm run dev` to play and edit locally
- `npm run build` puts the whole game in one file, `dist/index.html`
- `npm run check` runs the type checks, linter and tests
- `npm run balance` plays full games with bots and compares strategies

## Where things are

- `src/game/data` has every design value: members, items, enemies, factions, balance
- `src/game` has the rules, with no graphics or browser code
- `src/phaser` draws the map and fights. All placeholder shapes are in `look.ts` and `battle.ts`
- `src/web` has the menus and screens
- `src/terminal` has the balance bots
- `DECISIONS.md` lists every design call that was made for you
