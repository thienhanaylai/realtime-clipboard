import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DEFAULT_TAB_ID = 'main';
const DEFAULT_TAB_NAME = 'Trang 1';
const MAX_TABS = 30;

/**
 * Stores several named "live editor" tabs per environment.
 *
 * Layout:
 *   <dataDir>/sharedText/<environment>/tabs.json
 *   <dataDir>/sharedText/<environment>/<tabId>.txt
 *
 * The old single-file layout (<environment>.txt) is imported into the default
 * tab the first time an environment is opened.
 */
export function createTextStore({ dataDir, logger = console }) {
  const rootDir = path.join(dataDir, 'sharedText');
  const cache = new Map();

  function tabDir(environment) {
    return path.join(rootDir, environment);
  }

  function manifestPath(environment) {
    return path.join(tabDir(environment), 'tabs.json');
  }

  function textPath(environment, tabId) {
    return path.join(tabDir(environment), `${tabId}.txt`);
  }

  function safeTabId(value) {
    return String(value || '').replace(/[^a-zA-Z0-9_-]/g, '');
  }

  function writeManifest(environment, tabs) {
    const dir = tabDir(environment);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${manifestPath(environment)}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ tabs }, null, 2), 'utf8');
    fs.renameSync(tmp, manifestPath(environment));
  }

  function ensure(environment) {
    const dir = tabDir(environment);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    const file = manifestPath(environment);
    if (fs.existsSync(file)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (Array.isArray(parsed.tabs) && parsed.tabs.length > 0) {
          return parsed.tabs;
        }
      } catch (error) {
        logger.error?.(`[text] Cannot read ${file}:`, error.message);
      }
    }

    const tabs = [
      {
        id: DEFAULT_TAB_ID,
        name: DEFAULT_TAB_NAME,
        createdAt: new Date().toISOString(),
      },
    ];
    writeManifest(environment, tabs);

    const legacyFile = path.join(rootDir, `${environment}.txt`);
    if (fs.existsSync(legacyFile)) {
      try {
        const legacyText = fs.readFileSync(legacyFile, 'utf8');
        if (legacyText.length > 0) {
          fs.writeFileSync(textPath(environment, DEFAULT_TAB_ID), legacyText, 'utf8');
        }
      } catch (error) {
        logger.error?.(`[text] Cannot import ${legacyFile}:`, error.message);
      }
    }

    return tabs;
  }

  function listTabs(environment) {
    return ensure(environment).map(({ id, name, createdAt }) => ({ id, name, createdAt }));
  }

  function hasTab(environment, tabId) {
    return ensure(environment).some((tab) => tab.id === tabId);
  }

  function createTab(environment, name) {
    const tabs = ensure(environment);
    if (tabs.length >= MAX_TABS) {
      const error = new Error('Mỗi môi trường chỉ có tối đa 30 tab.');
      error.code = 'TOO_MANY_TABS';
      throw error;
    }
    const cleanName = String(name || '').trim().slice(0, 50);
    if (!cleanName) {
      const error = new Error('Tên tab không được để trống.');
      error.code = 'INVALID_TAB_NAME';
      throw error;
    }
    const tab = {
      id: `t${crypto.randomBytes(4).toString('hex')}`,
      name: cleanName,
      createdAt: new Date().toISOString(),
    };
    tabs.push(tab);
    writeManifest(environment, tabs);
    return tab;
  }

  function renameTab(environment, tabId, name) {
    const tabs = ensure(environment);
    const tab = tabs.find((item) => item.id === tabId);
    if (!tab) {
      const error = new Error('Không tìm thấy tab.');
      error.code = 'TAB_NOT_FOUND';
      throw error;
    }
    const cleanName = String(name || '').trim().slice(0, 50);
    if (!cleanName) {
      const error = new Error('Tên tab không được để trống.');
      error.code = 'INVALID_TAB_NAME';
      throw error;
    }
    tab.name = cleanName;
    writeManifest(environment, tabs);
    return tab;
  }

  function deleteTab(environment, tabId) {
    const tabs = ensure(environment);
    if (tabs.length <= 1) {
      const error = new Error('Môi trường phải còn ít nhất một tab.');
      error.code = 'LAST_TAB';
      throw error;
    }
    const index = tabs.findIndex((item) => item.id === tabId);
    if (index === -1) {
      const error = new Error('Không tìm thấy tab.');
      error.code = 'TAB_NOT_FOUND';
      throw error;
    }
    tabs.splice(index, 1);
    writeManifest(environment, tabs);
    cache.delete(`${environment}\0${tabId}`);
    try {
      fs.unlinkSync(textPath(environment, tabId));
    } catch (error) {
      if (error.code !== 'ENOENT') logger.error?.('[text] Cannot delete tab file:', error.message);
    }
    return tabs;
  }

  function getText(environment, tabId = DEFAULT_TAB_ID) {
    const id = hasTab(environment, tabId) ? tabId : ensure(environment)[0].id;
    const key = `${environment}\0${id}`;
    if (cache.has(key)) return cache.get(key);
    try {
      const text = fs.readFileSync(textPath(environment, id), 'utf8');
      cache.set(key, text);
      return text;
    } catch (error) {
      if (error.code !== 'ENOENT') {
        logger.error?.('[text] Cannot read tab:', error.message);
      }
      cache.set(key, '');
      return '';
    }
  }

  function setText(environment, tabId = DEFAULT_TAB_ID, text = '') {
    const tabs = ensure(environment);
    const id = tabs.some((tab) => tab.id === tabId) ? tabId : tabs[0].id;
    const value = String(text ?? '');
    const file = textPath(environment, id);
    const key = `${environment}\0${id}`;

    if (value.trim().length > 0) {
      fs.mkdirSync(tabDir(environment), { recursive: true });
      fs.writeFileSync(file, value, 'utf8');
    } else if (fs.existsSync(file)) {
      try {
        fs.unlinkSync(file);
      } catch (error) {
        logger.error?.('[text] Cannot delete empty tab file:', error.message);
      }
    }
    cache.set(key, value);
  }

  function deleteEnvironment(environment) {
    for (const key of cache.keys()) {
      if (key.startsWith(`${environment}\0`)) cache.delete(key);
    }
    fs.rmSync(tabDir(environment), { recursive: true, force: true });
    try {
      fs.unlinkSync(path.join(rootDir, `${environment}.txt`));
    } catch (error) {
      if (error.code !== 'ENOENT') logger.error?.('[text] Cannot delete legacy text:', error.message);
    }
  }

  function hasText(environment) {
    return ensure(environment).some((tab) => getText(environment, tab.id).trim().length > 0);
  }

  return {
    DEFAULT_TAB_ID,
    listTabs,
    hasTab,
    createTab,
    renameTab,
    deleteTab,
    getText,
    setText,
    hasText,
    deleteEnvironment,
    safeTabId,
  };
}
