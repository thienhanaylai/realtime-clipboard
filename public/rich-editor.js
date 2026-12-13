(function () {
  'use strict';

  var PLACEHOLDER = 'Nhập nội dung cần chia sẻ...';
  var TOOLBAR = [
    [{ header: [1, 2, 3, false] }],
    [{ font: ['sans', 'serif', 'mono'] }],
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
    script.src = '/clipboard.js';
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
    var quill = new window.Quill(host, {
      theme: 'snow',
      placeholder: host.getAttribute('data-placeholder') || PLACEHOLDER,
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
        quill.clipboard.dangerouslyPasteHTML(html || '<p><br></p>', 'silent');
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
