# 1. Read a GLB, weld it, report holes and loose pieces, and turn it upright: Y up, face to +Z, its left to +X. Run: python 1_read.py model.glb
import json,struct,sys,numpy as np
b=open(sys.argv[1],'rb').read();n=struct.unpack('<I',b[12:16])[0];g=json.loads(b[20:20+n]);B=b[28+n:]
print({k:(len(v) if isinstance(v,list) else v) for k,v in g.items()});print(g['asset'],g.get('nodes')[:5],g.get('materials'),g.get('images'))
CT={5126:'f4',5125:'u4',5123:'u2',5121:'u1'};N={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
def acc(i):
    a=g['accessors'][i];v=g['bufferViews'][a['bufferView']];o=v.get('byteOffset',0)+a.get('byteOffset',0);c=N[a['type']];d=np.dtype(CT[a['componentType']]);s=v.get('byteStride',0)
    if s and s!=c*d.itemsize: return np.stack([np.frombuffer(B,d,c,o+k*s) for k in range(a['count'])])
    return np.frombuffer(B,d,a['count']*c,o).reshape(-1,c)
Ps=[];Fs=[];k=0
for m in g['meshes']:
    for p in m['primitives']:
        print(m.get('name'),p); P=acc(p['attributes']['POSITION']);F=acc(p['indices']).reshape(-1,3).astype(int);Ps.append(P);Fs.append(F+k);k+=len(P)
P=np.concatenate(Ps);F=np.concatenate(Fs);print('v',len(P),'f',len(F),P.min(0),P.max(0))
q,inv=np.unique(np.round(P,6),axis=0,return_inverse=True);inv=inv.ravel();F2=inv[F];F2=F2[(F2[:,0]!=F2[:,1])&(F2[:,1]!=F2[:,2])&(F2[:,0]!=F2[:,2])]
E=np.sort(np.concatenate([F2[:,[0,1]],F2[:,[1,2]],F2[:,[2,0]]]),1);u,c=np.unique(E,axis=0,return_counts=True)
print('welded',len(q),'edges by facecount',np.bincount(c))
par=np.arange(len(q))
import scipy.sparse as sp, scipy.sparse.csgraph as cg
nc,l=cg.connected_components(sp.coo_matrix((np.ones(len(u)),(u[:,0],u[:,1])),shape=(len(q),)*2));cnt=np.bincount(l);o=np.argsort(-cnt)[:15]
for j in o: print('comp',cnt[j],q[l==j].min(0).round(3),q[l==j].max(0).round(3))
bd=u[c==1]
if len(bd):
    nb,lb=cg.connected_components(sp.coo_matrix((np.ones(len(bd)),(bd[:,0],bd[:,1])),shape=(len(q),)*2));cb=np.bincount(lb)
    for j in np.argsort(-cb)[:12]:
        if cb[j]>1: print('hole',cb[j],q[lb==j].min(0).round(3),q[lb==j].max(0).round(3))

import fast_simplification as fs
T=g['nodes'][next(i for i,x in enumerate(g['nodes']) if 'mesh' in x)];P=q.astype(float)*T.get('scale',[1,1,1])+T.get('translation',[0,0,0])
P=np.stack([-P[:,2],P[:,1],P[:,0]],1);P[:,1]-=P[:,1].min() # Tripo's front is +X
p2,f2=fs.simplify(P.astype('f4'),F2.astype('i4'),target_count=200000);np.savez('scan.npz',P=P,F=F2,p=p2,f=f2)
