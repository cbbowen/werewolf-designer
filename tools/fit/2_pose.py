# 2. Put the original's skeleton in the pose of the mesh. Edit `est` (joints), `lm` (eyes, nose) and `bad` (parts to leave out) for each mesh; positions are in scan.npz units.
import numpy as np,time;from original import *
from scipy.spatial import cKDTree;from scipy.spatial.transform import Rotation as Ro;from scipy.optimize import least_squares
from render import render;from PIL import Image
d=np.load('scan.npz');G=1.72;S=d['P'][::3]*G
import sys
Nf=normals(d['P'].astype(float),d['F'])[::3];bad=(S[:,0]>.03*G)&(S[:,0]<.165*G)&(S[:,1]<.205*G)&(S[:,2]>.21*G)|(S[:,1]<.004)

for a_,b_ in(((.045,.905,.14),(.035,.98,.215)),((-.092,.875,.185),(-.107,.925,.258))):
    a_,b_=np.array(a_)*G,np.array(b_)*G;t_=np.clip((S-a_)@(b_-a_)/((b_-a_)@(b_-a_)),0,1);bad|=np.linalg.norm(S-a_-t_[:,None]*(b_-a_),axis=1)<.040*G
S=S[~bad];Nf=Nf[~bad];tree=cKDTree(S)
I={m:i for i,m in enumerate(nm)}
est=dict(pelvis=(.03,.30,.11),spine=(.04,.37,.13),chest=(.04,.51,.11),neck=(0,.72,.07),upperArmL=(.22,.665,-.01),forearmL=(.43,.54,.03),handL=(.27,.42,.19),upperArmR=(-.2,.64,.07),forearmR=(-.41,.59,.16),handR=(-.35,.82,.31),thighL=(.12,.24,.1),shinL=(.44,.12,.2),thighR=(-.06,.25,.12))
est={k:np.array(v)*G for k,v in est.items()}
lm=[(head2w([.0465,.025,.098]),I['head'],(.045,.835,.223)),(head2w([-.0465,.025,.098]),I['head'],(-.03,.822,.24)),(head2w([0,.014,.236]),I['head'],(.03,.780,.328))]
lm=[(a,b_,np.array(c)*G) for a,b_,c in lm]
nz=lambda v:v/np.linalg.norm(v)
def frame(a,b_): a=nz(a);c=nz(np.cross(a,b_));return np.stack([a,c,np.cross(a,c)],1)
def al(a,b_,a2,b2): return frame(np.array(a2),np.array(b2))@frame(np.array(a),np.array(b_)).T
X=lambda k:J[I[k]]
R0=[np.eye(3)]*25
hip=al([1,0,0],[0,1,0],[.18,-.01,-.02],[0,1,.05]);ch=al([1,0,0],[0,1,0],[.42,.025,-.08],[-.04,.21,-.03])
for k in('pelvis','tail1','tail2','tail3'):R0[I[k]]=hip
R0[I['spine']]=hip;R0[I['chest']]=ch;R0[I['neck']]=ch;R0[I['clavicleL']]=R0[I['clavicleR']]=ch
hd=al(head2w([0,.014,.236])-head2w([0,.025,.098]),[1,0,0],lm[2][2]-(lm[0][2]+lm[1][2])/2,lm[0][2]-lm[1][2]);R0[4]=R0[5]=hd
for s in 'LR':
    a,b_,c=X('upperArm'+s),X('forearm'+s),X('hand'+s);u=est['forearm'+s]-est['upperArm'+s];v=est['hand'+s]-est['forearm'+s];hn=np.cross(u,v)
    R0[I['upperArm'+s]]=al(b_-a,np.cross(b_-a,c-b_),u,hn);R0[I['forearm'+s]]=R0[I['hand'+s]]=al(c-b_,np.cross(b_-a,c-b_),v,hn)
    a,b_,c=X('thigh'+s),X('shin'+s),X('metatarsus'+s)
    u=np.array([.32,-.12,.1]) if s=='L' else np.array([-.08,-.33,.05]);v=np.array([-.19,-.14,-.10]) if s=='L' else np.array([.02,-.05,-.3]);hn=np.cross(u,v)
    R0[I['thigh'+s]]=al(b_-a,np.cross(b_-a,c-b_),u,hn)
    for q in('shin','metatarsus','foot'):R0[I[q+s]]=al(c-b_,np.cross(b_-a,c-b_),v,hn)
R0=np.array(R0)
bt=[m[:-1] if m[-1] in'LR' and m not in() and m[:-1] in JD else m for m in nm];ub=list(dict.fromkeys(bt));bi=np.array([ub.index(x) for x in bt])
ch_=dict(pelvis='spine',spine='chest',chest='neck',neck='head',upperArmL='forearmL',forearmL='handL',thighL='shinL',shinL='metatarsusL',upperArmR='forearmR',forearmR='handR',thighR='shinR',shinR='metatarsusR',clavicleL='upperArmL',clavicleR='upperArmR')
AX=np.array([nz(J[I[ch_[m]]]-J[i]) if m in ch_ else [0,1,0] for i,m in enumerate(nm)])
def mats(p):
    r=p[:75].reshape(25,3);s=np.exp(p[75:75+2*len(ub)].reshape(-1,2));s=s[bi]
    s=s.copy()
    for a,b_ in((5,4),):s[a]=s[b_]
    s[4,0]=s[4,1];s[5]=s[4]
    Rm=Ro.from_rotvec(r).as_matrix()@R0;D=np.zeros((25,3,3));Xp=np.zeros((25,3))
    for i in range(25):
        D[i]=Rm[i]@(s[i,1]*np.eye(3)+(s[i,0]-s[i,1])*np.outer(AX[i],AX[i]));q=PAR[i]
        Xp[i]=p[-3:] if q<0 else Xp[q]+D[q]@(J[i]-J[q])
    return D,Xp
