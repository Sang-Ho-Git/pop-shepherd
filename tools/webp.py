"""PNG(표준 입력)를 webp(표준 출력)로 꼼꼼히 압축한다. 같은 품질 값에서 브라우저가 굽는 것보다 작다.
  python3 tools/webp.py <품질 1~100> [투명도 품질]
tools/webp.mjs가 부른다. pip install pillow 필요."""
import io, sys
from PIL import Image

im = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert("RGBA")
# 비치는 곳이 없으면 투명도를 아예 뺀다
if im.getextrema()[3][0] == 255:
    im = im.convert("RGB")
out = io.BytesIO()
im.save(out, "WEBP", quality=int(sys.argv[1]), alpha_quality=int(sys.argv[2]) if len(sys.argv) > 2 else 70, method=6)
sys.stdout.buffer.write(out.getvalue())
