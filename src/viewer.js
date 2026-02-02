import * as pdfjsLib from "./vendor/pdfjs/pdf.mjs";
import { TextLayerBuilder } from "./vendor/pdfjs/pdf_viewer.mjs";
import { themes } from "./themes.js";

pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL(
  "src/vendor/pdfjs/pdf.worker.mjs"
);
const cMapUrl = chrome.runtime.getURL("src/vendor/pdfjs/cmaps/");
const standardFontDataUrl = chrome.runtime.getURL(
  "src/vendor/pdfjs/standard_fonts/"
);

const state = {
  pdf: null,
  scale: 1,
  pageCount: 0,
  currentPage: 1,
  rendering: false,
  fileTitle: ""
};

const elements = {
  pages: document.getElementById("pages"),
  emptyState: document.getElementById("emptyState"),
  zoomReadout: document.getElementById("zoomReadout"),
  pageReadout: document.getElementById("pageReadout"),
  renderStatus: document.getElementById("renderStatus"),
  docTitle: document.getElementById("docTitle"),
  themeSelect: document.getElementById("themeSelect"),
  fileInput: document.getElementById("fileInput"),
  openFile: document.getElementById("openFile"),
  zoomIn: document.getElementById("zoomIn"),
  zoomOut: document.getElementById("zoomOut"),
  fitWidth: document.getElementById("fitWidth"),
  nextPage: document.getElementById("nextPage"),
  prevPage: document.getElementById("prevPage"),
  viewport: document.getElementById("viewport")
};

const zoomSteps = [0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8, 2.2, 2.6, 3];
let renderToken = 0;

const setStatus = (text) => {
  elements.renderStatus.textContent = text;
};

const setDocTitle = (title) => {
  elements.docTitle.textContent = title || "Untitled PDF";
};

const setEmptyState = (visible) => {
  elements.emptyState.style.display = visible ? "grid" : "none";
};

const populateThemes = () => {
  Object.keys(themes).forEach((themeName) => {
    const option = document.createElement("option");
    option.value = themeName;
    option.textContent = themeName;
    elements.themeSelect.appendChild(option);
  });
};

const applyTheme = (themeName) => {
  const theme = themes[themeName];
  if (!theme) return;

  document.documentElement.style.setProperty("--bg", theme.background);
  document.documentElement.style.setProperty("--surface", theme.surface);
  document.documentElement.style.setProperty("--surface-2", theme.surface2);
  document.documentElement.style.setProperty("--text", theme.text);
  document.documentElement.style.setProperty("--muted", theme.muted);
  document.documentElement.style.setProperty("--accent", theme.accent);
  document.documentElement.style.setProperty("--border", theme.border);
  document.documentElement.style.setProperty("--paper", theme.paper);
  document.documentElement.style.setProperty("--canvas-filter", theme.canvasFilter);
  document.documentElement.style.setProperty("--canvas-blend", theme.canvasBlend);

  localStorage.setItem("zensheet-theme", themeName);
};

const getSelectedTheme = () => {
  return localStorage.getItem("zensheet-theme") || "Retro CRT";
};

const updateReadouts = () => {
  elements.zoomReadout.textContent = `${Math.round(state.scale * 100)}%`;
  elements.pageReadout.textContent = `${state.currentPage} / ${state.pageCount || 1}`;
};

const clearPages = () => {
  elements.pages.innerHTML = "";
};

const renderPages = async () => {
  if (!state.pdf) return;
  const token = ++renderToken;
  setStatus("Rendering");
  clearPages();
  state.rendering = true;

  for (let pageNumber = 1; pageNumber <= state.pageCount; pageNumber += 1) {
    if (token !== renderToken) return;
    const page = await state.pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: state.scale });
    const outputScale = window.devicePixelRatio || 1;
    const renderViewport = page.getViewport({ scale: state.scale * outputScale });

    const pageWrap = document.createElement("div");
    pageWrap.className = "page";

    const indexBadge = document.createElement("div");
    indexBadge.className = "page-index";
    indexBadge.textContent = `PAGE ${pageNumber}`;
    pageWrap.appendChild(indexBadge);

    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(renderViewport.width);
    canvas.height = Math.floor(renderViewport.height);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;
    pageWrap.appendChild(canvas);

    elements.pages.appendChild(pageWrap);

    const ctx = canvas.getContext("2d", { alpha: false });
    const renderTask = page.render({
      canvasContext: ctx,
      viewport: renderViewport
    });

    await renderTask.promise;

    const textLayerBuilder = new TextLayerBuilder({
      pdfPage: page
    });
    textLayerBuilder.div.style.width = `${Math.floor(viewport.width)}px`;
    textLayerBuilder.div.style.height = `${Math.floor(viewport.height)}px`;
    const cssUnitScale = 96 / 72;
    const totalScale = viewport.scale * cssUnitScale;
    textLayerBuilder.div.style.setProperty("--total-scale-factor", totalScale);
    textLayerBuilder.div.style.setProperty("--scale-factor", totalScale);
    pageWrap.appendChild(textLayerBuilder.div);
    await textLayerBuilder.render({ viewport });
  }

  state.rendering = false;
  setStatus("Ready");
  updateReadouts();
};

