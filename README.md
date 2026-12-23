# Topplehead

An AR castle game for 1 to 5 phones. Put a toy castle on your table, put your face on top, and knock everyone else's off.

Play: https://sanchitkamat.github.io/topplehead/

- Open the link in Safari on iPhone or Chrome on Android and allow the camera and motion sensors.
- One person starts a party. The others scan the QR code or type the four-letter code.
- For a board that stays put while you walk around it, open `marker.html` on a spare phone or print it, and lay it on the table.

## How it is made

Plain HTML, CSS and JavaScript modules. There is no build step: any static host works.

| File | What it does |
| --- | --- |
| `js/game.js` | Rules and physics (runs on the host phone) |
| `js/castles.js` | Castles, Siege levels, the daily tower and player-built designs |
| `js/ar.js`, `js/marker.worker.js` | Camera, motion sensor and table marker tracking |
| `js/world.js` | 3D drawing |
| `js/net.js` | Phone-to-phone links, with a public relay as a backup |
| `js/main.js` | Screens and controls |
| `js/sfx.js` | Sounds, all synthesised |

## Libraries

three.js (MIT), Rapier (Apache 2.0), js-aruco2 (MIT), PeerJS (MIT), qrcode-generator (MIT). Fonts: Shrikhand and Anek Latin (SIL Open Font License).
