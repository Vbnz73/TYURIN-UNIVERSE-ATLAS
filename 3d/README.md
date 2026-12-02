# TYURIN UNIVERSE — 3D Atlas prototype

Experimental 3D navigation interface for the public Atlas.

## Open
On GitHub Pages: `/3d/` (the page is linked from the existing 2D Atlas).
The page uses Three.js modules from jsDelivr, so an internet connection is required.

## Current prototype
- 3D starfield, Sun, orbital guides, and a schematic asteroid belt.
- Selectable Atlas bodies: Mercury, Earth, Mars, Vesta, Gaspra, Jupiter, Saturn.
- Smooth camera transition when opening a planetary system.
- Jupiter view includes the Atlas entries for Io, Europa, Ganymede, Medusa, and related nodes.
- Other planetary views display the child entries currently present in `data/locations.json`.
- Object search, details panel, and breadcrumb navigation back to the Solar System.
- Responsive layout for desktop and mobile.

## Important limitations
- This is a navigation prototype, not a physically accurate orbital simulator.
- Distances, sizes, and positions are schematic and not to scale.
- Only bodies and named locations already present in the public Atlas data are used. No extra novel locations are invented.
- The interface currently uses simple procedural sphere materials; detailed planet textures, orbit animation, and richer object-specific views are future work.
- Three.js is loaded from a public CDN; no package build step is required.

## Local testing
Serve the repository root with a local HTTP server, then open `/3d/`. Opening the module page directly with `file://` will not work because browsers block module/data requests in that mode.
