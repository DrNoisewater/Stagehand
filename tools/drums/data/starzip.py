# the list of files in STAR Drums' big zip, read from its end only (range requests), and single files out of it
import json, os, struct, sys, zlib, urllib.request
R='https://zenodo.org/api/records/15690078'
def sizes():
    d=json.load(urllib.request.urlopen(R)); return sorted((f['key'], f['size']) for f in d['files'] if '.part-' in f['key'])
P=sizes() if __name__=='__main__' else json.load(open(os.path.dirname(os.path.abspath(__file__))+'/star/parts.json'))
TOTAL=sum(s for _,s in P)
def get(a, n):
    out=b''; base=0
    for k,s in P:
        lo=max(a,base); hi=min(a+n,base+s)
        if lo<hi:
            for t in range(4):
                try:
                    q=urllib.request.Request(f'{R}/files/{k}/content', headers={'Range':f'bytes={lo-base}-{hi-base-1}'}); r=urllib.request.urlopen(q, timeout=60)
                    assert r.status==206, r.status; b=r.read(); assert len(b)==hi-lo; out+=b; break
                except Exception as e:
                    if t==3: raise
        base+=s
    return out
if __name__=='__main__':
    json.dump(P, open('parts.json','w')); tail=get(TOTAL-70000,70000); i=tail.rfind(b'PK\x06\x06'); n,_,size,off=struct.unpack('<QQQQ',tail[i+24:i+56]); print(n,size,off,TOTAL)
    cd=get(off,size); j=0; L=[]
    while cd[j:j+4]==b'PK\x01\x02':
        m,=struct.unpack('<H',cd[j+10:j+12]); c,u=struct.unpack('<II',cd[j+20:j+28]); nl,xl,cl=struct.unpack('<HHH',cd[j+28:j+34]); o,=struct.unpack('<I',cd[j+42:j+46]); name=cd[j+46:j+46+nl].decode(); x=cd[j+46+nl:j+46+nl+xl]; e=0
        while e<len(x):
            t,l=struct.unpack('<HH',x[e:e+4])
            if t==1:
                q=e+4
                if u==0xffffffff: u,=struct.unpack('<Q',x[q:q+8]); q+=8
                if c==0xffffffff: c,=struct.unpack('<Q',x[q:q+8]); q+=8
                if o==0xffffffff: o,=struct.unpack('<Q',x[q:q+8])
            e+=4+l
        L.append((name,m,c,u,o)); j+=46+nl+xl+cl
    json.dump(L,open('list.json','w')); print(len(L)); print('\n'.join(str(x) for x in L[:6])); import collections; print(collections.Counter('/'.join(x[0].split('/')[:5]) for x in L if not x[0].endswith('/')).most_common(25))
