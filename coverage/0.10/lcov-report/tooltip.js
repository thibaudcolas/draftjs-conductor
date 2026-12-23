/* eslint-disable */
// Turns the `title` of each coverage annotation in the code view into a popover that opens
// on click, or with Enter or Space when the annotation has focus. Without JavaScript, or in
// a browser without popovers, the native `title` stays. Enables the tooltips for `root`, the
// returned function disables them.
function addTooltips(root = document) {
  const code = root.querySelector("pre.prettyprint");

  if (!code || !HTMLElement.prototype.hasOwnProperty("popover")) {
    return () => {};
  }

  const controller = new AbortController();
  const { signal } = controller;

  const popoverId = "coverage-tooltip";

  for (const el of code.querySelectorAll("span[title]")) {
    el.dataset.tooltip = el.title;
    el.removeAttribute("title");
  }

  // only the outermost annotations become buttons, as buttons can't nest. Their popover lists
  // the annotations nested in them too.
  for (const el of code.querySelectorAll("[data-tooltip]:not([data-tooltip] *)")) {
    el.tabIndex = 0;
    el.setAttribute("role", "button");
    el.setAttribute("aria-haspopup", "dialog");
    el.setAttribute("aria-expanded", "false");
    el.setAttribute("aria-controls", popoverId);
  }

  const popover = document.createElement("div");
  popover.id = popoverId;
  popover.className = "coverage-tooltip";
  popover.popover = "auto";
  popover.setAttribute("role", "dialog");
  popover.setAttribute("aria-label", "Coverage");

  const list = document.createElement("ul");
  const close = document.createElement("button");
  close.type = "button";
  close.className = "coverage-tooltip-close";
  close.setAttribute("aria-label", "Close");
  close.textContent = "×";
  popover.append(list, close);
  document.body.append(popover);

  let current = null;
  // where the popover sits relative to the left edge of its annotation
  let offsetX = 0;
  // the annotation whose popover a click outside just closed, see `beforetoggle`
  let dismissed = null;

  // the annotations under the pointer, innermost first, or those of a focused annotation
  function annotationsAt(target, button) {
    if (target === button) {
      return [button, ...button.querySelectorAll("[data-tooltip]")];
    }

    const found = [];

    for (let node = target; node && node !== code; node = node.parentElement) {
      if (node.dataset.tooltip) {
        found.push(node);
      }
    }

    return found;
  }

  function render(target, button) {
    list.replaceChildren(
      ...annotationsAt(target, button).map((node) => {
        const item = document.createElement("li");
        const swatch = document.createElement("span");
        swatch.className = node.className.replace(/\bhighlighted\b/, "");
        swatch.classList.add("coverage-tooltip-swatch");
        swatch.setAttribute("aria-hidden", "true");
        item.append(swatch, node.dataset.tooltip);
        return item;
      }),
    );
  }

  function place() {
    const rect = current.getClientRects()[0] ?? current.getBoundingClientRect();
    const { width, height } = popover.getBoundingClientRect();
    const gap = 6;
    const margin = 8;

    let left = rect.left + offsetX;
    left = Math.max(margin, Math.min(left, innerWidth - width - margin));

    let top = rect.bottom + gap;
    if (top + height > innerHeight - margin && rect.top - gap - height >= margin) {
      top = rect.top - gap - height;
    }

    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
  }

  function open(el, target, clientX) {
    if (current && current !== el) {
      current.setAttribute("aria-expanded", "false");
    }

    current = el;
    offsetX = clientX === undefined ? 0 : clientX - el.getClientRects()[0].left;
    render(target, el);

    if (!popover.matches(":popover-open")) {
      // `source` keeps a click on the annotation from also closing the popover as a click
      // outside, where browsers support it
      popover.showPopover({ source: el });
    }

    el.setAttribute("aria-expanded", "true");
    place();
  }

  function toggle(el, target, clientX) {
    if (popover.matches(":popover-open") && current === el) {
      popover.hidePopover();
    } else if (dismissed !== el) {
      open(el, target, clientX);
    }

    dismissed = null;
  }

  code.addEventListener(
    "click",
    (event) => {
      const el = event.target.closest("[tabindex][data-tooltip]");

      // leaves selecting code alone
      if (!el || !getSelection().isCollapsed) {
        dismissed = null;
        return;
      }

      toggle(el, event.target, event.detail === 0 ? undefined : event.clientX);
    },
    { signal },
  );

  code.addEventListener(
    "keydown",
    (event) => {
      if ((event.key === "Enter" || event.key === " ") && event.target.matches("[tabindex]")) {
        event.preventDefault();
        toggle(event.target, event.target);
      }
    },
    { signal },
  );

  // moving the focus to another annotation, e.g. with Tab or block navigation, closes it
  code.addEventListener(
    "focusin",
    (event) => {
      if (current && event.target !== current && popover.matches(":popover-open")) {
        popover.hidePopover();
      }
    },
    { signal },
  );

  close.addEventListener("click", () => {
    popover.hidePopover();
    current?.focus({ preventScroll: true });
  });

  // fires synchronously, before the click that closed the popover reaches the annotation
  popover.addEventListener("beforetoggle", (event) => {
    if (event.newState === "closed" && current) {
      current.setAttribute("aria-expanded", "false");
      dismissed = current;
      setTimeout(() => {
        dismissed = null;
      });
    }
  });

  const follow = () => {
    if (current && popover.matches(":popover-open")) {
      place();
    }
  };

  addEventListener("scroll", follow, { capture: true, passive: true, signal });
  addEventListener("resize", follow, { passive: true, signal });

  return () => {
    controller.abort();
    popover.remove();
  };
}
