# The original werewolf: vertices, weights, regions and joints, read from werewolf.bin and werewolf-model.js
import os
import json,struct,re,numpy as np
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','')
b=open(R+'werewolf.bin','rb').read();n=struct.unpack('<I',b[:4])[0];h=json.loads(b[4:4+n])
def arr(k):
    x=h['arrays'][k];return np.frombuffer(b,x['type'],x['length'],4+n+x['offset'])
rest=arr('rest').reshape(-1,3).astype(float);weld=arr('weld').astype(int);idx=arr('index').astype(int).reshape(-1,3)
bo=arr('bones').reshape(-1,6).astype(int);wt=arr('weights').reshape(-1,6)/255.
reg=arr('regions').reshape(-1,16)/255.;part=arr('part');NW=h['weldCount'];nm=h['boneNames'];rn=h['regionNames']
first=np.zeros(NW,int);first[weld[::-1]]=np.arange(len(weld))[::-1]
V=rest[first];Wt=np.zeros((NW,25));np.add.at(Wt,(np.repeat(np.arange(NW),6),bo[first].ravel()),wt[first].ravel())
RG={k:reg[first][:,i] for i,k in enumerate(rn)};PT=part[first].astype(int);T=weld[idx];SK=T[:h['groups'][0]['count']//3]
src=open(R+'werewolf-model.js').read();blk=src[src.index('const JOINT'):src.index('const PARENT')]
JD={k:[float(v) for v in s.split(',')] for k,s in re.findall(r'(\w+): \[([^\]]+)\]',blk)}
J=np.array([JD[m] if m in JD else (np.array(JD[m[:-1]])*[1 if m[-1]=='L' else -1,1,1]) for m in nm],float)
PAR=np.array([-1,0,1,2,3,4,0,6,7]+[q for o in(0,8) for q in(2,9+o,10+o,11+o,0,13+o,14+o,15+o)])
def normals(P,F=T):
    f=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]);N=np.zeros_like(P)
    for k in range(3):
        for a in range(3):N[:,a]+=np.bincount(F[:,k],f[:,a],len(P))
    return N/np.maximum(np.linalg.norm(N,axis=1),1e-20)[:,None]
def head2w(q): # head space -> world
    q=np.asarray(q)*1.28;c,s=np.cos(.2),np.sin(.2);return np.array([q[0],2.155+q[1]*c-q[2]*s,.30+q[1]*s+q[2]*c])
