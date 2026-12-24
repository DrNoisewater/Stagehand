import csv, json, os, struct, random, zlib, urllib.request, concurrent.futures as cf, collections, sys
U='https://storage.googleapis.com/magentadata/datasets/e-gmd/v1.0.0/e-gmd-v1.0.0.zip'; TOTAL=96422999145
def get(a,n):
    for t in range(5):
        try:
            r=urllib.request.urlopen(urllib.request.Request(U,headers={'Range':f'bytes={a}-{min(TOTAL,a+n)-1}'}),timeout=60); assert r.status==206; return r.read()
        except Exception:
            if t==4: raise
def index():
    if os.path.exists('gmd/list.json'): return {x[0]:x for x in json.load(open('gmd/list.json'))}
    tail=get(TOTAL-70000,70000); i=tail.rfind(b'PK\x06\x06'); size,off=struct.unpack('<QQ',tail[i+40:i+56]); cd=get(off,size); j=0; L=[]
    while cd[j:j+4]==b'PK\x01\x02':
        m,=struct.unpack('<H',cd[j+10:j+12]); c,u=struct.unpack('<II',cd[j+20:j+28]); nl,xl,cl=struct.unpack('<HHH',cd[j+28:j+34]); o,=struct.unpack('<I',cd[j+42:j+46]); name=cd[j+46:j+46+nl].decode(); x=cd[j+46+nl:j+46+nl+xl]; e=0
        while e+4<=len(x):
            t,l=struct.unpack('<HH',x[e:e+4])
            if t==1:
                q=e+4
                if u==0xffffffff: u,=struct.unpack('<Q',x[q:q+8]); q+=8
                if c==0xffffffff: c,=struct.unpack('<Q',x[q:q+8]); q+=8
                if o==0xffffffff: o,=struct.unpack('<Q',x[q:q+8])
            e+=4+l
        L.append((name,m,c,u,o)); j+=46+nl+xl+cl
    json.dump(L,open('gmd/list.json','w')); return {x[0]:x for x in L}
def file(F,name,most=None):
    n,m,c,u,o=F[name]; need=c if most is None else min(c,most); b=get(o,need+400+len(name)); nl,xl=struct.unpack('<HH',b[26:30]); d=b[30+nl+xl:30+nl+xl+need]
    return zlib.decompressobj(-15).decompress(d) if m==8 else d
def midi(b): # [(seconds, note, vel)]
    div,=struct.unpack('>H',b[12:14]); ev=[]; p=14
    while p<len(b):
        ln,=struct.unpack('>I',b[p+4:p+8]); q=p+8; end=q+ln; t=0; run=0
        def var(q):
            v=0
            while True:
                v=v<<7|b[q]&127; q+=1
                if not b[q-1]&128: return v,q
        while q<end:
            d,q=var(q); t+=d; s=b[q]
            if s&128: q+=1; run=s if s<0xf0 else run
            else: s=run
            if s==0xff: k=b[q]; l,q=var(q+1); (ev.append((t,0,int.from_bytes(b[q:q+3],'big'),0)) if k==0x51 else None); q+=l
            elif s in(0xf0,0xf7): l,q=var(q); q+=l
            elif s>>4 in(0xc,0xd): q+=1
            else: (ev.append((t,1,b[q],b[q+1])) if s>>4==9 and b[q+1] else None); q+=2
        p=end
    ev.sort(); us=500000; lt=0; T=0; out=[]
    for t,k,a,v in ev:
        T+=(t-lt)*us/1e6/div; lt=t
        if k==0: us=a
        else: out.append((T,a,v))
    return out
NOTE={36:'kick',35:'kick',38:'snare',40:'snare',37:'snare',39:'snare',48:'tom1',50:'tom1',45:'tom2',47:'tom2',43:'floor',58:'floor',42:'hat',22:'hat',44:'hat',46:'hat',26:'hat',51:'ride',59:'ride',53:'ride',49:'crash',55:'crash',57:'crash',52:'crash'}
if __name__=='__main__':
    F=index(); pre=sorted({n.split('/')[0] for n in F})[:3]; print(len(F),pre,flush=True); R=list(csv.DictReader(open('gmd/egmd.csv'))); BAD=('808','909','Ele-','Daft','Hybrid','Layered','Custom','Cowbell','Tambourine','Jingle','Second Line','Lo-Fi')
    by=collections.defaultdict(list)
    for r in R:
        if r['beat_type']=='beat' and float(r['duration'])>=32 and not any(b in r['kit_name'] for b in BAD): by[r['id']].append(r)
    rnd=random.Random(5); ids=sorted(by); rnd.shuffle(ids); root=[n for n in F if n.endswith(R[0]['midi_filename'])][0][:-len(R[0]['midi_filename'])]
    def one(i):
        r=rnd.choice(by[i])
        try: return r, midi(file(F,root+r['midi_filename']))
        except Exception as e: return r,None
    with cf.ThreadPoolExecutor(10) as ex: got=[g for g in ex.map(one,ids[:420]) if g[1]]
    print(len(got),'performances',flush=True); W={'tom1':3,'tom2':3,'floor':3,'crash':4,'ride':1.5,'hat':.3,'snare':.8,'kick':.5}; C=[]
    for r,M in got:
        best=(-1,0)
        for s in range(0,int(min(150,float(r['duration'])))-30,5):
            c=collections.Counter(NOTE.get(n) for t,n,v in M if s<=t<s+30)
            if c['kick']<8 or c['snare']<6: continue
            best=max(best,(sum(min(c.get(k,0),30)*w for k,w in W.items()),-s))
        if best[0]>0: C.append((best[0]*rnd.uniform(.55,1),r,-best[1],M))
    C.sort(key=lambda x:-x[0]); C=C[:112]; print(collections.Counter(x[1]['kit_name'] for x in C).most_common(6)); jobs=[]
    def dl(x):
        _,r,s,M=x; n='G_'+r['audio_filename'].replace('/','_')[:-4]; p=f'gmd/{n}.wav'
        if not os.path.exists(p):
            b=file(F,root+r['audio_filename'],most=(s+34)*44100*2*2+4096); sr,=struct.unpack('<I',b[24:28]); ch,=struct.unpack('<H',b[22:24]); bits,=struct.unpack('<H',b[34:36]); i=b.find(b'data')+8; fr=ch*bits//8; b=b[i+s*sr*fr:i+(s+30)*sr*fr]
            if len(b)<29*sr*fr: return None
            open(p,'wb').write(b'RIFF'+struct.pack('<I',36+len(b))+b'WAVEfmt '+struct.pack('<IHHIIHH',16,1,ch,sr,sr*fr,fr,bits)+b'data'+struct.pack('<I',len(b))+b)
        json.dump([(round(t-s,4),n2,v) for t,n2,v in M if s<=t<s+30],open(p[:-4]+'.json','w')); return dict(name=n,raw=p,ann=p[:-4]+'.json',kit=r['kit_name'],drummer=r['drummer'])
    with cf.ThreadPoolExecutor(6) as ex: jobs=[j for j in ex.map(dl,C) if j]
    json.dump(jobs,open('gmd/picked.json','w')); print(len(jobs),'clips ready')