def lbs(D,Xp,v,w): M=np.einsum('nb,bij->nij',w,D);t=w@(Xp-np.einsum('bij,bj->bi',D,J));return np.einsum('nij,nj->ni',M,v)+t,M,t
wB=lambda *k:sum(Wt[:,I[x]] for x in k)
use=(PT==0)*(1-RG['bare'])*(1-np.clip(RG['crotch fluff']*3,0,1))*(1-wB('handL','handR'))*(1-wB('tail1','tail2','tail3'))*(1-wB('footL','footR','metatarsusL','metatarsusR'))
low=lambda s:np.clip((V[:,1]-.52)/.1,0,1)

use=np.where(V[:,1]<1.0,use*np.clip((V[:,1]-.60)/.16,0,1),use)
Fa=(wB('forearmL','forearmR')>.35)&(V[:,1]<1.45)
fa_t=((np.abs(V[:,0])-.565)*.075+(V[:,1]-1.45)*-.38+(V[:,2]+.10)*.16)/(.075**2+.38**2+.16**2)
use=np.where(Fa,use*np.clip((1.0-fa_t)/.3,0,1),use)
use*=1-np.clip(RG['ears']*3,0,1)
for s_ in(1,-1):use*=np.clip((np.linalg.norm(V-head2w([.0465*s_,.025,.0835]),axis=1)/1.28-.024)/.014,0,1)

if __name__=='__main__':
    rng=np.random.default_rng(0);c=np.where(use>.5)[0];sel=rng.choice(c,3500,replace=False)
    p=np.zeros(75+2*len(ub)+3);p[-3:]=est['pelvis'];ew=[(I[k],v) for k,v in est.items()]
    t0=time.time();N0=normals(V)
    for it in range(26):
        D,Xp=mats(p);y,M,_=lbs(D,Xp,V[sel],Wt[sel]);n=np.einsum('nij,nj->ni',M,N0[sel]);n/=np.linalg.norm(n,axis=1)[:,None]
        dd,q=tree.query(y,k=12);nd=np.einsum('nki,ni->nk',Nf[q],n);cost=dd+(nd<.3)*9;b_=cost.argmin(1);r_=np.arange(len(sel));q=q[r_,b_];dc=cost[r_,b_]
        lim=max(.05,.25*.88**it);w=np.sqrt((dc<lim)*1.);y0=S[q];n0=Nf[q];k=.35;lw=max(.15,1-.06*it)
        def res(p):
            D,Xp=mats(p);y=lbs(D,Xp,V[sel],Wt[sel])[0];e=(y-y0)*w[:,None];pl=np.einsum('ni,ni->n',e,n0)
            o=[pl,k*e.ravel()]
            o.append(np.concatenate([(Xp[i]-v) for i,v in ew])*8*lw)
            o.append(np.concatenate([Xp[b2]+D[b2]@(a-J[b2])-c2 for a,b2,c2 in lm])*25)
            r=p[:75].reshape(25,3);o.append(r.ravel()*.35);o.append(p[75:-3]*.7)
            sm=[(9,2),(17,2),(5,4),(3,2),(1,0)];o.append(np.concatenate([r[a]-r[b2] for a,b2 in sm])*1.);return np.concatenate(o)
        r0=res(p);Jm=np.zeros((len(r0),len(p)))
        for j in range(len(p)): e=p.copy();e[j]+=1e-4;Jm[:,j]=(res(e)-r0)/1e-4
        p=p-np.linalg.solve(Jm.T@Jm+1e-3*np.eye(len(p)),Jm.T@r0)
        if it%5==0 or it==25:print(it,round(time.time()-t0,1),'match',w.mean().round(3),'dist',np.median(dc[w>0]).round(4),flush=True)
    np.save('p.npy',p)
    for i,u in enumerate(ub):print(u,np.exp(p[75+2*i:77+2*i]).round(2),end='; ')
    D,Xp=mats(p);y=lbs(D,Xp,V,Wt)[0];print();print({nm[i]:(Xp[i]/G).round(2).tolist() for i in range(25)})
    sc=d['p'].astype(float)*G;ctr=(sc.min(0)+sc.max(0))/2
    a=render(sc,d['f'],[0,90],480,480,s=270,ctr=ctr);b_=render(y,T,[0,90],480,480,s=270,ctr=ctr)
    Pm=np.concatenate([sc,y]);Fm=np.concatenate([d['f'],T+len(sc)]);cl=np.concatenate([np.tile([1,.45,.3],(len(sc),1)),np.tile([.4,.7,1],(len(y),1))]);m_=render(Pm,Fm,[0,90],480,480,s=270,ctr=ctr,col=cl)
    Image.fromarray(np.concatenate([a,b_,m_])).save('fit.png')
