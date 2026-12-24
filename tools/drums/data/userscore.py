# a reading of the user's songs against the players' charts laid onto them: userscore.py read.json chartmarks.json
import sys,json,numpy as np; sys.path[:0]=['.',__import__('os').path.dirname(__import__('os').path.abspath(__file__))]; import train as e
KIN={'tom1':'tom','tom2':'tom','floor':'tom','ride':'cym','crash':'cym'}
def sc(H,C,tell=''):
    lo,hi=C[0]['t']-.5,C[-1]['t']+.5; tot=np.zeros(3); s=''
    for k in('kick','snare','tom','hat','cym'):
        a=np.array([h['t'] for h in H if KIN.get(h['p'],h['p'])==k and lo<h['t']<hi]); b=np.array([h['t'] for h in C if KIN.get(h['p'],h['p'])==k]); a,b=[e.merge(np.sort(x),np.ones(len(x)))[0] if len(x) else x for x in(a,b)]; c=np.array([e.match(a,b),len(a),len(b)]); tot+=c; s+=f' {k} {2*c[0]/max(1,c[1]+c[2]):.2f}({c[0]}/{c[2]}+{c[1]-c[0]})'
    # any drum at the right moment, whichever name
    print(f'{tell} ALL {2*tot[0]/(tot[1]+tot[2]):.3f} |{s}')
if __name__=='__main__': sc(json.load(open(sys.argv[1])),json.load(open(sys.argv[2])),sys.argv[1])
