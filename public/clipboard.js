    const socket = io();
    const textarea = document.getElementById("textarea");
    const fileList = document.getElementById("file-list");
    const dropZone = document.getElementById("drop-zone");
    const fileInput = document.getElementById("file-input");
    const uploadForm = document.getElementById("upload-form");
    const resizer = document.querySelector(".resizer");
    const sidebar = document.querySelector(".sidebar");
    const progressContainer = document.getElementById("inline-progress-container");
    const progressText = document.getElementById("progress-text");
    const overallProgressBar = document.getElementById("overall-progress-bar");
    const overallPercentage = document.getElementById("overall-percentage");
    const chunkProgressSection = document.getElementById("chunk-progress-section");
    const chunkProgressBar = document.getElementById("chunk-progress-bar");
    const chunkPercentage = document.getElementById("chunk-percentage");
    const chunkLabel = document.getElementById("chunk-label");
    const fileCount = document.getElementById("file-count");
    const sidebarRailCount = document.getElementById("sidebar-rail-count");
    const filesCount = document.getElementById("files-count");
    const usersCount = document.getElementById("users-count");
    const connectionStatusEl = document.querySelector('.connection-status');
    const statusDotEl = connectionStatusEl ? connectionStatusEl.querySelector('.status-dot') : null;
    const statusLabelEl = connectionStatusEl ? connectionStatusEl.querySelector('span') : null;

    // Local Storage Version Control System
    class LocalVersionControl {
      constructor(environmentName, maxVersions = 35, saveDelay = 10000) {
        this.storageKey = `rtc_versions_${environmentName}`;
        this.maxVersions = maxVersions;
        this.saveDelay = saveDelay;
        this.saveTimeout = null;
        this.currentIndex = -1;
        this.versions = this.loadVersions();
        this.isNavigating = false; // Flag to prevent saving during navigation
      }

      loadVersions() {
        try {
          const stored = localStorage.getItem(this.storageKey);
          if (stored) {
            const data = JSON.parse(stored);
            this.currentIndex = data.currentIndex || -1;
            return data.versions || [];
          }
        } catch (error) {
          console.error('Error loading versions from localStorage:', error);
        }
        return [];
      }

      saveToStorage() {
        try {
          localStorage.setItem(this.storageKey, JSON.stringify({
            versions: this.versions,
            currentIndex: this.currentIndex
          }));
        } catch (error) {
          console.error('Error saving versions to localStorage:', error);
          // If quota exceeded, remove oldest versions and retry
          if (error.name === 'QuotaExceededError') {
            this.versions = this.versions.slice(-Math.floor(this.maxVersions / 2));
            this.currentIndex = Math.min(this.currentIndex, this.versions.length - 1);
            try {
              localStorage.setItem(this.storageKey, JSON.stringify({
                versions: this.versions,
                currentIndex: this.currentIndex
              }));
            } catch (retryError) {
              console.error('Failed to save even after cleanup:', retryError);
            }
          }
        }
      }

      scheduleAutoSave(text) {
        // Don't auto-save during navigation
        if (this.isNavigating) {
          return;
        }

        // Clear existing timeout
        if (this.saveTimeout) {
          clearTimeout(this.saveTimeout);
        }

        // Schedule new save
        this.saveTimeout = setTimeout(() => {
          this.saveVersion(text);
        }, this.saveDelay);
      }

      saveVersion(text) {
        // Don't save during navigation
        if (this.isNavigating) {
          return;
        }

        // Don't save if text is the same as the current version
        if (this.currentIndex >= 0 && this.versions[this.currentIndex] === text) {
          return;
        }

        // If we're not at the end of the history, remove all versions after current position
        if (this.currentIndex < this.versions.length - 1) {
          this.versions = this.versions.slice(0, this.currentIndex + 1);
        }

        // Add new version
        this.versions.push(text);
        this.currentIndex = this.versions.length - 1;

        // Trim to max versions
        if (this.versions.length > this.maxVersions) {
          const removeCount = this.versions.length - this.maxVersions;
          this.versions = this.versions.slice(removeCount);
          this.currentIndex = this.versions.length - 1;
        }

        this.saveToStorage();
        console.log(`Version saved. Total versions: ${this.versions.length}, Current index: ${this.currentIndex}`);
      }

      canUndo() {
        return this.currentIndex > 0;
      }

      canRedo() {
        return this.currentIndex < this.versions.length - 1;
      }

      undo() {
        if (this.canUndo()) {
          this.isNavigating = true;
          this.currentIndex--;
          this.saveToStorage();
          const version = this.versions[this.currentIndex];
          console.log(`Undo to version ${this.currentIndex + 1}/${this.versions.length}`);
          return version;
        }
        return null;
      }

      redo() {
        if (this.canRedo()) {
          this.isNavigating = true;
          this.currentIndex++;
          this.saveToStorage();
          const version = this.versions[this.currentIndex];
          console.log(`Redo to version ${this.currentIndex + 1}/${this.versions.length}`);
          return version;
        }
        return null;
      }

      finishNavigation() {
        this.isNavigating = false;
      }

      getVersionInfo() {
        return {
          current: this.currentIndex + 1,
          total: this.versions.length,
          canUndo: this.canUndo(),
          canRedo: this.canRedo()
        };
      }

      // Initialize with current text if no versions exist
      initialize(text) {
        if (this.versions.length === 0) {
          this.versions.push(text);
          this.currentIndex = 0;
          this.saveToStorage();
        }
      }
    }
    const STATUS_CLASSES = ['online', 'offline', 'reconnecting'];
    const CONNECTION_CONFIG = {
      online: {
        text: 'Đã kết nối',
        title: 'Đã kết nối tới AnySync.'
      },
      reconnecting: {
        text: 'Đang kết nối lại…',
        title: 'Đang khôi phục kết nối…'
      },
      offline: {
        text: 'Mất kết nối',
        title: 'Không có kết nối mạng.'
      }
    };
    let currentConnectionState = null;
    let skipNextConnectionNotification = false;

    if (connectionStatusEl) {
      connectionStatusEl.setAttribute('role', 'status');
      connectionStatusEl.setAttribute('aria-live', 'polite');
      connectionStatusEl.setAttribute('aria-atomic', 'true');
    }

    function formatConnectionReason(value) {
      if (!value) return '';
      if (typeof value === 'string') return value;
      if (typeof value === 'object') {
        if (value.message) return value.message;
        if (value.description) return value.description;
        if (value.type) return value.type;
        try {
          return JSON.stringify(value);
        } catch (err) {
          return '';
        }
      }
      return String(value);
    }

    function setConnectionStatus(state, options = {}) {
      if (!connectionStatusEl || !statusDotEl || !statusLabelEl) {
        return;
      }

      const { text, reason, silent = false, suppressNext = false } = options;
      const targetState = STATUS_CLASSES.includes(state) ? state : 'online';
      const previousState = currentConnectionState;
      const config = CONNECTION_CONFIG[targetState] || CONNECTION_CONFIG.online;
      currentConnectionState = targetState;
      const suppressNotificationsNow = silent || skipNextConnectionNotification;
      skipNextConnectionNotification = suppressNext;

      STATUS_CLASSES.forEach(cls => {
        connectionStatusEl.classList.remove(cls);
        statusDotEl.classList.remove(cls);
      });

      connectionStatusEl.classList.add(targetState);
      statusDotEl.classList.add(targetState);
      connectionStatusEl.setAttribute('data-status', targetState);

      // Add connection status to body for styling the editor wrapper
      document.body.setAttribute('data-connection-status', targetState);

      statusLabelEl.textContent = text || config.text;

      const reasonText = formatConnectionReason(reason);
      const title = reasonText ? `${config.title} (${reasonText})` : config.title;
      connectionStatusEl.title = title;

      if (suppressNotificationsNow) {
        return;
      }

      if (targetState === 'offline' && previousState !== 'offline') {
        showNotification("⚠️ Mất kết nối. Nội dung sẽ đồng bộ khi có mạng lại.", 'warning');
      } else if (targetState === 'online' && previousState && previousState !== 'online') {
        showNotification('✅ Đã kết nối lại AnySync.', 'success');
      }
    }

    // Check initial connection state - prioritize browser offline detection
    const initialConnectionState = !navigator.onLine ? 'offline' : (socket.connected ? 'online' : 'reconnecting');
    if (socket.connected) {
      hasConnection = true;
    }
    setConnectionStatus(initialConnectionState, { silent: true, suppressNext: true });

    socket.on('connect', async () => {
      // Test actual connection before marking as online
      try {
        const actuallyOnline = await checkRealConnection();
        if (actuallyOnline) {
          hasConnection = true;
          updateTextareaState();
          setConnectionStatus('online');
          // Re-join environment to ensure we receive updates
          joinCurrentTab();
        }
      } catch (error) {
        // If connection test fails, stay in reconnecting
        setConnectionStatus('reconnecting');
      }
    });

    socket.on('disconnect', (reason) => {
      hasConnection = false;
      updateTextareaState();
      const state = navigator.onLine ? 'reconnecting' : 'offline';
      setConnectionStatus(state, { reason });
    });

    socket.on('connect_error', (error) => {
      const state = navigator.onLine ? 'reconnecting' : 'offline';
      setConnectionStatus(state, { reason: error });
    });

    if (socket.io) {
      socket.io.on('reconnect_attempt', (attempt) => {
        setConnectionStatus('reconnecting', { reason: `Attempt ${attempt}`, silent: true });
      });

      socket.io.on('reconnect', () => {
        setConnectionStatus('online');
      });

      socket.io.on('reconnect_error', (error) => {
        const state = navigator.onLine ? 'reconnecting' : 'offline';
        setConnectionStatus(state, { reason: error, silent: true });
      });

      socket.io.on('reconnect_failed', () => {
        setConnectionStatus('offline', { reason: 'Unable to reach server' });
      });
    }

    window.addEventListener('online', () => {
      if (socket.disconnected) {
        socket.connect();
      }
      setConnectionStatus(socket.connected ? 'online' : 'reconnecting', { silent: true });
    });

    window.addEventListener('offline', () => {
      setConnectionStatus('offline', { reason: 'Browser offline' });
    });

    // Aggressive network detection for mobile devices
    // Actually test the connection by making a request
    async function checkRealConnection() {
      try {
        const controller = new AbortController();

        // Create a timeout promise (2 seconds - balance between speed and slow connections)
        const timeoutPromise = new Promise((_, reject) => {
          setTimeout(() => {
            controller.abort();
            reject(new Error('Connection timeout'));
          }, 3000); // 2 seconds - works with slow 3G/4G but still fast enough
        });

        // Race between fetch and timeout
        const fetchPromise = fetch('/ping', {
          method: 'HEAD',
          cache: 'no-cache',
          signal: controller.signal
        });

        const response = await Promise.race([fetchPromise, timeoutPromise]);
        return response.ok;
      } catch (error) {
        // Timeout or network error - consider offline
        return false;
      }
    }

    // Check connection status every second - AGGRESSIVE MODE
    let isCheckingConnection = false; // Prevent overlapping checks
    let consecutiveChecks = 0;

    setInterval(async () => {
      if (isCheckingConnection) {
        return;
      }

      const isOnline = navigator.onLine;
      const socketConnected = socket.connected;

      // If navigator says offline, trust it immediately without testing
      if (!isOnline && currentConnectionState !== 'offline') {
        setConnectionStatus('offline', { reason: 'Network unavailable', silent: true });
        return;
      }

      // Check connection every 3 seconds (skip 2 out of 3 checks when stable)
      consecutiveChecks++;
      const shouldCheck =
        currentConnectionState === 'offline' || // Always check if offline (to detect recovery)
        !socketConnected || // Always check if socket down
        currentConnectionState === 'reconnecting' || // Always check if reconnecting
        consecutiveChecks >= 3; // Check every 3 seconds when stable

      if (!shouldCheck) {
        return;
      }

      if (consecutiveChecks >= 3) {
        consecutiveChecks = 0;
      }

      // Perform actual connection test
      isCheckingConnection = true;
      const actuallyOnline = await checkRealConnection();
      isCheckingConnection = false;

      // If we're reconnecting but socket is now connected, mark as online
      if (currentConnectionState === 'reconnecting' && socketConnected && actuallyOnline) {
        setConnectionStatus('online', { reason: 'Connection restored', silent: true });
        return;
      }

      // If we're offline but connection is back, reconnect
      if (currentConnectionState === 'offline' && actuallyOnline) {
        if (!socketConnected) {
          socket.connect();
        } else {
          setConnectionStatus('online', { reason: 'Connection restored', silent: true });
        }
        return;
      }

      // If socket is disconnected, test actual connection
      if (!socketConnected || currentConnectionState === 'reconnecting') {
        if (!actuallyOnline && currentConnectionState !== 'offline') {
          setConnectionStatus('offline', { reason: 'Cannot reach server', silent: true });
        } else if (actuallyOnline && !socketConnected) {
          setConnectionStatus('reconnecting', { silent: true });
          socket.connect();
        }
      }

      // IMPORTANT: Also check when showing online (detect disconnection faster)
      if (currentConnectionState === 'online' && !actuallyOnline) {
        setConnectionStatus('offline', { reason: 'Connection lost', silent: true });
      }
    }, 1000); // Check every 1 second

    // Check connection when page becomes visible (mobile app switching)
    document.addEventListener('visibilitychange', async () => {
      if (!document.hidden) {
        // Test actual connection
        const actuallyOnline = await checkRealConnection();

        if (!actuallyOnline && currentConnectionState !== 'offline') {
          setConnectionStatus('offline', { reason: 'Cannot reach server', silent: true });
        } else if (actuallyOnline && currentConnectionState === 'offline') {
          if (!socket.connected) {
            socket.connect();
          } else {
            setConnectionStatus('online', { reason: 'Connection restored', silent: true });
          }
        } else if (actuallyOnline && !socket.connected) {
          setConnectionStatus('reconnecting', { silent: true });
          socket.connect();
        }
      }
    });

    // Check connection on any user interaction (for immediate feedback)
    let lastInteractionCheck = 0;
    const checkConnectionOnInteraction = async () => {
      const now = Date.now();
      // Throttle to once per second
      if (now - lastInteractionCheck < 1000) return;
      lastInteractionCheck = now;

      // Always do actual connection test
      const actuallyOnline = await checkRealConnection();

      // If we're offline but connection is back, reconnect
      if (currentConnectionState === 'offline' && actuallyOnline) {
        if (!socket.connected) {
          socket.connect();
        } else {
          setConnectionStatus('online', { reason: 'Connection restored', silent: true });
        }
        return;
      }

      // First check navigator.onLine
      if (!navigator.onLine && currentConnectionState !== 'offline') {
        setConnectionStatus('offline', { reason: 'Network unavailable', silent: true });
        return;
      }

      if (!actuallyOnline && currentConnectionState !== 'offline') {
        setConnectionStatus('offline', { reason: 'Cannot reach server', silent: true });
      } else if (actuallyOnline && !socket.connected && currentConnectionState !== 'reconnecting') {
        setConnectionStatus('reconnecting', { silent: true });
      }
    };

    // Add interaction listeners
    document.addEventListener('click', checkConnectionOnInteraction);
    document.addEventListener('touchstart', checkConnectionOnInteraction);
    textarea.addEventListener('focus', checkConnectionOnInteraction);

    // Get current environment from URL
    const currentPath = window.location.pathname;
    const environmentName = currentPath === '/' ? 'default' : currentPath.slice(1);
    const environmentPath = currentPath === '/' ? '' : currentPath;
    const initialTab = new URLSearchParams(window.location.search).get('tab');
    let activeTabId = initialTab || 'main';
    // Server-provided access level: viewers may read but never write.
    const root = document.getElementById('clipboard-root');
    const CAN_EDIT = root?.dataset.canEdit === 'true';
    const CAN_UPLOAD = root?.dataset.canUpload === 'true';
    const IS_AUTHENTICATED = root?.dataset.authenticated === 'true';
    const GUEST_UPLOAD_LIMIT = 50 * 1024 * 1024; // 50MB for visitors without an account
    const SHARE_TOKEN = root?.dataset.shareToken || '';
    function shareHeaders(extra = {}) {
      return SHARE_TOKEN ? { ...extra, 'X-Share-Token': SHARE_TOKEN } : extra;
    }

    // Initialize Local Version Control for the active environment tab
    let localVersionControl = new LocalVersionControl(`${environmentName}_${activeTabId}`);

    function joinCurrentTab() {
      socket.emit('joinEnvironment', { environment: environmentName, tab: activeTabId });
    }

    function emitTextChange(text) {
      socket.emit('textChange', { tab: activeTabId, text });
    }

    // Application state
    let connectedUsers = 1;
    let activeUploads = new Set();
    let canceledUploads = new Set(); // Track which uploads have been canceled
    // Track if image preview modal is currently open to prevent accidental re-uploads
    let imagePreviewOpen = false;

    // Loading state management
    let isDataLoading = true; // Initially true until first textUpdate is received
    let hasConnection = false; // Initially false until connection is established

    // Helper function to update textarea disabled state based on loading status
    function updateTextareaState() {
      // Allow editing even when offline, as long as initial data has loaded
      const shouldDisable = isDataLoading;
      textarea.disabled = shouldDisable;

      // Show/hide loading overlay
      const loadingOverlay = document.getElementById('textarea-loading-overlay');
      if (shouldDisable) {
        loadingOverlay.classList.add('show');
      } else {
        loadingOverlay.classList.remove('show');
      }
    }

    // Custom Confirmation Dialog System
    function showConfirm(message, title = 'Xác nhận thao tác', type = 'warning') {
      return new Promise((resolve) => {
        const overlay = document.getElementById('confirm-overlay');
        const dialog = document.querySelector('.confirm-dialog');
        const titleEl = document.getElementById('confirm-title');
        const messageEl = document.getElementById('confirm-message');
        const iconEl = document.getElementById('confirm-icon');
        const okBtn = document.getElementById('confirm-ok');
        const cancelBtn = document.getElementById('confirm-cancel');

        // Set content
        titleEl.textContent = title;
        messageEl.textContent = message;

        // Set icon and styling based on type
        iconEl.className = `confirm-icon ${type}`;
        switch (type) {
          case 'danger':
            iconEl.innerHTML = '<i class="fas fa-exclamation-triangle"></i>';
            okBtn.className = 'confirm-btn danger';
            okBtn.textContent = 'Xoá';
            break;
          case 'warning':
            iconEl.innerHTML = '<i class="fas fa-exclamation-triangle"></i>';
            okBtn.className = 'confirm-btn primary';
            okBtn.textContent = 'Đồng ý';
            break;
          case 'info':
            iconEl.innerHTML = '<i class="fas fa-info-circle"></i>';
            okBtn.className = 'confirm-btn primary';
            okBtn.textContent = 'OK';
            break;
          default:
            iconEl.innerHTML = '<i class="fas fa-question-circle"></i>';
            okBtn.className = 'confirm-btn primary';
            okBtn.textContent = 'Đồng ý';
        }

        // Show dialog with animation
        overlay.style.display = 'flex';
        requestAnimationFrame(() => {
          overlay.classList.add('show');
        });

        // Handle responses
        let settled = false;
        const handleKeydown = (e) => {
          if (e.key === 'Escape') {
            handleResponse(false);
          } else if (e.key === 'Enter') {
            handleResponse(true);
          }
        };
        const cleanup = () => {
          document.removeEventListener('keydown', handleKeydown);
          overlay.onclick = null;
          okBtn.onclick = null;
          cancelBtn.onclick = null;
        };
        const handleResponse = (result) => {
          if (settled) return;
          settled = true;
          cleanup();
          overlay.classList.remove('show');
          setTimeout(() => {
            overlay.style.display = 'none';
          }, 300);
          resolve(result);
        };

        // Event listeners
        okBtn.onclick = () => handleResponse(true);
        cancelBtn.onclick = () => handleResponse(false);

        // Close on overlay click
        overlay.onclick = (e) => {
          if (e.target === overlay) {
            handleResponse(false);
          }
        };

        // Keyboard support
        document.addEventListener('keydown', handleKeydown);

        // Focus the OK button
        setTimeout(() => okBtn.focus(), 100);
      });
    }

    // Custom prompt dialog (replaces window.prompt)
    function showPrompt(title, defaultValue = '', description = 'Nhập tên mới cho tab này.') {
      return new Promise((resolve) => {
        const overlay = document.getElementById('prompt-overlay');
        const titleEl = document.getElementById('prompt-title');
        const descriptionEl = document.getElementById('prompt-description');
        const input = document.getElementById('prompt-input');
        const errorEl = document.getElementById('prompt-error');
        const okBtn = document.getElementById('prompt-ok');
        const cancelBtn = document.getElementById('prompt-cancel');

        titleEl.textContent = title;
        descriptionEl.textContent = description;
        input.value = defaultValue;
        errorEl.textContent = '';

        let settled = false;
        const cleanup = () => {
          document.removeEventListener('keydown', handleKeydown);
          overlay.onclick = null;
          okBtn.onclick = null;
          cancelBtn.onclick = null;
          input.oninput = null;
        };
        const finish = (value) => {
          if (settled) return;
          settled = true;
          cleanup();
          overlay.classList.remove('show');
          setTimeout(() => {
            overlay.style.display = 'none';
          }, 300);
          resolve(value);
        };
        const submit = () => {
          const value = input.value.trim();
          if (!value) {
            errorEl.textContent = 'Tên tab không được để trống.';
            input.focus();
            return;
          }
          finish(value);
        };
        const handleKeydown = (e) => {
          if (e.key === 'Escape') {
            finish(null);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            submit();
          }
        };

        okBtn.onclick = submit;
        cancelBtn.onclick = () => finish(null);
        overlay.onclick = (e) => {
          if (e.target === overlay) finish(null);
        };
        input.oninput = () => {
          if (errorEl.textContent) errorEl.textContent = '';
        };
        document.addEventListener('keydown', handleKeydown);

        overlay.style.display = 'flex';
        requestAnimationFrame(() => {
          overlay.classList.add('show');
          setTimeout(() => {
            input.focus();
            input.select();
          }, 100);
        });
      });
    }

    // Environment Switcher Functions
    function showEnvironmentSwitcher() {
      const overlay = document.getElementById('env-switcher-overlay');
      const input = document.getElementById('env-name-input');
      const currentEnvName = document.getElementById('current-env-name');
      const switchBtn = document.getElementById('env-switch-btn');
      const cancelBtn = document.getElementById('env-cancel-btn');

      // Set current environment name
      currentEnvName.textContent = environmentName;

      // Clear input
      input.value = '';

      // Show dialog with animation
      overlay.style.display = 'flex';
      requestAnimationFrame(() => {
        overlay.classList.add('show');
        setTimeout(() => input.focus(), 100);
      });

      // Handle switch
      const handleSwitch = () => {
        const newEnv = input.value.trim();
        const targetEnv = newEnv === '' ? 'default' : newEnv;

        // Navigate to new environment
        const newPath = targetEnv === 'default' ? '/' : `/${encodeURIComponent(targetEnv)}`;
        window.location.href = newPath;
      };

      // Handle cancel
      const handleCancel = () => {
        overlay.classList.remove('show');
        setTimeout(() => {
          overlay.style.display = 'none';
        }, 300);
      };

      // Event listeners
      switchBtn.onclick = handleSwitch;
      cancelBtn.onclick = handleCancel;

      // Close on overlay click
      overlay.onclick = (e) => {
        if (e.target === overlay) {
          handleCancel();
        }
      };

      // Keyboard support
      const handleKeydown = (e) => {
        if (e.key === 'Escape') {
          handleCancel();
          document.removeEventListener('keydown', handleKeydown);
        } else if (e.key === 'Enter') {
          handleSwitch();
          document.removeEventListener('keydown', handleKeydown);
        }
      };

      document.addEventListener('keydown', handleKeydown);
    }

    // Text History Functions
    function showTextHistory() {
      const modal = document.getElementById('text-history-modal');
      const historyList = document.getElementById('text-history-list');
      const emptyState = document.getElementById('text-history-empty');

      // Get versions from local storage
      const versions = localVersionControl.versions || [];

      if (versions.length === 0) {
        historyList.style.display = 'none';
        emptyState.style.display = 'block';
      } else {
        emptyState.style.display = 'none';
        historyList.style.display = 'block';
        historyList.innerHTML = '';

        // Display versions in reverse order (newest first)
        versions.slice().reverse().forEach((versionText, index) => {
          const versionIndex = versions.length - 1 - index;
          const isCurrentVersion = versionIndex === localVersionControl.currentIndex;

          // Create preview text (first 100 characters)
          const previewText = versionText.substring(0, 100);
          const displayText = previewText.length < versionText.length ? previewText + '...' : previewText;

          // Create version item
          const versionItem = document.createElement('div');
          versionItem.className = `text-history-item ${isCurrentVersion ? 'current-version' : ''}`;
          versionItem.innerHTML = `
              <div class="history-item-content" onclick="showTextVersionPreview(${versionIndex})" style="cursor: pointer; flex: 1;">
                <div class="history-item-header">
                  <span class="history-item-number">#${versionIndex + 1}</span>
                  <span class="history-item-badge ${isCurrentVersion ? 'badge-current' : ''}">
                    ${isCurrentVersion ? '✓ Hiện tại' : ''}
                  </span>
                </div>
                <div class="history-item-preview">${escapeHtml(displayText)}</div>
                <div class="history-item-size">
                  <span>${formatBytes(versionText.length)} • ${versionText.split('\n').length} dòng</span>
                </div>
              </div>
              <div class="history-item-actions">
                ${!isCurrentVersion ? `<button class="btn btn-secondary" onclick="event.stopPropagation(); restoreTextVersion(${versionIndex})" title="Khôi phục phiên bản này">
                  <i class="fas fa-undo"></i>
                </button>` : ''}
                <button class="btn btn-danger" onclick="event.stopPropagation(); deleteTextVersion(${versionIndex})" title="Xoá phiên bản này">
                  <i class="fas fa-trash"></i>
                </button>
              </div>
            `;

          historyList.appendChild(versionItem);
        });
      }

      // Show modal
      modal.classList.add('show');
      document.body.style.overflow = 'hidden';
    }

    function closeTextHistoryModal() {
      const modal = document.getElementById('text-history-modal');
      modal.classList.remove('show');
      document.body.style.overflow = '';
    }

    function showTextVersionPreview(versionIndex) {
      const versionText = localVersionControl.versions[versionIndex];
      if (versionText === undefined) {
        showNotification('Không tìm thấy phiên bản', 'error');
        return;
      }

      // Create a temporary preview modal
      const previewModal = document.getElementById('text-modal');
      const previewContent = document.getElementById('text-modal-content');
      const previewFilename = document.getElementById('text-modal-filename');
      const previewInfo = document.getElementById('text-modal-info');

      // Set content
      previewFilename.textContent = `Bản văn bản #${versionIndex + 1}`;
      previewInfo.innerHTML = `<span style="font-size: 12px; color: var(--text-muted);">${formatBytes(versionText.length)} • ${versionText.split('\n').length} dòng</span>`;
      previewContent.textContent = versionText;

      // Show preview modal
      previewModal.classList.add('show');
      document.body.style.overflow = 'hidden';
    }

    function restoreTextVersion(versionIndex) {
      const versionText = localVersionControl.versions[versionIndex];
      if (versionText === undefined) {
        showNotification('Không tìm thấy phiên bản', 'error');
        return;
      }
      if (!CAN_EDIT) {
        showNotification('Chế độ chỉ xem: bạn không thể khôi phục phiên bản.', 'warning');
        return;
      }

      // Check if it's different from current
      if (versionIndex === localVersionControl.currentIndex) {
        showNotification('Đây đã là phiên bản hiện tại', 'info');
        return;
      }

      // Set navigation flag to prevent auto-save
      localVersionControl.isNavigating = true;
      localVersionControl.currentIndex = versionIndex;
      localVersionControl.saveToStorage();

      // Update textarea
      textarea.value = versionText;
      emitTextChange(versionText);

      // Show confirmation
      const info = localVersionControl.getVersionInfo();
      showNotification(`✓ Đã khôi phục phiên bản #${versionIndex + 1}/${info.total}`, 'success');

      // Allow saving new changes after navigation
      setTimeout(() => localVersionControl.finishNavigation(), 100);

      // Refresh history modal
      showTextHistory();
    }

    async function deleteTextVersion(versionIndex) {
      const versionText = localVersionControl.versions[versionIndex];
      const previewText = versionText.substring(0, 50);

      const confirmed = await showConfirm(
        `Delete this version?\n\n"${escapeHtml(previewText)}${versionText.length > 50 ? '...' : ''}"`,
        'Xoá phiên bản',
        'danger'
      );

      if (confirmed) {
        // Check if deleting current version
        if (versionIndex === localVersionControl.currentIndex) {
          showNotification('Không thể xoá phiên bản hiện tại', 'warning');
          return;
        }

        // Remove version from array
        localVersionControl.versions.splice(versionIndex, 1);

        // Adjust current index if necessary
        if (localVersionControl.currentIndex > versionIndex) {
          localVersionControl.currentIndex--;
        }

        // Save to storage
        localVersionControl.saveToStorage();

        showNotification('Đã xoá phiên bản', 'success');

        // Refresh history modal
        showTextHistory();
      }
    }

    // Helper function to escape HTML
    function escapeHtml(text) {
      const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
      };
      return text.replace(/[&<>"']/g, m => map[m]);
    }

    // Keep long file names compact while preserving the extension.
    function shortenFileName(name, maxLength = 36) {
      if (!name || name.length <= maxLength) return name;
      const dotIndex = name.lastIndexOf('.');
      const extension = dotIndex > 0 && name.length - dotIndex <= 10 ? name.slice(dotIndex) : '';
      const keep = maxLength - 1 - extension.length;
      if (keep < 8) return name.slice(0, maxLength - 1) + '…';
      return name.slice(0, keep) + '…' + extension;
    }

    // Helper function to format bytes
    function formatBytes(bytes) {
      if (bytes === 0) return '0 Bytes';
      const k = 1024;
      const sizes = ['Bytes', 'KB', 'MB'];
      const i = Math.floor(Math.log(bytes) / Math.log(k));
      return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    // Initialize application
    function initializeApp() {
      // Set initial textarea disabled state (disable until data and connection ready)
      updateTextareaState();

      // Join the appropriate environment room
      joinCurrentTab();

      // Setup file icons
      updateFileIcons();

      // Setup text previews
      setupTextPreviews();

      // Setup PDF previews
      setupPDFPreviews();

      // Setup video previews
      setupVideoPreviews();

      // VNC performance check
      if (isVNCConnection()) {
        document.body.classList.add('no-animate');
        console.log('VNC connection detected - animations disabled for better performance');
      }

      // Add global click handlers to close modals when clicking outside
      document.addEventListener('click', function (e) {
        const imageModal = document.getElementById('image-modal');
        const textModal = document.getElementById('text-modal');
        const pdfModal = document.getElementById('pdf-modal');
        const videoModal = document.getElementById('video-modal');
        const versionModal = document.getElementById('version-modal');
        const textHistoryModal = document.getElementById('text-history-modal');

        if (e.target === imageModal) {
          closeImageModal();
        }
        if (e.target === textModal) {
          closeTextModal();
        }
        if (e.target === pdfModal) {
          closePDFModal();
        }
        if (e.target === videoModal) {
          closeVideoModal();
        }
        if (e.target === versionModal) {
          closeVersionModal();
        }
        if (e.target === textHistoryModal) {
          closeTextHistoryModal();
        }
      });

      // Add escape key to close modals
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          const imageModal = document.getElementById('image-modal');
          const textModal = document.getElementById('text-modal');
          const pdfModal = document.getElementById('pdf-modal');
          const videoModal = document.getElementById('video-modal');
          const versionModal = document.getElementById('version-modal');
          const textHistoryModal = document.getElementById('text-history-modal');

          if (imageModal.classList.contains('show')) {
            closeImageModal();
          } else if (textModal.classList.contains('show')) {
            closeTextModal();
          } else if (pdfModal.classList.contains('show')) {
            closePDFModal();
          } else if (videoModal.classList.contains('show')) {
            closeVideoModal();
          } else if (versionModal.classList.contains('show')) {
            closeVersionModal();
          } else if (textHistoryModal.classList.contains('show')) {
            closeTextHistoryModal();
          }
        }
      });

      console.log('%c🚀 AnySync!',
        'color: #2563eb; font-size: 16px; font-weight: bold;');
    }

    // Detect VNC connection (heuristic)
    function isVNCConnection() {
      // Check for common VNC indicators
      const userAgent = navigator.userAgent.toLowerCase();
      const isLowBandwidth = navigator.connection && navigator.connection.downlink < 1;
      const isRemoteDesktop = userAgent.includes('rdp') || userAgent.includes('vnc') ||
        userAgent.includes('remote') || window.screen.colorDepth < 24;

      return isLowBandwidth || isRemoteDesktop;
    }

    // Enhanced file icon detection
    function getFileIcon(filename) {
      const ext = filename.split('.').pop().toLowerCase();
      const iconMap = {
        // Documents
        'pdf': 'fas fa-file-pdf',
        'doc': 'fas fa-file-word', 'docx': 'fas fa-file-word',
        'xls': 'fas fa-file-excel', 'xlsx': 'fas fa-file-excel',
        'ppt': 'fas fa-file-powerpoint', 'pptx': 'fas fa-file-powerpoint',
        'txt': 'fas fa-file-alt', 'md': 'fas fa-file-alt',

        // Images
        'jpg': 'fas fa-file-image', 'jpeg': 'fas fa-file-image',
        'png': 'fas fa-file-image', 'gif': 'fas fa-file-image',
        'svg': 'fas fa-file-image', 'webp': 'fas fa-file-image',

        // Code
        'js': 'fas fa-file-code', 'ts': 'fas fa-file-code',
        'html': 'fas fa-file-code', 'css': 'fas fa-file-code',
        'json': 'fas fa-file-code', 'xml': 'fas fa-file-code',
        'py': 'fas fa-file-code', 'java': 'fas fa-file-code',
        'cpp': 'fas fa-file-code', 'c': 'fas fa-file-code',

        // Archives
        'zip': 'fas fa-file-archive', 'rar': 'fas fa-file-archive',
        '7z': 'fas fa-file-archive', 'tar': 'fas fa-file-archive',
        'gz': 'fas fa-file-archive',

        // Media
        'mp3': 'fas fa-file-audio', 'wav': 'fas fa-file-audio',
        'mp4': 'fas fa-file-video', 'avi': 'fas fa-file-video',
        'mov': 'fas fa-file-video', 'wmv': 'fas fa-file-video'
      };

      return iconMap[ext] || 'fas fa-file';
    }

    // Update file icons and setup image thumbnails
    function updateFileIcons() {
      document.querySelectorAll('[data-filename]').forEach(item => {
        const filename = item.getAttribute('data-filename');

        // Skip files that have preview icons (image, text, or PDF)
        if (item.querySelector('.image-thumbnail') ||
          item.querySelector('.text-preview-icon') ||
          item.querySelector('.pdf-preview-icon')) {
          return; // These files already have their preview elements
        }

        const icon = item.querySelector('.file-icon i');

        // Check if this is an image file
        const isImage = isImageFile(filename);

        if (icon) {
          icon.className = getFileIcon(filename, isImage);
          if (isImage) {
            icon.parentElement.classList.add('image-icon');
          }
        }
      });

      // Setup hover functionality for image thumbnails
      setupImageThumbnails();
      setupTextPreviews();
      setupPDFPreviews();
    }

    // Helper function to check if a file is an image
    function isImageFile(filename) {
      const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.bmp', '.ico', '.tiff', '.tif'];
      const ext = filename.toLowerCase().substring(filename.lastIndexOf('.'));
      return imageExtensions.includes(ext);
    }

    // Helper function to check if a file is a PDF
    function isPDFFile(filename) {
      const ext = filename.toLowerCase().substring(filename.lastIndexOf('.'));
      return ext === '.pdf';
    }

    // Simple modal functions for image preview
    function showImageModal(imageUrl, filename) {
      console.log('Opening modal for:', imageUrl, filename);
      const modal = document.getElementById('image-modal');
      const modalImage = document.getElementById('modal-image');
      const modalFilename = document.getElementById('modal-filename');
      imagePreviewOpen = true; // mark preview as open

      modalImage.src = imageUrl;
      modalImage.alt = filename;
      modalFilename.textContent = filename;

      modal.classList.add('show');
      document.body.style.overflow = 'hidden'; // Prevent background scrolling
    }

    function closeImageModal() {
      const modal = document.getElementById('image-modal');
      modal.classList.remove('show');
      document.body.style.overflow = ''; // Restore scrolling
      imagePreviewOpen = false; // mark preview as closed
    }

    // Setup click functionality for image thumbnails
    function setupImageThumbnails() {
      document.querySelectorAll('.image-thumbnail').forEach(thumbnail => {
        // Remove existing event listeners to prevent duplicates
        const newThumbnail = thumbnail.cloneNode(true);
        thumbnail.parentNode.replaceChild(newThumbnail, thumbnail);

        console.log('Setting up thumbnail click for:', newThumbnail);

        // Add click functionality
        newThumbnail.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();

          const imageUrl = this.getAttribute('data-image-url');
          const filename = this.getAttribute('data-filename');

          console.log('Thumbnail clicked:', imageUrl, filename);

          if (imageUrl && filename) {
            showImageModal(imageUrl, filename);
          }
        });
      });
    }

    // Text preview functions
    async function showTextModal(previewUrl, filename) {
      console.log('Opening text preview for:', previewUrl, filename);

      const modal = document.getElementById('text-modal');
      const modalFilename = document.getElementById('text-modal-filename');
      const modalInfo = document.getElementById('text-modal-info');
      const modalContent = document.getElementById('text-modal-content');

      // Show modal and loading state
      modalFilename.textContent = filename;
      modalInfo.textContent = 'Loading...';
      modalContent.textContent = 'Loading file content...';
      modal.classList.add('show');
      document.body.style.overflow = 'hidden';

      try {
        const response = await fetch(previewUrl);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();

        // Update modal content
        modalInfo.textContent = `${data.extension.toUpperCase()} • ${formatFileSize(data.size)}`;
        modalContent.textContent = data.content;

        // Add language class for basic syntax highlighting
        modalContent.className = 'text-content';
        const ext = data.extension.toLowerCase();
        if (['.js', '.jsx'].includes(ext)) {
          modalContent.classList.add('language-js');
        } else if (['.html', '.htm'].includes(ext)) {
          modalContent.classList.add('language-html');
        } else if (ext === '.css') {
          modalContent.classList.add('language-css');
        } else if (ext === '.json') {
          modalContent.classList.add('language-json');
        }

      } catch (error) {
        console.error('Error loading text preview:', error);
        modalInfo.textContent = 'Error loading file';
        modalContent.textContent = `Failed to load file content: ${error.message}`;
      }
    }

    function closeTextModal() {
      const modal = document.getElementById('text-modal');
      modal.classList.remove('show');
      document.body.style.overflow = '';
    }

    // PDF Modal Functions
    function showPDFModal(pdfUrl, filename) {
      console.log('Opening PDF preview for:', pdfUrl, filename);

      const modal = document.getElementById('pdf-modal');
      const modalFilename = document.getElementById('pdf-modal-filename');
      const modalInfo = document.getElementById('pdf-modal-info');
      const modalIframe = document.getElementById('pdf-modal-iframe');

      // Show modal and loading state
      modalFilename.textContent = filename;
      modalInfo.textContent = 'Loading PDF...';
      modalIframe.src = '';
      modal.classList.add('show');
      document.body.style.overflow = 'hidden';

      // Load PDF in iframe
      modalIframe.src = pdfUrl;
      modalInfo.textContent = `PDF Document`;

      // Handle iframe load events
      modalIframe.onload = function () {
        modalInfo.textContent = `PDF Document • Ready`;
      };

      modalIframe.onerror = function () {
        modalInfo.textContent = `Error loading PDF`;
      };
    }

    function closePDFModal() {
      const modal = document.getElementById('pdf-modal');
      const modalIframe = document.getElementById('pdf-modal-iframe');
      modal.classList.remove('show');
      modalIframe.src = ''; // Stop loading PDF
      document.body.style.overflow = '';
    }

    function setupPDFPreviews() {
      document.querySelectorAll('.pdf-preview-icon').forEach(preview => {
        // Remove existing event listeners to prevent duplicates
        const newPreview = preview.cloneNode(true);
        preview.parentNode.replaceChild(newPreview, preview);

        console.log('Setting up PDF preview click for:', newPreview);

        // Add click functionality
        newPreview.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();

          const pdfUrl = this.getAttribute('data-pdf-url');
          const filename = this.getAttribute('data-filename');

          console.log('PDF preview clicked:', pdfUrl, filename);

          if (pdfUrl && filename) {
            showPDFModal(pdfUrl, filename);
          }
        });
      });
    }

    // Video Modal Functions
    function showVideoModal(videoUrl, filename) {
      console.log('Opening video preview for:', videoUrl, filename);

      const modal = document.getElementById('video-modal');
      const modalFilename = document.getElementById('video-modal-filename');
      const modalInfo = document.getElementById('video-modal-info');
      const modalPlayer = document.getElementById('video-modal-player');

      // Show modal and loading state
      modalFilename.textContent = filename;
      modalInfo.textContent = 'Loading video...';
      modalPlayer.src = '';
      modal.classList.add('show');
      document.body.style.overflow = 'hidden';

      // Load video
      modalPlayer.src = videoUrl;
      modalInfo.textContent = `Video • Ready`;

      // Handle video load events
      modalPlayer.onloadedmetadata = function () {
        const duration = Math.floor(modalPlayer.duration);
        const minutes = Math.floor(duration / 60);
        const seconds = duration % 60;
        modalInfo.textContent = `Video • ${minutes}:${seconds.toString().padStart(2, '0')}`;
      };

      modalPlayer.onerror = function () {
        modalInfo.textContent = `Error loading video`;
      };
    }

    function closeVideoModal() {
      const modal = document.getElementById('video-modal');
      const modalPlayer = document.getElementById('video-modal-player');
      modal.classList.remove('show');
      modalPlayer.pause(); // Pause video playback
      modalPlayer.src = ''; // Stop loading video
      document.body.style.overflow = '';
    }

    function setupVideoPreviews() {
      document.querySelectorAll('.video-preview-icon').forEach(preview => {
        // Remove existing event listeners to prevent duplicates
        const newPreview = preview.cloneNode(true);
        preview.parentNode.replaceChild(newPreview, preview);

        console.log('Setting up video preview click for:', newPreview);

        // Add click functionality
        newPreview.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();

          const videoUrl = this.getAttribute('data-video-url');
          const filename = this.getAttribute('data-filename');

          console.log('Video preview clicked:', videoUrl, filename);

          if (videoUrl && filename) {
            showVideoModal(videoUrl, filename);
          }
        });
      });
    }

    // Setup click functionality for text preview icons
    function setupTextPreviews() {
      document.querySelectorAll('.text-preview-icon').forEach(preview => {
        // Remove existing event listeners to prevent duplicates
        const newPreview = preview.cloneNode(true);
        preview.parentNode.replaceChild(newPreview, preview);

        console.log('Setting up text preview click for:', newPreview);

        // Add click functionality
        newPreview.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();

          const previewUrl = this.getAttribute('data-preview-url');
          const filename = this.getAttribute('data-filename');

          console.log('Text preview clicked:', previewUrl, filename);

          if (previewUrl && filename) {
            showTextModal(previewUrl, filename);
          }
        });
      });
    }

    // Clear clipboard function
    async function clearClipboard() {
      if (!CAN_EDIT) {
        showNotification('Chế độ chỉ xem: bạn không thể xoá nội dung.', 'warning');
        return;
      }
      if (textarea.value.trim()) {
        const confirmed = await showConfirm(
          'This will permanently clear all clipboard content.\n\nKhông thể hoàn tác.',
          'Clear Clipboard',
          'warning'
        );

        if (confirmed) {
          textarea.value = '';
          emitTextChange('');
          showNotification('Đã xoá toàn bộ nội dung', 'success');
        }
      }
    }

    // Simple notification system (VNC friendly - no complex animations)
    function showNotification(message, type = 'info') {
      const notification = document.createElement('div');
      notification.style.cssText = `
          position: fixed;
          top: 80px;
          right: 20px;
          z-index: 1001;
          background: var(--card-bg);
          border: 2px solid var(--primary-blue);
          color: var(--text-primary);
          padding: 12px 16px;
          border-radius: 8px;
          font-size: 14px;
          font-weight: 500;
          max-width: 300px;
          box-shadow: var(--shadow-medium);
        `;

      const colors = {
        success: 'var(--success-green)',
        error: 'var(--danger-blue)',
        warning: 'var(--warning-yellow)',
        info: 'var(--primary-blue)'
      };

      notification.style.borderColor = colors[type] || colors.info;
      notification.textContent = message;

      document.body.appendChild(notification);

      setTimeout(() => {
        if (notification.parentNode) {
          notification.parentNode.removeChild(notification);
        }
      }, 3000);
    }

    // Update file counts
    function updateFileCounts() {
      const count = document.querySelectorAll('.file-item[data-filename]').length;
      if (fileCount) fileCount.textContent = count;
      if (sidebarRailCount) sidebarRailCount.textContent = count;
      if (filesCount) filesCount.textContent = count;
    }

    // Handle page unload/close - cancel active uploads
    window.addEventListener('beforeunload', function (event) {
      if (activeUploads.size > 0) {
        // Cancel all active uploads
        activeUploads.forEach(uploadId => {
          canceledUploads.add(uploadId); // Mark as canceled
          // Use sendBeacon for reliable delivery during page unload
          navigator.sendBeacon(`/upload/cancel/${uploadId}`);
        });

        // Optional: Show a warning if user tries to leave during upload
        event.preventDefault();
        event.returnValue = 'Đang tải tệp lên. Bạn có chắc muốn rời trang?';
        return event.returnValue;
      }
    });

    // Handle visibility change (tab switch, minimize)
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && activeUploads.size > 0) {
        console.log('Page hidden with active uploads, monitoring for cleanup...');

        // Start a timer to cancel uploads if page stays hidden too long
        setTimeout(() => {
          if (document.hidden && activeUploads.size > 0) {
            console.log('Page still hidden after 5 minutes, canceling uploads...');
            activeUploads.forEach(uploadId => {
              canceledUploads.add(uploadId); // Mark as canceled
              fetch(`/upload/cancel/${uploadId}`, { method: 'DELETE' })
                .catch(err => console.log('Failed to cancel upload:', err));
            });
          }
        }, 5 * 60 * 1000); // 5 minutes
      }
    });

    // Track the last text we received from the server to detect local changes
    let lastServerText = null;

    function switchEditorTab(tabId) {
      if (!tabId || tabId === activeTabId) return;
      activeTabId = tabId;
      isDataLoading = true;
      lastServerText = null;
      textarea.value = '';
      updateTextareaState();
      localVersionControl = new LocalVersionControl(`${environmentName}_${activeTabId}`);

      const url = new URL(window.location.href);
      url.searchParams.set('tab', activeTabId);
      window.history.replaceState(null, '', url);

      joinCurrentTab();
    }
    window.switchEditorTab = switchEditorTab;

    socket.on('tabsUpdate', (payload) => {
      window.dispatchEvent(new CustomEvent('anySyncTabs', { detail: payload || {} }));
    });

    // The server falls back to the first tab when the URL points at a deleted
    // tab; adopt its choice before the matching textUpdate arrives.
    socket.on('accessInfo', (info) => {
      if (!info || !Array.isArray(info.tabs) || !info.activeTab) return;
      if (info.tabs.some((tab) => tab.id === activeTabId)) return;
      activeTabId = info.activeTab;
      isDataLoading = true;
      lastServerText = null;
      textarea.value = '';
      updateTextareaState();
      localVersionControl = new LocalVersionControl(`${environmentName}_${activeTabId}`);
      const url = new URL(window.location.href);
      url.searchParams.set('tab', activeTabId);
      window.history.replaceState(null, '', url);
    });

    // Socket event handlers
    socket.on("textUpdate", (payload) => {
      let text = payload;
      if (payload && typeof payload === 'object') {
        if (payload.tab && payload.tab !== activeTabId) return;
        text = payload.text ?? '';
      }
      // If this is the first update (initial load)
      if (lastServerText === null) {
        lastServerText = text;

        // If we have local content that differs from server (e.g. typed while offline)
        // and we are not in the initial loading state (meaning we had a session going)
        if (!isDataLoading && textarea.value !== text) {
          if (!CAN_EDIT) {
            // Read-only participants must accept the server text as-is.
            textarea.value = text;
            lastServerText = text;
          } else {
            console.log("Conflict detected on reconnect. Sending local changes.");
            // We have local changes that haven't been synced.
            // Send our local version to the server instead of overwriting it.
            emitTextChange(textarea.value);
            // Update lastServerText to match our local version, assuming server will accept it
            lastServerText = textarea.value;
            return;
          }
        }

        // Otherwise, it's a fresh load or we are in sync, so accept server text
        if (textarea.value !== text) {
          textarea.value = text;
        }
      } else {
        // Subsequent updates
        if (textarea.value === lastServerText) {
          // User hasn't changed anything since last update. Safe to apply.
          textarea.value = text;
          lastServerText = text;

          // Subtle visual feedback without complex animations
          textarea.style.borderLeft = '3px solid var(--primary-blue)';
          setTimeout(() => {
            textarea.style.borderLeft = '';
          }, 1000);
        } else if (text !== textarea.value) {
          if (!CAN_EDIT) {
            // Read-only: discard the local copy, keep the server's version.
            textarea.value = text;
            lastServerText = text;
          } else {
            // User has changed something locally that hasn't been synced yet.
            // Conflict: Server has 'text', we have 'textarea.value'.
            // We prioritize local changes to prevent data loss.
            console.log("Incoming update ignored due to local changes. Resyncing.");
            emitTextChange(textarea.value);
            lastServerText = textarea.value;
            return;
          }
        } else {
          // Text matches, we are in sync.
          lastServerText = text;
        }
      }

      // Initialize local version control with current text if not already initialized
      if (localVersionControl.versions.length === 0) {
        localVersionControl.initialize(text);
      }
      // Mark data as loaded
      isDataLoading = false;
      updateTextareaState();
    });

    socket.on("userConnected", (data) => {
      connectedUsers = data.userCount || connectedUsers + 1;
      if (usersCount) usersCount.textContent = connectedUsers;
      showNotification(`👋 Người dùng đã tham gia (${connectedUsers})`, 'info');
    });

    socket.on("userDisconnected", (data) => {
      connectedUsers = data.userCount || Math.max(1, connectedUsers - 1);
      if (usersCount) usersCount.textContent = connectedUsers;
      showNotification(`👋 Người dùng đã rời đi (${connectedUsers})`, 'info');
    });

    // Real-time input handling - no debounce for instant synchronization
    textarea.addEventListener("input", () => {
      if (!CAN_EDIT) return;
      emitTextChange(textarea.value);
      // Schedule auto-save to local storage (debounced)
      localVersionControl.scheduleAutoSave(textarea.value);
    });

    socket.on("fileUpdate", () => {
      updateFileList();
    });

    function updateFileList() {
      // Use the new API to get detailed file information including versions
      fetch(`${environmentPath}/files?json=true&versions=true`)
        .then((response) => response.json())
        .then((files) => {
          renderFileList(files);
          attachDeleteEventListeners();
          updateFileIcons();
          setupImageThumbnails();
          setupTextPreviews();
          setupPDFPreviews();
          setupVideoPreviews();
          updateFileCounts();
        })
        .catch((error) => {
          console.error('Error updating file list:', error);
          showNotification('Không cập nhật được danh sách tệp', 'error');

          // Fallback to HTML method
          fetch(window.location.pathname)
            .then((response) => response.text())
            .then((html) => {
              const parser = new DOMParser();
              const doc = parser.parseFromString(html, "text/html");
              const newFileList = doc.getElementById("file-list");
              if (newFileList) {
                fileList.innerHTML = newFileList.innerHTML;
                attachDeleteEventListeners();
                updateFileIcons();
                setupImageThumbnails();
                setupTextPreviews();
                setupPDFPreviews();
                setupVideoPreviews();
                updateFileCounts();
              }
            })
            .catch(() => {
              showNotification('Không cập nhật được danh sách tệp', 'error');
            });
        });
    }

    function renderFileList(files) {
      if (files.length === 0) {
        fileList.innerHTML = `
            <div style="text-align: center; padding: 40px 20px; color: var(--text-muted);">
              <i class="fas fa-folder-open" style="font-size: 48px; margin-bottom: 15px; display: block; opacity: 0.5;"></i>
              <p>Chưa có tệp nào</p>
              <p style="font-size: 12px; margin-top: 8px;">💡 Dán ảnh bằng Ctrl+V</p>
            </div>
          `;
        return;
      }

      // Sort files by upload date (most recent first).
      // Prefer currentVersion.uploadedAt, fallback to file.lastModified, otherwise epoch.
      const sortedFiles = [...files].sort((a, b) => {
        const getDate = (f) => {
          if (f && f.currentVersion && f.currentVersion.uploadedAt) {
            const d = new Date(f.currentVersion.uploadedAt);
            if (!isNaN(d)) return d;
          }
          if (f && f.lastModified) {
            const d2 = new Date(f.lastModified);
            if (!isNaN(d2)) return d2;
          }
          return new Date(0);
        };

        return getDate(b) - getDate(a); // newest first
      });

      const fileItems = sortedFiles.map(file => {
        const fileName = file.originalFileName;
        const escapedFileName = escapeHtml(fileName);
        const displayFileName = shortenFileName(fileName);
        const escapedDisplayFileName = escapeHtml(displayFileName);
        const isImage = file.isImageFile;
        const isText = file.isTextFile;
        // Check isPDFFile property first, then fall back to file extension check for older files
        const isPDF = file.isPDFFile || (fileName && fileName.toLowerCase().endsWith('.pdf'));
        // Check isVideoFile property
        const isVideo = file.isVideoFile;
        const totalVersions = file.totalVersions;
        const hasMultipleVersions = totalVersions > 1;

        // Determine display upload date (prefer currentVersion.uploadedAt, fallback to lastModified)
        let displayDateRaw = null;
        if (file && file.currentVersion && file.currentVersion.uploadedAt) {
          displayDateRaw = file.currentVersion.uploadedAt;
        } else if (file && file.lastModified) {
          displayDateRaw = file.lastModified;
        }
        // Restore previous compact local date + hour:minute format
        let uploadDate = 'Unknown';
        if (displayDateRaw) {
          const d = new Date(displayDateRaw);
          uploadDate = d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }

        // Determine file size (prefer currentVersion.fileSize, fallback to size)
        const sizeBytes = (file && file.currentVersion && typeof file.currentVersion.fileSize === 'number')
          ? file.currentVersion.fileSize
          : (file && typeof file.size === 'number' ? file.size : 0);
        const fileSize = sizeBytes ? formatFileSize(sizeBytes) : '';

        return `
            <div class="file-item ${isImage ? 'has-image' : ''} ${isText ? 'has-text' : ''} ${isPDF ? 'has-pdf' : ''} ${isVideo ? 'has-video' : ''} ${hasMultipleVersions ? 'has-versions' : ''}" 
                 data-filename="${escapedFileName}" 
                 data-versions="${totalVersions}">
              <div class="file-info">
                ${isImage ? `
                  <div class="image-thumbnail" 
                       data-image-url="${environmentPath}/files/${escapedFileName}"
                       data-filename="${escapedFileName}">
                    <img src="${environmentPath}/files/${escapedFileName}" 
                         alt="${escapedFileName}" 
                         class="thumbnail-img"
                         loading="lazy" />
                    <div class="image-overlay">
                      <i class="fas fa-search-plus"></i>
                    </div>
                  </div>
                ` : isText ? `
                  <div class="text-preview-icon" 
                       data-preview-url="${environmentPath}/files/${escapedFileName}/preview"
                       data-filename="${escapedFileName}">
                    <div class="text-icon">
                      <i class="fas fa-file-alt"></i>
                    </div>
                    <div class="text-overlay">
                      <i class="fas fa-eye"></i>
                    </div>
                  </div>
                ` : isPDF ? `
                  <div class="pdf-preview-icon" 
                       data-pdf-url="${environmentPath}/files/${escapedFileName}/pdf-preview"
                       data-filename="${escapedFileName}">
                    <div class="pdf-icon-text">PDF</div>
                    <div class="pdf-overlay">
                      <i class="fas fa-eye"></i>
                    </div>
                  </div>
                ` : isVideo ? `
                  <div class="video-preview-icon" 
                       data-video-url="${environmentPath}/files/${escapedFileName}"
                       data-filename="${escapedFileName}">
                    <div class="video-icon-text">▶</div>
                    <div class="video-overlay">
                      <i class="fas fa-play"></i>
                    </div>
                  </div>
                ` : `
                  <div class="file-icon">
                    <i class="fas fa-file" id="file-icon-${fileName.replace(/[^a-zA-Z0-9]/g, '')}"></i>
                  </div>
                `}
                <div class="file-details">
                  <a href="${environmentPath}/files/${escapedFileName}"
                     download
                     class="file-name"
                     title="${escapedFileName}">
                    ${escapedDisplayFileName}
                  </a>
                  <div class="file-metadata">
                    <span class="file-date" title="${uploadDate}">
                      <i class="fas fa-clock"></i>
                      ${uploadDate}
                    </span>
                    ${fileSize ? `<span class="file-size">${fileSize}</span>` : ''}
                  </div>
                  ${hasMultipleVersions ? `
                    <div class="version-info">
                      <i class="fas fa-history"></i>
                      <span class="version-count">${totalVersions} phiên bản</span>
                      <button class="btn-versions" onclick="showVersions('${escapedFileName}')" title="Xem tất cả phiên bản">
                        <i class="fas fa-chevron-down"></i>
                      </button>
                    </div>
                  ` : ''}
                </div>
              </div>
              <div class="file-actions">
                ${CAN_EDIT && hasMultipleVersions ? `
                  <button type="button"
                          class="versions-button btn btn-secondary"
                          title="Quản lý phiên bản"
                          onclick="showVersions('${escapedFileName}')">
                    <i class="fas fa-history"></i>
                  </button>
                ` : ''}
                <a href="${environmentPath}/files/${escapedFileName}"
                   download
                   class="download-button"
                   title="Tải xuống"
                   aria-label="Tải xuống ${escapedFileName}">
                  <i class="fas fa-download"></i>
                </a>
                ${CAN_EDIT ? `
                  <button type="button"
                          class="delete-button btn btn-danger"
                          title="Xoá tệp">
                    <i class="fas fa-trash"></i>
                  </button>
                ` : ''}
              </div>
            </div>
          `;
      }).join('');

      fileList.innerHTML = fileItems;
    }

    // Prevent accidental form submission (no submit button now)
    if (uploadForm) {
      uploadForm.addEventListener("submit", (event) => {
        event.preventDefault();
      });
    }

    // Auto-upload on file selection (viewers have no upload UI)
    if (fileInput) {
      fileInput.addEventListener('change', function (e) {
        const files = e.target.files;
        if (files.length > 0) {
          const fileNames = Array.from(files).map(f => f.name);
          const displayNames = fileNames.length > 3
            ? fileNames.slice(0, 3).join(', ') + ` and ${fileNames.length - 3} more`
            : fileNames.join(', ');
          showNotification(`📁 Đang tải lên: ${displayNames}`, 'info');

          // Automatically upload selected files
          uploadFiles(files);
          fileInput.value = ''; // Clear input after upload
        }
      });
    }

    // Enhanced drag and drop with better visual feedback
    let dragCounter = 0;

    document.addEventListener("dragenter", (event) => {
      event.preventDefault();
      if (!CAN_UPLOAD || !dropZone) return;
      // If the image preview is open, ignore drag events to avoid accidental duplicate uploads
      if (imagePreviewOpen) return;
      if (event.dataTransfer.items && event.dataTransfer.items[0].kind === "file") {
        dragCounter++;
        dropZone.style.display = "flex";

        // Add visual feedback to upload area
        const uploadArea = document.querySelector('.upload-area');
        if (uploadArea) {
          uploadArea.classList.add('dragover');
        }
      }
    });

    document.addEventListener("dragleave", (event) => {
      event.preventDefault();
      if (!CAN_UPLOAD || !dropZone) return;
      if (event.dataTransfer.items && event.dataTransfer.items[0].kind === "file") {
        dragCounter--;
        if (dragCounter === 0) {
          dropZone.style.display = "none";

          // Remove visual feedback
          const uploadArea = document.querySelector('.upload-area');
          if (uploadArea) {
            uploadArea.classList.remove('dragover');
          }
        }
      }
    });

    document.addEventListener("drop", (event) => {
      event.preventDefault();
      if (!CAN_UPLOAD || !dropZone) return;
      dropZone.style.display = "none";
      dragCounter = 0;
      const files = event.dataTransfer.files;
      // Prevent uploading while the image preview modal is open (user might be dragging the previewed image)
      if (imagePreviewOpen) {
        console.log('Drop ignored because image preview modal is open.');
        return; // Simply ignore to avoid creating new versions accidentally
      }

      // Remove visual feedback
      const uploadArea = document.querySelector('.upload-area');
      if (uploadArea) {
        uploadArea.classList.remove('dragover');
      }

      if (files.length > 0) {
        uploadFiles(files);
      }
    });

    window.addEventListener("dragleave", (event) => {
      if (event.clientX === 0 && event.clientY === 0) {
        dropZone.style.display = "none";
        dragCounter = 0;
      }
    });

    document.addEventListener("dragover", (event) => {
      event.preventDefault();
      if (imagePreviewOpen) {
        // Do not show drop zone while preview is open
        dropZone.style.display = 'none';
      }
    });

    textarea.addEventListener("dragover", (event) => {
      event.stopPropagation();
    });

    textarea.addEventListener("drop", (event) => {
      event.stopPropagation();
    });

    function formatFileSize(bytes) {
      if (bytes === 0) return '0 Bytes';
      const k = 1024;
      const sizes = ['Bytes', 'KB', 'MB', 'GB'];
      const i = Math.floor(Math.log(bytes) / Math.log(k));
      return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    function formatDate(dateString) {
      const date = new Date(dateString);
      const now = new Date();
      const diffMs = now - date;
      const diffMins = Math.floor(diffMs / (1000 * 60));
      const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
      const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

      if (diffMins < 1) {
        return 'Vừa xong';
      } else if (diffMins < 60) {
        return `${diffMins} phút trước`;
      } else if (diffHours < 24) {
        return `${diffHours} giờ trước`;
      } else if (diffDays < 7) {
        return `${diffDays} ngày trước`;
      } else {
        return date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      }
    }

    function formatDateFull(dateString) {
      const date = new Date(dateString);
      // Format: "September 26, 2025 at 2:09:22 PM"
      const options = {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true
      };
      return date.toLocaleDateString('en-US', options);
    }

    function formatDateExact(dateString) {
      const date = new Date(dateString);
      // Format: "2025-09-26 14:09:22"
      return date.getFullYear() + '-' +
        String(date.getMonth() + 1).padStart(2, '0') + '-' +
        String(date.getDate()).padStart(2, '0') + ' ' +
        String(date.getHours()).padStart(2, '0') + ':' +
        String(date.getMinutes()).padStart(2, '0') + ':' +
        String(date.getSeconds()).padStart(2, '0');
    }

    // Version Management Functions
    async function showVersions(fileName) {
      try {
        const response = await fetch(`${environmentPath}/files/${fileName}/versions`);
        if (!response.ok) {
          throw new Error('Không tải được phiên bản');
        }

        const versionData = await response.json();
        const modal = document.getElementById('version-modal');
        const title = document.getElementById('version-modal-title');
        const versionList = document.getElementById('version-list');

        title.innerHTML = `
            <i class="fas fa-history"></i>
            Phiên bản của "${escapeHtml(fileName)}"
          `;

        const versionsHtml = versionData.versions.map(version => {
          const isCurrentVersion = version.versionId === versionData.currentVersion.versionId;
          const escapedFileName = escapeHtml(fileName);
          const escapedVersionId = escapeHtml(version.versionId);
          return `
              <div class="version-item ${isCurrentVersion ? 'current' : ''}">
                <div class="version-details">
                  <div class="version-id">
                    ${escapedVersionId}
                    ${isCurrentVersion ? '<span class="current-badge">Hiện tại</span>' : ''}
                  </div>
                  <div class="version-date">
                    <i class="fas fa-calendar-alt"></i>
                    ${formatDateExact(version.uploadedAt)}
                  </div>
                  <div class="version-date-relative">${formatDate(version.uploadedAt)}</div>
                  <div class="version-size">
                    <i class="fas fa-file"></i>
                    ${formatFileSize(version.fileSize)}
                  </div>
                </div>
                <div class="version-actions">
                  <button class="version-btn" onclick="downloadVersion('${escapedFileName}', '${escapedVersionId}')" title="Tải phiên bản này">
                    <i class="fas fa-download"></i>
                    Tải xuống
                  </button>
                  ${!isCurrentVersion && CAN_EDIT ? `
                    <button class="version-btn primary" onclick="promoteVersion('${escapedFileName}', '${escapedVersionId}')" title="Đặt làm phiên bản hiện tại">
                      <i class="fas fa-arrow-up"></i>
                      Đặt làm hiện tại
                    </button>
                  ` : ''}
                  ${CAN_EDIT ? `
                  <button class="version-btn danger" onclick="deleteVersion('${escapedFileName}', '${escapedVersionId}', ${isCurrentVersion})" title="Xoá phiên bản này">
                    <i class="fas fa-trash"></i>
                    Xoá
                  </button>
                  ` : ''}
                </div>
              </div>
            `;
        }).join('');

        versionList.innerHTML = versionsHtml;
        modal.classList.add('show');
        document.body.style.overflow = 'hidden';

      } catch (error) {
        console.error('Error loading versions:', error);
        showNotification('Không tải được phiên bản tệp', 'error');
      }
    }

    function closeVersionModal() {
      const modal = document.getElementById('version-modal');
      modal.classList.remove('show');
      document.body.style.overflow = '';
    }

    function downloadVersion(fileName, versionId) {
      const url = `${environmentPath}/files/${fileName}?version=${versionId}`;
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    async function promoteVersion(fileName, versionId) {
      const confirmed = await showConfirm(
        `Make this version of "${fileName}" the current version?\n\nThe current version will be moved to version history.`,
        'Promote Version',
        'info'
      );

      if (confirmed) {
        try {
          const response = await fetch(`${environmentPath}/files/${fileName}/versions/${versionId}/promote`, {
            method: 'PUT'
          });

          if (response.ok) {
            showNotification('Đã đặt làm phiên bản hiện tại', 'success');
            updateFileList();
            closeVersionModal();
            socket.emit('fileUpdate');
          } else {
            const error = await response.json();
            throw new Error(error.error || 'Failed to promote version');
          }
        } catch (error) {
          console.error('Error promoting version:', error);
          showNotification('Không đặt được phiên bản: ' + error.message, 'error');
        }
      }
    }

    async function deleteVersion(fileName, versionId, isCurrentVersion) {
      const message = isCurrentVersion
        ? `Xoá phiên bản hiện tại của "${fileName}"?\n\nPhiên bản gần nhất tiếp theo sẽ trở thành phiên bản hiện tại.`
        : `Xoá phiên bản này của "${fileName}"?\n\nKhông thể hoàn tác.`;

      const confirmed = await showConfirm(message, 'Xoá phiên bản', 'danger');

      if (confirmed) {
        try {
          const response = await fetch(`${environmentPath}/files/${fileName}?version=${versionId}`, {
            method: 'DELETE'
          });

          if (response.ok) {
            const responseText = await response.text();
            if (responseText.includes('completely deleted')) {
              showNotification('Đã xoá tệp và toàn bộ phiên bản', 'success');
              closeVersionModal();
            } else {
              showNotification('Đã xoá phiên bản', 'success');
              showVersions(fileName); // Refresh the version modal
            }
            updateFileList();
            socket.emit('fileUpdate');
          } else {
            throw new Error('Failed to delete version');
          }
        } catch (error) {
          console.error('Error deleting version:', error);
          showNotification('Không xoá được phiên bản: ' + error.message, 'error');
        }
      }
    }

    // Function to cancel all active uploads
    async function cancelAllUploads() {
      if (activeUploads.size === 0) {
        showNotification('Không có tệp nào đang tải lên.', 'info');
        return;
      }

      const uploadCount = activeUploads.size;
      const confirmed = await showConfirm(
        `This will cancel ${uploadCount} active upload${uploadCount !== 1 ? 's' : ''}.\n\nFiles will be cleaned up automatically.`,
        'Cancel Uploads',
        'warning'
      );

      if (confirmed) {
        console.log(`Canceling ${uploadCount} active uploads...`);

        // Mark all active uploads as canceled BEFORE making server calls
        activeUploads.forEach((uploadId) => {
          canceledUploads.add(uploadId);
        });

        activeUploads.forEach(async (uploadId) => {
          try {
            await fetch(`${environmentPath}/upload/cancel/${uploadId}`, { method: 'DELETE' });
            console.log(`Canceled upload: ${uploadId}`);
          } catch (error) {
            console.error(`Failed to cancel upload ${uploadId}:`, error);
          }
        });

        activeUploads.clear();

        // Hide progress bars and show cancellation message
        progressContainer.style.display = "none";
        overallProgressBar.style.width = "0%";
        overallPercentage.textContent = "0%";
        chunkProgressBar.style.width = "0%";
        chunkPercentage.textContent = "0%";
        chunkProgressSection.style.display = "none";

        showNotification('Đã huỷ tải lên. Tệp sẽ được dọn dẹp.', 'success');
      }
    }

    function uploadFiles(files) {
      if (!CAN_EDIT && !CAN_UPLOAD) {
        showNotification('Chế độ chỉ xem: bạn không thể tải tệp lên.', 'warning');
        return;
      }
      if (!IS_AUTHENTICATED) {
        const tooLarge = Array.from(files).find((file) => file.size >= GUEST_UPLOAD_LIMIT);
        if (tooLarge) {
          showNotification(
            `❌ ${tooLarge.name} vượt quá 50MB. Khách chưa đăng nhập chỉ được tải tệp dưới 50MB.`,
            'error'
          );
          return;
        }
      }
      // Check if any files are larger than 45MB (leaving buffer for Cloudflare's 50MB limit)
      const CHUNK_SIZE = 45 * 1024 * 1024; // 45MB chunks
      let hasLargeFiles = false;

      for (let file of files) {
        if (file.size > CHUNK_SIZE) {
          hasLargeFiles = true;
          break;
        }
      }

      if (hasLargeFiles) {
        uploadLargeFiles(files);
      } else {
        uploadSmallFiles(files);
      }
    }

    // Enhanced upload functions with better UX
    function uploadSmallFiles(files) {
      const formData = new FormData();
      let totalSize = 0;

      for (let i = 0; i < files.length; i++) {
        formData.append('files', files[i]);
        totalSize += files[i].size;
      }

      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${environmentPath}/upload`, true);
      if (SHARE_TOKEN) xhr.setRequestHeader('X-Share-Token', SHARE_TOKEN);

      xhr.upload.onprogress = function (event) {
        if (event.lengthComputable) {
          const percentComplete = (event.loaded / event.total) * 100;
          overallProgressBar.style.width = percentComplete + "%";
          overallPercentage.textContent = Math.round(percentComplete) + "%";
        }
      };

      xhr.onloadstart = function () {
        progressContainer.style.display = "block";
        progressText.innerHTML = `
            <i class="fas fa-upload" style="margin-right: 8px;"></i>
            Đang tải ${files.length} tệp (${formatFileSize(totalSize)})...
          `;
        chunkProgressSection.style.display = "none";
      };

      xhr.onload = function () {
        if (xhr.status === 200) {
          progressText.innerHTML = `
              <i class="fas fa-check-circle" style="margin-right: 8px; color: var(--success-green);"></i>
              Tải lên hoàn tất!
            `;
          overallProgressBar.classList.add('success');
          showNotification('Đã tải tệp lên thành công!', 'success');
        } else {
          progressText.innerHTML = `
              <i class="fas fa-exclamation-circle" style="margin-right: 8px; color: var(--danger-red);"></i>
              Upload failed!
            `;
          showNotification('Tải lên thất bại. Vui lòng thử lại.', 'error');
        }
      };

      xhr.onerror = function () {
        progressText.innerHTML = `
            <i class="fas fa-exclamation-triangle" style="margin-right: 8px; color: var(--warning-yellow);"></i>
            Lỗi kết nối khi tải lên!
          `;
        showNotification('Lỗi kết nối! Kiểm tra mạng của bạn.', 'error');
      };

      xhr.onloadend = function () {
        setTimeout(() => {
          progressContainer.style.display = "none";
          overallProgressBar.style.width = "0%";
          overallPercentage.textContent = "0%";
          progressText.textContent = "";
          overallProgressBar.classList.remove('success');
        }, 2000);
        socket.emit("fileUpdate");
      };

      xhr.send(formData);
    }

    async function uploadLargeFiles(files) {
      const CHUNK_SIZE = 45 * 1024 * 1024; // 45MB chunks
      progressContainer.style.display = "block";
      chunkProgressSection.style.display = "block";

      try {
        let totalProgress = 0;
        const totalFiles = files.length;

        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const fileProgress = `Tệp ${i + 1}/${totalFiles}: `;

          if (file.size > CHUNK_SIZE) {
            progressText.textContent = `${fileProgress}Đang tải "${file.name}" (${formatFileSize(file.size)})`;
            await uploadFileInChunks(file, CHUNK_SIZE, i, totalFiles);
          } else {
            progressText.textContent = `${fileProgress}Đang tải "${file.name}" (${formatFileSize(file.size)})`;
            chunkProgressSection.style.display = "none";
            await uploadSingleFile(file);

            // Update overall progress for small files
            totalProgress = ((i + 1) / totalFiles) * 100;
            overallProgressBar.style.width = totalProgress + "%";
            overallPercentage.textContent = Math.round(totalProgress) + "%";
          }
        }

        progressText.textContent = "✅ Đã tải lên tất cả tệp!";
        overallProgressBar.style.width = "100%";
        overallPercentage.textContent = "100%";
        chunkProgressSection.style.display = "none";

        setTimeout(() => {
          progressText.textContent = "";
        }, 2000);
      } catch (error) {
        console.error('Upload failed:', error);

        // Check if this is a cancellation error - if so, don't show ugly alert
        const isCancellationError = error.message && (
          error.message.includes('Upload was canceled by user') ||
          error.message.includes('Upload session not found') ||
          error.message.includes('canceled') ||
          (error.message.includes('Failed to upload chunk') && activeUploads.size === 0) // Chunk failure after cancellation
        );

        // Only show alert if this is NOT a cancellation-related error
        if (!isCancellationError) {
          progressText.textContent = "❌ Upload failed!";
          chunkProgressSection.style.display = "none";

          // Cancel any active uploads on error
          activeUploads.forEach(uploadId => {
            fetch(`/upload/cancel/${uploadId}`, { method: 'DELETE' })
              .catch(err => console.log('Failed to cancel upload after error:', err));
          });
          activeUploads.clear();

          showNotification('Tải lên thất bại: ' + error.message, 'error');
          setTimeout(() => {
            progressText.textContent = "";
          }, 3000);
        } else {
          // This was a cancellation - just clean up silently
          console.log('Đã huỷ tải lên by user, cleaning up silently...');
          progressText.textContent = "Đã huỷ tải lên";
          chunkProgressSection.style.display = "none";
          setTimeout(() => {
            progressText.textContent = "";
          }, 1000);
        }
      } finally {
        setTimeout(() => {
          progressContainer.style.display = "none";
          overallProgressBar.style.width = "0%";
          overallPercentage.textContent = "0%";
          chunkProgressBar.style.width = "0%";
          chunkPercentage.textContent = "0%";
        }, 2000);
        socket.emit("fileUpdate");
      }
    }

    async function uploadSingleFile(file) {
      const formData = new FormData();
      formData.append('files', file);

      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `${environmentPath}/upload`, true);
      if (SHARE_TOKEN) xhr.setRequestHeader('X-Share-Token', SHARE_TOKEN);

        xhr.onload = function () {
          if (xhr.status === 200) {
            resolve();
          } else {
            reject(new Error(`Failed to upload ${file.name}`));
          }
        };

        xhr.onerror = function () {
          reject(new Error(`Network error uploading ${file.name}`));
        };

        xhr.send(formData);
      });
    }

    async function uploadFileInChunks(file, chunkSize, fileIndex, totalFiles) {
      const totalChunks = Math.ceil(file.size / chunkSize);

      // Initiate upload session
      const initResponse = await fetch(`${environmentPath}/upload/initiate`, {
        method: 'POST',
        headers: shareHeaders({
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({
          fileName: file.name,
          fileSize: file.size,
          totalChunks: totalChunks
        })
      });

      if (!initResponse.ok) {
        const errorText = await initResponse.text();
        console.error('Initiate upload error:', errorText);
        throw new Error(`Failed to initiate upload for ${file.name}: ${errorText}`);
      }

      const { uploadId } = await initResponse.json();

      // Track this upload for cleanup
      activeUploads.add(uploadId);

      // Upload chunks sequentially with progress tracking
      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        // Check if upload has been canceled before processing each chunk
        if (canceledUploads.has(uploadId)) {
          console.log(`Upload ${uploadId} was canceled, stopping chunk upload at ${chunkIndex}/${totalChunks}`);
          throw new Error('Upload was canceled by user');
        }

        const start = chunkIndex * chunkSize;
        const end = Math.min(start + chunkSize, file.size);
        const chunk = file.slice(start, end);

        // Update chunk progress info
        chunkLabel.textContent = `Chunk ${chunkIndex + 1} of ${totalChunks} (${formatFileSize(chunk.size)})`;
        chunkProgressBar.style.width = "0%";
        chunkPercentage.textContent = "0%";

        const formData = new FormData();
        formData.append('uploadId', uploadId);
        formData.append('chunkIndex', chunkIndex);
        formData.append('chunk', chunk);

        // Create XMLHttpRequest for progress tracking
        await new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest();

          xhr.upload.onprogress = function (event) {
            if (event.lengthComputable) {
              const chunkProgress = (event.loaded / event.total) * 100;
              chunkProgressBar.style.width = chunkProgress + "%";
              chunkPercentage.textContent = Math.round(chunkProgress) + "%";

              // Calculate overall progress
              const completedChunks = chunkIndex;
              const currentChunkProgress = chunkProgress / 100;
              const fileProgress = (completedChunks + currentChunkProgress) / totalChunks;
              const totalProgress = ((fileIndex + fileProgress) / totalFiles) * 100;

              overallProgressBar.style.width = totalProgress + "%";
              overallPercentage.textContent = Math.round(totalProgress) + "%";
            }
          };

          xhr.onload = function () {
            if (xhr.status === 200) {
              // Chunk upload completed
              chunkProgressBar.style.width = "100%";
              chunkPercentage.textContent = "100%";
              resolve();
            } else {
              reject(new Error(`Failed to upload chunk ${chunkIndex + 1}/${totalChunks} for ${file.name}`));
            }
          };

          xhr.onerror = function () {
            reject(new Error(`Network error uploading chunk ${chunkIndex + 1}/${totalChunks} for ${file.name}`));
          };

          xhr.open('POST', `${environmentPath}/upload/chunk`);
          if (SHARE_TOKEN) xhr.setRequestHeader('X-Share-Token', SHARE_TOKEN);
          xhr.send(formData);
        });

        // Brief pause between chunks for better visual feedback
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      // Complete upload
      progressText.textContent = progressText.textContent.replace(/Đang tải/, 'Đang hoàn tất');
      chunkLabel.textContent = "Combining chunks...";
      chunkProgressBar.style.width = "100%";
      chunkPercentage.textContent = "100%";

      const completeResponse = await fetch(`${environmentPath}/upload/complete`, {
        method: 'POST',
        headers: shareHeaders({
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({ uploadId })
      });

      if (!completeResponse.ok) {
        const errorText = await completeResponse.text();
        console.error('Complete upload error:', errorText);
        throw new Error(`Failed to complete upload for ${file.name}: ${errorText}`);
      }

      // Remove from active uploads when completed successfully
      activeUploads.delete(uploadId);
      canceledUploads.delete(uploadId); // Also clean up cancellation tracking

      // Force a file update to refresh the list
      socket.emit("fileUpdate");
    }

    // Enhanced delete event listeners with better UX
    // Handler function for delete button clicks
    async function handleDeleteClick(e) {
      e.preventDefault();
      e.stopPropagation();

      const button = e.currentTarget;
      const fileItem = button.closest("[data-filename]");
      const filename = fileItem.getAttribute("data-filename");

      // Skip confirmation if Alt key is pressed
      const confirmed = e.altKey ? true : await showConfirm(
        `Thao tác này sẽ xoá vĩnh viễn "${filename}".\n\nKhông thể hoàn tác.`,
        'Xoá tệp',
        'danger'
      );

      if (confirmed) {
        // Show loading state
        const originalHTML = button.innerHTML;
        button.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
        button.disabled = true;

        fetch(`${environmentPath}/files/${encodeURIComponent(filename)}`, {
          method: "DELETE",
        })
          .then((response) => {
            if (response.ok) {
              // Simple fade out for VNC compatibility
              fileItem.style.opacity = '0.3';
              setTimeout(() => {
                fileItem.remove();
                updateFileCounts();
              }, 300);

              socket.emit("fileUpdate");
              showNotification(`Đã xoá "${filename}"`, 'success');
            } else {
              button.innerHTML = originalHTML;
              button.disabled = false;
              showNotification(`Không xoá được "${filename}"`, 'error');
            }
          })
          .catch((error) => {
            console.error("Delete error:", error);
            button.innerHTML = originalHTML;
            button.disabled = false;
            showNotification(`Lỗi khi xoá "${filename}"`, 'error');
          });
      }
    }

    function attachDeleteEventListeners() {
      const deleteButtons = document.querySelectorAll(".delete-button");
      deleteButtons.forEach((button) => {
        // Remove any existing listener first to prevent duplicates
        button.removeEventListener("click", handleDeleteClick);
        // Add the listener
        button.addEventListener("click", handleDeleteClick);
      });
    }

    // Sidebar Collapse & Toggle System functions
    function defaultSidebarWidth() {
      return `${Math.max(240, Math.round(window.innerWidth * 0.15))}px`;
    }

    function syncSidebarWidthVar() {
      // Keep the last expanded width so reopening restores it.
      if (document.body.classList.contains('sidebar-collapsed')) return;
      const width = Math.round(sidebar.getBoundingClientRect().width);
      if (width < 40) return;
      document.documentElement.style.setProperty('--sidebar-current-width', `${width}px`);
    }

    // The sidebar can shrink because of flex layout or late font/style changes,
    // so keep the toggle bar tied to the real rendered width.
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(syncSidebarWidthVar).observe(sidebar);
    }

    function toggleSidebar() {
      const isCollapsed = document.body.classList.contains('sidebar-collapsed');

      // Add transitioning class for smooth animation
      sidebar.classList.add('sidebar-transitioning');

      if (isCollapsed) {
        // Expand
        document.body.classList.remove('sidebar-collapsed');
        localStorage.setItem('sidebarCollapsed', 'false');

        if (isMobileLayout()) {
          sidebar.style.width = '';
          sidebar.style.minWidth = '';
        } else {
          const lastWidth = sidebar.getAttribute('data-last-width') || defaultSidebarWidth();
          sidebar.style.width = lastWidth;
        }

        // Update icon immediately
        const icon = document.getElementById('sidebar-toggle-icon');
        if (icon) {
          icon.className = isMobileLayout() ? 'fas fa-chevron-down' : 'fas fa-chevron-left';
        }

        // Wait for transition to finish, then clear min-width and transitioning class
        setTimeout(() => {
          if (!document.body.classList.contains('sidebar-collapsed')) {
            sidebar.style.minWidth = '';
            sidebar.classList.remove('sidebar-transitioning');
            syncSidebarWidthVar();
          }
        }, 300);
      } else {
        // Collapse
        if (!isMobileLayout()) {
          const currentWidth = sidebar.style.width || `${Math.round(sidebar.getBoundingClientRect().width)}px`;
          sidebar.setAttribute('data-last-width', currentWidth);
        }

        document.body.classList.add('sidebar-collapsed');
        localStorage.setItem('sidebarCollapsed', 'true');

        sidebar.style.minWidth = '0px';
        sidebar.style.width = '0px';

        // Update icon immediately
        const icon = document.getElementById('sidebar-toggle-icon');
        if (icon) {
          icon.className = isMobileLayout() ? 'fas fa-chevron-up' : 'fas fa-chevron-right';
        }

        setTimeout(() => {
          sidebar.classList.remove('sidebar-transitioning');
        }, 300);
      }
    }

    function initializeSidebarState() {
      const isCollapsed = localStorage.getItem('sidebarCollapsed') === 'true';
      const savedWidth = localStorage.getItem('sidebarWidth');

      if (isCollapsed) {
        document.body.classList.add('sidebar-collapsed');
        sidebar.style.width = '0px';
        sidebar.style.minWidth = '0px';
        sidebar.setAttribute('data-last-width', savedWidth || defaultSidebarWidth());
        const icon = document.getElementById('sidebar-toggle-icon');
        if (icon) {
          icon.className = isMobileLayout() ? 'fas fa-chevron-up' : 'fas fa-chevron-right';
        }
      } else {
        document.body.classList.remove('sidebar-collapsed');
        if (isMobileLayout()) {
          sidebar.style.width = '';
          sidebar.style.minWidth = '';
        } else {
          sidebar.style.width = savedWidth || '';
        }
        sidebar.setAttribute('data-last-width', savedWidth || defaultSidebarWidth());
        const icon = document.getElementById('sidebar-toggle-icon');
        if (icon) {
          icon.className = isMobileLayout() ? 'fas fa-chevron-down' : 'fas fa-chevron-left';
        }
      }
      syncSidebarWidthVar();
    }

    // Enhanced resizer with better performance for VNC and touch support for mobile
    let isResizing = false;
    let previousLayoutWasMobile = isMobileLayout();
    let resizeStartWidth = 0;
    let lastResizeX = 0;

    // Helper function to check if we're on mobile
    function isMobileLayout() {
      return window.innerWidth <= 768;
    }

    // Function to reset sidebar styles when switching layouts
    function resetSidebarStyles() {
      const currentlyMobile = isMobileLayout();

      // Only reset if layout actually changed
      if (currentlyMobile !== previousLayoutWasMobile) {
        const contentArea = document.querySelector('.content-area');

        if (!currentlyMobile) {
          // Switching to desktop: remove mobile height styles
          sidebar.style.height = '';
          sidebar.style.maxHeight = '';
          sidebar.style.minHeight = '';

          if (contentArea) {
            contentArea.style.height = '';
            contentArea.style.maxHeight = '';
            contentArea.style.minHeight = '';
          }
        } else {
          // Switching to mobile: remove desktop width styles
          sidebar.style.width = '';
        }

        // Update icon class on layout transition
        const isCollapsed = document.body.classList.contains('sidebar-collapsed');
        const icon = document.getElementById('sidebar-toggle-icon');
        if (icon) {
          if (isCollapsed) {
            icon.className = currentlyMobile ? 'fas fa-chevron-up' : 'fas fa-chevron-right';
          } else {
            icon.className = currentlyMobile ? 'fas fa-chevron-down' : 'fas fa-chevron-left';
          }
        }

        previousLayoutWasMobile = currentlyMobile;
        syncSidebarWidthVar();
      }
    }

    // Listen for window resize to handle layout changes
    let resizeTimeout;
    window.addEventListener('resize', function () {
      // Debounce the resize event
      clearTimeout(resizeTimeout);
      resizeTimeout = setTimeout(() => {
        resetSidebarStyles();
        syncSidebarWidthVar();
      }, 100);
    });

    // Mouse events for desktop (horizontal resize)
    resizer.addEventListener("mousedown", function (e) {
      e.preventDefault();
      isResizing = true;
      resizeStartWidth = sidebar.getBoundingClientRect().width;
      lastResizeX = e.clientX;

      if (isMobileLayout()) {
        // On mobile layout, use vertical resize with mouse
        document.addEventListener("mousemove", resizeMobileVertical);
        document.addEventListener("mouseup", stopResizeMobile);
        document.body.style.cursor = 'ns-resize';
      } else {
        // On desktop layout, use horizontal resize
        document.addEventListener("mousemove", resize);
        document.addEventListener("mouseup", stopResize);
        document.body.style.cursor = 'ew-resize';
      }

      document.body.style.userSelect = 'none';
    });

    // Touch events for mobile (vertical resize)
    resizer.addEventListener("touchstart", function (e) {
      e.preventDefault();
      isResizing = true;
      document.addEventListener("touchmove", resizeTouch, { passive: false });
      document.addEventListener("touchend", stopResizeTouch);
      document.body.style.userSelect = 'none';
    });

    // Desktop horizontal resize
    function resize(e) {
      if (!isResizing) return;
      lastResizeX = e.clientX;

      const minWidth = 240;
      const maxWidth = Math.min(1400, window.innerWidth * 0.78);
      const newWidth = Math.max(minWidth, Math.min(maxWidth, e.clientX));
      sidebar.style.width = newWidth + "px";
      syncSidebarWidthVar();
    }

    // Mobile vertical resize with mouse
    function resizeMobileVertical(e) {
      if (!isResizing) return;

      const minHeight = window.innerHeight * 0.15;
      const maxHeight = window.innerHeight * 0.85;
      const mouseY = e.clientY;
      const newHeight = Math.max(minHeight, Math.min(maxHeight, window.innerHeight - mouseY));

      sidebar.style.height = newHeight + "px";
      sidebar.style.maxHeight = newHeight + "px";
      sidebar.style.minHeight = newHeight + "px";

      const contentArea = document.querySelector('.content-area');
      if (contentArea) {
        const contentHeight = window.innerHeight - newHeight;
        contentArea.style.height = contentHeight + "px";
        contentArea.style.maxHeight = contentHeight + "px";
        contentArea.style.minHeight = contentHeight + "px";
      }
    }

    function resizeTouch(e) {
      if (!isResizing) return;
      e.preventDefault();

      const touch = e.touches[0];
      const minHeight = window.innerHeight * 0.15; // Minimum 15% of viewport height
      const maxHeight = window.innerHeight * 0.85; // Maximum 85% of viewport height

      // Calculate height from the touch position
      // Since sidebar is at the bottom, we need to calculate from bottom to touch point
      const touchY = touch.clientY;
      const newHeight = Math.max(minHeight, Math.min(maxHeight, window.innerHeight - touchY));

      sidebar.style.height = newHeight + "px";
      sidebar.style.maxHeight = newHeight + "px";
      sidebar.style.minHeight = newHeight + "px";

      // Update content area height accordingly
      const contentArea = document.querySelector('.content-area');
      if (contentArea) {
        const contentHeight = window.innerHeight - newHeight;
        contentArea.style.height = contentHeight + "px";
        contentArea.style.maxHeight = contentHeight + "px";
        contentArea.style.minHeight = contentHeight + "px";
      }
    }

    function stopResize() {
      isResizing = false;
      document.removeEventListener("mousemove", resize);
      document.removeEventListener("mouseup", stopResize);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';

      // Dragging the divider far to the left collapses it into the icon rail.
      if (!isMobileLayout() && lastResizeX <= 200 && resizeStartWidth > 0) {
        const restoreWidth = Math.round(resizeStartWidth);
        const restoreValue = `${restoreWidth}px`;
        toggleSidebar();
        sidebar.setAttribute('data-last-width', restoreValue);
        localStorage.setItem('sidebarWidth', restoreValue);
        return;
      }

      // Save final width to localStorage
      const finalWidth = sidebar.style.width;
      if (finalWidth && finalWidth !== '0px') {
        localStorage.setItem('sidebarWidth', finalWidth);
        sidebar.setAttribute('data-last-width', finalWidth);
      }
      syncSidebarWidthVar();
    }

    function stopResizeMobile() {
      isResizing = false;
      document.removeEventListener("mousemove", resizeMobileVertical);
      document.removeEventListener("mouseup", stopResizeMobile);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }

    function stopResizeTouch() {
      isResizing = false;
      document.removeEventListener("touchmove", resizeTouch);
      document.removeEventListener("touchend", stopResizeTouch);
      document.body.style.userSelect = '';
    }

    // Clipboard paste functionality for images
    document.addEventListener('paste', async function (e) {
      if (!CAN_EDIT && !CAN_UPLOAD) return;
      const clipboardItems = e.clipboardData.items;
      if (imagePreviewOpen) {
        console.log('Image paste ignored because image preview modal is open.');
        return; // Avoid accidental duplication when user is inspecting an image
      }

      for (let i = 0; i < clipboardItems.length; i++) {
        const item = clipboardItems[i];

        // Check if the item is an image
        if (item.type.indexOf('image') !== -1) {
          e.preventDefault();

          const blob = item.getAsFile();
          if (blob) {
            // Check file size before processing (50MB limit)
            const maxSize = 50 * 1024 * 1024; // 50MB in bytes
            if (blob.size > maxSize) {
              showNotification('❌ Ảnh quá lớn. Tối đa 50MB.', 'error');
              return;
            }

            console.log('Processing pasted image:', {
              type: blob.type,
              size: blob.size,
              sizeFormatted: formatFileSize(blob.size)
            });

            // Convert blob to base64
            const reader = new FileReader();
            reader.onload = async function (event) {
              const base64Data = event.target.result;

              console.log('Base64 data length:', base64Data.length);

              try {
                showNotification('📋 Đang tải ảnh đã dán...', 'info');

                // Use root endpoint for better compatibility
                const pasteUrl = environmentPath ? `${environmentPath}/paste-image` : '/paste-image';

                const response = await fetch(pasteUrl, {
                  method: 'POST',
                  headers: shareHeaders({
                    'Content-Type': 'application/json'
                  }),
                  body: JSON.stringify({
                    imageData: base64Data
                  })
                });

                if (response.ok) {
                  const result = await response.json();
                  showNotification(`✅ Đã dán ảnh "${result.filename}"`, 'success');
                  socket.emit("fileUpdate");
                } else {
                  // Handle both JSON and HTML error responses
                  let errorMessage = `HTTP ${response.status}`;
                  try {
                    const errorData = await response.json();
                    errorMessage = errorData.error || errorMessage;
                  } catch (jsonError) {
                    // If response is not JSON, try to get text
                    try {
                      const errorText = await response.text();
                      if (errorText.includes('413') || errorText.includes('Payload Too Large')) {
                        errorMessage = 'Image too large. Please try a smaller image.';
                      } else {
                        errorMessage = `Server error (${response.status})`;
                      }
                    } catch (textError) {
                      errorMessage = `Server error (${response.status})`;
                    }
                  }
                  console.error('Paste image error:', errorMessage);
                  showNotification(`❌ Không dán được ảnh: ${errorMessage}`, 'error');
                }

              } catch (error) {
                console.error('Error uploading pasted image:', error);
                showNotification('❌ Lỗi kết nối khi tải ảnh', 'error');
              }
            };

            reader.readAsDataURL(blob);
          }
          break; // Only handle the first image
        }
      }
    });



    // Keyboard shortcuts
    document.addEventListener('keydown', function (e) {
      // Ctrl+Alt+Z for local undo
      if (e.ctrlKey && e.altKey && e.key === 'z') {
        e.preventDefault();
        if (!CAN_EDIT) {
          showNotification('Chế độ chỉ xem: bạn không thể thay đổi nội dung.', 'warning');
          return;
        }
        const previousVersion = localVersionControl.undo();
        if (previousVersion !== null) {
          textarea.value = previousVersion;
          // Emit to sync with other clients
          emitTextChange(previousVersion);
          const info = localVersionControl.getVersionInfo();
          showNotification(`⏪ Đã khôi phục phiên bản ${info.current}/${info.total}`, 'info');
          // Allow saving new changes after navigation
          setTimeout(() => localVersionControl.finishNavigation(), 100);
        } else {
          showNotification('⚠️ Không còn phiên bản để hoàn tác', 'warning');
        }
        return;
      }

      // Ctrl+Alt+Y for local redo
      if (e.ctrlKey && e.altKey && e.key === 'y') {
        e.preventDefault();
        if (!CAN_EDIT) {
          showNotification('Chế độ chỉ xem: bạn không thể thay đổi nội dung.', 'warning');
          return;
        }
        const nextVersion = localVersionControl.redo();
        if (nextVersion !== null) {
          textarea.value = nextVersion;
          // Emit to sync with other clients
          emitTextChange(nextVersion);
          const info = localVersionControl.getVersionInfo();
          showNotification(`⏩ Đã khôi phục phiên bản ${info.current}/${info.total}`, 'info');
          // Allow saving new changes after navigation
          setTimeout(() => localVersionControl.finishNavigation(), 100);
        } else {
          showNotification('⚠️ Không còn phiên bản để làm lại', 'warning');
        }
        return;
      }

      // Ctrl/Cmd + U for upload
      if ((e.ctrlKey || e.metaKey) && e.key === 'u') {
        e.preventDefault();
        if (!CAN_EDIT && !CAN_UPLOAD) {
          showNotification('Chế độ chỉ xem: bạn không thể tải tệp lên.', 'warning');
          return;
        }
        if (fileInput && !imagePreviewOpen) { // prevent triggering file dialog when preview open
          fileInput.click();
        }
      }

      // Ctrl/Cmd + K for clear
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        clearClipboard();
      }

      // Ctrl/Cmd + V for paste (hint for users)
      if ((e.ctrlKey || e.metaKey) && e.key === 'v' && e.target === document.body) {
        showNotification('💡 Mẹo: Bạn có thể dán ảnh trực tiếp ở bất kỳ đâu trên trang!', 'info');
      }

      // ESC to cancel uploads
      if (e.key === 'Escape' && activeUploads.size > 0) {
        cancelAllUploads();
      }
    });

    // Initialize everything when DOM is loaded
    document.addEventListener('DOMContentLoaded', function () {
      initializeApp();
      initializeSidebarState();
      attachDeleteEventListeners();
      updateFileCounts();
      updateFileIcons();
      setupImageThumbnails();
      setupTextPreviews();
      setupPDFPreviews();

      // Force layout recalculation on mobile to fix flex layout issues
      if (window.innerWidth <= 768) {
        forceLayoutRecalculation();
      }
    });

    // Initialize immediately since we're in the document
    initializeApp();
    initializeSidebarState();
    attachDeleteEventListeners();
    updateFileCounts();
    updateFileIcons();
    setupImageThumbnails();
    setupTextPreviews();
    setupPDFPreviews();

    // Force layout recalculation on mobile after initial render
    if (window.innerWidth <= 768) {
      setTimeout(() => {
        forceLayoutRecalculation();
      }, 100);
    }

    // Function to force layout recalculation (fixes mobile flex layout issues)
    function forceLayoutRecalculation() {
      const sidebar = document.querySelector('.sidebar');
      const fileList = document.querySelector('.file-list');
      const sidebarContent = document.querySelector('.sidebar-content');

      if (sidebar && fileList && sidebarContent) {
        // Force reflow by reading offsetHeight
        const height = sidebar.offsetHeight;

        // Trigger a repaint by temporarily changing a style
        sidebar.style.display = 'none';
        void sidebar.offsetHeight; // Force reflow
        sidebar.style.display = '';

        // Also force reflow on file list
        fileList.style.display = 'none';
        void fileList.offsetHeight;
        fileList.style.display = '';

        console.log('Mobile layout recalculated');
      }
    }

    // Also recalculate on orientation change
    window.addEventListener('orientationchange', function () {
      setTimeout(() => {
        if (window.innerWidth <= 768) {
          forceLayoutRecalculation();
        }
      }, 200);
    });

    // Recalculate when window is resized (for when virtual keyboard appears/disappears)
    let resizeTimer;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (window.innerWidth <= 768) {
          forceLayoutRecalculation();
        }
      }, 250);
    });

    // Initial file list: the Next shell renders an empty container.
    if (typeof updateFileList === 'function') { updateFileList(); }

    // Expose the in-site dialogs to React components such as EditorTabs.
    window.showConfirm = showConfirm;
    window.showPrompt = showPrompt;
    window.showNotification = showNotification;
