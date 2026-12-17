(() => {
  "use strict";
  const paper = window.bilingualPaper;
  const article = document.querySelector("#paper");
  const buttons = [...document.querySelectorAll("[data-language]")];
  const opposite = { zh: "en", en: "zh" };
  const panelLabels = {
    zh: { title: "悬停译文", expand: "展开", collapse: "折叠", hint: "将鼠标停在句子上，或轻点句子查看译文。" },
    en: { title: "Hover translation", expand: "Expand", collapse: "Collapse", hint: "Hover over or tap a sentence to read its translation." }
  };
  const fonts = { zh: '"SimSun", "Songti SC", serif', en: '"Times New Roman", "Liberation Serif", serif' };
  const scale = 2.5;
  const sheets = [];
  const cleanImages = new Map();
  const painted = new Set();
  let language = "zh", active = null, pointer = null, focused = null, touched = null;

  const rawNotes = paper.notes && typeof paper.notes === "object" ? paper.notes : null;
  const noteItems = rawNotes && Array.isArray(rawNotes.items)
    ? [...rawNotes.items].sort((a, b) => a.page - b.page)
    : [];
  const noteSummary = rawNotes && typeof rawNotes.summary === "string" ? rawNotes.summary.trim() : "";
  const hasNotes = Boolean(noteSummary || noteItems.length);
  const wideScreen = window.matchMedia("(min-width: 1440px)");
  let notesOpen = wideScreen.matches;
  wideScreen.addEventListener("change", event => {
    if (!event.matches) {
      notesOpen = false;
      syncNotesVisibility();
    }
  });
  let notesToggle = null, notesSidebar = null, notesHeading = null, notesClose = null, noteCards = [];

  if (hasNotes) {
    const barInner = document.querySelector(".reader-bar-inner");
    const langSwitch = barInner.querySelector(".language-switch");
    notesToggle = document.createElement("button");
    notesToggle.type = "button";
    notesToggle.className = "notes-toggle";
    notesToggle.setAttribute("aria-controls", "notes-sidebar");
    barInner.insertBefore(notesToggle, langSwitch);

    notesSidebar = document.createElement("aside");
    notesSidebar.id = "notes-sidebar";
    notesSidebar.className = "notes-sidebar";

    const header = document.createElement("div");
    header.className = "notes-sidebar-header";
    notesHeading = document.createElement("span");
    notesClose = document.createElement("button");
    notesClose.type = "button";
    notesClose.className = "notes-sidebar-close";
    header.append(notesHeading, notesClose);

    const body = document.createElement("div");
    body.className = "notes-sidebar-body";
    if (noteSummary) {
      const summaryEl = document.createElement("div");
      summaryEl.className = "notes-summary";
      summaryEl.textContent = noteSummary;
      body.append(summaryEl);
    }

    for (const item of noteItems) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "note-card";
      card.dataset.page = String(item.page);

      const meta = document.createElement("div");
      meta.className = "note-meta";
      const pageBadge = document.createElement("span");
      pageBadge.className = "note-page";
      pageBadge.textContent = `p. ${item.page}`;
      meta.append(pageBadge);
      if (item.tag) {
        const tagBadge = document.createElement("span");
        tagBadge.className = "note-tag";
        tagBadge.textContent = item.tag;
        meta.append(tagBadge);
      }

      const titleEl = document.createElement("div");
      titleEl.className = "note-title";
      titleEl.textContent = item.title;

      const textEl = document.createElement("div");
      textEl.className = "note-body";
      textEl.textContent = item.body;

      card.append(meta, titleEl, textEl);
      card.addEventListener("click", () => {
        const sheet = document.querySelector(`#page-${item.page}`);
        sheet?.scrollIntoView({ behavior: "smooth", block: "start" });
        if (window.innerWidth < 1440) {
          notesOpen = false;
          syncNotesVisibility();
        }
      });
      noteCards.push(card);
      body.append(card);
    }

    notesSidebar.append(header, body);
    article.before(notesSidebar);

    notesToggle.addEventListener("click", () => {
      notesOpen = !notesOpen;
      syncNotesVisibility();
    });
    notesClose.addEventListener("click", () => {
      notesOpen = false;
      syncNotesVisibility();
    });
  }

  function syncNotesVisibility() {
    if (!hasNotes) return;
    const isZh = language === "zh";
    notesToggle.hidden = false;
    notesSidebar.hidden = !notesOpen;
    notesToggle.setAttribute("aria-expanded", String(notesOpen));
    notesToggle.textContent = isZh
      ? (noteItems.length ? `精读批注 (${noteItems.length})` : "精读批注")
      : (noteItems.length ? `Notes (${noteItems.length})` : "Notes");
    notesSidebar.setAttribute("aria-label", isZh ? "精读批注" : "Reading notes");
    notesHeading.textContent = isZh
      ? (noteItems.length ? `精读批注 · ${noteItems.length} 条` : "精读批注")
      : (noteItems.length ? `Reading Notes · ${noteItems.length}` : "Reading Notes");
    notesClose.textContent = isZh ? "收起" : "Hide";
  }

  function highlightActiveNotes(visiblePages) {
    if (!noteCards.length || !visiblePages.size) return;
    const topPage = Math.min(...visiblePages);
    for (const card of noteCards) {
      card.classList.toggle("is-active", Number(card.dataset.page) === topPage);
    }
  }

  const panel = document.createElement("aside");
  panel.className = "translation-panel";
  panel.innerHTML =
    '<button class="translation-panel-toggle" type="button" aria-expanded="true" aria-controls="hover-translation">' +
    '<span id="translation-panel-title"></span><span class="translation-panel-action"></span></button>' +
    '<div id="hover-translation" class="translation-panel-body" aria-live="polite"></div>';
  panel.setAttribute("aria-labelledby", "translation-panel-title");
  article.before(panel);
  const panelToggle = panel.querySelector("button");
  const panelTitle = panel.querySelector("#translation-panel-title");
  const panelAction = panel.querySelector(".translation-panel-action");
  const panelBody = panel.querySelector("#hover-translation");

  const sideRail = window.matchMedia("(min-width: 1000px)");
  const readerBar = document.querySelector(".reader-bar");
  let anchorNode = null, pendingPosition = 0;

  function positionTranslation() {
    if (pendingPosition) return;
    pendingPosition = requestAnimationFrame(() => {
      pendingPosition = 0;
      if (!sideRail.matches) {
        panel.style.removeProperty("top");
        panel.style.removeProperty("--translation-room");
        return;
      }
      panel.classList.remove("above");
      const minTop = readerBar.getBoundingClientRect().bottom + 12;
      // Align the card to the first line. Long translations grow down before moving up.
      const top = anchorNode?.isConnected ? anchorNode.getBoundingClientRect().top : minTop;
      const bottom = window.innerHeight - 12;
      const minRoom = Math.min(300, window.innerHeight * .4);
      const room = Math.max(minRoom, bottom - Math.max(minTop, top));
      panel.style.setProperty("--translation-room", Math.floor(room) + "px");
      const maxTop = bottom - panel.offsetHeight;
      panel.style.top = Math.round(Math.max(minTop, Math.min(top, maxTop))) + "px";
    });
  }

  function updatePanelToggle() {
    panelToggle.setAttribute("aria-expanded", String(!panelBody.hidden));
    const labels = panelLabels[language];
    panelAction.textContent = panelBody.hidden ? labels.expand : labels.collapse;
    positionTranslation();
  }

  function updatePanelText(translation) {
    const nextText = translation ?? panelLabels[language].hint;
    const nextLanguage = translation == null ? language : opposite[language];
    if (panelBody.textContent === nextText && panelBody.lang === nextLanguage) return;
    panelBody.classList.toggle("translation-panel-hint", translation == null);
    panelBody.lang = nextLanguage;
    panelBody.textContent = nextText;
    panelBody.scrollTop = 0;
  }

  panelToggle.addEventListener("click", () => {
    panelBody.hidden = !panelBody.hidden;
    updatePanelToggle();
  });

  function loadImage(source) {
    let loaded = cleanImages.get(source);
    if (loaded) {
      cleanImages.delete(source);
    } else {
      loaded = new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = source;
      });
    }
    cleanImages.set(source, loaded);
    if (cleanImages.size > 8) cleanImages.delete(cleanImages.keys().next().value);
    return loaded;
  }

  function clearPreview() {
    for (const i of painted) {
      const canvas = sheets[i].canvas;
      const context = canvas.getContext("2d");
      context.resetTransform();
      context.clearRect(0, 0, canvas.width, canvas.height);
      canvas.hidden = true;
      delete canvas.dataset.sentence;
    }
    painted.clear();
  }

  function rows(context, text, slots, size, font) {
    context.font = size + "px " + font;
    const words = text.match(/https?:\/\/\S+|[\p{Script=Latin}\p{N}][\p{Script=Latin}\p{N}_.%+−-]*|\s+|[^\s]/gu) || [];
    let index = 0, tail = "";
    const result = [];
    for (const [, x, y, right, bottom, rotation] of slots) {
      const available = Math.max(.05, (rotation ? bottom-y : right-x) - .3);
      let line = "";
      while (index < words.length || tail) {
        const token = tail || words[index];
        if (!line && /^\s+$/.test(token)) {
          tail = "";
          index++;
          continue;
        }
        if (context.measureText(line + token).width <= available) {
          line += token;
          tail = "";
          index++;
          continue;
        }
        if (!line) {
          let length = 0;
          for (const character of token) {
            if (context.measureText(line + character).width > available) break;
            line += character;
            length += character.length;
          }
          if (length) {
            tail = token.slice(length);
            if (!tail) index++;
          }
        }
        break;
      }
      result.push(line.trimEnd());
    }
    return tail || words.slice(index).some(token => token.trim()) ? null : result;
  }

  function fit(context, item, font) {
    const heights = item.boxes.map(([, x, y, right, bottom, rot]) => rot ? right-x : bottom-y);
    let high = Math.min(item.size * 1.08, ...heights.map(height => height * .94));
    let low = 0, best;
    for (let i = 0; i < 15; i++) {
      const size = (low + high) / 2;
      const lines = rows(context, item.alt, item.boxes, size, font);
      if (lines) {
        low = size;
        best = { size, lines };
      } else {
        high = size;
      }
    }
    return best;
  }

  async function preview(id) {
    if (id == null && !active || id === active?.id && language === active?.language) return;
    clearPreview();
    active = id == null ? null : { id, language };
    panel.classList.toggle("has-preview", Boolean(active));
    if (!active) {
      panel.classList.remove("above");
      return;
    }
    const current = active;
    anchorNode = article.querySelector('[data-sentence="' + id + '"]');
    positionTranslation();
    const item = paper.text[language][id];
    if (language === "zh" && paper.pages[item.boxes[0][0]].flow) {
      const isLabel = figureIds.has(String(id));
      updatePanelText(isLabel ? item.text : completeSentences.get(String(id)) || item.alt);
      if (isLabel) panelBody.lang = "zh-CN";
      panel.classList.toggle("above", !sideRail.matches && pointer?.y > window.innerHeight * .6);
      return;
    }
    updatePanelText(item.alt);
    const indices = [...new Set(item.boxes.map(box => box[0]))];
    let images;
    try {
      images = await Promise.all(indices.map(i => loadImage(
        item.raster ? paper.pages[i].image[opposite[language]] : paper.pages[i].clean[language]
      )));
    } catch {
      return;
    }
    if (active !== current) return;

    const font = fonts[opposite[language]];
    const fitted = item.raster ? null : fit(sheets[indices[0]].canvas.getContext("2d"), item, font);
    if (!item.raster && !fitted) return;
    indices.forEach((i, n) => {
      const sheet = sheets[i];
      const ctx = sheet.canvas.getContext("2d");
      const image = images[n];
      const sx = image.naturalWidth / sheet.width, sy = image.naturalHeight / sheet.height;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.fillStyle = item.color;
      if (fitted) ctx.font = fitted.size + "px " + font;
      ctx.textBaseline = "middle";
      ctx.textAlign = item.center ? "center" : "left";
      item.boxes.forEach(([page, x, y, right, bottom, rot], row) => {
        if (page !== i) return;
        const w = right-x, h = bottom-y;
        ctx.drawImage(image, x*sx, y*sy, w*sx, h*sy, x, y, w, h);
        if (item.raster) return;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.clip();
        if (rot) {
          ctx.translate(x + w/2, rot === 90 ? bottom-.15 : y+.15);
          ctx.rotate(rot === 90 ? -Math.PI/2 : Math.PI/2);
          ctx.fillText(fitted.lines[row], item.center ? h/2 : 0, 0);
        } else {
          ctx.fillText(fitted.lines[row], item.center ? x+w/2 : x+.15, y+h/2);
        }
        ctx.restore();
      });
      sheet.canvas.hidden = false;
      sheet.canvas.dataset.sentence = id;
      painted.add(i);
    });
  }

  const references = paper.references && typeof paper.references === "object" ? paper.references : null;
  const citationsByLang = paper.citations && typeof paper.citations === "object" ? paper.citations : null;
  const citeTooltip = document.createElement("div");
  citeTooltip.className = "citation-tooltip";
  citeTooltip.setAttribute("role", "tooltip");
  citeTooltip.hidden = true;
  const citeKeyBadge = document.createElement("span");
  citeKeyBadge.className = "citation-tooltip-key";
  const citeTextSpan = document.createElement("span");
  citeTooltip.append(citeKeyBadge, citeTextSpan);
  document.body.append(citeTooltip);
  let activeCite = null;

  function hideCitationTooltip() {
    activeCite = null;
    citeTooltip.hidden = true;
  }

  function showCitationTooltip(el) {
    if (!el || !references) {
      hideCitationTooltip();
      return;
    }
    const key = el.dataset.ref;
    const text = key ? references[key] : null;
    if (!text) {
      hideCitationTooltip();
      return;
    }
    if (activeCite === el && !citeTooltip.hidden) return;
    activeCite = el;
    citeKeyBadge.textContent = `[${key}]`;
    citeTextSpan.textContent = text;
    citeTooltip.hidden = false;

    const anchor = el.getBoundingClientRect();
    const tip = citeTooltip.getBoundingClientRect();
    const margin = 10;
    let left = anchor.left + anchor.width / 2 - tip.width / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - tip.width - margin));
    let top = anchor.top - tip.height - 8;
    if (top < margin) top = anchor.bottom + 8;
    top = Math.max(margin, Math.min(top, window.innerHeight - tip.height - margin));
    citeTooltip.style.left = `${Math.round(left)}px`;
    citeTooltip.style.top = `${Math.round(top)}px`;
  }

  function citationAt(target, point) {
    if (target instanceof Element) {
      const hit = target.closest(".citation-hit");
      if (hit) return hit;
    }
    if (point && document.elementsFromPoint) {
      return document.elementsFromPoint(point.x, point.y).find(el => el.classList?.contains("citation-hit")) ?? null;
    }
    return null;
  }

  function sentenceAt(target, point) {
    if (target instanceof Element) {
      const s = target.closest(".sentence")?.dataset.sentence;
      if (s != null) return s;
    }
    if (point && document.elementsFromPoint) {
      const el = document.elementsFromPoint(point.x, point.y).find(node => node.classList?.contains("sentence"));
      if (el) return el.dataset.sentence ?? null;
    }
    return null;
  }

  function checkPointer() {
    const hit = pointer && document.elementFromPoint(pointer.x, pointer.y);
    preview(sentenceAt(hit, pointer) ?? touched ?? focused);
    positionTranslation();
    const citeHit = pointer ? citationAt(hit, pointer) : null;
    if (citeHit) showCitationTooltip(citeHit);
    else hideCitationTooltip();
  }

  // The text layer shares sentence IDs with the PDF. It never fits text to a box.
  const hasFlow = paper.pages.some(page => page.flow?.length);
  const figureIds = new Set();
  const completeSentences = new Map();

  function appendText(parent, text, kind) {
    const pattern = /\[(?:\d+[–—,;\s-]*)+\]|π(?:[*∗])?\d+(?:\.\d+)?(?:-dev\d+)?|(?:图|表|第)\s*\d+(?:\.\d+)*(?:\s*节)?|\d+(?:\.\d+)?\s*(?:ms|秒|分钟|小时|%)/gu;
    let start = 0;
    for (const match of text.matchAll(pattern)) {
      parent.append(text.slice(start, match.index));
      const unit = document.createElement("span");
      unit.className = "reading-unit";
      if (match[0].startsWith("[") && kind !== "ref" && references) {
        unit.classList.add("reading-citation");
        for (const part of match[0].split(/(\d+)/)) {
          if (!/^\d+$/.test(part) || !references[part]) {
            unit.append(part);
            continue;
          }
          const link = document.createElement("span");
          link.className = "citation-hit";
          link.tabIndex = 0;
          link.dataset.ref = part;
          link.textContent = part;
          link.setAttribute("aria-label", references[part]);
          unit.append(link);
        }
      } else {
        unit.textContent = match[0];
      }
      parent.append(unit);
      start = match.index + match[0].length;
    }
    parent.append(text.slice(start));
  }

  // Keep a short phrase together at the end of a paragraph without changing
  // glyph size, copyable text, citation links or the sentence hover target.
  function keepEnding(line) {
    const span = line.lastElementChild;
    if (!span?.classList.contains("sentence")) return;
    const end = span.lastChild;
    if (!end || end.nodeType !== Node.TEXT_NODE || !end.length) return;
    // Keep numbers and Latin words intact, with a break allowed at a hyphen.
    const words = [...end.data.matchAll(/\d+(?:[.-]\d+)*%?|[a-zA-Z_]+|\S/gu)];
    let index = end.length, width = 0;
    for (let i = words.length - 1; i >= 0 && width < 5.5; i--) {
      const { 0: word, index: start } = words[i];
      const advance = /^[\x00-\x7f]/.test(word) ? word.length * .53 : 1;
      if (width + advance > 11) break;
      index = start;
      width += advance;
    }
    // Leave closing punctuation with the preceding word.
    while (index < end.length && /[。，、！？：；）》”\s]/.test(end.data[index])) {
      index++;
      width--;
    }
    if (width < 3.5) return;
    const phrase = document.createElement("span");
    phrase.className = "reading-ending";
    phrase.append(end.splitText(index));
    span.append(phrase);
  }

  function prose({ kind, ids, starts }) {
    if (kind === "listing") {
      const listing = document.createElement("pre");
      listing.className = "reading-listing";
      const newLines = new Set(starts);
      for (const id of ids) {
        const row = document.createElement("span");
        row.className = "sentence";
        row.dataset.sentence = id;
        row.tabIndex = 0;
        row.textContent = paper.text.zh[id].text;
        if (listing.childNodes.length) listing.append(newLines.has(id) ? "\n" : " ");
        listing.append(row);
      }
      return listing;
    }
    const tag = { title: "h1", heading: "h2", sub: "h3" }[kind] || "p";
    const block = document.createElement(tag);
    block.className = "reading-" + kind;
    let line = block, last = "";
    // A PDF may split a single sentence around subscripts or across pages.
    let fragments = [];
    for (const id of ids) {
      fragments.push(id);
      if (/[。！？.!?：:][”」』）》"\]]*$/u.test(paper.text.zh[id].text) || id === ids.at(-1)) {
        if (fragments.length > 1 && kind === "para") {
          const english = fragments.map(k => paper.text.zh[k].alt).join(" ").replace(/π∗ (\d)/g, "π∗$1");
          for (const k of fragments) completeSentences.set(String(k), english);
        }
        fragments = [];
      }
    }
    for (const id of ids) {
      const item = paper.text.zh[id];
      let display = item.text;
      if (kind === "title" && /^[:：]/.test(display) && paper.title.zh.endsWith(display)) {
        display = paper.title.zh;
      }
      if (kind === "heading" || kind === "sub") {
        display = display.replace(/^([A-Z]|\d+)((?:\.\d+)*)[。.]$/, "$1$2")
          .replace(/^([A-Z]|\d+)((?:\.\d+)*)[。.]\s*(?=\p{Script=Han})/u, "$1$2 ")
          .replace(/^(摘要|参考文献|附录|致谢)。$/, "$1");
      }
      if (kind === "caption" && id === ids[0]) {
        display = display.replace(/^((?:图|表)\s*[A-Z]?\.?\d+)[。.:：]\s*/, "$1：");
      }
      if (["para", "title", "abstract", "caption"].includes(kind) && !/https?:|[{}]/.test(display)) {
        display = display.replace(/([\p{Script=Han}）】])([,:;!?])(?=[\p{Script=Han}“《（])/gu,
          (_, c, mark) => c + "，：；！？"[",:;!?".indexOf(mark)]);
      }
      const pieces = display.split(/(?=•\s*)/u);
      for (let part of pieces) {
        part = part.trim();
        if (!part) continue;
        if (part.startsWith("•")) {
          keepEnding(line);
          line = document.createElement("span");
          line.className = "reading-bullet";
          block.append(line);
          part = part.slice(1).trimStart();
        } else if (last && (kind === "byline" || kind === "toc" || kind === "meta" || kind === "heading" || kind === "sub")) {
          line.append(" ");
        } else if ((/[a-zA-Z\d,.]$/.test(last) && /^[\p{L}\d]/u.test(part)) ||
                   (/[\u3400-\u9fff]$/.test(last) && /^[a-zA-Z\dπ]/.test(part))) {
          line.append(" ");
        }
        const span = document.createElement("span");
        span.className = "sentence";
        span.dataset.sentence = id;
        span.tabIndex = 0;
        const lead = line !== block && !line.childNodes.length ? part.match(/^.{1,25}：/) :
          kind === "caption" && id === ids[0] ? part.match(/^(?:图|表)\s*[A-Z]?\.?\d+：/) :
          kind === "para" && id === ids[0] && ids.length > 1 ? part.match(/^[\p{Script=Han}A-Za-z ]{2,15}。$/u) : null;
        if (lead) {
          const strong = document.createElement("strong");
          strong.textContent = lead[0];
          span.append(strong);
          part = part.slice(lead[0].length);
        }
        appendText(span, part, kind);
        line.append(span);
        last = item.text;
      }
    }
    if (["para", "abstract", "caption"].includes(kind)) keepEnding(line);
    if (kind === "byline" && block.textContent.length > 450) {
      const authors = document.createElement("details");
      authors.className = "reading-authors";
      const summary = document.createElement("summary");
      summary.textContent = "作者与单位";
      authors.append(summary, block);
      return authors;
    }
    return block;
  }

  function artwork(page, { ids, rect: [x, y, r, b] }, caption) {
    const frame = document.createElement("div");
    frame.className = "reading-art";
    const w = r - x, h = b - y;
    frame.style.aspectRatio = w + " / " + h;
    frame.style.maxWidth = Math.max(320, w * 2.15) + "px";
    frame.tabIndex = 0;
    frame.setAttribute("role", "button");
    frame.setAttribute("aria-label", "放大原图 " + (caption || ""));
    const image = new Image();
    image.alt = caption || "";
    image.loading = "lazy";
    image.src = page.image.en;
    image.style.width = page.width / w * 100 + "%";
    image.style.left = -x / w * 100 + "%";
    image.style.top = -y / h * 100 + "%";
    frame.append(image);
    for (const id of ids) {
      figureIds.add(String(id));
      for (const [, left, top, right, bottom] of paper.text.en[id].boxes) {
        const hit = document.createElement("span");
        hit.className = "sentence";
        hit.dataset.sentence = id;
        hit.style.left = (left - x) / w * 100 + "%";
        hit.style.top = (top - y) / h * 100 + "%";
        hit.style.width = (right - left) / w * 100 + "%";
        hit.style.height = (bottom - top) / h * 100 + "%";
        frame.append(hit);
      }
    }
    function enlarge() {
      const dialog = document.createElement("dialog");
      dialog.className = "reading-zoom";
      const close = document.createElement("button");
      close.textContent = "关闭";
      close.onclick = () => dialog.close();
      const zoom = frame.cloneNode(true);
      zoom.removeAttribute("role");
      zoom.removeAttribute("tabindex");
      zoom.style.maxWidth = "none";
      zoom.style.width = Math.max(680, w * scale) + "px";
      zoom.querySelector("img").loading = "eager";
      dialog.append(close, zoom);
      if (ids.length) {
        const labels = document.createElement("details");
        const summary = document.createElement("summary");
        summary.textContent = "图中文字对照";
        labels.append(summary);
        for (const id of ids) {
          const row = document.createElement("div");
          for (const lang of ["en", "zh"]) {
            const cell = document.createElement("span");
            cell.textContent = paper.text[lang][id].text;
            row.append(cell);
          }
          labels.append(row);
        }
        dialog.append(labels);
      }
      dialog.onclose = () => dialog.remove();
      dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
      document.body.append(dialog);
      dialog.showModal();
    }
    frame.onclick = enlarge;
    frame.onkeydown = event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        enlarge();
      }
    };
    return frame;
  }

  function readingLayer(page, i) {
    const root = document.createElement("div");
    root.className = "reading-layer";
    const marker = document.createElement("span");
    marker.className = "reading-page";
    marker.textContent = String(i + 1).padStart(2, "0");
    marker.setAttribute("aria-hidden", "true");
    root.append(marker);
    page.flow.forEach((block, j) => {
      if (block.kind !== "art") {
        root.append(prose(block));
        return;
      }
      const caption = [page.flow[j+1], page.flow[j-1]].find(b => b?.kind === "caption");
      root.append(artwork(page, block, caption && paper.text.zh[caption.ids[0]].text));
    });
    return root;
  }

  function readingAnchor() {
    const y = 100;
    const sheet = sheets.find(s => s.section.getBoundingClientRect().bottom > y);
    if (!sheet) return null;
    const node = [...sheet.section.querySelectorAll(".sentence")].find(el => {
      const box = el.getBoundingClientRect();
      return box.width && box.bottom > y && box.top < window.innerHeight;
    }) || sheet.section;
    return { id: node.dataset.sentence, sheet, top: node.getBoundingClientRect().top };
  }

  function setLanguage(next) {
    if (language === next && sheets[0].hits.dataset.ready) return;
    const anchor = hasFlow && sheets[0].hits.dataset.ready && window.scrollY > 40 ? readingAnchor() : null;
    language = next;
    article.classList.toggle("reading", next === "zh" && hasFlow);
    focused = touched = null;
    hideCitationTooltip();
    preview(null);
    anchorNode = null;
    panelTitle.textContent = panelLabels[next].title;
    updatePanelToggle();
    updatePanelText();
    document.documentElement.lang = next === "zh" ? "zh-CN" : "en";
    document.querySelector("#archive-label").textContent = next === "zh" ? "论文目录" : "Paper index";
    article.setAttribute("aria-label", paper.title[next]);
    document.title = paper.title[next] + " · 双语论文";
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.language === next));
    }
    syncNotesVisibility();
    const fragments = sheets.map(() => document.createDocumentFragment());
    paper.text[next].forEach((item, id) => {
      if (next === "zh" && paper.pages[item.boxes[0][0]].flow) return;
      item.boxes.forEach(([i, x, y, right, bottom], row) => {
        const { width, height } = sheets[i];
        const target = document.createElement("span");
        target.className = "sentence";
        target.dataset.sentence = id;
        target.style.left = x/width*100 + "%";
        target.style.top = y/height*100 + "%";
        target.style.width = (right-x)/width*100 + "%";
        target.style.height = (bottom-y)/height*100 + "%";
        if (row === 0) {
          target.tabIndex = 0;
          target.setAttribute("role", "button");
          target.setAttribute("aria-label", item.text);
        } else {
          target.setAttribute("aria-hidden", "true");
        }
        fragments[i].append(target);
      });
    });
    if (references && citationsByLang?.[next]) {
      for (const [i, x, y, right, bottom, refKey] of citationsByLang[next]) {
        const sheet = sheets[i];
        if (!sheet || !references[refKey] || (next === "zh" && paper.pages[i].flow)) continue;
        const { width, height } = sheet;
        const cite = document.createElement("span");
        cite.className = "citation-hit";
        cite.dataset.ref = String(refKey);
        cite.tabIndex = 0;
        cite.setAttribute("role", "button");
        cite.setAttribute("aria-label", `[${refKey}] ${references[refKey]}`);
        cite.style.left = x/width*100 + "%";
        cite.style.top = y/height*100 + "%";
        cite.style.width = (right-x)/width*100 + "%";
        cite.style.height = (bottom-y)/height*100 + "%";
        fragments[i].append(cite);
      }
    }
    sheets.forEach((sheet, i) => {
      const reflow = next === "zh" && paper.pages[i].flow;
      sheet.section.classList.toggle("reflow", Boolean(reflow));
      if (reflow) {
        if (!sheet.layer) sheet.layer = readingLayer(paper.pages[i], i);
        sheet.section.append(sheet.layer);
      } else {
        sheet.layer?.remove();
        sheet.image.src = paper.pages[i].image[next];
      }
      sheet.hits.replaceChildren(fragments[i]);
      sheet.hits.dataset.ready = "true";
    });
    if (anchor) {
      const target = anchor.id != null && article.querySelector('[data-sentence="' + anchor.id + '"]');
      window.scrollBy(0, (target || anchor.sheet.section).getBoundingClientRect().top - anchor.top);
    }
  }

  paper.pages.forEach(({ width, height }, i) => {
    const section = document.createElement("section");
    section.className = "sheet";
    section.id = "page-" + (i+1);
    section.style.aspectRatio = width + " / " + height;
    section.setAttribute("aria-label", String(i+1));
    const image = new Image();
    image.className = "paper-image";
    image.alt = "";
    image.loading = i ? "lazy" : "eager";
    image.draggable = false;
    const hits = document.createElement("div");
    hits.className = "sentences";
    const canvas = document.createElement("canvas");
    canvas.className = "translation";
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    canvas.hidden = true;
    canvas.setAttribute("aria-hidden", "true");
    section.append(image, hits, canvas);
    sheets.push({ width, height, section, image, hits, canvas });
    article.append(section);
  });

  buttons.forEach(button => button.addEventListener("click", () => setLanguage(button.dataset.language)));
  document.addEventListener("pointermove", event => {
    if (event.pointerType === "touch") return;
    pointer = { x: event.clientX, y: event.clientY };
    preview(sentenceAt(event.target, pointer) ?? focused);
    const citeHit = citationAt(event.target, pointer);
    if (citeHit) showCitationTooltip(citeHit);
    else hideCitationTooltip();
  }, { passive: true });
  document.addEventListener("pointerout", event => {
    if (event.pointerType === "touch") return;
    if (event.relatedTarget instanceof Element) {
      preview(sentenceAt(event.relatedTarget, pointer) ?? focused);
      const citeHit = citationAt(event.relatedTarget, pointer);
      if (citeHit) showCitationTooltip(citeHit);
      else hideCitationTooltip();
    } else {
      pointer = null;
      preview(focused);
      hideCitationTooltip();
    }
  });
  document.addEventListener("focusin", event => {
    focused = event.target.matches?.(":focus-visible") ? sentenceAt(event.target) : null;
    checkPointer();
    const citeHit = event.target.matches?.(":focus-visible") ? citationAt(event.target) : null;
    if (citeHit) showCitationTooltip(citeHit);
  });
  document.addEventListener("focusout", () => {
    focused = null;
    checkPointer();
  });
  document.addEventListener("pointerup", event => {
    if (event.pointerType !== "touch") return;
    if (event.target.closest(".translation-panel")) return;
    const citeHit = citationAt(event.target);
    if (citeHit) {
      if (activeCite === citeHit && !citeTooltip.hidden) hideCitationTooltip();
      else showCitationTooltip(citeHit);
      return;
    }
    hideCitationTooltip();
    const next = sentenceAt(event.target);
    touched = next === touched ? null : next;
    preview(touched);
    if (touched && !sideRail.matches && language === "zh" && hasFlow) panel.classList.toggle("above", event.clientY > window.innerHeight * .6);
  });
  window.addEventListener("scroll", checkPointer, { passive: true });
  window.addEventListener("resize", checkPointer);
  window.addEventListener("blur", () => {
    pointer = touched = focused = null;
    hideCitationTooltip();
    preview(null);
  });
  setLanguage("zh");

  if ("IntersectionObserver" in window) {
    const visiblePages = new Set();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const pageNum = Number(entry.target.id.slice(5));
        if (entry.isIntersecting) {
          visiblePages.add(pageNum);
          if (!entry.target.classList.contains("reflow")) {
            loadImage(paper.pages[pageNum - 1].clean[language]).catch(() => {});
          }
        } else {
          visiblePages.delete(pageNum);
        }
      }
      highlightActiveNotes(visiblePages);
    }, { rootMargin: "-70px 0px -35% 0px" });
    sheets.forEach(sheet => observer.observe(sheet.section));
  }
})();
