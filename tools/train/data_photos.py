"""scikit-image 가 나눠 주는 사진 가운데 공공 영역·CC0 인 다섯 장을 작게 줄여 화면용 파일로 만든다.

    python -I tools/train/data_photos.py <받은 사진 폴더> <프로젝트의 src/data/photos>

받은 곳: https://raw.githubusercontent.com/scikit-image/scikit-image/v0.25.2/skimage/data/<파일>
라이선스는 같은 판의 skimage/data/_fetchers.py 에서 함수마다 적힌 말로 확인했다.
  chelsea.png            "No copyright restrictions. CC0 by the photographer (Stefan van der Walt)."
  coffee.png             "No copyright restrictions. CC0 by the photographer (Rachel Michetti)."
  rocket.jpg             "captured by SpaceX and released in the public domain"
  hubble_deep_field.jpg  "captured by NASA and may be freely used in the public domain"
  brick.png              "downloaded from CC0Textures and licensed under the Creative Commons CC0 License"
사람 얼굴이 나오는 사진(우주비행사, 사진 찍는 사람)은 쓰지 않는다.

만드는 파일: <이름>.json (192×192 JPEG), gray96.json, rgb96.json (96×96, 줄이지 않은 8비트 값)
"""
import base64, hashlib, io, json, pathlib, sys
import numpy as np
from PIL import Image, ImageCms

src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
# 이름: 파일, 찍은 이와 라이선스, sha256(scikit-image 의 _registry.py 와 같음), 정사각형으로 자를 자리 (왼쪽, 위, 오른쪽, 아래)
PICK = {
    'cat': ('chelsea.png', 'Stefan van der Walt, CC0', '596aa1e7cb875eb79f437e310381d26b338a81c2da23439704a73c4651e8c4bb', (85, 0, 385, 300)),
    'coffee': ('coffee.png', 'Rachel Michetti, CC0', 'cc02f8ca188b167c775a7101b5d767d1e71792cf762c33d6fa15a4599b5a8de7', (78, 0, 478, 400)),
    'rocket': ('rocket.jpg', 'SpaceX, 공공 영역', 'c2dd0de7c538df8d111e479619b129464d0269d0ae5fd18ca91d33a7fdfea95c', (107, 0, 534, 427)),
    'galaxy': ('hubble_deep_field.jpg', 'NASA 허블 우주 망원경, 공공 영역', '3a19c5dd8a927a9334bb1229a6d63711b1c0c767fb27e2286e7c84a3e2c2f5f4', (60, 40, 480, 460)),
    'brick': ('brick.png', 'CC0Textures, CC0', '7966caf324f6ba843118d98f7a07746d22f6a343430add0233eca5f6eaaa8fcf', (0, 0, 512, 512)),
}
b64 = lambda b: base64.b64encode(b).decode()
SRGB = ImageCms.createProfile('sRGB')
ALL = {'source': 'scikit-image 0.25.2 시험용 사진 (CC0 또는 공공 영역): ' + ' / '.join(f'{k} {v[1]}' for k, v in PICK.items())}
gray, rgb = dict(ALL), dict(ALL)
for name, (file, credit, sha, box) in PICK.items():
    raw = (src / file).read_bytes()
    assert hashlib.sha256(raw).hexdigest() == sha, file
    im = Image.open(io.BytesIO(raw))
    icc = im.info.get('icc_profile')
    im = im.convert('RGB')
    if icc:  # 색공간이 적힌 사진은 화면 표준(sRGB)으로 옮긴다
        im = ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(icc)), SRGB, outputMode='RGB')
    if name == 'brick':
        im = im.transpose(Image.Transpose.ROTATE_90)  # 벽돌이 가로로 눕게
    im = im.crop(box)
    big, small = im.resize((192, 192), Image.Resampling.LANCZOS), im.resize((96, 96), Image.Resampling.LANCZOS)
    f = io.BytesIO()
    big.save(f, 'JPEG', quality=92, subsampling=0, optimize=True, progressive=False)
    back = np.asarray(Image.open(io.BytesIO(f.getvalue())).convert('RGB')).astype(float)
    psnr = 10 * np.log10(255 ** 2 / ((back - np.asarray(big)) ** 2).mean())
    (out / f'{name}.json').write_text(json.dumps({'source': f'{credit} (scikit-image {file})', 'type': 'image/jpeg', 'w': 192, 'h': 192, 'data': b64(f.getvalue())}, ensure_ascii=False, separators=(',', ':')))
    a = np.asarray(small)
    g = np.asarray(small.convert('L'))  # 밝기 = 0.299·빨강 + 0.587·초록 + 0.114·파랑
    gray[name], rgb[name] = b64(g.tobytes()), b64(a.tobytes())
    print(f'{name:7s} JPEG {len(f.getvalue()):6d}바이트, PSNR {psnr:.1f} dB, 회색 평균 {g.mean() / 255:.4f}, 표준편차 {g.std() / 255:.4f}, RGB 평균 {np.round(a.mean((0, 1)) / 255, 4).tolist()}, 밝기 식과의 최대 차 {np.abs(a @ [.299, .587, .114] - g).max():.2f}')
for k, v in (('gray96', gray), ('rgb96', rgb)):
    (out / f'{k}.json').write_text(json.dumps(v, ensure_ascii=False, separators=(',', ':')))
for f in sorted(out.glob('*.json')):
    print(f.name, f.stat().st_size)
