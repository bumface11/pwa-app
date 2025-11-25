const refs = {
    viewer: document.getElementById("viewer"),
    ingestPanel: document.getElementById("ingest-panel"),
    articleUrl: document.getElementById("article-url"),
    htmlInput: document.getElementById("html-input"),
    fetchButton: document.getElementById("fetch-article"),
    parseButton: document.getElementById("parse-html"),
    demoButton: document.getElementById("load-demo"),
    resetButton: document.getElementById("reset-button"),
    heroImage: document.getElementById("hero-image"),
    captionText: document.getElementById("caption-text"),
    imageIndex: document.getElementById("image-index"),
    dots: document.getElementById("progress-dots"),
    prevButton: document.getElementById("prev-button"),
    nextButton: document.getElementById("next-button"),
    imageStage: document.getElementById("image-stage"),
    toast: document.getElementById("toast"),
    installButton: document.getElementById("install-button")
};

const state = {
    images: [],
    index: 0,
    swipeStart: null,
    swipePointerId: null,
    deferredPrompt: null
};

const STORAGE_KEY = "bbc-gallery-cache";
const SWIPE_THRESHOLD = 60;
const SWIPE_MAX_DURATION = 800;
const demoImages = [
    {
        src: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1600&q=80",
        caption: "Demo: Aurora paints the sky over remote fjords. Photo by Joshua Earle."
    },
    {
        src: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1600&q=80",
        caption: "Demo: Early morning light over the Highlands. Photo by NASA."
    },
    {
        src: "https://images.unsplash.com/photo-1500534314209-a25ddb2bd429?auto=format&fit=crop&w=1600&q=80",
        caption: "Demo: Tidal sands carved by the sea. Photo by Felix Lam."
    }
];

init();

function init() {
    bindEvents();
    hydrateFromStorage();
    registerServiceWorker();
}

function bindEvents() {
    refs.fetchButton?.addEventListener("click", handleFetch);
    refs.parseButton?.addEventListener("click", () => handleRawInput(refs.htmlInput.value));
    refs.demoButton?.addEventListener("click", () => buildGallery(demoImages));
    refs.prevButton?.addEventListener("click", showPrevImage);
    refs.nextButton?.addEventListener("click", showNextImage);
    refs.resetButton?.addEventListener("click", resetUi);

    refs.imageStage?.addEventListener("pointerdown", handlePointerDown);
    refs.imageStage?.addEventListener("pointerup", handlePointerUp);
    refs.imageStage?.addEventListener("pointercancel", handlePointerCancel);
    refs.imageStage?.addEventListener("pointerleave", handlePointerCancel);

    window.addEventListener("keydown", (event) => {
        if (state.images.length === 0) return;
        if (event.key === "ArrowRight") {
            showNextImage();
        } else if (event.key === "ArrowLeft") {
            showPrevImage();
        }
    });

    window.addEventListener("beforeinstallprompt", (event) => {
        event.preventDefault();
        state.deferredPrompt = event;
        if (refs.installButton) {
            refs.installButton.hidden = false;
        }
    });

    refs.installButton?.addEventListener("click", async () => {
        if (!state.deferredPrompt) return;
        state.deferredPrompt.prompt();
        await state.deferredPrompt.userChoice;
        state.deferredPrompt = null;
        refs.installButton.hidden = true;
    });
}

async function handleFetch() {
    const url = refs.articleUrl?.value.trim();
    if (!url) {
        showToast("Enter a BBC article URL first");
        return;
    }

    setFetchLoading(true);
    try {
        const response = await fetch(url, { mode: "cors" });
        if (!response.ok) {
            throw new Error(`Request failed with status ${response.status}`);
        }
        const html = await response.text();
        refs.htmlInput.value = html;
        handleRawInput(html);
    } catch (error) {
        console.error("Failed to fetch article", error);
        showToast("Fetch blocked. Copy the article HTML and paste it instead.");
    } finally {
        setFetchLoading(false);
    }
}

function handleRawInput(payload) {
    const trimmed = payload?.trim();
    if (!trimmed) {
        showToast("Paste the article HTML first");
        return;
    }

    const parsed = parseInput(trimmed);
    if (!parsed || parsed.length === 0) {
        showToast("No usable images were found");
        return;
    }

    buildGallery(parsed);
}

function parseInput(raw) {
    const jsonFirst = tryParseJson(raw);
    if (jsonFirst?.length) {
        return jsonFirst;
    }
    return extractFromHtml(raw);
}

function tryParseJson(raw) {
    try {
        const data = JSON.parse(raw);
        if (Array.isArray(data)) {
            return sanitizeImages(data);
        }
        if (Array.isArray(data?.images)) {
            return sanitizeImages(data.images);
        }
    } catch (error) {
        return null;
    }
    return null;
}

function extractFromHtml(raw) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(raw, "text/html");
    const figures = Array.from(doc.querySelectorAll("figure"));
    const items = figures.map((figure) => {
        const img = figure.querySelector("img");
        if (!img) return null;
        const captionElement = figure.querySelector("figcaption");
        const caption = captionElement?.textContent?.replace("Image caption,", "").trim() || img.alt || "Untitled image";
        const src = getBestSource(img);
        if (!src) return null;
        return { src, caption };
    }).filter(Boolean);
    return sanitizeImages(items);
}

function getBestSource(img) {
    const sourceCandidates = [
        img.getAttribute("data-srcset"),
        img.getAttribute("srcset"),
        img.getAttribute("data-src"),
        img.getAttribute("src")
    ].filter(Boolean);

    if (!sourceCandidates.length) return null;
    const candidate = sourceCandidates[0];
    if (candidate.includes(",")) {
        return candidate.split(",")[0].trim().split(" ")[0];
    }
    return candidate.trim();
}

