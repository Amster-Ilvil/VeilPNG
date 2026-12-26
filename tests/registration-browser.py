"""Synthetic regression. Run with Pillow and Playwright Chromium, passing an output directory."""
import base64
import io
import json
import math
import os
import sys
import time
from pathlib import Path
from random import Random
from runpy import run_path

from PIL import Image, ImageDraw, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

local_docs = run_path(str(Path(__file__).with_name("mirage-browser.py")))["local_docs"]
size = (640, 768)
box = (205, 280, 395, 462)


def pattern(seed):
    rng = Random(seed)
    img = Image.new("RGBA", size, "white")
    draw = ImageDraw.Draw(img)
    for _ in range(770):
        x, y = rng.randrange(640), rng.randrange(768)
        color = tuple(rng.randrange(200) for _ in range(3))
        draw.rectangle((x, y, x+rng.randrange(4, 45), y+rng.randrange(4, 45)), color)
    return img


def encode(img, fmt="PNG", trim=0, tail=b""):
    stream = io.BytesIO()
    if fmt == "JPEG":
        img = img.convert("RGB")
    img.save(stream, fmt, quality=93, lossless=True)
    return base64.b64encode(stream.getvalue()[:stream.tell()-trim]+tail).decode()


def cases():
    for seed in (12, 72):
        src = pattern(seed)
        public = src.copy()
        ImageDraw.Draw(public).rectangle(box, "black")
        yield "resize", src, public.resize((480, 576)), "PNG", (.75, 0, -.125, -.125)
        yield "shift", src, ImageChops.offset(public, 7, -11), "JPEG", (1, 0, 7, -11)
        yield "crop", src, public.crop((29, 38, 611, 732)), "WEBP", (1, 0, -29, -38)
        angle = math.radians(4)
        a, b = math.cos(angle), -math.sin(angle)
        yield "rotate", src, public.rotate(4, Image.Resampling.BICUBIC), "PNG", (
            a, b, (1-a)*319.5+b*383.5, (1-a)*383.5-b*319.5)
        wrong = pattern(seed+1)
        ImageDraw.Draw(wrong).rectangle(box, "black")
        yield "wrong", src, wrong, "PNG", None
        yield "enlarge", src, public.resize((800, 960)), "PNG", (1.25, 0, .125, .125)
        shifted = src.copy()
        ImageDraw.Draw(shifted).rectangle((206, 280, 396, 462), "black")
        yield "one-pixel-cover", src, shifted, "PNG", (1, 0, 0, 0)
        yield "missing-cover", src, src, "PNG", (1, 0, 0, 0)
        moved = src.copy()
        ImageDraw.Draw(moved).rectangle((240, 280, 430, 462), "black")
        yield "moved-cover", src, moved, "PNG", (1, 0, 0, 0)
    src = pattern(90)
    public = src.copy()
    ImageDraw.Draw(public).rectangle(box, "black")
    yield "large-crop", src, public.crop((148, 84, 492, 684)), "WEBP", (1, 0, -148, -84)
    yield "small-shift", src, ImageChops.offset(public, 1, 0), "PNG", (1, 0, 1, 0)
    fractional = public.transform(size, Image.Transform.AFFINE, (1, 0, 148.5, 0, 1, 84.5),
                                  resample=Image.Resampling.BICUBIC)
    yield "fractional-crop", src, fractional, "PNG", (1, 0, -148.5, -84.5)
    moved = src.copy()
    ImageDraw.Draw(moved).rectangle((206, 280, 396, 462), "black")
    yield "crop-moved-cover", src, moved.crop((29, 38, 611, 732)), "WEBP", (1, 0, -29, -38)
    yield "jpeg-trailer", src, public, "JPEG", (1, 0, 0, 0)
    for name in ("flat", "periodic"):
        src = Image.new("RGBA", size, "#eeeeee")
        if name == "periodic":
            for y in range(0, 768, 24):
                for x in range(0, 640, 24):
                    ImageDraw.Draw(src).rectangle((x, y, x+11, y+11), "gray")
        ret = src.copy()
        ImageDraw.Draw(ret).rectangle(box, "black")
        yield name, src, ret, "JPEG", None
        yield name, src, ret, "PNG", (1, 0, 0, 0)
    src = pattern(44)
    for x in range(640):
        ImageDraw.Draw(src).line((x, 120, x, 520), (24, 115, 193, x % 256))
    ret = src.copy()
    ImageDraw.Draw(ret).rectangle(box, "black")
    yield "alpha", src, ret, "WEBP", (1, 0, 0, 0)
    for fmt in ("PNG", "JPEG", "WEBP"):
        yield "truncated", src, ret, fmt, None


