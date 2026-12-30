const embeddedLiterature = window.parent !== window && new URLSearchParams(location.search).has("embedded");
document.documentElement.classList.toggle("embedded-literature", embeddedLiterature);
