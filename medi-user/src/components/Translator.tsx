import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { translateTextToTelugu } from '../lib/translationLookup';

type TranslatableAttr = 'placeholder' | 'title' | 'aria-label';
const TRANSLATABLE_ATTRS: TranslatableAttr[] = ['placeholder', 'title', 'aria-label'];
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE']);

const originalTextMap = new WeakMap<Node, string>();
const lastAppliedTextMap = new WeakMap<Node, string>();
const originalAttrMap = new WeakMap<Element, Partial<Record<TranslatableAttr, string>>>();
const lastAppliedAttrMap = new WeakMap<Element, Partial<Record<TranslatableAttr, string>>>();

function shouldSkipElement(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur) {
    if (SKIP_TAGS.has(cur.tagName)) return true;
    if (cur.getAttribute('data-no-translate') === 'true') return true;
    cur = cur.parentElement;
  }
  return false;
}

const Translator = () => {
  const { i18n } = useTranslation();

  useEffect(() => {
    const isTe = Boolean(i18n.language?.startsWith('te'));

    const processTextNode = (node: Node) => {
      if (!node.parentElement || shouldSkipElement(node.parentElement)) return;
      const current = node.textContent || '';
      if (!current.trim()) return;

      if (!originalTextMap.has(node)) {
        originalTextMap.set(node, current);
      }

      const original = originalTextMap.get(node) || current;
      const target = isTe ? translateTextToTelugu(original) : original;

      if (current !== target) {
        lastAppliedTextMap.set(node, target);
        node.textContent = target;
      } else {
        lastAppliedTextMap.set(node, current);
      }
    };

    const processElementAttrs = (el: Element, specificAttr?: TranslatableAttr) => {
      if (shouldSkipElement(el)) return;
      const attrs = specificAttr ? [specificAttr] : TRANSLATABLE_ATTRS;

      for (const attr of attrs) {
        const current = el.getAttribute(attr);
        if (!current || !current.trim()) continue;

        let origStore = originalAttrMap.get(el);
        if (!origStore) {
          origStore = {};
          originalAttrMap.set(el, origStore);
        }
        if (origStore[attr] === undefined) {
          origStore[attr] = current;
        }

        const original = origStore[attr]!;
        const target = isTe ? translateTextToTelugu(original) : original;

        let appliedStore = lastAppliedAttrMap.get(el);
        if (!appliedStore) {
          appliedStore = {};
          lastAppliedAttrMap.set(el, appliedStore);
        }

        if (current !== target) {
          appliedStore[attr] = target;
          el.setAttribute(attr, target);
        } else {
          appliedStore[attr] = current;
        }
      }
    };

    const walk = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        processTextNode(node);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as Element;
        if (shouldSkipElement(el)) return;
        processElementAttrs(el);
        el.childNodes.forEach(walk);
      }
    };

    if (document.body) {
      walk(document.body);
    }

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'childList') {
          mutation.addedNodes.forEach(walk);
        } else if (mutation.type === 'characterData') {
          const node = mutation.target;
          const current = node.textContent || '';
          if (lastAppliedTextMap.get(node) === current) {
            continue;
          }
          // React or script changed textContent externally: record new source baseline
          originalTextMap.set(node, current);
          processTextNode(node);
        } else if (mutation.type === 'attributes' && mutation.attributeName) {
          const attr = mutation.attributeName as TranslatableAttr;
          if (!TRANSLATABLE_ATTRS.includes(attr)) continue;
          const el = mutation.target as Element;
          const current = el.getAttribute(attr) || '';
          const applied = lastAppliedAttrMap.get(el)?.[attr];
          if (applied === current) {
            continue;
          }
          const origStore = originalAttrMap.get(el) || {};
          origStore[attr] = current;
          originalAttrMap.set(el, origStore);
          processElementAttrs(el, attr);
        }
      }
    });

    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: TRANSLATABLE_ATTRS,
      });
    }

    return () => observer.disconnect();
  }, [i18n.language]);

  return null;
};

export default Translator;
