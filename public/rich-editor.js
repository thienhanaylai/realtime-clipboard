(function () {
  'use strict';

  var FONT_WHITELIST = [
    'inter',
    'be-vietnam',
    'roboto',
    'open-sans',
    'montserrat',
    'nunito',
    'lora',
    'merriweather',
    'playfair',
    'fira-code',
    'noto-sans',
    'source-sans',
    'work-sans',
    'manrope',
    'lexend',
    'jakarta',
    'mulish',
    'raleway',
    'oswald',
    'eb-garamond',
    'jetbrains-mono',
    'serif',
    'mono',
  ];

  var TOOLBAR = [
    [{ header: [1, 2, 3, false] }],
    [{ font: [false].concat(FONT_WHITELIST) }],
    [{ size: ['small', false, 'large', 'huge'] }],
    ['bold', 'italic', 'underline', 'strike'],
    [{ color: [] }, { background: [] }],
    [{ list: 'ordered' }, { list: 'bullet' }],
    [{ align: [] }],
    ['blockquote', 'code-block', 'link'],
    ['clean'],
  ];

  function loadScript(src, onload, onerror) {
    var script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.onload = onload;
    script.onerror = onerror;
    document.body.appendChild(script);
  }

  function loadClipboard() {
    if (document.querySelector('script[data-clipboard-bundle]')) return;
    var script = document.createElement('script');
    script.src = '/clipboard.js?v=20261216-1';
    script.async = false;
    script.dataset.clipboardBundle = 'true';
    document.body.appendChild(script);
  }

  function mountEditor() {
    var host = document.getElementById('textarea');
    if (!host || !window.Quill || host.dataset.richReady === 'true') {
      loadClipboard();
      return;
    }

    var canEdit = host.getAttribute('data-can-edit') !== 'false';

    // Quill only allows the fonts in the format whitelist. Register the
    // extended list so the toolbar choices actually apply to the selection.
    var Font = window.Quill.import('formats/font');
    if (Font) {
      Font.whitelist = FONT_WHITELIST;
      window.Quill.register(Font, true);
    }

    var quill = new window.Quill(host, {
      theme: 'snow',
      readOnly: !canEdit,
      modules: { toolbar: TOOLBAR },
    });

    host.dataset.richReady = 'true';
    host.classList.add('rich-editor-ready');
    if (!canEdit) host.classList.add('rich-readonly');

    // The legacy clipboard client treats #textarea as a textarea. Keep its
    // value/disabled API working while Quill owns the visible editing surface.
    Object.defineProperty(host, 'value', {
      configurable: true,
      get: function () {
        // Keep the old empty state as "" so the legacy socket reconciliation
        // does not mistake Quill's "<p><br></p>" for a conflicting edit.
        return quill.getText().trim() === '' ? '' : quill.root.innerHTML;
      },
      set: function (value) {
        var html = String(value == null ? '' : value);
        if (quill.root.innerHTML === html) return;
        const clean = window.DOMPurify.sanitize(html, {
          ALLOWED_TAGS: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'a', 'span', 'ol', 'ul', 'li', 'blockquote', 'pre', 'code', 'div', 'h1', 'h2', 'h3'],
          ALLOWED_ATTR: ['href', 'class', 'style', 'data-list', 'data-language'],
          ALLOW_DATA_ATTR: false,
          ALLOW_ARIA_ATTR: false,
        });
        quill.clipboard.dangerouslyPasteHTML(clean || '<p><br></p>', 'silent');
      },
    });

    Object.defineProperty(host, 'disabled', {
      configurable: true,
      get: function () {
        return !quill.isEnabled();
      },
      set: function (value) {
        quill.enable(!value);
        host.classList.toggle('rich-disabled', Boolean(value));
      },
    });

    quill.on('text-change', function (delta, oldDelta, source) {
      if (source !== 'user') return;
      host.dispatchEvent(new Event('input', { bubbles: true }));
    });

    if (!canEdit) {
      var toolbar = host.parentElement?.querySelector('.ql-toolbar');
      if (toolbar) toolbar.style.display = 'none';
    }

    loadClipboard();
  }

  function boot() {
    if (!window.DOMPurify) {
      loadScript('/purify.min.js?v=20261216-1', () => {
        if (window.DOMPurify?.isSupported) boot();
      }, () => console.error('Không tải được bộ lọc nội dung.'));
      return;
    }
    if (!window.Quill) {
      loadScript('/quill.js', mountEditor, loadClipboard);
      return;
    }
    mountEditor();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
