"""Reference for light bouncing between hairs ("wander" in shaders.js).

Follows photons through deep fur whose hairs scatter like the ones in the shader (R, TT and TRT, from marschner.js), for
several amounts of pigment and lamp heights, then compares the shader's formula with the result.
Run from anywhere: python3 tools/light/simulate.py   (needs numpy and node)
"""
import json, os, subprocess
from multiprocessing import Pool
import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
JS = "import('file://' + process.argv[1]).then(m => console.log(JSON.stringify([m.TABLE, Array.from(m.scatterTable())])))"
_t, _v = json.loads(subprocess.check_output(['node', '-e', JS, os.path.realpath(os.path.join(ROOT, 'marschner.js'))]))
W, H, lo, hi = _t['width'], _t['height'], _t['low'], _t['high']
TAB = np.array(_v).reshape(H, W, 4)  # TT, TRT and the path length of each; column = angle around the hair, row = index

SIG=np.array([0,.0006,.0015,.003,.006,.012,.022,.04,.07,.12,.2,.32,.5])   # absorption per radius
b=.36**2;tilt=np.radians(6)*2
def trace(a):
    mu,seed=a;r=np.random.default_rng(seed);n=60000
    d=np.zeros((n,3));az=r.uniform(0,2*np.pi,n);s=np.sqrt(1-mu*mu);d[:]=np.c_[s*np.cos(az),s*np.sin(az),np.full(n,-mu)]
    z=np.zeros(n);w=np.ones((n,len(SIG)));R=np.zeros(len(SIG));R1=np.zeros(len(SIG));bins=np.zeros((60,len(SIG)));alb=np.zeros(len(SIG));cnt=0  # z depth, bins .1
    cd1=np.cumsum(TAB[...,0],1);cd1/=cd1[:,-1:];cd2=np.cumsum(TAB[...,1],1);cd2/=cd2[:,-1:]
    dphi=np.pi/(W-1);sT=TAB[...,0].sum(1)*2*dphi;sR=TAB[...,1].sum(1)*2*dphi
    live=np.ones(n,bool);first=True
    for it in range(1500):
        st=r.exponential(1,len(z));z=z-d[:,2]*st
        out=z<0
        if out.any(): R+=w[out].sum(0); R1+=w[out].sum(0)*(it==1)
        k=~out&(w[:,0]>0)&(z<40);z,d,w=z[k],d[k],w[k]
        if not len(z): break
        if it>0: i=np.minimum((z/.1).astype(int),59);np.add.at(bins,i,w)
        m=len(z)
        # hair direction: 25 deg off the skin, spread 18 deg, heading along +x
        el=np.radians(25)+r.normal(0,.31,m);ph=r.normal(0,.35,m);t=np.c_[np.cos(el)*np.cos(ph),np.cos(el)*np.sin(ph),np.sin(el)]
        L=-d;sl=np.clip((L*t).sum(1),-.9999,.9999);ti=np.arcsin(sl);Lp=L-sl[:,None]*t;Lp/=np.linalg.norm(Lp,axis=1)[:,None];B=np.cross(t,Lp)
        c=np.maximum(np.cos(ti),.2);idx=np.sqrt(1.55**2-1+c*c)/c;row=np.clip(np.rint((idx-lo)/(hi-lo)*(H-1)).astype(int),0,H-1)
        pT=sT[row];p2=sR[row];pR=np.maximum(1-pT-p2,.02);tot=pR+pT+p2;u=r.uniform(0,1,m)*tot
        lobe=np.where(u<pR,0,np.where(u<pR+pT,1,2));v=r.uniform(0,1,m)
        phi=np.where(lobe==0,2*np.arcsin(np.clip(v,0,1)),0.);z1=np.zeros(m)
        for l,cd,ch in((1,cd1,2),(2,cd2,3)):
            q=lobe==l;col=(cd[row[q]]<v[q][:,None]).sum(1).clip(0,W-1);phi[q]=np.clip((col+r.uniform(-.5,.5,q.sum()))*dphi,0,np.pi);z1[q]=TAB[row[q],col,ch]
        phi*=np.where(r.uniform(0,1,m)<.5,-1,1)
        wid=np.choose(lobe,[b,b*.5+.08,2*b]);sh=np.choose(lobe,[-tilt,tilt*.5,tilt*1.5]);tr=np.clip(-ti+sh+r.normal(0,1,m)*wid,-1.56,1.56)
        d=np.sin(tr)[:,None]*t+np.cos(tr)[:,None]*(np.cos(phi)[:,None]*Lp+np.sin(phi)[:,None]*B)
        f=np.exp(-SIG*z1[:,None]);alb+=f.sum(0);cnt+=m;w=w*f
        # drop photons that no longer matter
        w[w.max(1)<1e-4]=0
    return R/n,R1/n,bins/n/.1,alb/cnt
MU=[1,.85,.7,.55,.4,.25,.12]

def formula(col, mu, t):
    """wander() in shaders.js, without the soft edge at grazing light"""
    x = -np.log(max(col, .01)); c = max(col, .01)
    deep = (1 + 1.739 * mu) * np.exp(-(.244 + .069 * x + .03 * x * x) * t); near = ((4.043 - .439 * c) * mu - 1.375) * np.exp(-1.152 * t)
    return .611 * c ** .75 * mu * np.maximum(deep - near, 0)


if __name__ == '__main__':
    with Pool() as p: o = p.map(trace, [(m, i * 10 + j) for i, m in enumerate(MU) for j in range(4)])
    res = [[np.mean([o[i * 4 + j][k] for j in range(4)], 0) for k in range(4)] for i in range(len(MU))]
    # coat colour that each amount of pigment gives under even light from all sides
    g = np.linspace(0, 1, 201); m = np.r_[0, MU[::-1], 1.]; y = np.array([r[0] for r in res[::-1]]); y = np.vstack([y[:1], y, y[-1:]])
    colour = [float(np.sum(2 * g * np.interp(g, m, y[:, i])) / 200) for i in range(len(SIG))]
    z = np.arange(30) * .1 + .05  # the depth fur is seen to, in mean free paths
    print('light sent back by hairs without pigment: %.3f (should be 1)' % res[0][0][0])
    for i, c in enumerate(colour):
        want = np.array([r[3][i] * mu * r[2][:30, i] / 4 for mu, r in zip(MU, res)]); got = np.array([formula(min(c, 1), mu, z) for mu in MU])
        print('coat %.2f  brightest %.3f  typical error of the formula %.3f' % (c, want.max(), np.sqrt(((want - got) ** 2).mean())))
