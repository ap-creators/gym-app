# Technique animations of the legs (#116), chest (#170) and back (#175) exercises

Makes the animations of `public/assets/exercise-animations/`: every exercise of the sheet
«Упражнения (Ноги)» (`data/exercise-catalog/rebuilt-legs-from-sheet.json`), every combination of
its variation options, in the light and in the dark theme. The leg generator covers 408 variations. The app ships 412 pairs of leg WebP files including the additions in #366.

There are two stages.

1. **The generator** (this folder, Python 3 with Pillow and numpy) describes every movement: where the
   pelvis, the feet and the hands are at each moment of the loop, and the equipment around the figure.
2. **The Blender stage** (`blender/`) puts those poses on a rigged model of an athlete, renders the frames
   and composes the two files of every variation.

The model of the athlete (a `.blend` file) and Blender itself are **not in the repository**: the files in
`public/assets/exercise-animations/` are the result. The scripts are kept so that a movement can be
changed and drawn again by whoever has the model.

## Running

```
python build.py --manifest ../../src/lib/exerciseAnimationManifest.js      # the axes and options the app matches files by

python blender/export_scene.py . <work>/combos/ 0 all                      # the poses of every variation, one JSON each, and jobs.json
python blender/scan_reach.py <work>/combos                                 # the four checks of the poses: all must find nothing
python blender/scan_floor.py <work>/combos
python blender/scan_inside.py 0.03 <work>/combos
python blender/scan_miss.py 0.03 <work>/combos

ANIMATION_WORK=<work> BLENDER=<blender> ATHLETE_MODEL=<athlete.blend> python blender/run_all.py 4
```

`run_all.py` draws every variation whose two files are not yet in `public/assets/exercise-animations/`
(or in `ANIMATION_OUT`), about 50 variations an hour on a laptop with four workers. A stopped run goes on
from where it was. To draw some variations again: `python blender/redo.py <stems, comma separated> [folder with new poses]`,
then `run_all.py`. `diff_combos.py <old folder> <new folder>` lists the variations a change of the generator has touched.

