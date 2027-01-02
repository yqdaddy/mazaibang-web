/* ============================================================
   孖仔帮动态文章加载模块（首页"最新动态"区块增强）
   - 功能：从 API 获取最新文章，动态更新首页"最新动态"区块
   - 数据源：GET {MZB_API_BASE}/api/v1/posts?page=1&page_size=N&sort=-id
   - 响应契约：{ code: 0, data: { items: [{ id, slug, title, date,
     excerpt, blog_url, cover? }] } }（见后端 posts 路由）
   - 降级策略：API 失败 / 返回空 / 内容与静态一致时，静态列表原样保留
   - SEO 兼容：HTML 为静态构建产物，本脚本仅在浏览器端增强；
     爬虫 UA 直接跳过，不产生任何 DOM 变更
   ============================================================ */
(function () {
  'use strict';

  var API_PATH = '/api/v1/posts';
  var DEFAULT_PAGE_SIZE = 6;
  var FETCH_TIMEOUT_MS = 5000;

  /* ---------- 环境检测 ---------- */

  // 爬虫跳过动态加载（双保险：HTML 本身是静态产物，这里保证脚本不改动 DOM）
  function isCrawler() {
    var ua = navigator.userAgent.toLowerCase();
    var crawlers = ['googlebot', 'bingbot', 'baiduspider', 'sogou', '360spider', 'bytespider', 'yisouspider'];
    for (var i = 0; i < crawlers.length; i++) {
      if (ua.indexOf(crawlers[i]) > -1) return true;
    }
    return false;
  }

  function getApiBase() {
    // layout.ejs 注入：本地开发指向 localhost:18080，生产指向线上 API
    if (window.MZB_API_BASE) return window.MZB_API_BASE;
    return 'https://mzbapi.sgguy.com';
  }

  /* ---------- 数据获取 ---------- */

  function fetchLatestPosts(pageSize) {
    var url = getApiBase() + API_PATH +
      '?page=1&page_size=' + (pageSize || DEFAULT_PAGE_SIZE) +
      '&sort=-id';

    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = controller
      ? setTimeout(function () { controller.abort(); }, FETCH_TIMEOUT_MS)
      : null;

    return fetch(url, {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      signal: controller ? controller.signal : undefined
    }).then(function (response) {
      if (timer) clearTimeout(timer);
      if (!response.ok) {
        throw new Error('API 响应异常: ' + response.status);
      }
      return response.json();
    }).then(function (payload) {
      // 响应契约：code === 0 表示成功，items 为文章数组
      if (payload && payload.code === 0 && payload.data && Array.isArray(payload.data.items)) {
        return payload.data.items;
      }
      throw new Error('API 响应格式不符合契约');
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  /* ---------- 渲染 ---------- */

  // 封面 src 为 API 相对路径（如 /api/v1/images/posts/844/cover.jpg），拼接 API 基址
  function getCover(post) {
    if (post.cover && post.cover.src) {
      var src = post.cover.src;
      if (src.indexOf('http') !== 0) {
        src = getApiBase() + src;
      }
      return {
        src: src,
        alt: post.cover.alt || '',
        width: post.cover.width || 480,
        height: post.cover.height || 270
      };
    }
    return null;
  }

  // 文章路径：与静态站点路由一致（/posts/{slug}/）
  function getPostPath(post) {
    if (post.slug) return '/posts/' + post.slug + '/';
    return '/posts/';
  }

  // 摘要：API 已返回 excerpt（纯文本），仅做长度截断兜底
  function excerpt(text, maxLength) {
    if (!text) return '';
    var clean = text.replace(/\s+/g, ' ').trim();
    if (clean.length <= maxLength) return clean;
    return clean.slice(0, maxLength) + '…';
  }

  // HTML 转义（标题/摘要来自后端，防注入）
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // 时钟图标（与 post-card.ejs 的 mdi:clock-outline 同形）
  var CLOCK_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>';

  function createPostCard(post) {
    var cover = getCover(post);
    var path = escapeHtml(getPostPath(post));

    var html = '<a class="post-card" data-post-card="' + escapeHtml(post.id) + '" href="' + path + '">';

    // 封面：缺图降级为品牌占位块（同静态卡 16:9，尺寸写死防 CLS）
    html += '<span class="post-card__cover' + (cover ? '' : ' is-placeholder') + '"';
    if (!cover) html += ' aria-hidden="true"';
    html += '>';
    if (cover) {
      html += '<img class="post-card__img" src="' + escapeHtml(cover.src) + '" alt="' + escapeHtml(cover.alt) + '"' +
        ' width="' + cover.width + '" height="' + cover.height + '" loading="lazy" decoding="async">';
    } else {
      html += '<span class="post-card__cover-icon" aria-hidden="true"><svg width="48" height="48" viewBox="0 0 24 24" fill="currentColor" focusable="false"><circle cx="12" cy="9" r="4"></circle><path d="M16.5 3.5a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1h9m0-2h-9a3 3 0 0 0-3 3v11a3 3 0 0 0 3 3h9a3 3 0 0 0 3-3v-11a3 3 0 0 0-3-3z"></path></svg></span>';
    }
    html += '</span>';

    html += '<span class="post-card__body">';

    // 标题
    html += '<span class="post-card__title">' + escapeHtml(post.title) + '</span>';

    // 摘要
    html += '<span class="post-card__excerpt">' + escapeHtml(excerpt(post.excerpt, 60)) + '</span>';

    // 日期
    html += '<span class="post-card__date"><span class="meta-icon" aria-hidden="true">' + CLOCK_ICON + '</span>' +
      escapeHtml(post.date || '') + '</span>';

    html += '</span></a>';
    return html;
  }

  /* ---------- DOM 更新（仅在内容有更新时替换） ---------- */

  function updateLatestPosts(posts) {
    var container = document.querySelector('[data-latest-posts]');
    if (!container) return;

    var fragment = document.createDocumentFragment();
    var holder = document.createElement('div');
    posts.forEach(function (post) {
      holder.insertAdjacentHTML('beforeend', createPostCard(post));
    });
    while (holder.firstChild) {
      fragment.appendChild(holder.firstChild);
    }

    // 原子替换：先解析完再一次性换掉，避免中间态闪空
    container.innerHTML = '';
    container.appendChild(fragment);

    container.setAttribute('data-dynamic-loaded', 'true');
    container.setAttribute('data-dynamic-count', String(posts.length));
  }

  // 对比静态首篇文章与 API 首篇文章：一致则无需替换（构建后 12h 内常态）
  function firstIdOfStatic(container) {
    var firstCard = container.querySelector('[data-post-card]');
    if (!firstCard) return null;
    var raw = firstCard.getAttribute('data-post-card');
    return raw ? String(parseInt(raw, 10)) : null;
  }

  /* ---------- 初始化 ---------- */

  function init() {
    if (isCrawler()) return;

    var container = document.querySelector('[data-latest-posts]');
    if (!container) return; // 非首页，不加载

    var pageSize = parseInt(container.getAttribute('data-page-size'), 10) || DEFAULT_PAGE_SIZE;
    var staticFirstId = firstIdOfStatic(container);

    fetchLatestPosts(pageSize).then(function (posts) {
      if (!posts.length) return; // 空列表：保持静态内容

      var apiFirstId = posts[0].id != null ? String(posts[0].id) : null;
      if (staticFirstId && apiFirstId && staticFirstId === apiFirstId) {
        // API 最新文章与静态一致，无需替换
        return;
      }
      updateLatestPosts(posts);
    }).catch(function () {
      // 降级：请求失败保持静态列表，不打扰用户
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();