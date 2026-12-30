# 3. Visual art direction

The look is **stylised realism**: physically based materials and lighting on clean, slightly exaggerated shapes, tuned so the city reads as unmistakably Indian at a glance and still runs on a phone.

## Why not photorealism

Photoreal cities need scanned assets, large textures and an art team. A browser game must also download in seconds. Stylised realism keeps what makes a scene feel premium, which is believable light, wet reflections, glowing signs and dense detail, and drops what costs the most, which is unique high-resolution textures on every surface.

## Visual pillars

1. **Colour first.** Indian streets are loud with colour: painted shutters, hand-lettered signs, tarpaulins, marigolds. Buildings stay muted so the colour pops.
2. **Layered clutter.** Wires, awnings, balconies, drying clothes, posters, crates. Depth comes from many cheap instanced props.
3. **Light tells the time.** Warm hazy afternoons, golden evenings, neon and tungsten nights, grey-green monsoon.
4. **The auto always reads.** Saturated body paint, a rim light and a contact shadow keep the player's vehicle clear in any scene.

## District palettes

| District | Base tones | Accent colours | Signature details |
|---|---|---|---|
| Purana Bazaar | Weathered ochre, faded pink, moss-stained plaster | Taxi yellow, shutter green, red post box | Louvred windows, iron balconies, tangled wires, tram tracks |
| Naya Nagar | Cool grey concrete, blue glass, white paint | LED billboard cyan and magenta | Zebra crossings, flyover pillars, glass mall front |
| Hariyali Gaon | Laterite red soil, straw, mud brown | Paddy green, sari-bright laundry | Thatched roofs, haystacks, painted walls, pond |
| Masti Expressway | Asphalt grey, dusty verge | Truck-art colours, dhaba fairy lights | Painted trucks, mile markers, charpais outside dhabas |
| Barsaat Ghat | Slate blue, wet black, deep teal | Neon reflections, umbrella colours | Puddles, dripping awnings, river mist, ghat steps |

## Signage and lettering

Signs mix Hindi, Bengali and English, as real streets do, with invented shop names such as "Sharma Ji Chai Corner", "Mishti Mahal" and "Pappu Puncture". Lettering is drawn in a hand-painted style. Truck-art motifs are original patterns. No real logos appear anywhere.

## Lighting

| Element | Approach |
|---|---|
| Sun and sky | One directional light with a procedural sky; time of day blends four presets (morning, noon, evening, night) |
| Ambient | Image-based lighting from the sky, re-captured when time of day changes |
| Shadows | Cascaded shadow maps on the sun, soft filtering; a blob contact shadow under every vehicle on low settings |
| Baked occlusion | Ambient occlusion baked into vertex colours of building modules at generation time |
| Night | Emissive signs, windows and street lamps; only the nearest few lamps are real lights, the rest are emissive sprites |
| Headlights | Two spotlights on the player's auto; other vehicles use emissive cones |

Full baked global illumination needs an offline baker and large lightmaps. Vertex-colour occlusion plus image-based lighting gives most of the depth for almost no download. Lightmaps for hero interiors can be added later if needed.

## Materials

All surfaces use physically based materials with albedo, normal, roughness, metalness and occlusion.

- **Tiling sets** for road, plaster, brick, concrete, metal sheet and soil, generated procedurally or from CC0 sources and compressed to KTX2.
- **Variation without new textures**: vertex colour tint, decals (posters, stains, cracks) and a grime mask near the ground.
- **Auto paint** uses a clearcoat layer for a glossy, reflective body.
- **Wet surfaces** share one "wetness" value per district that lowers roughness, darkens albedo and blends in a puddle mask.

## Weather and atmosphere

| Effect | Technique |
|---|---|
| Rain | Camera-attached instanced streaks, splash sprites on the road, drops on the camera lens at high settings |
| Puddles | Mask-driven low-roughness areas with animated ripple normals |
| Splashes | Pooled particle bursts when wheels cross a puddle, scaled by speed |
| Wet reflections | Environment reflections at low roughness on all tiers; screen-space reflections on High and Ultra |
| Fog | Height-based distance fog tinted by time of day; light shafts on Ultra |
| Day and night | Continuous cycle of about 12 minutes; Barsaat Ghat is biased to dusk and night |

## Post-processing

Bloom on emissive lights, filmic tone mapping, a colour-grading lookup table per district and weather, ambient occlusion on High and above, a gentle vignette, and speed-based field-of-view widening instead of heavy motion blur.

## Quality tiers

| Setting | Low | Medium | High | Ultra |
|---|---|---|---|---|
| Render scale | 0.6–0.75 | 0.85 | 1.0 | 1.0 with temporal anti-aliasing |
| Max pixel ratio | 1 | 1.5 | 2 | 2 |
| Shadows | Blob only | 1 cascade, 1024 | 3 cascades, 2048 | 4 cascades, 2048, softer |
| Ambient occlusion | Baked only | Baked only | Screen-space | Screen-space, higher quality |
| Reflections | Environment map | Environment map | Screen-space on wet roads | Screen-space everywhere wet |
| Bloom | Off | On | On | On, wider |
| Draw distance | 150 m | 250 m | 400 m | 600 m |
| Traffic vehicles nearby | 12 | 20 | 30 | 40 |
| Pedestrians nearby | 10 | 20 | 35 | 50 |
| Rain particles | 500 | 1,500 | 4,000 | 8,000 |

These numbers are starting values to be tuned in Phase 9.

**Automatic choice.** The first run picks a tier from device memory, core count and a two-second benchmark. During play, render scale drops step by step if frame time stays above budget, and recovers when there is headroom. Resolution is never forced above the device's own pixel ratio cap, so 4K is not rendered on weak devices.

## Asset sourcing

| Source | Use | Cost and risk |
|---|---|---|
| **Geometry generated in code** (default) | Roads, buildings from a modular kit, props, the first auto | None. Smallest download. Look depends on how good the kit is. |
| **CC0 libraries** | Sky images, tiling textures, some props | Free. Each asset's licence is checked and listed in a credits file. |
| **AI-generated or commissioned GLB models** | Hero assets: the six autos, landmark buildings, characters | Costs credits or money. Needs clean-up and optimisation. |

The first playable build uses generated geometry. Hero models are upgraded where the gap is most visible, starting with the auto and the passengers.

## Characters

Passengers and pedestrians are stylised low-poly figures with a small shared animation set: idle, wave, walk, sit, jump aside, cheer. Variety comes from clothing colours, accessories and body proportions. Characters stay friendly and are never caricatures of any community.

## Performance rules for art

- One draw call per repeated prop type, through instancing.
- At most three levels of detail per building; distant blocks merge into one mesh.
- Texture budget per district of about 24 MB in memory on Medium.
- A district's first view must load in under 5 seconds on a 20 Mbps connection.

These are targets to measure against in Phase 9.
