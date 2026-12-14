"""Optional end-to-end smoke test: Pillow, Playwright and Chromium, no external URLs."""
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import tempfile
import threading

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright


@contextmanager
def local_docs():
    class Handler(SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    root = Path(__file__).resolve().parents[1] / "docs"
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=root)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/"
        finally:
            server.shutdown()


def check(page, url, path):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(5000)
    page.goto(url)
    a = Image.new("RGB", (2400, 1200), "white")
    ImageDraw.Draw(a).rectangle((0, 0, 1199, 1199), fill="black")
    a.save(path / "A.png")
    b = Image.new("RGB", (1200, 600), "black")
    ImageDraw.Draw(b).rectangle((0, 300, 1199, 599), fill="white")
    b.save(path / "B.webp", lossless=True)
    # Switch from a real working project and back. Mirage files are independent.
    page.set_input_files("#files", path / "A.png")
    page.wait_for_selector("#queue li")
    page.click("#modeMirage")
    page.set_input_files("#lightFile", path / "A.png")
    page.set_input_files("#darkFile", path / "B.webp")
    page.wait_for_selector("#mirageLight")
    for width in [320, 390, 768, 1024, 1280]:
        page.set_viewport_size({"width": width, "height": 820})
        for language in ["ja", "en", "zh-CN"]:
            page.select_option("#uiLanguage", language)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (width, language)
            assert page.evaluate("mirageWorkspace.scrollWidth <= mirageWorkspace.clientWidth"), (width, language)
    page.select_option("#mirageTarget", "red")
    assert page.locator("#miragePair").get_attribute("class") == "primary"
    with page.expect_download() as download:
        page.click("#mirageExport")
    download.value.save_as(path / "dual.png")
    with Image.open(path / "dual.png") as result:
        assert result.mode == "RGBA" and result.size == (1080, 540)
        assert result.getchannel("A").getextrema() == (0, 255)
        # Black image has a horizontal split, white image a vertical split.
        for x in [25, 950]:
            for y in [25, 475]:
                r, g, b, alpha = result.getpixel((x, y))
                black = round(r * alpha / 255)
                white = black + 255 - alpha
                assert abs(black - (127 if y > 270 else 0)) <= 1
                assert abs(white - (127 if x < 540 else 255)) <= 1
    with page.expect_download() as download:
        page.click("#miragePair")
    download.value.save_as(path / "pair.png")
    with Image.open(path / "pair.png") as pair:
        assert pair.size == (2160, 540)
        assert pair.convert("RGBA").getchannel("A").getextrema() == (255, 255)
        assert pair.getpixel((935, 15))[0] == 255
        assert pair.getpixel((1080 + 935, 15))[0] == 0
    for name, alpha in [("dual.png", "0–255"), ("pair.png", "255–255")]:
        page.set_input_files("#checkFile", path / name)
        page.wait_for_function("name => mirageReport.innerText.includes(name)", arg=name)
        assert alpha in page.inner_text("#mirageReport")
    page.click("#mirageSwap")
    assert page.inner_text("#lightLabel") == "B.webp"
    page.select_option("#mirageTint", "dark")
    assert page.locator("#mirageColorNote").is_visible()
    page.set_input_files("#darkFile", {"name":"bad.png", "mimeType":"image/png", "buffer":b"bad"})
    page.wait_for_function("() => mirageStatus.innerText.includes('操作失败')")
    assert page.inner_text("#darkLabel") == "A.png"
    page.click("#mirageClear")
    assert page.locator("#mirageExport").is_disabled()
    assert not page.locator("#mirageLight").is_visible()
    page.click("#modeReview")
    assert page.locator("#reviewWorkspace").is_visible()
    page.click("#modeEdit")
    assert page.locator("#editWorkspace").is_visible()
    assert "A.png" in page.inner_text("#queue")
    assert not errors, errors


if __name__ == "__main__":
    with local_docs() as url, tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
        check(browser.new_page(), url, Path(tmp))
        browser.close()
        print("Mirage browser checks passed.")
