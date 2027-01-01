"""Supplemental, read-only FK stress views. No pass/fail decisions here.

snapshot() consumes a single actual encoded LOD0 candidate. The retained values
are compressed images and small metadata, not a live scene. save() aligns the two
pictures of each pose using a shared orthographic frame, then publishes JSON last.
"""
import io
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw


_SIZE = 384
_BG = (16, 26, 37)
# Display bands only, deliberately independent of diagnose.CAPS and baseline.
_WARN = .035
_RED = .16
_VIEWS = {'bend': 55., 'squat': 37., 'roll': 60.}


def _project(p, used, yaw):
    angle = math.radians(yaw)
    c, s = math.cos(angle), math.sin(angle)
    q = np.empty_like(p)
    q[:, 0] = c*p[:, 0] - s*p[:, 2]
    q[:, 1] = -p[:, 1]
    q[:, 2] = s*p[:, 0] + c*p[:, 2]
    box = q[used, :2]
    low, high = box.min(axis=0), box.max(axis=0)
    span = float(max(high-low))
    if not math.isfinite(span) or span <= 0:
        raise ValueError('Invalid pose bounds')
    width = span*_SIZE/(_SIZE-30)
    origin = (low+high-width)*.5
    q[:, :2] = (q[:, :2]-origin)*(_SIZE/width)
    return q, (float(origin[0]), float(origin[1]), width)


def _raster(q, tri, errors):
    """Depth-buffered, double-sided false colour geometry; no albedo needed."""
    dim = _SIZE
    depth = np.full(dim*dim, -np.inf)
    pixels = np.full((dim*dim, 3), _BG, dtype=np.uint8)
    cost = 0
    # Chunk before producing triangle coordinates, and again before fragments.
    # Even a 1.5M-face input does not allocate a screen array per face.
    for start in range(0, len(tri), 16384):
        idx = tri[start:start+16384]
        xyz = q[idx]
        xy = xyz[:, :, :2]
        lo = np.ceil(xy.min(axis=1)-.5).clip(0, dim).astype(np.int32)
        hi = np.floor(xy.max(axis=1)-.5).clip(-1, dim-1).astype(np.int32)
        width, height = (hi-lo+1).T
        x, y = xy[:, 0].T
        dx, dy = (xy[:, 1]-xy[:, 0]).T
        ex, ey = (xy[:, 2]-xy[:, 0]).T
        det = dx*ey - dy*ex
        areas = np.where(np.abs(det)>1e-12, width*height, 0)
        ends = np.cumsum(areas)
        cost += int(ends[-1])
        if cost > 48000000:
            raise ValueError('Pose preview too complex')
        # Match units of the projected XY axes before computing face normals.
        # Use the unscaled depth gradient only for z ordering, not for heat.
        z = xyz[:, :, 2]
        edge = errors[start:start+len(idx)]
        amount = ((edge-_WARN)/(_RED-_WARN)).clip(0., 1.)[:, None]
        cool = np.array([88., 188., 179.])
        warm = np.array([255., 179., 71.])
        red = np.array([255., 52., 75.])
        shade = .68+.32*np.clip((z.mean(1)-q[:, 2].min())/max(1e-12, np.ptp(q[:, 2])), 0., 1.)
        color = (cool*shade[:, None])*(1.-np.minimum(1., amount*2))
        color += warm*(1.-np.abs(amount*2-1.)) + red*np.maximum(0., amount*2-1.)
        color = color.clip(0,255).astype(np.uint8)
        for first in range(0, int(ends[-1]), 65536):
            sample = np.arange(first, min(first+65536, int(ends[-1])))
            f = np.searchsorted(ends, sample, side='right')
            offset = sample-ends[f]+areas[f]
            ix = lo[f, 0] + offset%width[f]
            iy = lo[f, 1] + offset//width[f]
            sx, sy = ix+.5-x[f], iy+.5-y[f]
            b = (sx*ey[f]-sy*ex[f])/det[f]
            c = (sy*dx[f]-sx*dy[f])/det[f]
            a = 1.-b-c
            ok = (a>=-1.e-10)&(b>=-1.e-10)&(c>=-1.e-10)
            if not np.any(ok):
                continue
            f = f[ok]
            loc = iy[ok]*dim+ix[ok]
            d = a[ok]*z[f,0] + b[ok]*z[f,1] + c[ok]*z[f,2]
            np.maximum.at(depth, loc, d)
            hit = np.flatnonzero(depth[loc]==d)
            if len(hit):
                # Resolve coplanar faces in favour of the stronger stress.
                selected = hit[np.argsort(edge[f[hit]], kind='stable')]
                pixels[loc[selected]] = color[f[selected]]
    if not np.isfinite(depth).any():
        raise ValueError('Empty projected pose')
    return Image.fromarray(pixels.reshape(dim, dim, 3)), depth