const loadPdfFromData = async (data, title) => {
  setStatus("Loading");
  setDocTitle(title);
  setEmptyState(false);
  const task = pdfjsLib.getDocument({
    data,
    cMapUrl,
    cMapPacked: true,
    standardFontDataUrl
  });
  state.pdf = await task.promise;
  state.pageCount = state.pdf.numPages;
  state.currentPage = 1;
  await renderPages();
};

const loadPdfFromUrl = async (url) => {
  setStatus("Loading");
  setDocTitle(url.split("/").pop() || "Remote PDF");
  setEmptyState(false);
  const task = pdfjsLib.getDocument({
    url,
    cMapUrl,
    cMapPacked: true,
    standardFontDataUrl
  });
  state.pdf = await task.promise;
  state.pageCount = state.pdf.numPages;
  state.currentPage = 1;
  await renderPages();
};

const fitToWidth = async () => {
  if (!state.pdf) return;
  const page = await state.pdf.getPage(1);
  const viewport = page.getViewport({ scale: 1 });
  const availableWidth = elements.viewport.clientWidth - 80;
  const scale = Math.max(0.5, Math.min(3.2, availableWidth / viewport.width));
  state.scale = scale;
  await renderPages();
};

const zoomBy = async (direction) => {
  const current = state.scale;
  const sorted = [...zoomSteps].sort((a, b) => a - b);
  let next = current;
  if (direction === "in") {
    next = sorted.find((step) => step > current) || sorted[sorted.length - 1];
  } else {
    const reversed = [...sorted].reverse();
    next = reversed.find((step) => step < current) || sorted[0];
  }
  state.scale = next;
  await renderPages();
};

const goToPage = (pageNumber) => {
  const pageIndex = Math.max(1, Math.min(state.pageCount, pageNumber));
  state.currentPage = pageIndex;
  updateReadouts();
  const pageElement = elements.pages.children[pageIndex - 1];
  if (pageElement) {
    pageElement.scrollIntoView({ behavior: "smooth", block: "start" });
  }
};

const bindEvents = () => {
  elements.zoomIn.addEventListener("click", () => zoomBy("in"));
  elements.zoomOut.addEventListener("click", () => zoomBy("out"));
  elements.fitWidth.addEventListener("click", fitToWidth);
  elements.nextPage.addEventListener("click", () => goToPage(state.currentPage + 1));
  elements.prevPage.addEventListener("click", () => goToPage(state.currentPage - 1));

  elements.openFile.addEventListener("click", () => elements.fileInput.click());
  elements.fileInput.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const data = await file.arrayBuffer();
    await loadPdfFromData(data, file.name);
  });

  elements.themeSelect.addEventListener("change", (event) => {
    applyTheme(event.target.value);
  });

  elements.viewport.addEventListener("dragover", (event) => {
    event.preventDefault();
  });

  elements.viewport.addEventListener("drop", async (event) => {
    event.preventDefault();
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    const data = await file.arrayBuffer();
    await loadPdfFromData(data, file.name);
  });
};

const init = () => {
  populateThemes();
  const selectedTheme = getSelectedTheme();
  elements.themeSelect.value = selectedTheme;
  applyTheme(selectedTheme);
  bindEvents();
  updateReadouts();

  const params = new URLSearchParams(window.location.search);
  const fileParam = params.get("file") || params.get("url") || params.get("src");
  if (fileParam) {
    const decoded = decodeURIComponent(fileParam);
    loadPdfFromUrl(decoded).catch((error) => {
      console.error(error);
      setStatus("Failed to load PDF");
      setEmptyState(true);
    });
  }
};

init();
