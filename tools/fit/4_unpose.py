# 4. Take the wrapped skin out of the pose, even out left and right, fill in what the mesh lacks and write the base model. Run: python 4_unpose.py ../../name.bin
import numpy as np,scipy.sparse as sp,sys;from scipy.sparse.linalg import cg
import importlib;globals().update({k:v for k,v in vars(importlib.import_module('2_pose')).items() if k[:2]!='__'})
z=np.load('nr.npz');M,t,X_,w=z['M'],z['t'],z['X'],z['conf'].copy();p=np.load('p.npy')
U=np.linalg.solve(M,(X_-t)[:,:,None])[:,:,0]-V
E=np.concatenate([SK[:,[0,1]],SK[:,[1,2]],SK[:,[2,0]]]);A=sp.coo_matrix((np.ones(len(E)*2),(np.r_[E[:,0],E[:,1]],np.r_[E[:,1],E[:,0]])),shape=(NW,NW)).tocsr();A.data[:]=1
deg=np.asarray(A.sum(1)).ravel();Q=sp.diags(1/np.maximum(deg,1))@A;L=sp.diags((deg>0)*1.)-Q;LL=L.T@L;skin=PT==0
# trust: how flipped or stretched the recovered surface is against the template
n0=normals(V,SK);n1=normals(V+U,SK);el=lambda P:np.bincount(E[:,0],np.linalg.norm(P[E[:,0]]-P[E[:,1]],axis=1),NW)/np.maximum(np.bincount(E[:,0],minlength=NW),1)
sr=el(V+U)/np.maximum(el(V),1e-9);c=np.clip(w,0,1)*np.clip((np.einsum('ij,ij->i',n0,n1)-.35)/.35,0,1)*np.clip((1.75-sr)/.4,0,1)*np.clip((sr-.5)/.2,0,1)
for _ in range(8):c=np.minimum(c,.4*c+.6*(Q@c))
c[~skin]=0
AV=np.abs(V[:,0]);VA=np.c_[AV,V[:,1:]]
ej=np.linalg.norm(VA-J[I['forearmL']]-[0,0,.05],axis=1);c*=np.where((Wt[:,10:12].sum(1)+Wt[:,18:20].sum(1)>.6),np.clip((ej-C_.CREASE[0]-C_.CREASE[1]*np.clip(n0[:,2]+.3,0,1))/C_.CREASE[2],0,1),1) # inside of the bent elbow
eb=np.linalg.norm(VA-head2w([.064,.044,-.020]),axis=1)/1.28;c*=np.clip((eb-.062)/.022,0,1)
fw=V[:,2]>.08;c=np.where((VA[:,1]>1.0),c,c)
# which side to believe
s=np.sign(V[:,0]);a=np.abs(V[:,0]);g=lambda *k:sum(Wt[:,I[x+q]] for x in k for q in'LR')
arm=g('upperArm','forearm');leg=np.clip(g('thigh','shin'),0,1);ears=RG['ears'];tor=np.clip(1-arm-leg-ears,0,1);side=np.clip(a/.06,0,1)
fav=(arm*C_.SIDE['arm']+leg*C_.SIDE['leg']+ears*.5+tor*C_.SIDE['torso']);pl=.5+(fav-.5)*side;c2=c*np.where(s>=0,pl,1-pl)
mir=V*[-1,1,1];sk=np.where(skin)[0];md,mi=cKDTree(V[sk]).query(mir,k=4);mi=sk[mi];mw=1/(md+1e-4);mw/=mw.sum(1)[:,None]
ang=(np.einsum('nki,ni->nk',n0[mi],n0*[-1,1,1])>.2)*mw+1e-9;mw=ang/ang.sum(1)[:,None]
cm=(c2[mi]*mw).sum(1);um=(U[mi]*(c2[mi]*mw)[:,:,None]).sum(1)/np.maximum(cm,1e-9)[:,None]*[-1,1,1]
C=c2+cm;B=(U*c2[:,None]+um*cm[:,None])/np.maximum(C,1e-9)[:,None];C=np.clip(C*1.6,0,1);C[~skin]=0
hold=skin*(1-np.clip(use*3,0,1)) # hands, feet, tail, lids of template keep their own shape

