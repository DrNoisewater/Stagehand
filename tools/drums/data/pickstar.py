import json, os, sys, random, concurrent.futures as cf
os.chdir('star'); sys.path.insert(0,'..'); from starpick import file, F
R=json.load(open('ann.json')); W={'HT':3,'MT':3,'LT':3,'CRC':4,'RD':2,'OHH':1.2,'SD':.8,'BD':.4,'CHH':.3,'SPC':4,'CHC':4,'RB':1.5}; BAD={'CB','CL','CLP','TB'}
out=[]
for n,t in R:
    M=[(float(a[0]),a[1],int(a[2])) for a in (l.split() for l in t.splitlines()) if len(a)>=3]
    if len(M)<60: continue
    best=(-1,0)
    end=M[-1][0]
    for s in range(0,int(max(1,end-30)),5):
        q=[m for m in M if s<=m[0]<s+30]; c={}
        for m in q: c[m[1]]=c.get(m[1],0)+1
        if len(q)<60 or len(q)>520 or sum(c.get(b,0) for b in BAD)>len(q)*.05 or c.get('BD',0)<8 or c.get('SD',0)<6: continue
        v=sum(min(c.get(k,0),25)*w for k,w in W.items())
        if v>best[0]: best=(v,s)
    if best[0]>0:
        kit=n.split('_mix_')[-1] if '_mix_' in n else n
        out.append((best[0]*random.Random(n).uniform(.6,1),n,best[1],kit))
out.sort(reverse=True); seen={}; pick=[]
for v,n,s,kit in out:
    if seen.get(kit,0)>=11: continue
    seen[kit]=seen.get(kit,0)+1; pick.append((n,s,kit))
    if len(pick)>=112: break
print(len(out),len(pick),seen)
jobs=[]
for n,s,kit in pick:
    b=n.split('/annotation/')[1][:-4]; a=[x for x in F if b+'.' in x and '/audio/mix/' in x]
    if a: jobs.append(dict(name='S_'+b, zip=a[0], ann=n, file=f'star/{b}.flac', **{'from':s,'secs':30}))
D=dict(map(tuple,R))
def dl(j):
    p='../'+j['file']
    if not os.path.exists(p):
        b=file(j['zip']); open(p+'.part','wb').write(b); os.replace(p+'.part',p)
    open(p[:-5]+'.txt','w').write(D[j['ann']])
with cf.ThreadPoolExecutor(6) as ex: list(ex.map(dl,jobs))
json.dump(jobs,open('../jobs-star.json','w')); print(len(jobs))
