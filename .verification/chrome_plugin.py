"""Use the locally installed Chrome when Playwright's browser is unavailable."""
from playwright.sync_api import BrowserType

_launch = BrowserType.launch


def pytest_configure():
    def launch(self, *args, **kwargs):
        if self.name == "chromium" and not kwargs.get("executable_path"):
            kwargs["executable_path"] = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
        return _launch(self, *args, **kwargs)

    BrowserType.launch = launch


def pytest_unconfigure():
    BrowserType.launch = _launch
