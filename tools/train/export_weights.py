"""PyTorch 가중치를 브라우저가 읽는 작은 JSON 으로 바꾼다. src/kit/nn.ts 의 unpack() 이 읽는다.

    from export_weights import save
    save(model.state_dict(), 'src/worlds/digits/cnn.json')

큰 텐서는 8비트, 작은 텐서는 16비트로 줄인다. 줄인 뒤 정확도가 떨어지지 않았는지 반드시 다시 재어 볼 것.
"""
import base64, json, pathlib
import numpy as np


def pack(state, bits=None, big=2048):
    out = {}
    for name, t in state.items():
        a = t.detach().cpu().numpy() if hasattr(t, 'detach') else np.asarray(t)
        a = a.astype(np.float32)
        b = bits or (8 if a.size > big else 16)
        if b == 32:
            raw, scale = a.astype('<f4').tobytes(), 1.0
        else:
            top = 127 if b == 8 else 32767
            scale = float(np.abs(a).max() / top) or 1.0
            raw = np.clip(np.round(a / scale), -top, top).astype('<i1' if b == 8 else '<i2').tobytes()
        out[name] = {'shape': list(a.shape) or [1], 'bits': b, 'scale': scale, 'data': base64.b64encode(raw).decode()}
    return out


def unpacked(packed):
    """줄였다가 되돌린 값 (정확도를 다시 잴 때 쓴다)"""
    kind = {8: '<i1', 16: '<i2', 32: '<f4'}
    return {k: np.frombuffer(base64.b64decode(v['data']), kind[v['bits']]).astype(np.float32).reshape(v['shape']) * v['scale'] for k, v in packed.items()}


def save(state, path, bits=None, big=2048):
    p = pathlib.Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    d = pack(state, bits, big)
    p.write_text(json.dumps(d, separators=(',', ':')))
    print(f'{p}  {p.stat().st_size / 1024:.0f} KB, 가중치 {sum(int(np.prod(v["shape"])) for v in d.values()):,}개')
    return d