def _markers(q, scene, error, src, data, depth):
    """Find a local maximum per cell, then suppress nearby overlapping labels."""
    step = 16
    n = _SIZE//step
    peak = np.full(n*n, -1.)
    best = np.full(n*n, -1, dtype=np.int64)
    for first in range(0, len(error), 65536):
        ids = np.flatnonzero(error[first:first+65536]>=_WARN)+first
        if not len(ids):
            continue
        centers = .5*(q[scene.a[ids], :2]+q[scene.b_end[ids], :2])
        cells = (centers//step).astype(np.int32).clip(0, n-1)
        code = cells[:,1]*n+cells[:,0]
        np.maximum.at(peak, code, error[ids])
        hit = np.flatnonzero(error[ids]==peak[code])
        # Reverse so the first triangle wins ties among duplicated edges.
        best[code[hit[::-1]]] = ids[hit[::-1]]
    positions = []
    result = []
    original = data.get('_motion_vertices')
    for cell in np.argsort(-peak, kind='stable'):
        i = int(best[cell])
        if i < 0:
            break
        ends = [int(scene.a[i]), int(scene.b_end[i])]
        x,y,z = (q[ends[0]]+q[ends[1]])*.5
        if any((x-u)**2+(y-v)**2<28**2 for u,v in positions):
            continue
        ids = [int(src[j]) for j in ends]
        weights = {}
        for j in ids:
            for bone, w in data['weights'][j]:
                if int(bone)>=0 and float(w)>0 and math.isfinite(float(w)):
                    weights[int(bone)] = weights.get(int(bone), 0.)+.5*float(w)
        if not weights:
            continue
        bones = sorted(weights, key=lambda k:(-weights[k],k))
        vertices = [int(original[k]) for k in ids] if original is not None else ids
        positions.append((float(x),float(y)))
        result.append(dict(x=float(x), y=float(y), vertices=vertices, bones=bones,
                           weights=[round(weights[k],6) for k in bones],
                           error=float(error[i]), occluded=bool(z+0.01<depth[int(y)*_SIZE+int(x)])))
        if len(result)==8:
            break
    return result


def _snapshot_pose(diagnose, sk, scene, src, data, name):
    p = scene.lbs(sk.fk(diagnose.POSES[name])[1])
    # Identical metric as diagnose._Scene.measure: all nonzero directed edges.
    err = np.empty(len(scene.rest))
    for start in range(0, len(err), 65536):
        s = slice(start, start+65536)
        err[s] = np.abs(diagnose._length(p,scene.a[s],scene.b_end[s])/scene.rest[s]-1.)
    if not np.isfinite(err).all():
        raise ValueError('Non-finite pose stretch')
    face_error = np.zeros(len(scene.t), np.float32)
    for start in range(0,len(err),65536):
        s = slice(start,start+65536)
        np.maximum.at(face_error, scene.edge[s]//3, err[s])
    q, frame = _project(p, scene.used, _VIEWS[name]); del p
    im, depth = _raster(q, scene.t, face_error)
    points = _markers(q, scene, err, src, data, depth)
    buf = io.BytesIO();im.save(buf,format='PNG',compress_level=2)
    return dict(png=buf.getvalue(), frame=frame, mean=float(err.mean()),
                max=float(err.max()), hotspots=points)


def snapshot(blob, src, ref, data):
    """Build three snapshots using the active platform's rig and diagnostics."""
    import diagnose
    from mesh_v4 import V4Mesh
    mesh = V4Mesh(blob)
    src = np.asarray(src).reshape(-1)
    if (src.dtype.kind not in 'iu' or len(src)!=mesh.nverts or not len(src) or
            src.min()<0 or src.max()>=len(data['weights'])):
        raise ValueError('Invalid PMX vertex map for pose views')
    sk = diagnose._Rig(ref)
    scene = diagnose._Scene([mesh],sk)
    return {name:_snapshot_pose(diagnose, sk, scene, src, data, name) for name in _VIEWS}


def _save_image(row, frame, path):
    x0,y0,side = frame
    left,top,width = row['frame']
    size = max(1, min(_SIZE, round(_SIZE*width/side)))
    dx,dy = round(_SIZE*(left-x0)/side),round(_SIZE*(top-y0)/side)
    im = Image.new('RGB',(_SIZE,_SIZE),_BG)
    with Image.open(io.BytesIO(row['png'])) as pic:
        im.paste(pic if size==_SIZE else pic.resize((size,size),Image.Resampling.BILINEAR),(dx,dy))
    draw = ImageDraw.Draw(im)
    spots = []
    for spot in row['hotspots']:
        x,y = dx+size*spot['x']/_SIZE,dy+size*spot['y']/_SIZE
        if not (0<=x<_SIZE and 0<=y<_SIZE):
            continue
        # The overlay is an X-ray locator. Hollow ring = behind outer layer.
        draw.ellipse((x-8,y-8,x+8,y+8),outline=(34,19,28),width=3)
        draw.ellipse((x-7,y-7,x+7,y+7),outline=(255,245,222),width=2)
        draw.ellipse((x-5,y-5,x+5,y+5),outline=(255,57,80),width=2,
                     fill=None if spot['occluded'] else (255,57,80))
        spots.append(dict(spot,x=round(100*x/_SIZE,4),y=round(100*y/_SIZE,4)))
    with path.open('xb') as f:
        im.save(f,format='PNG',compress_level=4)
    return dict(file=path.name,mean=row['mean'],max=row['max'],hotspots=spots)


def save(before, after, out):
    """Write into a fresh run directory. No diagnostics, meshes or scores changed."""
    out = Path(out);out.mkdir(parents=True,exist_ok=True)
    result = dict(version=1,width=_SIZE,height=_SIZE,before={},after={},
                  metric='abs(L_pose/L_rest-1)',hotspotMin=_WARN,redAt=_RED,
                  coordinates='percent_top_left',boneIndex='edited_pmx_zero_based',
                  runtime='UNVERIFIED')
    for pose in _VIEWS:
        left,top,wa = before[pose]['frame'];x,y,wb = after[pose]['frame']
        lo,hi = min(left,x),max(left+wa,x+wb)
        up,down = min(top,y),max(top+wa,y+wb)
        side = max(hi-lo,down-up)
        frame = ((lo+hi-side)/2,(up+down-side)/2,side)
        for stage,source in [('before',before),('after',after)]:
            result[stage][pose] = _save_image(source[pose],frame,out/(stage+'-'+pose+'.png'))
    text = json.dumps(result,ensure_ascii=False,allow_nan=False,separators=(',',':'))
    with (out/'motion.json').open('x',encoding='utf-8') as f:
        f.write(text)
    return result
