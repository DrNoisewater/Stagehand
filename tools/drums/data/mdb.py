# the list of MDB Drums' 23 real songs: mdb.py "<path to>/mdbdrums/MDB Drums" -> jobs-mdb.json
import glob, json, os, sys
R=os.path.abspath(sys.argv[1]); o=[]
for f in sorted(glob.glob(R+'/audio/full_mix/*_MIX.wav')):
    n=os.path.basename(f)[:-8]; o.append(dict(name='M_'+n, file=f, ann=f'{R}/annotations/subclass/{n}_subclass.txt'))
json.dump(o, open('jobs-mdb.json','w')); print(len(o))
