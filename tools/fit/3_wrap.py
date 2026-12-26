# 3. Wrap the original's skin onto the mesh, stiff at first and softer later
import numpy as np,time,scipy.sparse as sp;from scipy.sparse.linalg import cg
import importlib;globals().update({k:v for k,v in vars(importlib.import_module('2_pose')).items() if k[:2]!='__'})
p=np.load('p.npy');D,Xp=mats(p);Y0,M0,t0_=lbs(D,Xp,V,Wt)
E=np.concatenate([SK[:,[0,1]],SK[:,[1,2]],SK[:,[2,0]]]);A=sp.coo_matrix((np.ones(len(E)*2),(np.r_[E[:,0],E[:,1]],np.r_[E[:,1],E[:,0]])),shape=(NW,NW)).tocsr();A.data[:]=1
deg=np.asarray(A.sum(1)).ravel();dv=np.maximum(deg,1);L=sp.diags((deg>0)*1.)-sp.diags(1/dv)@A;LL=L.T@L
skin=(PT==0)
S_all=S;ear=[]
for s,t in((1,(.035,.980,.215)),(-1,(-.107,.921,.258))):
    k=np.where((RG['ears']>.5)&(V[:,0]*s>0))[0];ear.append((k[V[k,1].argmax()],np.array(t)*G))
nose=np.linalg.norm(V-head2w([0,.014,.236]),axis=1).argmin();LMK=[(nose,np.array([.03,.780,.328])*G)]
for a,b2,c in lm[:2]: # lid ring -> eye centre: shift whole ring rigidly
    r=np.linalg.norm(V-head2w([np.sign(a[0])*.0465,.025,.0835]),axis=1);k=np.where(skin&(r<.024*1.28))[0];sh=c-(Xp[4]+D[4]@(a-J[4]));LMK+= [(i,Y0[i]+sh) for i in k[::3]]
hw=Wt[:,4]+Wt[:,5]
X_=Y0.copy();ts=time.time()
sched=[(300,.16),(100,.14),(40,.12),(15,.10),(6,.08),(3,.07),(1.5,.06),(.8,.05),(.4,.045),(.25,.04),(.15,.035),(.12,.03)]
for it,(lam,lim) in enumerate(sched):
  for rep in range(3 if it<8 else 2):
    n=normals(X_,SK);dd,q=tree.query(X_,k=16,workers=-1);nd=np.einsum('nki,ni->nk',Nf[q],n);cost=dd+(nd<.35)*9;b_=cost.argmin(1);r_=np.arange(NW);q=q[r_,b_];dc=cost[r_,b_]
    w=use*(dc<lim)*skin/(1+(dc/.05)**2);w=w*np.where(hw>.5,1.3,1)
    # target: mostly along the scan normal so vertices slide freely
    e=S[q]-X_;pl=np.einsum('ni,ni->n',e,Nf[q])[:,None]*Nf[q];tg=X_+pl*.75+e*.25
    W=w.copy();W2=np.zeros(NW);tg2=tg.copy()
    for i,t in LMK:W[i]=8;tg2[i]=t
    K=sp.diags(W+1e-5)+lam*LL;x=np.zeros((NW,3));rhs=W[:,None]*(tg2-Y0);Mi=sp.diags(1/K.diagonal())
    for a in range(3):x[:,a]=cg(K,rhs[:,a],x0=(X_-Y0)[:,a],rtol=1e-4,maxiter=250,M=Mi)[0]
    X_=Y0+x
  print(it,round(time.time()-ts,1),'w',w[use>.5].mean().round(3),'med',np.median(dc[(use>.5)&(dc<9)]).round(4),flush=True)
np.savez('nr.npz',X=X_,conf=w,dc=dc,M=M0,t=t0_,Y0=Y0)
sc=d['p'].astype(float)*G;ctr=(sc.min(0)+sc.max(0))/2
o=[np.concatenate([render(sc,d['f'],[y],500,500,s=280,ctr=ctr),render(X_,SK,[y],500,500,s=280,ctr=ctr)]) for y in(0,180,90,-90)];Image.fromarray(np.concatenate(o,1)).save('nr.png')
