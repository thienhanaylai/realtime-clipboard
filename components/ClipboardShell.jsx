'use client';

import { useEffect } from 'react';
import Script from 'next/script';
import ShareDialog from './ShareDialog';

const PLACEHOLDER = `🚀 Welcome to RealTime Clipboard 2.3!

Start typing your shared content here...

✨ Features:
• Real-time synchronization across all connected devices
• File sharing with drag & drop support
• Large file upload with chunked processing
• Clean, performance-optimized design
• Different environments (use /any-url-you-want in URL to create/join)

💡 Tips:
• Use Ctrl/Cmd + A to select all text
• Drag files directly into the sidebar to upload
• Hold Alt while clicking Delete to skip confirmation
• Content is automatically saved and synced
• In case of disaster, wait 10 seconds and use Ctrl + Alt + Z to undo changes or Ctrl + Alt + Y to redo changes
`;

export default function ClipboardShell({ context, authEnabled }) {
  const {
    environment = 'default',
    environmentPath = '',
    canEdit = false,
    canUpload = false,
    authenticated = false,
    shareToken = null,
    canManage = false,
    isAdmin = false,
    accessRole = 'viewer',
    currentUser = null,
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

  return (
    <div
      id="clipboard-root"
      data-can-edit={canEdit ? 'true' : 'false'}
      data-can-upload={canPushFiles ? 'true' : 'false'}
      data-authenticated={authenticated ? 'true' : 'false'}
      data-share-token={shareToken || ''}
    >
      <link
        href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css"
        rel="stylesheet"
      />
      <link
        href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Fira+Code:wght@400;500;600&display=swap"
        rel="stylesheet"
      />
      <link href="/tailwind.min.css" rel="stylesheet" />
      <link href="/styles.css" rel="stylesheet" />
      <script src="/socket.io/socket.io.js" />

      <div className="flex main-container" style={{ minHeight: '100%' }}>
        <div className="sidebar">
          <div className="sidebar-content">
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
                title="Switch Environment"
              >
                <i className="fas fa-exchange-alt" />
                <span>Switch Environment</span>
              </button>
              <button
                className="history-btn mobile-only"
                onClick={() => window.showTextHistory?.()}
                title="View text history"
              >
                <i className="fas fa-history" />
                <span>History</span>
              </button>
            </div>

            {environment !== 'default' && (
              <div className="environment-badge">
                <div className="environment-label">Environment</div>
                <div className="environment-name">{environment}</div>
              </div>
            )}

            {canPushFiles && (
              <div className="sidebar-section">
                <h3 className="section-title">
                  <i className="fas fa-cloud-upload-alt" />
                  File Upload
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
                    <div className="upload-text">Drop files here or click to browse</div>
                    <div className="upload-subtext">
                      Files upload automatically • Supports multiple files and large uploads
                      {!authenticated && ' • tối đa 50MB mỗi tệp khi chưa đăng nhập'}
                    </div>
                    <input id="file-input" type="file" name="files" multiple style={{ display: 'none' }} />
                  </div>
                </form>

                <div id="inline-progress-container" style={{ display: 'none', marginTop: 20 }}>
                  <div className="progress-card">
                    <div id="progress-text" className="progress-label mb-2">
                      <i className="fas fa-spinner fa-spin" style={{ marginRight: 8 }} />
                      Processing...
                    </div>

                    <div className="progress-section">
                      <div className="progress-header">
                        <span className="progress-label">Overall Progress</span>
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
                          Current Chunk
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
                            title="Cancel upload"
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
                  Shared Files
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
                  <p>No files uploaded yet</p>
                  <p style={{ fontSize: 12, marginTop: 8 }}>💡 Paste images directly with Ctrl+V</p>
                </div>
              </div>
            </div>
          </div>
          <div className="resizer" />
        </div>

        <div className="content-area">
          <button
            id="sidebar-toggle"
            className="sidebar-toggle"
            onClick={() => window.toggleSidebar?.()}
            title="Toggle Sidebar"
          >
            <i className="fas fa-chevron-left" id="sidebar-toggle-icon" />
          </button>

          <div className="main-editor">
            <div className="editor-wrapper">
              <div className="editor-header">
                <div className="editor-title">
                  <i className="fas fa-keyboard" />
                  Live Editor
                </div>
                <div className="flex items-center gap-2">
                  {currentUser && (
                    <div
                      className="account-chip"
                      title={currentUser.role === 'admin' ? 'Quản trị viên' : 'Thành viên'}
                    >
                      <i className="fas fa-user-circle" />
                      <span className="account-name">{currentUser.displayName}</span>
                      <span className={`role-badge role-${accessRole}`}>{accessRole}</span>
                    </div>
                  )}
                  <ShareDialog
                    environmentPath={environmentPath}
                    canEdit={canEdit}
                    canManage={canManage}
                    currentUser={currentUser}
                  />
                  {isAdmin && (
                    <a className="env-switch-btn" href="/admin" title="Quản trị hệ thống">
                      <i className="fas fa-shield-halved" />
                      <span className="env-switch-text">Admin</span>
                    </a>
                  )}
                  <button
                    className="env-switch-btn"
                    onClick={() => window.showEnvironmentSwitcher?.()}
                    title="Switch Environment"
                  >
                    <i className="fas fa-exchange-alt" />
                    <span className="env-switch-text">Switch Env</span>
                  </button>
                  <button
                    className="history-btn"
                    onClick={() => window.showTextHistory?.()}
                    title="View text history"
                  >
                    <i className="fas fa-history" />
                    <span className="history-btn-text">History</span>
                  </button>
                  <div className="connection-status">
                    <div className="status-dot" />
                    <span>Connected</span>
                  </div>
                  {canEdit && (
                    <button
                      className="clear-btn"
                      onClick={() => window.clearClipboard?.()}
                      title="Clear all content"
                    >
                      <i className="fas fa-eraser" />
                      Clear
                    </button>
                  )}
                  {currentUser && (
                    <form method="post" action="/logout" className="logout-form">
                      <button type="submit" className="clear-btn" title="Đăng xuất">
                        <i className="fas fa-right-from-bracket" />
                        Logout
                      </button>
                    </form>
                  )}
                </div>
              </div>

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

              <textarea
                id="textarea"
                readOnly={!canEdit}
                placeholder={PLACEHOLDER}
                defaultValue=""
              />

              <div id="textarea-loading-overlay" className="textarea-loading-overlay">
                <div className="loading-spinner-container">
                  <div className="loading-spinner" />
                  <div className="loading-text">Loading your data...</div>
                  <div className="loading-subtext">Connecting and synchronizing content</div>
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
            <div className="drop-zone-title">Drop Files Here</div>
            <div className="drop-zone-text">Release to upload your files instantly</div>
          </div>
        </div>
      )}

      <div id="confirm-overlay" className="confirm-overlay">
        <div className="confirm-dialog">
          <div className="confirm-header">
            <div id="confirm-icon" className="confirm-icon">
              <i className="fas fa-question-circle" />
            </div>
            <h3 id="confirm-title" className="confirm-title">
              Confirm Action
            </h3>
          </div>
          <div id="confirm-message" className="confirm-message">
            Are you sure you want to proceed?
          </div>
          <div className="confirm-buttons">
            <button id="confirm-cancel" className="confirm-btn secondary">
              Cancel
            </button>
            <button id="confirm-ok" className="confirm-btn primary">
              Confirm
            </button>
          </div>
        </div>
      </div>

      <div id="env-switcher-overlay" className="confirm-overlay">
        <div className="confirm-dialog env-switcher-dialog">
          <button
            className="modal-close"
            id="env-close-btn"
            onClick={() => document.getElementById('env-cancel-btn')?.click()}
          >
            ×
          </button>
          <div className="confirm-header">
            <div
              className="confirm-icon"
              style={{ background: 'linear-gradient(135deg, var(--primary-blue), var(--accent-light-blue))' }}
            >
              <i className="fas fa-exchange-alt" />
            </div>
            <h3 className="confirm-title">Switch Environment</h3>
          </div>
          <div className="env-switcher-body">
            <p className="env-switcher-description">
              Enter the name of the environment you want to switch to:
            </p>
            <div className="env-input-wrapper">
              <input
                type="text"
                id="env-name-input"
                className="env-name-input"
                placeholder="e.g., project-name, team-workspace"
                autoComplete="off"
              />
              <div className="env-input-hint">
                <i className="fas fa-info-circle" />
                Leave empty for default environment
              </div>
            </div>
            <div className="env-current">
              <i className="fas fa-map-marker-alt" />
              <span>
                Current: <strong id="current-env-name">default</strong>
              </span>
            </div>
          </div>
          <div className="confirm-buttons">
            <button id="env-cancel-btn" className="confirm-btn secondary">
              Cancel
            </button>
            <button id="env-switch-btn" className="confirm-btn primary">
              <i className="fas fa-arrow-right" />
              Switch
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
              File Versions
            </h3>
            <div id="version-list" className="version-list" />
          </div>
        </div>
      </div>

      <div id="text-history-modal" className="image-modal">
        <div className="modal-content" style={{ maxWidth: 700, maxHeight: '80vh', overflowY: 'auto' }}>
          <button className="modal-close" onClick={() => window.closeTextHistoryModal?.()}>
            ×
          </button>
          <div id="text-history-modal-content">
            <h3
              style={{
                color: 'var(--text-primary)',
                marginBottom: 20,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <i className="fas fa-history" />
              Text History
              <span style={{ color: 'gray', width: '90%' }}>
                History is stored locally and does not sync across devices
              </span>
            </h3>
            <div id="text-history-list" className="text-history-list" />
            <div
              id="text-history-empty"
              style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '40px 20px' }}
            >
              <i
                className="fas fa-inbox"
                style={{ fontSize: 48, marginBottom: 15, display: 'block', opacity: 0.5 }}
              />
              <p>No history available yet</p>
              <p style={{ fontSize: 12, marginTop: 8 }}>💡 Start typing to build your history</p>
            </div>
          </div>
        </div>
      </div>

      <Script src="/clipboard.js" strategy="afterInteractive" />
    </div>
  );
}
