// 沙箱页面拥有独立来源。让游戏仍能读取本次构建的工作线程脚本和贴图像素。
(() => {
  // 预览和公开入口共用此脚本，自动配置只作用于当前一次构建或当前发布目录。
  const scope = location.pathname.match(/^\/(?:api\/workflow\/runs\/[^/]+\/preview|api\/(?:workflow\/projects|produced-games)\/[^/]+\/sandbox|games)\/[^/]+\//)?.[0];
  if (!scope) return;

  const imagePrototype = HTMLImageElement.prototype;
  const automatic = new WeakSet();
  const nativeSet = Element.prototype.setAttribute;
  const nativeRemove = Element.prototype.removeAttribute;

  function localAsset(value) {
    try {
      const url = new URL(value, document.baseURI);
      return url.origin === location.origin && url.pathname.startsWith(scope);
    } catch {
      return false;
    }
  }

  // 模块 Worker 的入口要求同源。用沙箱自身的 Blob 引导同一目录的脚本，
  // 保留模块原来的 import.meta.url 和相对导入，不恢复工作台来源或登录权限。
  if (window.origin === "null" && typeof Worker === "function") {
    window.Worker = class extends Worker {
      constructor(source, options) {
        if (!localAsset(source)) {
          super(source, options);
          return;
        }
        const script = JSON.stringify(new URL(source, document.baseURI).href);
        const load = options?.type === "module" ? `import ${script};` : `importScripts(${script});`;
        const blob = new Blob(["URL.revokeObjectURL(location.href);", load], {type: "text/javascript"});
        const entry = URL.createObjectURL(blob);
        try {
          super(entry, options);
        } catch (error) {
          URL.revokeObjectURL(entry);
          throw error;
        }
      }
    };
  }

  function configure(image, attribute, value) {
    if (image.hasAttribute("crossorigin") && !automatic.has(image)) return;
    // 对含第三方候选图的 srcset 保留浏览器原始加载方式。
    const src = attribute === "src" ? value : image.getAttribute("src");
    const srcset = attribute === "srcset" ? value : image.getAttribute("srcset");
    const sets = srcset ? [srcset] : [];
    if (image.parentElement?.tagName === "PICTURE") {
      for (const source of image.parentElement.querySelectorAll("source[srcset]")) sets.push(source.srcset);
    }
    const urls = src ? [src] : [];
    for (const set of sets) {
      for (const candidate of String(set).split(",")) urls.push(candidate.trim().split(/\s+/)[0]);
    }
    if (urls.length && urls.every(url => url && localAsset(url))) {
      if (!image.hasAttribute("crossorigin")) {
        nativeSet.call(image, "crossorigin", "anonymous");
        automatic.add(image);
      }
    } else if (automatic.delete(image)) {
      nativeRemove.call(image, "crossorigin");
    }
  }

  // 引擎通常用 new Image().src，懒加载也会用 img.setAttribute("src", ...)。
  for (const name of ["src", "srcset", "crossOrigin"]) {
    const property = Object.getOwnPropertyDescriptor(imagePrototype, name);
    if (!property?.set) continue;
    Object.defineProperty(imagePrototype, name, {...property, set(value) {
      if (name === "crossOrigin") automatic.delete(this);
      else configure(this, name, value);
      property.set.call(this, value);
    }});
  }
  imagePrototype.setAttribute = function(name, value) {
    const key = String(name).toLowerCase();
    if (key === "crossorigin") automatic.delete(this);
    if (key === "src" || key === "srcset") configure(this, key, value);
    return nativeSet.call(this, name, value);
  };

  // HTML 解析器和 innerHTML 设置的图片不经过 JS setter；在解析或插入时同样配置。
  function markupImage(image) {
    const set = image.getAttribute("srcset");
    configure(image, set ? "srcset" : "src", set || image.getAttribute("src"));
  }
  new MutationObserver(records => {
    for (const record of records) {
      for (const element of record.addedNodes) {
        if (element.nodeType !== Node.ELEMENT_NODE) continue;
        if (element instanceof HTMLImageElement) markupImage(element);
        else if (element.firstElementChild) element.querySelectorAll("img").forEach(markupImage);
      }
    }
  }).observe(document, {childList: true, subtree: true});
})();
