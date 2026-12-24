# Getting the music to teach the drum listener

Working scripts, not part of the app. Run them all from one empty working folder outside the repo (some 30 GB), with a Python that has PyTorch, torchaudio, demucs, soundfile, scipy, scikit-learn, joblib. About 35 s of work per 30 s clip on 4 cores.

1. `weights/`: `drumsep.ckpt` (address in `engine/stagehand_drums.py`), `6s.safetensors` + `6s.json` (huggingface.co/adefossez/HTDemucs-6s).
2. Real songs: github.com/CarlSouthall/mdbdrums, then `mdb.py "<it>/MDB Drums"`.
3. STAR Drums (zenodo 15690078, single files read out of the big zip): `starzip.py`, `starpick.py` in `star/`, then `pickstar.py` (112 clips of 30 s; raise the number for more).
4. E-GMD (storage.googleapis.com/magentadata, the same way; `egmd.csv` goes in `gmd/`): `gmdpick.py`, then, once steps 2 and 3 are split, `gmdmix.py` lays the drummers over the backing of those songs.
5. `prep.py jobs-….json <worker> <workers>`: every song through the app's own splitting, into `full/`.
6. `train.py train 0|1|2|all out.pt 16`: the three with a third kept back, and one with everything (45 min each, one core each). Then `judge.py <name>` (files `<name>-0-held.npz` …) scores finished parts on the songs kept back, `why.py` says what goes wrong where.
7. The user's own songs: `getsong.cjs a.psarc a b.psarc b` (then vgmstream to wav), read them, `chartfit.cjs hits.json chart.json out.json` lays a player's chart on, `userscore.py hits.json out.json`. Never put the songs or their sound in the repo.

`../ear_train.py` is the same training, tidied; it writes `engine/drumsep/ear.npz`. In that file, network 0 learned from everything, 1 to 3 are the ones that never heard fold 0, 1, 2 (`folds` in `train.py`).
