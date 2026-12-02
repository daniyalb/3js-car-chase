# 3js-car-chase

A procedurally generated endless-highway driving game built with [Three.js](https://threejs.org/). Cruise through grassland, desert and snowy mountains, weave through traffic, and try not to get arrested.

> **This project is 100% vibe coded, just for fun.** It was built entirely by chatting with an AI assistant, with no hand-written code and no grand plan. Expect rough edges, magic numbers and questionable physics.

**Play it:** https://daniyalb.github.io/3js-car-chase/

## Screenshots

| Day | Night |
| --- | --- |
| ![Driving the highway during the day](screenshots/day.png) | ![Driving at night with headlights on](screenshots/night.png) |

![A police car ramming the player while the wanted stars and arrest bar fill up](screenshots/police.png)

## Features

- Endless, seeded world with a winding highway, hills, lakes, trees, cacti and rocks, streamed in as chunks around the car
- Three biomes (grassland, desert, snowy mountains) that blend into each other, with matching sky and fog colours
- NPC traffic in all four lanes, including oncoming cars; crash into them hard enough and they go flying
- Wanted level: hitting cars earns stars (top right), and the police chase you. Shake them off to lose stars, but if they ram you enough times, you're busted
- Day/night cycle toggle with stars and working headlights on every car
- Flocks of birds and drifting clouds
- Orbiting chase camera

## Controls

| Key | Action |
| --- | --- |
| `W` / `↑` | Accelerate |
| `S` / `↓` | Brake / reverse |
| `A` `D` / `←` `→` | Steer |
| `Space` | Handbrake |
| `T` | Toggle day / night |
| `R` | Respawn on the road (or restart after getting busted) |
| `N` | Generate a new world |
| Middle mouse drag | Orbit the camera |

Add `?seed=42` to the URL to load a specific world.

## Running locally

There's no build step. Serve the folder over HTTP (ES modules don't work from `file://`):

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000/index.html. Three.js is loaded from the jsDelivr CDN, so you need an internet connection.

## Project layout

- `index.html`: page, HUD and import map
- `main.js`: game loop, driving physics, camera, day/night
- `world.js`: seeded noise, road and terrain height, biomes
- `chunks.js`: terrain, road and vegetation chunk streaming
- `car.js`: car model and headlights
- `traffic.js`: NPC traffic and collisions
- `police.js`: wanted level and police chase
- `birds.js`: flocks of birds
