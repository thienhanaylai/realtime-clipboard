'use client';

import { useEffect } from 'react';
import Script from 'next/script';
import Nav from './Nav';
import ShareDialog from './ShareDialog';
import EditorTabs from './EditorTabs';
import BrandMark from './BrandMark';

export default function ClipboardShell({ context, authEnabled, initialTab = 'main' }) {
  const {
    environment = 'default',
    environmentPath = '',
    canEdit = false,
    canUpload = false,
    authenticated = false,
    uploadMB = 50,
    maxFiles = 20,
    guestMB = 50,
    shareToken = null,
    canManage = false,
    isAdmin = false,
    accessRole = 'viewer',
    currentUser = null,
    tabs = [],
  } = context || {};

  // Remember the upload token on this device so a reload can keep uploading
  // even if the share cookie is not available.
  useEffect(() => {
    if (!shareToken) return;
    try {
      localStorage.setItem(`rtc.share.${environment}`, shareToken);
    } catch {
      // Ignore storage restrictions (private mode, quota).
    }
  }, [environment, shareToken]);

  const canPushFiles = canEdit || canUpload;

  const expandFromRail = () => {
    if (typeof document === 'undefined') return;
    if (document.body.classList.contains('sidebar-collapsed')) {
      window.toggleSidebar?.();
    }
  };

  const uploadFromRail = () => {
    if (typeof document === 'undefined') return;
    expandFromRail();
    window.setTimeout(() => document.getElementById('file-input')?.click(), 60);
  };

  const headerActions = (
    <div className="header-actions items-center gap-1.5">
      <ShareDialog
        guestMB={guestMB}
        environmentPath={environmentPath}
        canEdit={canEdit}
        canManage={canManage}
        currentUser={currentUser}
        header
      />
      <button
        type="button"
        onClick={() => window.showEnvironmentSwitcher?.()}
        title="Đổi môi trường"
        aria-label="Đổi môi trường"
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-600/80 bg-slate-800/80 px-2.5 text-xs font-semibold text-slate-100 transition hover:border-slate-500 hover:bg-slate-700"
      >
        <i className="fas fa-exchange-alt text-blue-300" />
        <span className="header-action-label">Đổi môi trường</span>
      </button>
      <button
        type="button"
        onClick={() => window.showTextHistory?.()}
        title="Lịch sử nội dung"
        aria-label="Lịch sử nội dung"
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-600/80 bg-slate-800/80 px-2.5 text-xs font-semibold text-slate-100 transition hover:border-slate-500 hover:bg-slate-700"
      >
        <i className="fas fa-history text-blue-300" />
        <span className="header-action-label">Lịch sử</span>
      </button>
    </div>
  );

  return (
    <div
      id="clipboard-root"
      className="clipboard-with-header"
      data-can-edit={canEdit ? 'true' : 'false'}
      data-can-upload={canPushFiles ? 'true' : 'false'}
      data-authenticated={authenticated ? 'true' : 'false'}
      data-upload-mb={uploadMB}
      data-max-files={maxFiles}
      data-share-token={shareToken || ''}
    >
      <link
        href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css"
        rel="stylesheet"
      />
      <link
        href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Be+Vietnam+Pro:wght@400;500;600;700&family=Roboto:wght@400;500;700&family=Open+Sans:wght@400;500;600;700&family=Montserrat:wght@400;500;600;700&family=Nunito:wght@400;500;600;700&family=Lora:wght@400;500;600;700&family=Merriweather:wght@400;700&family=Playfair+Display:wght@400;500;600;700&family=Fira+Code:wght@400;500;600&display=swap"
        rel="stylesheet"
      />
      <link
        href="https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;500;600;700&family=Source+Sans+3:wght@400;600;700&family=Work+Sans:wght@400;500;600;700&family=Manrope:wght@400;500;600;700&family=Lexend:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Mulish:wght@400;600;700&family=Raleway:wght@400;500;600;700&family=Oswald:wght@400;500;600;700&family=EB+Garamond:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap"
        rel="stylesheet"
      />
      <link href="/styles.css?v=20261216-2" rel="stylesheet" />
      <link href="/quill.snow.css?v=20261216-1" rel="stylesheet" />
      <link href="/rich-editor.css?v=20261216-1" rel="stylesheet" />
      <script src="/socket.io/socket.io.js" />

      <Nav
        user={currentUser}
        currentPath={environmentPath || '/'}
        workspace={{ name: environment, role: accessRole }}
        actions={headerActions}
      />

      {/* Apply the saved sidebar width and collapsed state before the first paint,
          so the layout does not resize after hydration. */}
      <script
        dangerouslySetInnerHTML={{
          __html:
            "try{var w=localStorage.getItem('sidebarWidth');if(w){document.documentElement.style.setProperty('--sidebar-initial-width',w);document.documentElement.style.setProperty('--sidebar-current-width',w);}if(localStorage.getItem('sidebarCollapsed')==='true'){document.body.classList.add('sidebar-collapsed');}}catch(e){}",
        }}
      />
      <div className="flex main-container" style={{ minHeight: '100%' }}>
        <div className="sidebar">
          <div className="sidebar-content">
            <a href="/" className="sidebar-brand" title="Về trang chủ" aria-label="Về trang chủ">
              <BrandMark className="h-8 w-8" />
              <span className="sidebar-brand-name">AnySync</span>
            </a>

            {(currentUser || authEnabled) && (
              <div className="mobile-account">
                {currentUser ? (
                  <>
                    <div className="mobile-account-info">
                      <i className="fas fa-user-circle" />
                      <span className="mobile-account-name" title={currentUser.displayName}>
                        {currentUser.displayName}
                      </span>
                      <span className={`role-badge role-${accessRole}`}>{accessRole}</span>
                    </div>
                    <div className="mobile-account-actions">
                      <ShareDialog
                        guestMB={guestMB}
                        environmentPath={environmentPath}
                        canEdit={canEdit}
                        canManage={canManage}
                        currentUser={currentUser}
                        compact
                      />
                      {isAdmin && (
                        <a
                          className="mobile-icon-btn"
                          href="/admin"
                          title="Quản trị hệ thống"
                          aria-label="Quản trị"
                        >
                          <i className="fas fa-shield-halved" />
                        </a>
                      )}
                      <a className="mobile-icon-btn" href="/account" title="Tài khoản" aria-label="Tài khoản">
                        <i className="fas fa-gear" />
                      </a>
                      <form method="post" action="/logout" className="mobile-logout-form">
                        <button type="submit" className="mobile-icon-btn" title="Đăng xuất" aria-label="Đăng xuất">
                          <i className="fas fa-right-from-bracket" />
                        </button>
                      </form>
                    </div>
                  </>
                ) : (
                  <div className="mobile-account-actions">
                    <ShareDialog
                      guestMB={guestMB}
                      environmentPath={environmentPath}
                      canEdit={canEdit}
                      canManage={canManage}
                      currentUser={currentUser}
                      compact
                    />
                    <a className="mobile-login-btn" href="/login">
                      <i className="fas fa-right-to-bracket" /> Đăng nhập
                    </a>
                  </div>
                )}
              </div>
            )}

            <div className="mobile-action-buttons">
              <button
                className="env-switch-btn mobile-only"
                onClick={() => window.showEnvironmentSwitcher?.()}
                title="Đổi môi trường"
              >
                <i className="fas fa-exchange-alt" />
                <span>Đổi môi trường</span>
              </button>
              <button
                className="history-btn mobile-only"
                onClick={() => window.showTextHistory?.()}
                title="Lịch sử nội dung"
              >
                <i className="fas fa-history" />
                <span>Lịch sử</span>
              </button>
            </div>

            {environment !== 'default' && (
              <div className="environment-badge md:hidden">
                <div className="environment-label">Môi trường</div>
                <div className="environment-name">{environment}</div>
              </div>
            )}

            {canPushFiles && (
              <div className="sidebar-section">
                <h3 className="section-title">
                  <i className="fas fa-cloud-upload-alt" />
                  Tải tệp lên
                </h3>

                <form
                  id="upload-form"
                  action={`${environmentPath}/upload`}
                  method="post"
                  encType="multipart/form-data"
                >
                  <div
                    className="upload-area"
                    onClick={() => document.getElementById('file-input')?.click()}
                  >
                    <div className="upload-icon">
                      <i className="fas fa-plus-circle" />
                    </div>
                    <div className="upload-text">Kéo thả tệp vào đây hoặc bấm để chọn</div>
                    <div className="upload-subtext">
                      Tự động tải lên • Nhiều tệp cùng lúc
                      {` • Tối đa ${uploadMB} MiB/tệp`}
                    </div>
                    <input id="file-input" type="file" name="files" multiple style={{ display: 'none' }} />
                  </div>
                </form>

                <div id="inline-progress-container" style={{ display: 'none', marginTop: 20 }}>
                  <div className="progress-card">
                    <div id="progress-text" className="progress-label mb-2">
                      <i className="fas fa-spinner fa-spin" style={{ marginRight: 8 }} />
                      Đang xử lý...
                    </div>

                    <div className="progress-section">
                      <div className="progress-header">
                        <span className="progress-label">Tiến trình tổng</span>
                        <span id="overall-percentage" className="progress-percentage">
                          0%
                        </span>
                      </div>
                      <div className="progress-track">
                        <div id="overall-progress-bar" className="progress-bar" style={{ width: '0%' }} />
                      </div>
                    </div>

                    <div id="chunk-progress-section" style={{ display: 'none' }} className="progress-section">
                      <div className="progress-header">
                        <span className="progress-label" id="chunk-label">
                          Phần hiện tại
                        </span>
                        <div className="flex items-center gap-2">
                          <span id="chunk-percentage" className="progress-percentage">
                            0%
                          </span>
                          <button
                            id="cancel-upload-btn"
                            className="btn btn-danger"
                            style={{ padding: '4px 8px', fontSize: 11 }}
                            onClick={() => window.cancelAllUploads?.()}
                            title="Huỷ tải lên"
                          >
                            <i className="fas fa-times" />
                          </button>
                        </div>
                      </div>
                      <div className="progress-track">
                        <div id="chunk-progress-bar" className="progress-bar" style={{ width: '0%' }} />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="sidebar-section flex-1">
              <div className="flex items-center justify-between mb-4">
                <h3 className="section-title">
                  <i className="fas fa-folder-open" />
                  Tệp đã chia sẻ
                </h3>
                <span id="file-count" className="stat-value">
                  0
                </span>
              </div>

              <div className="file-list" id="file-list">
                <div style={{ textAlign: 'center', padding: '0px 20px', color: 'var(--text-muted)' }}>
                  <i
                    className="fas fa-folder-open"
                    style={{ fontSize: 48, marginBottom: 15, display: 'block', opacity: 0.5 }}
                  />
                  <p>Chưa có tệp nào</p>
                  <p style={{ fontSize: 12, marginTop: 8 }}>💡 Dán ảnh bằng Ctrl+V</p>
                </div>
              </div>
            </div>
          </div>

          <div className="sidebar-rail">
            <a
              href="/"
              className="sidebar-rail-brand"
              title="AnySync — về trang chủ"
              aria-label="Về trang chủ"
            >
              <BrandMark className="h-7 w-7" />
            </a>
            <span className="sidebar-rail-separator" aria-hidden="true" />
            <div className="sidebar-rail-stack">
              {canPushFiles && (
                <button
                  type="button"
                  className="sidebar-rail-btn"
                  onClick={uploadFromRail}
                  title="Tải tệp lên"
                  aria-label="Tải tệp lên"
                >
                  <i className="fas fa-arrow-up-from-bracket" />
                </button>
              )}
              <button
                type="button"
                className="sidebar-rail-btn"
                onClick={expandFromRail}
                title="Tệp đã chia sẻ"
                aria-label="Tệp đã chia sẻ"
              >
                <i className="fas fa-file-lines" />
                <span id="sidebar-rail-count" className="sidebar-rail-count">
                  0
                </span>
              </button>
            </div>
            <button
              type="button"
              className="sidebar-rail-btn sidebar-rail-expand"
              onClick={expandFromRail}
              title="Mở rộng thanh bên"
              aria-label="Mở rộng thanh bên"
            >
              <svg
                className="sidebar-rail-expand-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="4" width="18" height="16" rx="2.5" />
                <path d="M9 4v16" />
              </svg>
            </button>
          </div>

          <button
            id="sidebar-toggle"
            className="sidebar-toggle"
            onClick={() => window.toggleSidebar?.()}
            title="Thu gọn / mở rộng thanh tệp"
          >
            <i className="fas fa-chevron-left" id="sidebar-toggle-icon" />
          </button>
        </div>

        <div className="content-area">
          <div className="main-editor">
            <div className="editor-wrapper">
              <div className="editor-header">
                <div className="editor-title">
                  <i className="fas fa-keyboard" />
                  Trình soạn thảo
                </div>
                <div className="connection-status editor-connection-status" title="Trạng thái kết nối">
                  <div className="status-dot" />
                  <span>Đã kết nối</span>
                </div>
              </div>

              <EditorTabs
                initialTabs={tabs}
                initialTab={initialTab}
                environmentPath={environmentPath}
                canEdit={canEdit}
              />

              {!canEdit && (
                <div className="readonly-banner">
                  <i className="fas fa-eye" />
                  <span>
                    {canPushFiles
                      ? 'Bạn có thể xem và tải tệp lên bằng liên kết này, nhưng không thể sửa văn bản.'
                      : 'Chế độ chỉ xem — bạn có thể xem và tải nội dung, nhưng không thể sửa văn bản hay tải tệp lên.'}
                  </span>
                </div>
              )}

              <div
                id="textarea"
                className="rich-editor"
                data-can-edit={canEdit ? 'true' : 'false'}
              />

              <div id="textarea-loading-overlay" className="textarea-loading-overlay">
                <div className="loading-spinner-container">
                  <div className="loading-spinner" />
                  <div className="loading-text">Đang tải dữ liệu...</div>
                  <div className="loading-subtext">Đang kết nối và đồng bộ nội dung</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {canPushFiles && (
        <div id="drop-zone">
          <div className="drop-zone-content">
            <div className="drop-zone-icon">
              <i className="fas fa-cloud-upload-alt" />
            </div>
            <div className="drop-zone-title">Thả tệp để tải lên</div>
            <div className="drop-zone-text">Thả ra để bắt đầu tải lên ngay</div>
          </div>
        </div>
      )}

      <div id="confirm-overlay" className="confirm-overlay">
        <div
          className="confirm-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-title"
          aria-describedby="confirm-message"
        >
          <div className="confirm-header">
            <div id="confirm-icon" className="confirm-icon warning">
              <i className="fas fa-question-circle" />
            </div>
            <h3 id="confirm-title" className="confirm-title">
              Xác nhận thao tác
            </h3>
          </div>
          <div id="confirm-message" className="confirm-message">
            Bạn có chắc muốn tiếp tục?
          </div>
          <div className="confirm-buttons">
            <button id="confirm-cancel" className="confirm-btn secondary" type="button">
              Huỷ
            </button>
            <button id="confirm-ok" className="confirm-btn primary" type="button">
              Đồng ý
            </button>
          </div>
        </div>
      </div>

      <div id="prompt-overlay" className="confirm-overlay">
        <div
          className="confirm-dialog prompt-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="prompt-title"
          aria-describedby="prompt-description"
        >
          <div className="confirm-header">
            <div className="confirm-icon info">
              <i className="fas fa-pen" />
            </div>
            <h3 id="prompt-title" className="confirm-title">
              Đổi tên tab
            </h3>
          </div>
          <div className="confirm-message">
            <p id="prompt-description" className="prompt-description">
              Nhập tên mới cho tab này.
            </p>
            <label htmlFor="prompt-input" className="prompt-label">
              Tên tab
            </label>
            <input
              id="prompt-input"
              className="env-name-input prompt-input"
              type="text"
              maxLength={50}
              autoComplete="off"
            />
            <p id="prompt-error" className="prompt-error" role="alert" />
          </div>
          <div className="confirm-buttons">
            <button id="prompt-cancel" className="confirm-btn secondary" type="button">
              Huỷ
            </button>
            <button id="prompt-ok" className="confirm-btn primary" type="button">
              Lưu
            </button>
          </div>
        </div>
      </div>

      <div id="env-switcher-overlay" className="confirm-overlay">
        <div className="confirm-dialog env-switcher-dialog workspace-popup" role="dialog" aria-modal="true" aria-labelledby="env-heading">
          <div className="popup-heading">
            <span className="popup-symbol"><i className="fas fa-exchange-alt" /></span>
            <div>
              <h3 id="env-heading">Đổi môi trường</h3>
              <p>Hiện tại: <strong id="current-env-name">default</strong></p>
            </div>
          <button
            className="modal-close"
            id="env-close-btn"
            aria-label="Đóng"
            onClick={() => document.getElementById('env-cancel-btn')?.click()}
          >
            <i className="fas fa-times" />
          </button>
          </div>
          <div className="env-switcher-body">
            <label htmlFor="env-name-input">Tên môi trường</label>
            <div className="env-input-wrapper">
              <input
                type="text"
                id="env-name-input"
                className="env-name-input"
                placeholder="Ví dụ: du-an-moi"
                aria-describedby="env-hint"
                autoComplete="off"
              />
              <div className="env-input-hint" id="env-hint">
                <i className="fas fa-info-circle" />
                Để trống để dùng môi trường mặc định
              </div>
            </div>
          </div>
          <div className="confirm-buttons">
            <button id="env-cancel-btn" className="confirm-btn secondary">
              Huỷ
            </button>
            <button id="env-switch-btn" className="confirm-btn primary">
              Chuyển
              <i className="fas fa-arrow-right" />
            </button>
          </div>
        </div>
      </div>

      <div id="image-modal" className="image-modal">
        <div className="modal-content">
          <button className="modal-close" onClick={() => window.closeImageModal?.()}>
            ×
          </button>
          <img id="modal-image" className="modal-image" src="" alt="" />
          <div id="modal-filename" className="modal-filename" />
        </div>
      </div>

      <div id="text-modal" className="image-modal">
        <div className="modal-content text-modal-content">
          <button className="modal-close" onClick={() => window.closeTextModal?.()}>
            ×
          </button>
          <div className="text-modal-header">
            <div id="text-modal-filename" className="modal-filename" />
            <div id="text-modal-info" className="text-modal-info" />
          </div>
          <div className="text-modal-body">
            <pre id="text-modal-content" className="text-content" />
          </div>
        </div>
      </div>

      <div id="pdf-modal" className="image-modal">
        <div className="modal-content pdf-modal-content">
          <button className="modal-close" onClick={() => window.closePDFModal?.()}>
            ×
          </button>
          <div className="pdf-modal-header">
            <div id="pdf-modal-filename" className="modal-filename" />
            <div id="pdf-modal-info" className="pdf-modal-info" />
          </div>
          <div className="pdf-modal-body">
            <iframe id="pdf-modal-iframe" className="pdf-viewer" title="PDF preview" />
          </div>
        </div>
      </div>

      <div id="video-modal" className="image-modal">
        <div className="modal-content video-modal-content">
          <button className="modal-close" onClick={() => window.closeVideoModal?.()}>
            ×
          </button>
          <div className="video-modal-header">
            <div id="video-modal-filename" className="modal-filename" />
            <div id="video-modal-info" className="video-modal-info" />
          </div>
          <div className="video-modal-body">
            <video id="video-modal-player" className="video-player" controls>
              Your browser does not support the video tag.
            </video>
          </div>
        </div>
      </div>

      <div id="version-modal" className="image-modal">
        <div className="modal-content" style={{ maxWidth: 600, maxHeight: '80vh', overflowY: 'auto' }}>
          <button className="modal-close" onClick={() => window.closeVersionModal?.()}>
            ×
          </button>
          <div id="version-modal-content">
            <h3
              id="version-modal-title"
              style={{
                color: 'var(--text-primary)',
                marginBottom: 20,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <i className="fas fa-history" />
              Phiên bản tệp
            </h3>
            <div id="version-list" className="version-list" />
          </div>
        </div>
      </div>

      <div id="text-history-modal" className="image-modal">
        <div className="modal-content workspace-popup" role="dialog" aria-modal="true" aria-labelledby="history-heading">
          <div className="popup-heading">
            <span className="popup-symbol"><i className="fas fa-history" /></span>
            <div>
              <h3 id="history-heading">Lịch sử nội dung</h3>
              <p>Chỉ lưu trên thiết bị này, không đồng bộ giữa các thiết bị.</p>
            </div>
            <button className="modal-close" aria-label="Đóng" onClick={() => window.closeTextHistoryModal?.()}>
              <i className="fas fa-times" />
            </button>
          </div>
          <div id="text-history-modal-content">
            <div id="text-history-list" className="text-history-list" />
            <div
              id="text-history-empty"
              style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '40px 20px' }}
            >
              <i
                className="fas fa-inbox"
                style={{ fontSize: 48, marginBottom: 15, display: 'block', opacity: 0.5 }}
              />
              <p>Chưa có lịch sử</p>
              <p style={{ fontSize: 13, marginTop: 8 }}>Các phiên bản sẽ xuất hiện khi bạn chỉnh sửa nội dung.</p>
            </div>
          </div>
        </div>
      </div>

      <Script src="/rich-editor.js?v=20261216-3" strategy="afterInteractive" />
    </div>
  );
}
