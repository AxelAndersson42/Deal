# Lantern Row

A property-collecting card game for 2 to 5 players, each on their own device. Open stalls, collect
dues, and complete three districts of the night market. You win when all the others have noticed
and said so; until then play goes on. It is an original game with its own theme,
cards, art and deck balance, in the style of quick set-collecting deal games.

## Put it online with GitHub Pages

1. Commit and push these files to the `main` branch.
2. On GitHub, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`. Save.
4. After a minute or so the game is at `https://<user>.github.io/<repository>/`.

There is no build step.

## Play

One player chooses **Create a game** and sends the invite link or the 6-character code. The others open
the link or enter the code, and the creator starts the game when everyone is there. The rules are under **How to play** in the game.

## Good to know

- The game runs in the browser of the player who created it, so that page has to stay open. If either
  page is reloaded or loses its connection, it reconnects and the game continues. The creator can remove someone who is gone from the **Menu**.
- The browsers talk directly to each other (WebRTC). [PeerJS](https://peerjs.com)' free public server
  introduces them. If it is down, new games can't start. Some strict company or school networks block
  direct connections; try another network or mobile data.
- The creator's browser holds the whole deck, so someone determined could look at it with developer
  tools. Play with people you trust.

## Development

When you publish a change, raise every `v=` number in `index.html`. Browsers keep files for a while, and
this stops them from mixing old and new ones.

```
python -m http.server 8123   # then open http://localhost:8123 in several tabs
node --test                  # rules tests, including 2000 random games
```

| File | What it does |
| --- | --- |
| `js/engine.js` | All rules. Districts, dues and card counts are in the tables at the top |
| `js/net.js` | Connecting, reconnecting and saving |
| `js/main.js` | Screens and interaction |
| `js/cards.js` | Card drawing and icons |
| `vendor/` | PeerJS 1.5.5 (MIT licence) |
