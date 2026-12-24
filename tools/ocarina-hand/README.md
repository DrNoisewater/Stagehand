# The ocarina page's hand

Makes `src/renderer/art/ocarina/` (`hand.bin`, three skins, one relief picture). Only needed to change how the hand looks; about 2 minutes. Needs Python with numpy, scipy and opencv-python-headless.

Put these in a folder and point `HAND_WORK` at it:
- `mpfb2/`: `anny/data/mpfb2` out of the PyPI package `anny` 0.6.2 (MakeHuman's base body and shapes, CC0).
- `skins/`: `usr/share/makehuman/data/skins/textures` out of Ubuntu's `makehuman-data_1.1.1-1.2_all.deb` (old-releases.ubuntu.com).

Then, here: `for n in 1-shape 2-chart 3-texels 4-skin 5-pack; do python3 $n.py; done`, and `node tools/pose-ocarina.mjs` from the top folder.

1 cuts out the left hand and smooths it. 2 lays it flat and finds the nails. 3 works out what every dot of the picture is on the hand. 4 makes the skin: folds, veins, pores, nails, hairs, colour. 5 packs it.
