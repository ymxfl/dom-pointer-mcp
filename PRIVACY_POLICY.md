# Privacy Policy for the DOM Pointer Chrome Extension

**Last updated:** 2026-08-10

## Overview

DOM Pointer is a developer extension that lets you select browser DOM elements and send their context to the DOM Pointer daemon running on your own machine.

## Data collection and handling

DOM Pointer does not collect, track, or send personal data to an external DOM Pointer service. It does not use analytics, cookies, browsing-history collection, or credential collection.

When you point at an element with Option or Alt click, the extension may process its tag, attributes, text, styles, size, position, optional screenshot, reference images, and available framework component details. Browser automation can process page DOM content and evaluate page JavaScript when you request those actions. Network capture can process request URLs, metadata, request bodies, and optional response bodies for the browser tab you choose.

This information travels only through a local WebSocket connection to the DOM Pointer daemon at `127.0.0.1`, using port `17007` by default. DOM Pointer does not transmit it to an external DOM Pointer service. A page, browser extension, coding agent, or other software you choose to use may have its own separate network behavior and privacy policy.

## Preferences and local data

DOM Pointer stores preferences in `chrome.storage.sync`, including enablement, local port, trigger key, interface language, behavior settings, and browser automation settings. If you are signed in to Chrome and have Chrome Sync enabled, Chrome may sync these preferences through your Chrome Sync account and browser infrastructure.

DOM Pointer does not place selection payloads, screenshots, reference images, or network-capture buffers in `chrome.storage.sync`. Selection history and runtime state are kept locally under `~/.dom-pointer`. Browser automation and network-capture data are retained in memory only for the active session and are cleaned up when automation is detached, disabled, or the extension service worker ends. Selections remain locally until you clear them or a configured cleanup action removes them.

## Permissions

- `activeTab` enables selection on the page you use.
- `storage` saves preferences in Chrome storage.
- `<all_urls>` allows the content script to work on pages you choose. It cannot run on browser-internal pages that prohibit content scripts.
- `debugger` attaches Chrome DevTools Protocol access to tabs that you explicitly automate. It supports page navigation, DOM inspection, JavaScript evaluation, input actions, screenshots, and optional network capture.
- `tabs` reads and controls tab metadata needed for browser automation, including listing, creating, closing, and selecting tabs.
- `alarms` keeps an explicitly attached automation session alive and schedules reconnect work for the local daemon connection.

## Changes and contact

Policy updates change the date above. Questions can be filed at https://github.com/ymxfl/dom-pointer-mcp/issues.

DOM Pointer is open source under the MIT License: https://github.com/ymxfl/dom-pointer-mcp
