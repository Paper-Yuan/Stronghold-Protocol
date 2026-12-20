# Renderer sharing after extraction

The compatibility tree keeps 88 one-line re-exports. Of these, 33 point directly to the core and 55 use regulation bindings or implementations. The table below records the original comparison before the follow-up.

| JavaScript tree | Before follow-up | After follow-up |
|---|---:|---:|
| Core including theme entry points | 32,013 | 32,110 |
| Regulation | 27,019 | 22,987 |
| Compatibility | 88 | 88 |

Counts use LF-normalized lines with trailing blank lines removed. The total fell by 3,935 lines.

- Numbers, particles, projectiles, rings and zones use the core method containers. The system factory binds each theme’s particle budget, speed lookup, atlas, fonts and special effects.
- Board art, mount corrections and shader fallback diagnostics have separate caches per theme. Regulation extends the core tile legend.
- Interpolation, presentation, lock effects, skill attacks, funnels, plugin playback and talents use shared factories. The entry points still select the appropriate protocol, constants and skill resolvers. Regulation keeps its client-shared imports.

See [themes.test.js](./themes.test.js) for the switching and isolation checks.

## Renderer comparison before theme extraction

85 covenant files, 88 regulation files, 80 common paths. Counts refer to LF-normalized lines. Path-only differences normalize renderer import roots and cache suffixes. Files with distinct dependency graphs or mutable caches keep their own theme bindings.

|Path|Comparison|Covenant lines|Regulation lines|Regulation implementation|
|---|---|---:|---:|---|
|app.js|different|2559|3018|theme|
|app/host.js|different|250|119|theme|
|app/info.js|different|72|66|theme|
|app/pick.js|different|29|45|theme|
|app/pixi.js|path only|34|34|shared|
|app/pixiNoEval.js|identical|158|158|shared|
|app/playback.js|identical|6|6|shared|
|app/tune.js|identical|50|50|shared|
|app/view.js|different|149|176|theme|
|app/windup.js|path only|64|64|shared|
|arenaView.js|covenant only|120|–|–|
|attackRate.js|identical|99|99|shared|
|battlePresentation.js|different|21|21|theme|
|bench.js|regulation only|–|89|theme|
|board3d/atlas.js|identical|136|136|shared|
|board3d/benchDeck.js|covenant only|51|–|–|
|board3d/layout.js|different|638|667|theme|
|board3d/load.js|different|394|377|theme|
|board3d/materials.js|different|854|888|theme|
|board3d/obj.js|identical|94|94|shared|
|board3d/scene.js|different|870|1054|theme|
|boardArt.js|identical|63|63|theme|
|cannonMarks.js|regulation only|–|45|theme|
|drag.js|different|357|284|theme|
|equipment.js|regulation only|–|79|theme|
|fx.js|path only|46|46|theme|
|fx/arrivals.js|different|136|120|theme|
|fx/beams.js|path only|172|172|shared|
|fx/camera.js|identical|28|28|shared|
|fx/fonts.js|path only|21|21|theme|
|fx/kinds.js|different|210|163|theme|
|fx/limits.js|different|15|13|theme|
|fx/locks.js|different|109|109|theme|
|fx/numbers.js|path only|421|421|theme|
|fx/particles.js|path only|139|139|theme|
|fx/projectiles.js|path only|464|464|theme|
|fx/rings.js|path only|141|141|theme|
|fx/simfx.js|different|332|341|theme|
|fx/speeds.js|path only|38|38|theme|
|fx/system.js|path only|174|174|theme|
|fx/zones.js|path only|224|224|theme|
|gestures.js|regulation only|–|107|theme|
|impostor.js|different|207|221|theme|
|interp.js|different|520|520|theme|
|manifold.js|identical|18|18|shared|
|modelClarity.js|covenant only|16|–|–|
|motes.js|identical|147|147|shared|
|pen.js|identical|235|235|shared|
|pick.js|identical|140|140|shared|
|prepfield.js|identical|99|99|shared|
|projection.js|different|515|540|theme|
|promote.js|identical|34|34|shared|
|skillAttack.js|path only|64|64|theme|
|spine.js|different|1220|1203|theme|
|stageView.js|regulation only|–|53|theme|
|style.js|different|218|222|theme|
|textures.js|different|1457|1474|theme|
|tiles.js|different|1211|1239|theme|
|units.js|different|2847|2920|theme|
|vfx/available.js|different|42|42|theme|
|vfx/clips.js|path only|115|115|shared|
|vfx/curves.js|identical|234|234|shared|
|vfx/effect.js|different|956|955|theme|
|vfx/flight.js|identical|117|117|shared|
|vfx/funnelfx.js|different|784|787|theme|
|vfx/funnels.js|path only|270|270|theme|
|vfx/geom.js|path only|618|618|shared|
|vfx/gl.js|different|489|482|theme|
|vfx/glsl.js|different|419|417|theme|
|vfx/library.js|different|370|379|theme|
|vfx/materials.js|identical|130|130|theme|
|vfx/math.js|identical|196|196|shared|
|vfx/mounts.js|identical|257|257|theme|
|vfx/packPrtsFx-edbd09b50a99.js|regulation only|–|1711|theme|
|vfx/pluginFormat.js|identical|62|62|shared|
|vfx/pluginLibrary.js|path only|78|78|shared|
|vfx/pluginPlayer.js|different|131|131|theme|
|vfx/pluginValidate.js|path only|77|77|shared|
|vfx/post.js|covenant only|409|–|–|
|vfx/prepSkills.js|regulation only|–|34|theme|
|vfx/psys.js|path only|891|891|shared|
|vfx/rng.js|identical|40|40|shared|
|vfx/shapes.js|path only|274|274|shared|
|vfx/skillfx.js|different|1444|1481|theme|
|vfx/skills.js|different|1686|1719|theme|
|vfx/skinEffects.js|regulation only|–|57|theme|
|vfx/system.js|different|528|492|theme|
|vfx/talentfx.js|different|398|398|theme|
|vfx/talents.js|path only|253|253|theme|
|vfx/tier.js|identical|21|21|shared|
|vfx/wiring.js|different|1890|1702|theme|
|vfx/yuwall.js|different|80|82|theme|
|workshopMarks.js|covenant only|5|–|–|
