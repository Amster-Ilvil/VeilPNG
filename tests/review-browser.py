"""End-to-end regression for one-click review, batch staging and cache invalidation."""
from pathlib import Path
from random import Random
from runpy import run_path
import os
import tempfile
from zipfile import ZipFile

from PIL import Image
from playwright.sync_api import expect, sync_playwright

local_docs = run_path(str(Path(__file__).with_name("mirage-browser.py")))["local_docs"]


def capture(page, control, path):
    with page.expect_download() as pending:
        page.click(control)
    pending.value.save_as(path)


def verify(page, url, path, narrow):
    errors, dialogs = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    def on_dialog(dialog):
        dialogs.append(dialog.message)
        dialog.accept()
    page.on("dialog", on_dialog)
    page.add_init_script("""globalThis.testEncodes=0; const encode=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(...args){globalThis.testEncodes++;return encode.apply(this,args);};""")
    page.goto(url)
    if narrow:
        page.select_option("#uiLanguage", "en")
    # Native upload action must not be presented as usable before a mask exists.
    page.click("#modeReview")
    expect(page.locator("#emptyReturn")).to_be_disabled()
    page.click("#modeEdit")
    # A broken file in a multi-file drop must leave the queue empty.
    page.evaluate("""() => {
        const transfer = new DataTransfer();
        transfer.items.add(new File(['bad'], 'broken.png'));
        transfer.items.add(new File(['bad'], 'broken2.png'));
        const area=document.querySelector('#editWorkspace');
        for(const type of ['dragover','drop'])
            area.dispatchEvent(new DragEvent(type,{dataTransfer:transfer, cancelable:true}));
    }""")
    expect(page.locator("#status.issue")).to_contain_text("broken.png")
    expect(page.locator("#queue li")).to_have_count(0)
    expect(page.locator("#batchProgress")).to_be_hidden()
    names, returns = [], []
    for seed in (9, 35):
        src = path / f"p{seed}.png"
        r = Random(seed)
        Image.frombytes("L", (480, 720), bytes(r.randrange(60, 255) for _ in range(480*720))).save(src)
        names.append(src)
        page.set_input_files("#files", src)
        expect(page.locator("#page-current")).to_contain_text(src.name)
        canvas = page.locator("#gesture")
        expect(canvas).to_be_visible()
        canvas.scroll_into_view_if_needed()
        b = canvas.bounding_box()
        page.mouse.move(b["x"] + b["width"]*.25, b["y"] + b["height"]*.3)
        page.mouse.down()
        page.mouse.move(b["x"] + b["width"]*.48, b["y"] + b["height"]*.48, steps=5)
        page.mouse.up()
        expect(page.locator("#exportOne")).to_be_enabled()
        ret = path / f"returned{seed}.png"
        capture(page, "#exportOne", ret)
        returns.append(ret)

    # A cancellation must not attach anything. Then a single click commits
    # exactly two staged pages, without approving or restoring either.
    page.set_input_files("#batchReturnFile", returns)
    modal = page.locator("#importConfirm")
    expect(modal).to_be_visible()
    expect(modal.locator('button[value="cancel"]')).to_be_focused()
    expect(modal.locator("li")).to_have_count(2)
    page.keyboard.press("Escape")
    expect(modal).not_to_be_visible()
    page.click("#modeReview")
    expect(page.locator("#restoreAll")).to_be_disabled()
    page.set_input_files("#batchReturnFile", returns)
    expect(modal).to_be_visible()
    if narrow:
        expect(modal.get_by_role("button", name="Confirm import")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    modal.locator('button[value="import"]').click()
    expect(modal).not_to_be_visible()
    expect(page.locator("#restoreAll")).to_be_enabled()
    expect(page.locator("#nextReview")).to_be_disabled()
    expect(page.locator("#exportBatch")).to_be_disabled()
    page.click("#restoreAll")
    expect(page.locator("#nextReview")).to_be_enabled(timeout=15000)
    expect(page.locator("#restoredImage")).to_be_visible()
    encodes = page.evaluate("testEncodes")
    assert len(dialogs) == 2, dialogs  # only the two intentional source-export prompts

    # One click approves first result and advances; another deliberate click on
    # the different page approves that page. No native confirm per page.
    page.click("#nextReview")
    expect(page.locator("#page-current")).to_contain_text(names[1].name)
    expect(page.locator("#nextReview")).to_be_enabled()
    expect(page.locator("#approvePair")).not_to_be_checked()
    expect(page.locator("#exportBatch")).to_be_enabled()
    expect(page.locator("#quickRestore")).to_have_attribute("data-count", "1")
    assert page.evaluate("testEncodes") == encodes, "next page unexpectedly recomposed"
    capture(page, "#exportBatch", path / "confirmed-only.zip")
    with ZipFile(path / "confirmed-only.zip") as result:
        assert len(result.namelist()) == 1 and "p9" in result.namelist()[0], result.namelist()
    assert page.evaluate("testEncodes") == encodes, "batch export unexpectedly recomposed"
    page.click("#nextReview")
    expect(page.locator("#approvePair")).to_be_checked()
    assert len(dialogs) == 3, dialogs  # two source exports plus ZIP, not per-page

    capture(page, "#exportRestored", path / "restored.png")
    with Image.open(path / "restored.png") as restored, Image.open(names[1]) as original:
        assert restored.convert("L").tobytes() == original.tobytes()
    # Boundary change must invalidate old approvals and any cached outputs.
    page.uncheck("#fringeCleanup")
    expect(page.locator("#nextReview")).to_be_disabled()
    expect(page.locator("#exportBatch")).to_be_disabled()
    assert not errors, errors


if __name__ == "__main__":
    with local_docs() as url, tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"),
                                     args=["--no-sandbox", "--disable-dev-shm-usage"])
        for width in (390, 1280):
            page = browser.new_page(viewport={"width":width, "height":900}, accept_downloads=True)
            verify(page, url, Path(tmp), width < 500)
            page.close()
        browser.close()
        print("Review browser checks passed (390px and 1280px).")
