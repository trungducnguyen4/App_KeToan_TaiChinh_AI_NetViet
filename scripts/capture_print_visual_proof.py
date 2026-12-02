import os
import io
from playwright.sync_api import sync_playwright
from PIL import Image

def main():
    os.makedirs("docs/screenshots", exist_ok=True)
    frames = []

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        context.add_init_script("window.print = () => {};")
        page = context.new_page()

        # 1. Login
        page.goto("http://localhost:3000/login")
        page.wait_for_selector("button:has-text('Đăng nhập')")
        page.locator("button:has-text('Đăng nhập')").first.click()
        page.wait_for_timeout(1000)

        # 2. Navigate to /modules/purchasing (full layout shell)
        page.goto("http://localhost:3000/modules/purchasing")
        page.wait_for_selector(".data-table")
        page.wait_for_timeout(1500)
        frames.append(Image.open(io.BytesIO(page.screenshot())))

        # 3. Open Slide-over Drawer
        btn = page.locator("button:has-text('PCN-202611-049')").first
        if btn.count() > 0:
            btn.click()
        else:
            page.locator("button:has-text('Chi tiết')").first.click()
        page.wait_for_timeout(700)
        frames.append(Image.open(io.BytesIO(page.screenshot())))

        # 4. Click "In phiếu" and capture the print popup window (suppressing native print dialog)
        with context.expect_page() as popup_info:
            page.locator("button:has-text('In phiếu')").click()
        popup = popup_info.value
        popup.wait_for_load_state("domcontentloaded")
        popup.wait_for_timeout(1200)
        popup.set_viewport_size({"width": 860, "height": 560})
        popup.wait_for_timeout(400)

        print_shot = "docs/screenshots/nv-92-purchasing-print-voucher-font.png"
        popup.screenshot(path=print_shot, full_page=False)
        print(f"Saved: {print_shot}")

        # Resize popup screenshot to 1440x900 canvas or composite centered over page for clean GIF
        bg = Image.open(io.BytesIO(page.screenshot())).convert("RGB")
        fg = Image.open(print_shot).convert("RGB")
        x_off = (bg.width - fg.width) // 2
        y_off = (bg.height - fg.height) // 2
        bg.paste(fg, (x_off, y_off))
        frames.append(bg)
        frames.append(bg)

        gif_path = "docs/screenshots/nv-91-purchasing-drawer-print-flow.gif"
        frames[0].save(
            gif_path,
            save_all=True,
            append_images=frames[1:],
            duration=[900, 1200, 1800, 1800],
            loop=0
        )
        print(f"Saved: {gif_path}")

        browser.close()

if __name__ == "__main__":
    main()
