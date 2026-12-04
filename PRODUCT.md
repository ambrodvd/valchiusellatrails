# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Three primary audiences, all confirmed:

- **Hub guests arriving from a QR code.** Already in Valchiusella, phone in hand, often at or near the Valchiusella Mountain Hub. They scan a QR in the printed "Tracce VMH" sheet, land directly on a route page, and decide what to do today. Mobile, possibly outdoors, possibly with weak signal.
- **People planning from home.** Trail runners and gravel/MTB riders preparing an outing in Valchiusella: they browse the map, filter by distance and elevation gain, compare routes and download the GPX.
- **DU Coaching athletes and clients.** Athletes coached by the owner who use the tracks for training.

## Product Purpose

A map of Valchiusella (TO) with curated routes and downloadable GPX files, each with stats, elevation profile, water points, best season and warnings where needed.

Success is two things:
1. The visitor downloads the right GPX for their activity and ability.
2. The site brings people to the Valchiusella Mountain Hub.

## Positioning

The site is the Valchiusella Mountain Hub's own route guide: a short, curated selection rather than a crowd-sourced catalogue. Trail itineraries are selected by Destination Unknown (DU Coaching), gravel itineraries by The Passenger. Many routes start from the Hub itself.

## Operating Context

- Printed "Tracce VMH" PDF with a QR code per route, linking to `#/trail/<slug>` pages.
- Routes are added only by the owner (GPX + optional YAML in `trails/`), never by visitors.
- The Hub also hosts a sports-physiology lab where athletes can be tested.

## Capabilities and Constraints

- Static site on GitHub Pages (repo `ambrodvd/valchiusellatrails`): no server, no database, no user accounts. `scripts/build.py` turns GPX + YAML into `site/data/trails.json` and cleaned GPX files on every push.
- Front end: plain HTML/CSS/JS with Leaflet (map) and Chart.js (elevation profile), no build step.
- Bilingual: Italian (default) and English, for UI strings and route content.
- Categories: **Trail running** with sub-styles *Corribile / Alpino / Vertical*, and **Gravel/MTB**, each with its own map colour. No hiking category and no E/EE difficulty grades.
- Filters: activity, style, in-season this month, distance range, elevation-gain range, text search.
- Route page: distance, D+, max/min altitude, elevation profile linked to the map, description, best months, snow note, water points and POIs with km, optional warning notice, GPX download.
- Base maps: topographic (default), street, satellite; optional Thunderforest Outdoors with a key.
- Mobile layout: bottom sheet with hidden / half / full positions; tapping the map resolves the nearest route(s).

## Brand Commitments

- The site belongs to the **Valchiusella Mountain Hub**; its logo is the brand mark (`site/img/logo-vmh.png`). DU Coaching / Destination Unknown and The Passenger are credited as curators, not co-owners.
- The look must not resemble trailhead.it; Komoot / Outdooractive are the owner's preferred reference points.

## Evidence on Hand

- 15 real routes in `trails/` (trail, vertical and gravel), with water points in `water.yaml`.
- Hub coordinates in `config.yaml` are marked as a placeholder to be replaced with the exact position.
- No photos of routes, testimonials or visitor data exist in the repo; do not invent them.

## Product Principles

1. **Phone first, on the trail.** The QR visitor at the Hub is the hardest case: a route page must be readable and actionable on a phone in seconds.
2. **The GPX is the goal.** Every route view leads clearly to the right download.
3. **Honest about the mountain.** Season, snow, water and warnings are part of choosing a route, not small print.
4. **Curated, not exhaustive.** Few routes, each worth doing, credited to who chose it.
5. **Lead back to the Hub.** The Hub is the landmark on the map and the natural starting point.