uu=E[E[:,0]<E[:,1]];ce=np.minimum(C[uu[:,0]],C[uu[:,1]]);Bm=sp.coo_matrix((np.r_[np.ones(len(uu)),-np.ones(len(uu))],(np.r_[np.arange(len(uu))]*1 if 0 else np.tile(np.arange(len(uu)),2),uu.T.ravel())),shape=(len(uu),NW)).tocsr()
Dir=Bm.T@sp.diags(1.5*(1-ce)**2+.004)@Bm;Bi=L.T@sp.diags(2*(1-C)**2+.12)@L
K=sp.diags(C+hold*(.004+.05*np.clip(RG['ears']*2,0,1))+1e-6)+Bi+Dir;x=np.zeros((NW,3))
for k in range(3):x[:,k]=cg(K,C*B[:,k],rtol=1e-5,maxiter=1500,M=sp.diags(1/K.diagonal()))[0]
# larger ears
Z=C_.SIZE;er=np.clip(RG['ears'],0,1)*skin
for q in(1,-1):
    e0=head2w([.064*q,.054,-.044]);k=V[:,0]*q>0;x[k]+=((V-e0)*Z['ears']*er[:,None])[k]
# rigid small parts follow the skin round them
for q in range(1,PT.max()+1):
    k=np.where(PT==q)[0];tag=V[k].mean(0) if h['partGroups'][q] in(1,) else np.array(h['partTags'][q]);dd,i=cKDTree(V[sk]).query(tag,k=24);W=np.exp(-dd/.012);x[k]=(x[sk[i]]*W[:,None]).sum(0)/W.sum()
# proportions
sc=np.exp(p[75:75+2*len(ub)].reshape(-1,2))[bi].copy();sc[4,0]=sc[4,1];sc[5]=sc[4]
for k in 'LR':
    sc[I['hand'+k]]=Z['hand'];sc[I['foot'+k]]=Z['foot'];sc[I['shin'+k]]=[Z['shin'][0],Z['shin'][1] or sc[I['shin'+k]][1]];sc[I['metatarsus'+k]]=Z['metatarsus'];sc[I['thigh'+k]][0]=Z['thigh']
for m in('tail1','tail2','tail3'):sc[I[m]]=Z['tail']
D=np.array([sc[i,1]*np.eye(3)+(sc[i,0]-sc[i,1])*np.outer(AX[i],AX[i]) for i in range(25)]);J2=np.zeros((25,3))
for i in range(25):q=PAR[i];J2[i]=J[i] if q<0 else J2[q]+D[q]@(J[i]-J[q])
N2=lbs(D,J2,V+x,Wt)[0];fl=N2[(Wt[:,16]+Wt[:,24]>.9)&skin,1].min();N2[:,1]-=fl;J2[:,1]-=fl
print('proportions',{u:sc[nm.index(u if u in nm else u+'L')].round(2).tolist() for u in ub});print('floor shift',fl,'height',N2[:,1].max(),{nm[i]:J2[i].round(3).tolist() for i in range(17)})

o=N2[weld]
loA,hiA=o.min(0),o.max(0);qz=np.round((o-loA)/(hiA-loA)*65535).astype('<u2')
hdr=dict(format='werewolf-shape',version=1,base='werewolf.bin',vertexCount=len(o),name=C_.NAME,lo=loA.round(6).tolist(),hi=hiA.round(6).tolist(),joints={(m[:-1] if m[-1]=='L' and m[:-1] in JD else m):J2[i].round(5).tolist() for i,m in enumerate(nm[:17])},**C_.HEADER)
j=json.dumps(hdr).encode();j+=b' '*(-len(j)%4);open(sys.argv[1] if len(sys.argv)>1 else 'model.bin','wb').write(struct.pack('<I',len(j))+j+qz.tobytes())
np.savez('rest2.npz',V2=N2,J2=J2,conf=C)
np.save('x.npy',x);ctr=[0,1.2,0];o=[render(N2,T,[y],440,820,s=325,ctr=ctr) for y in(0,35,90,180)];o2=render(V,T,[0],440,820,s=325,ctr=ctr);Image.fromarray(np.concatenate(o+[o2],1)).save('rest2.png')
hc=N2[I['head']]*0+J2[4]+[0,.05,.12];o=[render(N2,T,[y],600,600,s=750,ctr=hc) for y in(0,40,90)]+[render(X_*1.,SK,[y],600,600,s=750,ctr=X_[(Wt[:,4]>.9)].mean(0)) for y in(0,)]+[render(d['p'].astype(float)*G,d['f'],[y],600,600,s=750,ctr=X_[(Wt[:,4]>.9)].mean(0)) for y in(0,)];Image.fromarray(np.concatenate(o,1)).save('head2.png')