function sanitizeImages(list) {
    const unique = [];
    const seen = new Set();
    list.forEach((item) => {
        if (!item?.src) return;
        const src = item.src.trim();
        if (!src || seen.has(src)) return;
        seen.add(src);
        const captionValue = typeof item.caption === "string" ? item.caption : (item.caption != null ? String(item.caption) : "Untitled image");
        unique.push({
            src,
            caption: captionValue.trim() || "Untitled image"
        });
    });
    return unique;
}

function buildGallery(images) {
    if (!images.length) {
        showToast("No images available");
        return;
    }
    state.images = images;
    state.index = 0;
    refs.viewer?.classList.remove("hidden");
    refs.ingestPanel?.classList.add("hidden");
    updateImage();
    persistGallery();
}

function updateImage() {
    if (state.images.length === 0) return;
    const current = state.images[state.index];
    refs.heroImage.src = current.src;
    refs.heroImage.alt = current.caption || "BBC gallery image";
    refs.captionText.textContent = current.caption || "Untitled image";
    refs.imageIndex.textContent = `${state.index + 1} / ${state.images.length}`;
    renderDots();
}

function showNextImage() {
    if (state.images.length === 0) return;
    state.index = (state.index + 1) % state.images.length;
    updateImage();
    persistGallery();
}

function showPrevImage() {
    if (state.images.length === 0) return;
    state.index = (state.index - 1 + state.images.length) % state.images.length;
    updateImage();
    persistGallery();
}

function renderDots() {
    if (!refs.dots) return;
    refs.dots.innerHTML = "";
    state.images.forEach((_, idx) => {
        const button = document.createElement("button");
        button.type = "button";
        button.setAttribute("aria-label", `Go to image ${idx + 1}`);
        button.setAttribute("role", "tab");
        const isActive = idx === state.index;
        button.setAttribute("aria-selected", isActive ? "true" : "false");
        button.tabIndex = isActive ? 0 : -1;
        button.addEventListener("click", () => {
            state.index = idx;
            updateImage();
            persistGallery();
        });
        refs.dots.appendChild(button);
    });
}

function handlePointerDown(event) {
    if (event.pointerType === "mouse" && event.button !== 0) {
        return;
    }
    if (!refs.imageStage) {
        return;
    }
    state.swipePointerId = event.pointerId;
    state.swipeStart = {
        x: event.clientX,
        y: event.clientY,
        time: performance.now()
    };
    if (refs.imageStage.setPointerCapture) {
        refs.imageStage.setPointerCapture(event.pointerId);
    }
}

function handlePointerUp(event) {
    if (!state.swipeStart || state.swipePointerId !== event.pointerId) {
        resetSwipe(event.pointerId);
        return;
    }
    const deltaX = event.clientX - state.swipeStart.x;
    const deltaY = event.clientY - state.swipeStart.y;
    const duration = performance.now() - state.swipeStart.time;
    const isHorizontalSwipe = Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > SWIPE_THRESHOLD;
    const isFastEnough = duration < SWIPE_MAX_DURATION;
    if (isHorizontalSwipe && isFastEnough) {
        if (deltaX < 0) {
            showNextImage();
        } else {
            showPrevImage();
        }
    }
    resetSwipe(event.pointerId);
}

function handlePointerCancel(event) {
    const pointerId = typeof event?.pointerId === "number" ? event.pointerId : state.swipePointerId;
    resetSwipe(pointerId);
}

function resetSwipe(pointerId) {
    if (!refs.imageStage) {
        state.swipePointerId = null;
        state.swipeStart = null;
        return;
    }
    if (pointerId != null && typeof refs.imageStage.hasPointerCapture === "function" && refs.imageStage.hasPointerCapture(pointerId)) {
        refs.imageStage.releasePointerCapture(pointerId);
    }
    state.swipePointerId = null;
    state.swipeStart = null;
}

function setFetchLoading(isLoading) {
    if (!refs.fetchButton) return;
    refs.fetchButton.disabled = isLoading;
    refs.fetchButton.textContent = isLoading ? "Fetching…" : "Fetch";
}

function showToast(message) {
    if (!refs.toast) return;
    refs.toast.textContent = message;
    refs.toast.classList.add("is-visible");
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => {
        refs.toast.classList.remove("is-visible");
    }, 3200);
}

function resetUi() {
    refs.viewer?.classList.add("hidden");
    refs.ingestPanel?.classList.remove("hidden");
    if (refs.articleUrl) {
        refs.articleUrl.value = "";
        refs.articleUrl.focus();
    }
    if (refs.htmlInput) {
        refs.htmlInput.value = "";
    }
}

function persistGallery() {
    try {
        const payload = JSON.stringify({
            images: state.images,
            index: state.index
        });
        localStorage.setItem(STORAGE_KEY, payload);
    } catch (error) {
        console.warn("Unable to persist gallery", error);
    }
}

function hydrateFromStorage() {
    try {
        const cached = localStorage.getItem(STORAGE_KEY);
        if (!cached) return;
        const data = JSON.parse(cached);
        if (Array.isArray(data?.images) && data.images.length) {
            state.images = sanitizeImages(data.images);
            state.index = Math.min(Math.max(data.index || 0, 0), state.images.length - 1);
            refs.viewer?.classList.remove("hidden");
            refs.ingestPanel?.classList.add("hidden");
            updateImage();
        }
    } catch (error) {
        console.warn("Failed to hydrate gallery", error);
    }
}

function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) {
        return;
    }
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("./service-worker.js").catch((error) => {
            console.warn("Service worker registration failed", error);
        });
    });
}
