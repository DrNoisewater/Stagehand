import json, random, sys, os, zlib, struct, collections, concurrent.futures as cf
sys.path.insert(0,'..'); import starzip as z
L=json.load(open('list.json')); F={x[0]:x for x in L}
def file(name):
    n,m,c,u,o=F[name]; b=z.get(o, c+30+len(name)+200); nl,xl=struct.unpack('<HH',b[26:30]); d=b[30+nl+xl:30+nl+xl+c]
    if len(d)<c: d+=z.get(o+len(b), c-len(d))
    return zlib.decompress(d,-15) if m==8 else d
if __name__=='__main__':
    print(file('STAR_publication/data/scripts/class_mappings.py').decode())
    A=[n for n in F if '/training/' in n and '/annotation/' in n and not n.endswith('/')]; random.seed(4); random.shuffle(A); A=A[:700]
    def one(n):
        try: return n, file(n).decode()
        except Exception as e: return n, None
    with cf.ThreadPoolExecutor(12) as ex: R=[r for r in ex.map(one,A) if r[1]]
    json.dump(R, open('ann.json','w')); print(len(R)); print(R[0][0]); print(R[0][1][:200])
    c=collections.Counter(); 
    for _,t in R: c.update(l.split()[1] for l in t.splitlines() if len(l.split())>=2)
    print(c.most_common()); s=R[0][0].split('/annotation/')[1].rsplit('.',1)[0]; print([ (x[0],x[3]) for x in L if s in x[0]])
