import os
from playwright.sync_api import sync_playwright

def main():
    os.makedirs("docs/screenshots", exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)

        # 1. Desktop PC view (Gọi SIM disabled, Gọi Zalo enabled, no Mối quen/Vãng lai split)
        ctx_pc = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx_pc.new_page()
        page.goto("http://localhost:3000/login")
        page.wait_for_selector("button:has-text('Đăng nhập')")
        page.locator("button:has-text('Đăng nhập')").first.click()
        page.wait_for_timeout(1000)

        page.goto("http://localhost:3000/modules/master-data")
        page.wait_for_selector(".data-table")
        page.wait_for_timeout(1200)
        page.screenshot(path="docs/screenshots/nv-97-master-data-sim-zalo-pc.png", full_page=False)
        print("Saved: docs/screenshots/nv-97-master-data-sim-zalo-pc.png")
        ctx_pc.close()

        # 2. Mobile view (Gọi SIM enabled with tel:, Gọi Zalo enabled with zalo.me)
        ctx_mob = browser.new_context(
            viewport={"width": 430, "height": 860},
            user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
        )
        m_page = ctx_mob.new_page()
        m_page.goto("http://localhost:3000/login")
        m_page.wait_for_selector("button:has-text('Đăng nhập')")
        m_page.locator("button:has-text('Đăng nhập')").first.click()
        m_page.wait_for_timeout(1000)

        m_page.goto("http://localhost:3000/modules/master-data")
        m_page.wait_for_selector(".data-table")
        m_page.wait_for_timeout(1200)
        m_page.screenshot(path="docs/screenshots/nv-98-master-data-sim-zalo-mobile.png", full_page=False)
        print("Saved: docs/screenshots/nv-98-master-data-sim-zalo-mobile.png")
        ctx_mob.close()

        browser.close()

if __name__ == "__main__":
    main()
