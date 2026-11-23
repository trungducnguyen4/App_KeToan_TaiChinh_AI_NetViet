import os
import io
import time
from playwright.sync_api import sync_playwright
from PIL import Image

def main():
    os.makedirs("docs/screenshots", exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 960})
        page = context.new_page()

        print("1. Logging in...")
        page.goto("http://localhost:3000/login")
        page.wait_for_selector("button:has-text('Đăng nhập')")
        page.locator("button:has-text('Đăng nhập')").first.click()
        page.wait_for_timeout(1000)

        print("2. Navigating to http://localhost:3000/modules/sales...")
        page.goto("http://localhost:3000/modules/sales")
        page.wait_for_selector(".data-table")
        page.wait_for_timeout(2000)

        page.evaluate("window.scrollTo(0, 260)")
        page.wait_for_timeout(600)

        # 1. Capture close-up of the table showing SẢN PHẨM badges without "dừa"
        shot_table = "docs/screenshots/nv-83-sales-no-dua-labels.png"
        page.screenshot(path=shot_table, full_page=False)
        print(f"Saved: {shot_table}")

        # 2. Capture specific clip around SẢN PHẨM column matching user's uploaded image
        shot_column = "docs/screenshots/nv-85-product-column-crop.png"
        page.screenshot(path=shot_column, clip={"x": 580, "y": 140, "width": 240, "height": 600})
        print(f"Saved: {shot_column}")

        # 3. Animated GIF
        frames = []
        frames.append(Image.open(io.BytesIO(page.screenshot())))

        # Hover on a badge
        badge = page.locator("td:has-text('Dầu thô')").first
        if badge.count() > 0:
            badge.hover()
            page.wait_for_timeout(300)
            frames.append(Image.open(io.BytesIO(page.screenshot())))

        # Click page 2
        p2_btn = page.locator(".pagination button:text-is('2')").first
        if p2_btn.count() > 0:
            p2_btn.click()
            page.wait_for_timeout(600)
            frames.append(Image.open(io.BytesIO(page.screenshot())))

        # Click page 1
        p1_btn = page.locator(".pagination button:text-is('1')").first
        if p1_btn.count() > 0:
            p1_btn.click()
            page.wait_for_timeout(600)
            frames.append(Image.open(io.BytesIO(page.screenshot())))

        gif_path = "docs/screenshots/nv-84-sales-no-dua-flow.gif"
        frames[0].save(
            gif_path,
            save_all=True,
            append_images=frames[1:],
            duration=900,
            loop=0
        )
        print(f"Saved: {gif_path}")

        browser.close()

if __name__ == "__main__":
    main()
