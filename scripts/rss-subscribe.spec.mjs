import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../rss-subscribe.js', import.meta.url), { encoding: 'utf8' });

const fixture = function ({ language = 'de', clipboard, share, supported = true } = {}) {
  const element = function () {
    return {
      hidden: true,
      listeners: {},
      textContent: '',
      addEventListener: function (name, action) {
        this.listeners[name] = action;
      }
    };
  };

  const controls = Object.fromEntries(['address', 'status', 'copy', 'share', 'close'].map((name) => [name, element()]));
  controls.address.value = `https://video-vault.de/${language}/rss.xml`;
  controls.address.focus = () => {
    controls.address.focused = true;
  };
  controls.address.select = () => {
    controls.address.selected = true;
  };
  const button = element();
  button.dataset = { rssSubscribe: `${language}-rss-dialog` };
  const dialog = {
    lang: language,
    querySelector: (selector) => controls[selector.slice('[data-rss-'.length, -1)],
    showModal: supported
      ? () => {
          dialog.open = true;
        }
      : undefined,
    close: () => {
      dialog.open = false;
    }
  };
  runInNewContext(source, {
    document: { querySelectorAll: () => [button], getElementById: () => dialog },
    navigator: { clipboard, share }
  });
  return { button, dialog, controls };
};

test('opens and closes the dialog and copies the selected-language URL with accessible feedback', async () => {
  for (const language of ['de', 'en']) {
    let copied;
    const { button, dialog, controls } = fixture({
      language,
      clipboard: {
        writeText: async (value) => {
          copied = value;
        }
      }
    });
    assert.equal(button.hidden, false);
    button.listeners.click();
    assert.equal(dialog.open, true);
    await controls.copy.listeners.click();
    assert.equal(copied, `https://video-vault.de/${language}/rss.xml`);
    assert.equal(controls.status.textContent, language === 'de' ? 'Feed-Adresse kopiert.' : 'Feed address copied.');
    controls.close.listeners.click();
    assert.equal(dialog.open, false);
    assert.equal(controls.share.hidden, true);
  }
});

test('clipboard unavailability and permission denial select the URL for manual copying', async () => {
  for (const clipboard of [
    undefined,
    {
      writeText: async () => {
        throw new Error('Permission denied');
      }
    }
  ]) {
    const { controls } = fixture({ clipboard });
    await controls.copy.listeners.click();
    assert.equal(controls.address.focused, true);
    assert.equal(controls.address.selected, true);
    assert.equal(controls.status.textContent, 'Bitte kopiere die markierte Feed-Adresse manuell.');
  }
});

test('shares the feed URL where supported, treats cancellation quietly and explains other failures', async () => {
  let shared;
  const working = fixture({
    language: 'en',
    share: async (value) => {
      shared = value;
    }
  });
  assert.equal(working.controls.share.hidden, false);
  await working.controls.share.listeners.click();
  assert.equal(shared.url, 'https://video-vault.de/en/rss.xml');
  assert.equal(shared.title, 'VideoVault release feed');
  const cancelled = fixture({
    share: async () => {
      const error = new Error('Cancelled');
      error.name = 'AbortError';
      throw error;
    }
  });
  await cancelled.controls.share.listeners.click();
  assert.equal(cancelled.controls.status.textContent, '');
  const failed = fixture({
    language: 'en',
    share: async () => {
      throw new Error('Unavailable');
    }
  });
  await failed.controls.share.listeners.click();
  assert.equal(failed.controls.status.textContent, 'Sharing is unavailable. Please copy the feed address instead.');
});

test('leaves enhancement controls hidden if native modal dialogs are unsupported', () => {
  const { button } = fixture({ supported: false });
  assert.equal(button.hidden, true);
  assert.equal(button.listeners.click, undefined);
});
