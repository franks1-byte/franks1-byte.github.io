(() => {
  "use strict";
  const cfg = window.PORTFOLIO || {};
  const $ = (sel) => document.querySelector(sel);
  const host = location.hostname.toLowerCase();
  const user = (cfg.username || (host.endsWith(".github.io") ? host.split(".")[0] : "")).trim();
  let projects = [];

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }
  const safeUrl = (url) => (/^(https?:\/\/|mailto:)/i.test(url || "") ? url : "");
  const link = (text, href, className = "") =>
    el("a", { textContent: text, href: safeUrl(href), className, target: "_blank", rel: "noopener" });
  const month = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", year: "numeric" });
  const setName = (name) => document.querySelectorAll("[data-name]").forEach((n) => (n.textContent = name));

  // Cached for 10 minutes: unauthenticated GitHub API calls are limited per visitor.
  async function api(path) {
    const key = "gh:" + path;
    let cached;
    try { cached = JSON.parse(localStorage.getItem(key)); } catch {}
    if (cached && Date.now() - cached.at < 600000) return cached.data;
    try {
      const res = await fetch("https://api.github.com" + path, { headers: { Accept: "application/vnd.github+json" } });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), data })); } catch {}
      return data;
    } catch (err) {
      if (cached) return cached.data;
      throw err;
    }
  }

  async function allRepos() {
    const list = [];
    for (let page = 1; page <= 3; page++) {
      const batch = await api(`/users/${encodeURIComponent(user)}/repos?per_page=100&sort=pushed&page=${page}`);
      list.push(...batch);
      if (batch.length < 100) break;
    }
    return list;
  }

  function demoUrl(repo) {
    if (safeUrl(repo.homepage)) return repo.homepage;
    if (!repo.has_pages) return "";
    const base = `https://${user.toLowerCase()}.github.io/`;
    return repo.name.toLowerCase() === `${user}.github.io`.toLowerCase() ? base : base + repo.name + "/";
  }

  function card(repo) {
    const meta = el("div", { className: "meta" });
    if (repo.language) meta.append(el("span", { textContent: "● " + repo.language }));
    if (repo.stargazers_count) meta.append(el("span", { textContent: "★ " + repo.stargazers_count }));
    meta.append(el("span", { textContent: "updated " + month(repo.pushed_at) }));

    const actions = el("div", { className: "actions" }, link("code ↗", repo.html_url));
    const demo = demoUrl(repo);
    if (demo) actions.append(link("live demo ↗", demo));

    const article = el("article", { className: "card" },
      el("h3", {}, link(repo.name, repo.html_url)),
      el("p", { textContent: (cfg.descriptions || {})[repo.name] || repo.description || "" }),
      meta, actions);
    const image = (cfg.images || {})[repo.name];
    if (image) article.prepend(el("img", { className: "shot", src: image, alt: repo.name + " preview", loading: "lazy" }));
    return article;
  }

  function renderIntro(profile, languages) {
    $("#intro").textContent = cfg.intro || profile.bio || "I build projects and publish them on GitHub.";
    if (!languages.length) return;
    const chips = $("#chips");
    chips.append("I work with ");
    const top = (cfg.skills || []).length ? languages : languages.slice(0, 3);
    top.forEach((lang, i) => {
      if (i) chips.append(i === top.length - 1 ? " and " : ", ");
      chips.append(el("span", { className: "chip", textContent: lang }));
    });
    chips.append(".");
  }

  function renderContact(profile) {
    const box = $("#contact-actions");
    if (cfg.email) {
      const copy = el("button", { type: "button", className: "btn", textContent: "Copy email" });
      copy.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(cfg.email); copy.textContent = "Copied ✓"; }
        catch { copy.textContent = cfg.email; }
      });
      box.append(link(cfg.email, "mailto:" + cfg.email, "btn"), copy);
    }
    box.append(link("GitHub ↗", profile.html_url, "btn"));
  }

  async function load() {
    $("#year").textContent = new Date().getFullYear();
    if (!user) {
      $("#status").textContent = "No GitHub username set. Add it in config.js.";
      return;
    }
    const profileUrl = "https://github.com/" + encodeURIComponent(user);
    $("#all-repos").href = profileUrl + "?tab=repositories";
    $("#profile-link").href = profileUrl;
    setName(cfg.name || user);

    try {
      const [profile, repos] = await Promise.all([api("/users/" + encodeURIComponent(user)), allRepos()]);
      const name = cfg.name || profile.name || profile.login;
      setName(name);
      document.title = name + " — Portfolio";

      const avatar = $("#avatar");
      avatar.src = cfg.photo || profile.avatar_url;
      avatar.alt = (cfg.photo && cfg.photoAlt) || name;
      avatar.parentElement.classList.toggle("photo", !!cfg.photo);
      avatar.hidden = false;

      const hidden = new Set((cfg.hidden || []).map((n) => n.toLowerCase()));
      hidden.add(`${user}.github.io`.toLowerCase());
      const pinned = (cfg.pinned || []).map((n) => n.toLowerCase());
      const rank = (r) => { const i = pinned.indexOf(r.name.toLowerCase()); return i < 0 ? pinned.length : i; };
      projects = repos
        .filter((r) => !hidden.has(r.name.toLowerCase()) && (cfg.showForks || !r.fork))
        .sort((a, b) => rank(a) - rank(b) || new Date(b.pushed_at) - new Date(a.pushed_at));

      const counts = {};
      projects.forEach((r) => { if (r.language) counts[r.language] = (counts[r.language] || 0) + 1; });
      const languages = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);

      const skills = (cfg.skills || []).length ? cfg.skills : languages;
      renderIntro(profile, skills);
      $("#socials").append(link("github ↗", profile.html_url));
      if (safeUrl(profile.blog)) $("#socials").append(link("website ↗", profile.blog));
      (cfg.links || []).forEach((l) => $("#socials").append(link(l.label + " ↗", l.url)));

      $("#s-repos").textContent = profile.public_repos;
      $("#s-langs").textContent = languages.length;
      $("#s-since").textContent = new Date(profile.created_at).getFullYear();

      $("#project-grid").append(...projects.map(card));
      $("#stack-list").append(...skills.map((s) => el("li", { textContent: s })));
      $("#stack").hidden = !skills.length;
      $("#activity").append(...projects.slice(0, 5).map((r) =>
        el("li", {}, link(r.name, r.html_url), el("span", { textContent: "pushed " + month(r.pushed_at) }))));
      renderContact(profile);
      $("#status").textContent = projects.length ? "" : "No public projects yet.";
      $("#status").hidden = !!projects.length;
    } catch (err) {
      const reason = err.message === "404" ? "That GitHub user was not found."
        : err.message === "403" || err.message === "429" ? "GitHub's request limit was reached. Try again in a while."
        : "Couldn't load projects from GitHub.";
      $("#status").replaceChildren(reason + " ", link("View on GitHub ↗", profileUrl));
    }
  }

  // The portrait follows the cursor: it tilts, or swaps photos when a gaze set is configured.
  function followCursor() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const portrait = $(".portrait");
    const avatar = $("#avatar");
    const gaze = {};
    if (cfg.gaze) {
      ["center", "up", "down", "left", "right", "up-left", "up-right", "down-left", "down-right"].forEach((dir) => {
        const img = new Image();
        img.onload = () => (gaze[dir] = img.src);
        img.src = `${cfg.gaze}/${dir}.jpg`;
      });
    }
    const clamp = (n) => Math.max(-1, Math.min(1, n));
    function look(x, y) {
      portrait.style.setProperty("--x", x.toFixed(3));
      portrait.style.setProperty("--y", y.toFixed(3));
    }
    document.addEventListener("pointermove", (e) => {
      const box = portrait.getBoundingClientRect();
      const dx = e.clientX - (box.left + box.width / 2);
      const dy = e.clientY - (box.top + box.height / 2);
      look(clamp(dx / (innerWidth / 2)), clamp(dy / (innerHeight / 2)));
      if (!gaze.center) return;
      const col = Math.abs(dx) < box.width / 2 ? "" : dx < 0 ? "left" : "right";
      const row = Math.abs(dy) < box.height / 2 ? "" : dy < 0 ? "up" : "down";
      const next = gaze[[row, col].filter(Boolean).join("-") || "center"] || gaze.center;
      if (avatar.src !== next) avatar.src = next;
    });
    document.documentElement.addEventListener("pointerleave", () => {
      look(0, 0);
      if (gaze.center) avatar.src = gaze.center;
    });
  }

  // Theme
  $("#theme").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch {}
  });

  // Project search (Ctrl/Cmd + K)
  const dialog = $("#search");
  const input = $("#search-input");
  function renderResults() {
    const q = input.value.trim().toLowerCase();
    const found = projects.filter((r) => `${r.name} ${r.description || ""} ${r.language || ""}`.toLowerCase().includes(q));
    $("#search-results").replaceChildren(...(found.length
      ? found.map((r) => el("li", {}, link(r.name, r.html_url)))
      : [el("li", { className: "empty", textContent: "No matching projects." })]));
  }
  function openSearch() {
    if (dialog.open) return;
    input.value = "";
    renderResults();
    dialog.showModal();
    input.focus();
  }
  $("#open-search").addEventListener("click", openSearch);
  input.addEventListener("input", renderResults);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") $("#search-results a")?.click();
    // A search field would otherwise use the first Escape just to clear itself.
    if (e.key === "Escape") { e.preventDefault(); dialog.close(); }
  });
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openSearch(); }
  });

  followCursor();
  load();
})();
