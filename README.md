# Leaf Sight Drop Table

A drop table for a .22 LR rifle with a tangent (leaf) rear sight, built around a CZ 455 Lux II. Pick a leaf setting and it shows where the group lands relative to the top of the front post at each distance, with wind drift and a printable card for every setting.

It runs entirely in the browser and works offline once installed. All data stays on the device.

## Install on an iPhone

1. Open the site in Safari.
2. Tap Share, then **Add to Home Screen**.
3. Open it once from the Home Screen while you have signal. After that it works without any.

To move your data from another device, use **Backup and move to another device** at the bottom of the page.

## Rifle measurements

CZ 455 Lux II, used as the app's defaults:

| Measurement | Value | Measured |
|---|---|---|
| Front post top above bore centre | 22.25 mm | December 2026 |

## Range sessions

Also built into the app's defaults.

| Date | Ammunition | Muzzle velocity | Temperature | Station pressure | Leaf setting | Group at 100 m |
|---|---|---|---|---|---|---|
| 2026-11-29 | CCI Standard Velocity 40 gr | 1064 fps (MagnetoSpeed) | 22 °C | 966 hPa | 100 | 10 cm high |

Humidity wasn't recorded for 2026-11-29; the app assumes 50 %.

## How it works

- `ballistics.js` is a point-mass trajectory model with G1 and RA4 (rimfire) drag curves, air density from temperature, pressure and humidity, and lag-time wind drift.
- Each leaf setting is treated as a bore angle. Calibration groups shot on a setting fix its real angle; settings without a group are corrected by interpolating from the ones that have one.
- `sw.js` caches the app for offline use. Bump `VERSION` in it whenever a file changes.

## Tests

```bash
node --test
```
