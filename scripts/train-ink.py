"""Rebuild the locally served ink classifier from Martin Thoma's HWRT 2015 CSVs.

Run with NumPy, SciPy and scikit-learn installed, for example:
OPENBLAS_NUM_THREADS=2 python scripts/train-ink.py /path/to/extracted-hwrt
The official train and test partitions remain separate. Only learned weights
are shipped. No recording, writer identity, device or timestamp is retained.
"""
import argparse
import csv
import json
import string
from pathlib import Path
import numpy as np
from sklearn.neural_network import MLPClassifier

ROOT = Path(__file__).resolve().parents[1]
ASCII = set(string.ascii_letters + string.digits + string.punctuation)
MATH = set(r"\alpha \beta \gamma \delta \epsilon \theta \lambda \mu \pi \rho \sigma \tau \phi \omega \Delta \Omega \sum \prod \int \oint \partial \infty \sqrt \leq \geq \neq \approx \equiv \pm \times \div \cdot \to \leftarrow \in \notin \nabla \perp \subseteq \cup \cap \parallel".split())
ALIASES = {r"\rightarrow": r"\to", r"\Sigma": r"\sum", r"\Pi": r"\prod",
           r"\not=": r"\neq", r"\ne": r"\neq", r"\surd": r"\sqrt", r"\sqrt{}": r"\sqrt",
           r"\ldots": "...", r"\dots": "...", **{"\\" + s: s for s in "$%&#{}"}}
REJECT = {r"\star", r"\bigstar", r"\heartsuit", r"\clubsuit", r"\spadesuit", r"\diamond", r"\copyright", r"\bigcirc", r"\checkmark"}

def examples(folder, filename, limits, labels):
    result = {k: [] for k in set(labels.values())}
    seen = {}
    rng = np.random.default_rng(192)
    with (folder / filename).open('rb') as f:
        next(f)
        for line in f:
            sid, _, rest = line.split(b';', 2)
            label = labels.get(sid.decode())
            if not label: continue
            seen[label] = seen.get(label,0) + 1
            i = seen[label] - 1
            if i >= limits:
                i = rng.integers(seen[label])
                if i >= limits: continue
            # The JSON ink comes before the (possibly semicolon-containing) user agent.
            data = rest[:rest.find(b']];')+2] if b']];' in rest else rest.split(b';',1)[0]
            try:
                paths = [np.asarray([[p['x'],p['y']] for p in s], dtype=float) for s in json.loads(data.strip(b"'")) if s]
                if not paths or not all(np.isfinite(s).all() for s in paths): continue
            except (ValueError, KeyError, TypeError): continue
            dest = result[label]
            if i < len(dest): dest[i] = paths
            else: dest.append(paths)
    return result

def features(paths):
    coords = np.concatenate(paths)
    lo,hi = coords.min(0),coords.max(0)
    size = hi-lo
    scale = max(max(size),1.)
    pts=[]; penu=[]
    for path in paths:
        norm = (path-(lo+hi)*.5)/scale
        if len(norm)==1: points=norm
        else:
            lens=np.r_[0,np.linalg.norm(np.diff(norm,axis=0),axis=1).cumsum()]
            ts=np.linspace(0,lens[-1],max(1,int(np.ceil(lens[-1]*28))+1))
            points=np.stack([np.interp(ts,lens,norm[:,k]) for k in (0,1)],axis=1)
        pts.extend(points)
        penu.extend([0]+[1]*(len(points)-1))
    pts=np.asarray(pts)
    # Bilinear splatting makes the 14x14 image insensitive to subpixel movement.
    pix=(pts+.5)*11+1
    lo=pix.astype(int); f=pix-lo
    im=np.zeros((14,14))
    for dx,dy in [(0,0),(0,1),(1,0),(1,1)]:
        np.add.at(im,(lo[:,1]+dy,lo[:,0]+dx),np.abs(1-dx-f[:,0])*np.abs(1-dy-f[:,1]))
    ink=np.minimum(1,im*.65)
    # Ordered path samples disambiguate similar silhouettes, e.g. integral and S.
    ids=np.minimum(len(pts)-1,np.floor(np.linspace(0,len(pts)-1,24)+.5).astype(int))
    return np.asarray([*ink.ravel(),*pts[ids].ravel(),*(np.asarray(penu)[ids]*.5),*size/scale,min(6,len(paths))*.2],dtype=np.float32)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('dataset',type=Path)
    args=parser.parse_args()
    with (args.dataset/'symbols.csv').open() as f:
        labels = {}
        for row in csv.DictReader(f, delimiter=';', quotechar="'"):
            name = ALIASES.get(row['latex'],row['latex'])
            if name in REJECT: name = '~other~'
            if name in ASCII or name in MATH or name in ('~other~','...'): labels[row['symbol_id']] = name
    train = examples(args.dataset,'train-data.csv',235,labels)
    test = examples(args.dataset,'test-data.csv',150,labels)
    features_x=[]; targets=[]; rng=np.random.default_rng(192)
    for label in sorted(train):
        inks=train[label]
        if len(inks)<8: continue
        for i in range(max(210,len(inks))):
            paths=inks[i%len(inks)]
            if i>=len(inks):
                slant=rng.uniform(-.20,.20); a=rng.uniform(-.07,.07)
                transform=np.array([[np.cos(a)*rng.uniform(.87,1.1),np.sin(a)],[-np.sin(a)+slant,np.cos(a)]])
                paths=[s@transform for s in paths]
            features_x.append(features(paths));targets.append(label)
    x=np.asarray(features_x)
    model=MLPClassifier(hidden_layer_sizes=(128,80),alpha=.004, max_iter=110, early_stopping=True,
                        n_iter_no_change=10, random_state=192, batch_size=128, learning_rate_init=.002)
    classes, encoded=np.unique(targets,return_inverse=True)
    model.fit(x,encoded)
    xt=[];yt=[]
    for label,inks in test.items():
        if label in classes:
            for ink in inks: xt.append(features(ink));yt.append(label)
    probs=model.predict_proba(np.asarray(xt))
    ordered=np.argsort(probs,axis=1)
    yy=np.asarray(yt); preds=classes[ordered[:,-1]]; conf=probs.max(1)
    print('Train features:',len(x),'classes:',len(model.classes_),'held out:',len(yy), flush=True)
    for cut in (0,.75,.88,.94):
        chosen=conf>=cut
        print('threshold',cut,'accepted',chosen.sum(),'correct',np.sum((yy==preds)&chosen), flush=True)
    target=ROOT/'public/vendor/ink'
    target.mkdir(parents=True,exist_ok=True)
    layers=[]; raws=[]
    for mat,bias in zip(model.coefs_,model.intercepts_):
        scale=float(np.abs(mat).max()/127)
        raws.append(np.rint(mat.T/scale).clip(-127,127).astype(np.int8).tobytes())
        layers.append({'input':mat.shape[0],'output':mat.shape[1],'scale':scale,'bias':[round(float(b),6) for b in bias]})
    (target/'glyphs.bin').write_bytes(b''.join(raws))
    (target/'glyphs.json').write_text(json.dumps({'labels':list(classes),'layers':layers},separators=(',',':'))+'\n')

if __name__=='__main__': main()
