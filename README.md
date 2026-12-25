# Lumba Jerai

A driving game on the real 12 km road up Gunung Jerai, Kedah, in a Perodua Bezza. English and Bahasa Melayu.

Three modes: a time trial to the summit, a downhill race from the summit to the bottom, and free roam.

**Play: https://lumba-jerai.aidaya.my**

## Running it

GitHub Pages serves this folder from the `main` branch. Keep the `CNAME` file: it holds the site's address.

There is nothing to build. To run it on your own computer, start any static web server in this folder (for example `python3 -m http.server`) and open the address it prints. Opening `index.html` directly from disk does not work, because browsers block modules and data files there.

## What needs the internet

- three.js from cdn.jsdelivr.net and the Figtree font from Google Fonts
- Live weather from api.open-meteo.com. Without it the game uses the forecast saved in `data/weather.json`, then typical weather for the month.
- Radio Klasik from RTM's public stream. The address is in `js/radio.js`.

## Credits

- Car body: ["Bezza Perodua Sedan"](https://sketchfab.com/3d-models/bezza-perodua-sedan-fa38fcdd8b9f488588e96d4347bb99ac) by sofeaaas27, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: wheels cut out, surface smoothed and simplified, colours, glass and lamps added.
- Road and buildings: © OpenStreetMap contributors, via Overture Maps
- Elevation: Mapzen terrain tiles (SRTM)
- Weather: Open-Meteo

Unofficial fan project, not affiliated with Perodua, Tesla or RTM.
