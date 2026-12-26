# A small software renderer for looking at results
import sys,numpy as np
from PIL import Image
# z-buffer point/tri splat by dense sampling; views: list of yaw
def render(P,F,yaws,W=560,H=900,c=None,s=None,ctr=None,col=None,pitch=0):
    ims=[];ctr=(P.min(0)+P.max(0))/2 if ctr is None else np.array(ctr);s=s or .94*min(H/np.ptp(P[:,1]),W/max(np.ptp(P[:,0]),np.ptp(P[:,2])))
    n=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]);l=np.linalg.norm(n,axis=1);n=n/np.maximum(l,1e-20)[:,None]
    vn=np.zeros_like(P,dtype=float)
    for k in range(3): 
        for a in range(3): vn[:,a]+=np.bincount(F[:,k],n[:,a]*l,len(P))
    vn/=np.maximum(np.linalg.norm(vn,axis=1),1e-20)[:,None]
    for y in yaws:
        a=np.radians(y);C,S=np.cos(a),np.sin(a);R=np.array([[C,0,-S],[0,1,0],[S,0,C]]);p=np.radians(pitch);R=np.array([[1,0,0],[0,np.cos(p),-np.sin(p)],[0,np.sin(p),np.cos(p)]])@R
        Q=(P-ctr)@R.T;X=Q[:,0]*s+W/2;Y=H/2-Q[:,1]*s;Z=Q[:,2];N=vn@R.T
        T=np.stack([X,Y],1)[F];e=np.max([np.linalg.norm(T[:,i]-T[:,(i+1)%3],axis=1) for i in range(3)],0);k=np.clip(np.ceil(e*1.6).astype(int),1,40)
        zb=np.full(W*H,-1e9);im=np.full((W*H,3),40.)
        L1=np.array([-.5,.65,.6]);L1/=np.linalg.norm(L1);L2=np.array([.9,.2,.1]);L2/=np.linalg.norm(L2)
        ix=[];zz=[];cc=[]
        for kk in np.unique(k):
            f=F[k==kk]
            for i in range(kk+1):
                for j in range(kk+1-i):
                    w=np.array([i,j,kk-i-j])/kk if kk else np.array([1,0,0]);x=X[f]@w;yy=Y[f]@w;m=(x>=0)&(x<W)&(yy>=0)&(yy<H);f2=f[m]
                    z=Z[f2]@w;nn=N[f2,:].transpose(0,2,1)@w;sh=60+130*np.clip(nn@L1,0,1)+45*np.clip(nn@L2,0,1)
                    sh=np.where(nn[:,2]<-.15,30,sh);c3=sh[:,None]*(1 if col is None else col[f2].transpose(0,2,1)@w)
                    if col is None:c3=np.repeat(c3,3,1)
                    ix.append(yy[m].astype(int)*W+x[m].astype(int));zz.append(z);cc.append(c3)
        ix=np.concatenate(ix);zz=np.concatenate(zz);cc=np.concatenate(cc);o=np.argsort(zz,kind='stable');im[ix[o]]=cc[o]
        ims.append(im.reshape(H,W,3))
    return np.clip(np.concatenate(ims,1),0,255).astype('uint8')
