# Lumba Jerai

A driving game on the real 12 km road up Gunung Jerai, Kedah, in a Perodua Bezza. English and Bahasa Melayu.

Three modes: a time trial to the summit, a downhill race from the summit to the bottom, and free roam.

**Play: https://lumba-jerai.aidaya.my**

## Racing with friends

Open the **Play with friends** tab, create a room and send the code or the invite link. Up to 6 players. The host picks the race, the handling, the time and the weather, and whether cars can touch. Self Drive is off in rooms.

- Browsers connect straight to each other (WebRTC). The host's browser is the hub: it owns the settings, the start signal and the results, and passes positions on. If the host leaves, the room closes. Someone who loses the connection has 45 seconds to come back to the same place.
- PeerJS's free public server introduces the browsers to each other. No game data goes through it. To use your own server, change `OPT` in `js/net.js`.
- Some networks, mostly mobile data, refuse direct connections. The PeerJS library then tries PeerJS's shared relay servers, which come with no guarantee.
- Each browser reports its own position and time, so rooms are for friends, not for prizes.
- To test locally, run a PeerServer on port 9777 and open the game from `localhost` with `?peer=9777`.

## Running it

GitHub Pages serves this folder from the `main` branch. Keep the `CNAME` file: it holds the site's address.

There is nothing to build. To run it on your own computer, start any static web server in this folder (for example `python3 -m http.server`) and open the address it prints. Opening `index.html` directly from disk does not work, because browsers block modules and data files there.

## What needs the internet

- three.js from cdn.jsdelivr.net and the Figtree font from Google Fonts
- Live weather from api.open-meteo.com. Without it the game uses the forecast saved in `data/weather.json`, then typical weather for the month.
- Rooms: `0.peerjs.com` for introductions, plus Google's STUN server and PeerJS's relays. Only used after someone creates or joins a room.
- Radio Klasik from RTM's public stream. The address is in `js/radio.js`.

## Credits

- Player connections: [PeerJS](https://peerjs.com), MIT licence (`js/lib/peerjs-LICENSE.txt`)
- Car body: ["Bezza Perodua Sedan"](https://sketchfab.com/3d-models/bezza-perodua-sedan-fa38fcdd8b9f488588e96d4347bb99ac) by sofeaaas27, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: wheels cut out, surface smoothed and simplified, colours, glass and lamps added.
- Road and buildings: © OpenStreetMap contributors, via Overture Maps
- Elevation: Mapzen terrain tiles (SRTM)
- Weather: Open-Meteo

Unofficial fan project, not affiliated with Perodua, Tesla or RTM.