# Expose the actual entry points only in the local test response.
def instrument(route):
    response = route.fetch()
    route.fulfill(response=response, body=response.text() + """
window.exercise = async ([src, ret, box, corrupt]) => {
    const file = data => new File([Uint8Array.from(atob(data), ch=>ch.charCodeAt(0))], 'test');
    const source = await decode(file(src));
    const record = {ops:[{kind:'rect', a:box.slice(0,2), b:box.slice(2)}], shade:0};
    try {
        const target = await decode(file(ret));
        if (corrupt) { target.close(); return {accepted:true}; }
        let matrix;
        try { matrix = matchPublic(record,source,target).matrix; }
        finally { target.close(); }
        const {blob} = await composeUsingSource(record,source,file(ret));
        const reader = new FileReader();
        const png = await new Promise(resolve=>{
            reader.onload=()=>resolve(reader.result.split(',')[1]);
            reader.readAsDataURL(blob);
        });
        return {accepted:true,matrix,png};
    } catch (error) {
        if (error.name !== "Error" && error.name !== "InvalidStateError") throw error;
        return {accepted:false,reason:error.message};
    }
    finally { source.close(); }
};
""")


def point(m, x, y):
    a, b, tx, ty = m[:4]
    c, d = m[4:] or (-b, a)
    return a*x+c*y+tx, b*x+d*y+ty


def exercise(page, out):
    rows = []
    for i, (name, src, ret, fmt, truth) in enumerate(cases()):
        broken = name == "truncated"
        tail = b"synthetic trailing metadata" if name == "jpeg-trailer" else b""
        args = [encode(src), encode(ret, fmt, 8 if broken else 0, tail), box, broken]
        start = time.perf_counter()
        row = page.evaluate("args=>exercise(args)", args)
        row.update(case=name, format=fmt, ms=round(1000*(time.perf_counter()-start)),
                   passed=row["accepted"] == bool(truth))
        if "png" in row:
            img = Image.open(io.BytesIO(base64.b64decode(row.pop("png")))).convert("RGBA")
            row["passed"] &= img.size == ret.size
            if truth:
                errors = [math.dist(point(row["matrix"], x, y), point(truth, x, y))
                          for x in (0, 319.5, 639) for y in (0, 383.5, 767)]
                row["rmse"] = round(math.sqrt(sum(e*e for e in errors)/9), 4)
                row["passed"] &= row["rmse"] < 1
            if name == "alpha":
                src.save(out/"reference.png")
                img.save(out/"alpha.png")
                row["alphaMae"] = ImageStat.Stat(ImageChops.difference(src, img)).mean[3]
                background = Image.new("RGBA", size, "#303030")
                diff = ImageChops.difference(Image.alpha_composite(background, img),
                                            Image.alpha_composite(background, src))
                row["displayMae"] = round(sum(ImageStat.Stat(diff).mean[:3])/3, 4)
                row["passed"] &= row["alphaMae"] == 0 and row["displayMae"] < 1
            if name == "shift":
                expected = ImageChops.offset(src, 7, -11)
                roi = (212, 269, 403, 452)
                error = ImageChops.difference(img, expected).crop(roi)
                row["coreMae"] = round(sum(ImageStat.Stat(error).mean[:3])/3, 4)
                row["passed"] &= row["coreMae"] < 3
            if i == 1:
                img.save(out/"shift.png")
                ImageChops.offset(src, 7, -11).save(out/"shift-reference.png")
        print(json.dumps(row, ensure_ascii=False), flush=True)
        rows.append(row)
    return all(row["passed"] for row in rows)


if __name__ == "__main__":
    output = Path(sys.argv[1])
    output.mkdir(parents=True, exist_ok=True)
    with local_docs() as url, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        page = browser.new_page()
        page.route("**/app.js*", instrument)
        page.goto(url)
        success = exercise(page, output)
        browser.close()
    sys.exit(0 if success else 1)