The chest sheet («Упражнения (Грудь)», `rebuilt-chest-from-sheet.json`, #170) goes the same way with `sheet=chest`:
`python blender/export_scene.py . <work>/combos/ 0 all [catalogue json] sheet=chest`. Its movements are in
`chest_press.py`, `chest_press_seated.py`, `chest_fly.py`, `chest_pushup.py`, `chest_dips.py` (each with its own `CLIPS`),
the shared pieces and the measurements of the model in `chest_kit.py`. Its files are
`chest-<original render row>-<option indexes>-<theme>.webp`, its render keys in the manifest `chest-<row>`.

The back sheet («Упражнения (Спина)», `rebuilt-back-from-sheet.json`, #175) goes the same way with `sheet=back`:
`python blender/export_scene.py . <work>/combos/ 0 all [catalogue json] sheet=back`. Its movements are in
`back_pullup.py`, `back_pulldown.py`, `back_row.py`, `back_bent.py`, `back_pullover.py`, `back_shrug.py`, `back_hyper.py`
(each with its own `CLIPS`), the shared crossover and Smith machine in `back_kit.py`; it also uses pieces of the chest
modules. Its files are `back-<original render row>-<option indexes>-<theme>.webp`, its render keys in the manifest
`back-<row>`. The back muscles are tinted by `back_masks` in `blender/battery.py`. The fixes of the owner's edit rounds
(#188, #192, #195, #220, #228, #229) are opt-in pose keys there (`fill`, `root`, `tri_lean`, `grip_hold`, `front_fold`
and others, each described where it is read), so a pose without them, every legs and chest pose, is drawn as before.

A file name is `<original render row>-<option indexes>-<theme>.webp` (the row is a fixed asset key, not the current spreadsheet row): `66-3-1-dark.webp` is the exercise of row 66 of the
sheet, the fourth option of its first axis, the second of its second.

An axis added to a row after its files had been shipped goes into the name as a word, so that the shipped files keep their
names (`WORDS` in `catalog.py`, read by `catalog.stem`). Row 12, «Приседания из ямы»: «пояс» is `12-0`, `12-1`, «тренажёр» is
`12-machine-0`, `12-machine-1`; the number is the option of «Постановка ног». The machine is a plate-loaded lever belt squat
(`belt_squat_machine` in `kit.py`): the lever turns about a fixed axle, and its angle is found from the taut chain between
the belt and the end of the lever.

The two machine loops use a 24° forward lean at the bottom. For the final render the model's
local anatomy tools distribute the arm twist before posing, then run `sculpt.finish` and
`contours.correction` on each baked body. The upper arm and forearm use profile weights of
0.93 and 0.95 followed by 28 smoothing iterations at 0.62. These tools live with the model.
Review the near arm from shoulder to wrist throughout the loop before replacing either pair.

## The files

- `catalog.py` — which movement plays for each row of the sheet.
- `legs_*.py`, `kit.py` — the movements and the equipment. `rig.py` solves the knees and elbows of the
  generator's own figure.
- `build.py` — the manifest for the app, and quick previews of the poses (`--sheet`).
- `render3d.py`, `body_mesh.py`, `head_mesh.py`, `human_mesh.py`, `muscle_map.py`, `render.py` — the generator's own
  small renderer, used for the previews only. The shapes of the equipment that `blender/export_scene.py` writes out
  come from `render3d.py`.
- `blender/export_scene.py` — the loops as JSON: the pose of the figure in every frame and every piece of equipment.
- `blender/battery.py` — runs inside Blender: puts the model into the poses (legs, arms, grips, what the hands and
  the body touch), builds the equipment, renders the frames.
- `blender/compose.py` — the frames over the card colour of each theme (`--surface` of the app: `#ffffff` / `#1b1c19`),
  written as animated WebP.
- `blender/run_all.py`, `blender/redo.py` — the run over all variations.
- `blender/scan_*.py`, `blender/diff_combos.py` — the checks of the poses before anything is drawn.

## The previews of the generator

`python build.py --sheet preview.png --rows 2 7 53 --theme light` draws three frames of each of those rows with the
generator's own renderer. Its figure is built from two anatomy models, which are not in the repository either
(about 80 MB of arrays); they are needed for these previews only: the files the app shows are rendered in Blender from the model of the athlete.

| Model | Used for | Licence | Folder |
| --- | --- | --- | --- |
| ICT Face Model Light, USC Institute for Creative Technologies (github.com/ICT-VGL/ICT-FaceKit) | head and neck | MIT | `head-model/` or `HEAD_MESH_DIR` |
| BodyParts3D 3.0, The Database Center for Life Science (lifesciencedb.jp/bp3d) | muscles and bones of the body | CC BY-SA 2.1 Japan | `body-model/` or `BODY_MESH_DIR` |

- Head: `python -I models/convert_head.py <folder with the OBJ files of the model> head-model`.
- Body: `python -I models/select_body_parts.py <BodyParts3D 3.0 folder> models/body-parts.tsv` (already
  done: the list is kept), then `python -I models/convert_body.py <stl folder> models/body-parts.tsv body-model`.

## Stable catalogue identity

The manifest generator reads the five frozen snapshots in `data/exercise-catalog/rebuilt-*-from-sheet.json`. The app uses `src/lib/exerciseAnimationBindings.js` to map permanent catalogue numbers and UUIDs to render keys. Keep the existing keys and option coordinates stable across changes to the live catalogue. The old combined squat clip depicts dumbbells. The kettlebell alternatives have their own files.

The 47 pairs approved in #366 include new render keys for particular equipment and angles. Each entry in `alternates` specifies the exact choices that allow that key. The 1,169 available pairs are indexed from the files on disk. A missing theme stops generation.

From the repository root, copy both approved themes into `public/assets/exercise-animations/` and run the following commands.

```sh
python scripts/exercise-gifs/build.py --manifest src/lib/exerciseAnimationManifest.js
node tests/exercise-animations.mjs
```

For a media release, refresh `ANIMATION_REVISION` in `src/lib/exerciseAnimations.js`. It uses the first 12 hex digits of SHA-256 over the concatenated filename and lowercase file SHA-256 for each WebP in filename order.
