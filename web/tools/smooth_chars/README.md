# smooth_chars (Misty 1206 character smoothing)
Node scripts (need `@gltf-transform/core|extensions|functions`, `draco3dgltf`, `meshoptimizer`; the web repo's `web/node_modules` has them: `ln -s <web>/node_modules node_modules` next to these files).
- `inspect.mjs <glb…>`: tri/vert counts and flat-triangle share.   `seams.mjs <glb…>`: normal splits at coincident positions, binned by angle.   `prims.mjs`: per-primitive triangle counts / mean edge.
- `smooth_chars.mjs <in> <out> [--angle 40] [--subdiv 1] [--alpha 0.5] [--max-tris-per-prim 12000] [--dequantize]`
  1. merges normals at coincident positions (UV seams / material splits) when within `--angle` degrees, so seam lines vanish; larger angles stay hard edges.
  2. `--subdiv 1`: 1-to-4 subdivision; new edge midpoints follow the surface curvature (PN-triangle midpoint scaled by `--alpha`), original vertices never move, hard-edge vertices get plain midpoints (no cracks), skin joints/weights merged to the top 4 influences. Primitives above `--max-tris-per-prim/4` triangles (the dense wheels) are skipped.
  3. `--dequantize` (web IRS copy) drops KHR_mesh_quantization / meshopt so normals are full float again.
Used for: the four v002 war-rigs and the four Pink Viper GLBs (`--subdiv 1 --alpha 0.5 --max-tris-per-prim 12000`), Slither and IRS_02 (normals only).
