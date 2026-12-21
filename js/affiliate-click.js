/* 실버빈 affiliate_click 추적 v2 — 2026-12-18 (주식회사 실버빈)
 * 서포터 팀 확장판 v2.0-supporter (2026-12-19): G마켓·KKday·클룩·트립닷컴·쿠팡 단축(coupa.ng) 도메인 추가,
 *   channelOf: silverbin.synology.me→nas_wp / silverbinmeta.github.io→gh, linkInfo: G마켓 /gate/curator/{코드} 추출,
 *   affiliate_partner·link_url·page_location·transport_type('beacon') 추가, 중복 차단 3초.
 *
 * v1(2026-12-06)의 4개 파라미터를 그대로 보내면서, 커멘더 긴급 지시(2026-12-18 작업 2)에 따라
 *   ① 제휴 링크 ID (subId 우선, 없으면 링크 단축코드)   → affiliate_link_id·affiliate_subid·affiliate_link_code
 *   ② 클릭 발생 시각 (KST ISO-8601)                    → affiliate_click_time
 *   ③ 유입 채널 (검색·SNS·내부·브리지·직접)            → affiliate_inflow (+ affiliate_inflow_source)
 *   + 채널·글 단위 구분                                → affiliate_channel·affiliate_post
 * 를 함께 기록한다.
 *
 * 분리 원칙 — "실제 독자 클릭만 affiliate_click 으로 보낸다"
 *   · 내부 테스트   : URL 에 `?sb_test=1` 이나 `?sb_debug=1`, 또는 `window.__sbAffTest = true`
 *   · 검증(HTTP 302): URL 에 `?sb_verify=1` (같은 탭 sessionStorage 에 모드가 남아 다음 페이지도 차단)
 *   · 관리자·미리보기: /admin · /manage · /preview 경로 또는 ?preview=true, localhost·file://
 *   · 봇·자동화     : navigator.webdriver === true, HeadlessChrome·Googlebot·AhrefsBot 등 UA
 *   · 비신뢰 클릭   : e.isTrusted === false (스크립트가 만든 클릭)
 *   · 중복          : 같은 링크 2초 내 재클릭(duplicate), 같은 페이지에서 이미 센 링크(30분 repeat)
 *   위에 걸리면 gtag('event','affiliate_click') 을 **호출하지 않는다**. (GA4 합계에 섞이지 않음)
 *   버려진 클릭은 콘솔용 `window.__sbAffLog` 에만 `{sent:false, reason}` 으로 남는다.
 *
 * 삽입 위치 (v1 과 동일 — 스킨·테마에 이미 들어 있어 파일만 교체하면 된다)
 *   - 티스토리: 스킨 파일업로드 images/affiliate-click.js (스킨 HTML 이 이 파일을 가리킴)
 *   - 블로거  : 테마 XML </body> 앞 스크립트 전문(CDATA)
 * 전제: 페이지에 GA4 스트림이 이미 로드돼 있어야 한다.
 *   서포터 4개 사이트 GA4: G-1M1VCT48PS (티스토리·나스 WP·블로거·GitHub Pages)
 *
 * 파라미터(커멘더 표준 4개 유지)
 *   affiliate_product_name, affiliate_site, affiliate_article_url, affiliate_link_position
 *   affiliate_link_position: '본문 상단' | '제품 비교표' | '제품 설명 아래' | '본문 하단'
 *   affiliate_site: '쿠팡파트너스' | '카카오 선물하기 큐레이터' | '실버빈 자사몰' | '알리익스프레스' | '아이허브' | '올리브영'
 * 추가(2026-12-18)
 *   affiliate_link_id     subId 있으면 subId, 없으면 링크 코드 (예 'bg-121-01' / 'jfnczhrtO8')
 *   affiliate_subid       subId 값 (없으면 '(없음)')
 *   affiliate_link_code   링크 단축코드 (쿠팡 /a/{code}, 카카오 /c/{code})
 *   affiliate_click_time  클릭 시각 KST ISO-8601 (예 '2026-12-18T17:05:12+09:00')
 *   affiliate_inflow      유입 채널 (예 '검색:Google' 'SNS:스레드' '내부:티스토리' '브리지:미디엄' '직접')
 *   affiliate_inflow_source  원본 참조 호스트 또는 utm_source
 *   affiliate_channel     채널 코드 (ts·bg·wp·nv·shop·other)
 *   affiliate_post        글 식별자 (URL 경로 마지막 조각, 예 '6010-29580')
 *   affiliate_traffic_class  이 이벤트는 항상 'reader'
 *
 * GA4 맞춤 측정기준 등록이 필요한 추가 파라미터:
 *   affiliate_link_id, affiliate_subid, affiliate_link_code, affiliate_click_time,
 *   affiliate_inflow, affiliate_inflow_source, affiliate_channel, affiliate_post (이벤트 범위, 8개)
 *   * 등록 전에도 GA4 는 이벤트 파라미터를 수집하고, Explorations·실시간에서 값이 보인다.
 *
 * 작성 규칙(정확도용, 없어도 동작함)
 *   <a href="https://link.coupang.com/a/..." rel="sponsored nofollow noopener"
 *      data-aff-product="드리미 L10s 울트라 Gen3" data-aff-site="쿠팡파트너스"
 *      data-aff-position="본문 상단">…</a>
 */
(function () {
  if (window.__sbAffClickV2) return;
  window.__sbAffClickV2 = true;

  var AFF_RE = /(link\.coupang\.com|coupang\.com|coupa\.ng|link\.gmarket\.co\.kr|gmarket\.co\.kr|kkday\.com|3ha\.in|klook\.com|trip\.com|silverbin\.co\.kr|aliexpress\.com|iherb\.com|oliveyoung\.co\.kr|gift-link\.kakao\.com)/i;
  var SITE_MAP = [
    [/gift-link\.kakao\.com/i, '카카오 선물하기 큐레이터'],
    [/gmarket\.co\.kr/i, 'G마켓 큐레이터'],
    [/kkday\.com/i, 'KKday'],
    [/3ha\.in|klook\.com/i, '클룩'],
    [/trip\.com/i, '트립닷컴'],
    [/link\.coupang\.com|coupang\.com|coupa\.ng/i, '쿠팡파트너스'],
    [/silverbin\.co\.kr/i, '실버빈 자사몰'],
    [/aliexpress\.com/i, '알리익스프레스'],
    [/iherb\.com/i, '아이허브'],
    [/oliveyoung\.co\.kr/i, '올리브영']
  ];
  var PARTNER_MAP = [
    [/gmarket\.co\.kr/i, 'gmarket'],
    [/kkday\.com/i, 'kkday'],
    [/3ha\.in|klook\.com/i, 'klook'],
    [/trip\.com/i, 'trip'],
    [/coupang\.com|coupa\.ng/i, 'coupang'],
    [/aliexpress\.com/i, 'aliexpress'],
    [/iherb\.com/i, 'iherb'],
    [/oliveyoung\.co\.kr/i, 'oliveyoung'],
    [/silverbin\.co\.kr/i, 'silverbin'],
    [/gift-link\.kakao\.com/i, 'kakao']
  ];
  var BOT_RE = /(bot|crawler|spider|slurp|googlebot|bingbot|yandex|baiduspider|duckduckbot|ahrefs|semrush|mj12|dotbot|petalbot|bytespider|gptbot|claudebot|anthropic|headlesschrome|phantomjs|puppeteer|playwright|selenium|lighthouse|pagespeed|gtmetrix|pingdom|uptimebot|facebookexternalhit|ia_archiver|archive\.org|crawler4j|scrapy|yeti|daumoa|kakaotalk-scrap|curl|wget|python-requests|python-urllib|httpx|axios|node-fetch|okhttp|go-http-client|postman|insomnia|feedfetcher|applebot|bingpreview|skypeuripreview|whatsapp|telegrambot|discordbot|slackbot|embedly|outbrain|pinterest|vkshare|redditbot)/i;
  var SEEN_TTL_MS = 30 * 60 * 1000;   /* 같은 페이지에서 같은 링크는 30분에 1번 */
  var DUP_WINDOW_MS = 3000;            /* 같은 링크 3초 내 재클릭은 duplicate (작업 지시 3초) */
  var ANCHOR_DEBOUNCE_MS = 800;        /* 같은 앵커 연타 */
  var MAX_LOG = 60;

  var seen = {};       /* href -> epoch ms */
  var lastHref = '';
  var lastAt = 0;

  function storeGet(k) {
    try { return window.sessionStorage ? window.sessionStorage.getItem(k) : null; } catch (e) { return null; }
  }
  function storeSet(k, v) {
    try { if (window.sessionStorage) window.sessionStorage.setItem(k, v); } catch (e) { /* 사생활 보호 모드 등 */ }
  }

  function queryParam(name) {
    var s = (location && location.search) || '';
    var m = s.match(new RegExp('[?&]' + name + '=([^&#]*)'));
    if (!m) return '';
    try { return decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { return m[1]; }
  }

  function queryAll() {
    var out = {};
    var s = (location && location.search) || '';
    s.replace(/^\?/, '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      var k = (i < 0 ? kv : kv.slice(0, i)).toLowerCase();
      var v = i < 0 ? '' : kv.slice(i + 1);
      try { v = decodeURIComponent(v.replace(/\+/g, ' ')); } catch (e) { /* keep */ }
      if (!(k in out)) out[k] = v;
    });
    return out;
  }

  function hostOf(url) {
    var m = (url || '').match(/^https?:\/\/([^\/?#]+)/i);
    return m ? m[1].toLowerCase().replace(/^www\./, '') : '';
  }

  function pathOf(url) {
    var m = (url || '').match(/^https?:\/\/[^\/?#]+(\/[^?#]*)/i);
    return m ? m[1] : '';
  }

  /* ── 트래픽 분류 ─────────────────────────────────────────────────────────
   * 반환 {ok:true, cls:'reader'} 이면 실제 독자 클릭 → 전송.
   * 그 외 {ok:false, cls, reason} → 전송하지 않는다. */
  function classifyTraffic() {
    var host = (location && location.hostname ? location.hostname : '').toLowerCase();
    var proto = (location && location.protocol ? location.protocol : '').toLowerCase();
    var path = (location && location.pathname ? location.pathname : '').toLowerCase();
    var params = queryAll();

    if (window.__sbAffTest) return { ok: false, cls: 'test', reason: 'window.__sbAffTest' };
    if (!host || host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || proto === 'file:') {
      return { ok: false, cls: 'internal', reason: 'local' };
    }
    if (/\/(admin|manage|preview)(\/|$)/.test(path)) return { ok: false, cls: 'internal', reason: 'admin-path' };
    if (params.preview === 'true') return { ok: false, cls: 'preview', reason: 'preview-param' };

    /* 검증·테스트 URL 로 들어오면 같은 탭의 후속 페이지에도 모드를 남긴다 */
    if (params.sb_test === '1' || params.sb_debug === '1') { storeSet('sb_traffic_mode', 'test'); }
    if (params.sb_verify === '1') { storeSet('sb_traffic_mode', 'verify'); }

    var mode = storeGet('sb_traffic_mode');
    if (params.sb_test === '1' || params.sb_debug === '1' || mode === 'test') return { ok: false, cls: 'test', reason: 'sb_test' };
    if (params.sb_verify === '1' || mode === 'verify') return { ok: false, cls: 'verify', reason: 'sb_verify' };

    var cookie = (typeof document !== 'undefined' && document.cookie) || '';
    if (/(?:^|;\s*)sb_traffic=verify(?:;|$)/.test(cookie)) return { ok: false, cls: 'verify', reason: 'cookie-verify' };

    var nav = (typeof navigator !== 'undefined' && navigator) || {};
    if (nav.webdriver === true) return { ok: false, cls: 'bot', reason: 'webdriver' };
    if (nav.userAgent && BOT_RE.test(nav.userAgent)) return { ok: false, cls: 'bot', reason: 'bot-ua' };

    return { ok: true, cls: 'reader', reason: '' };
  }

  /* ── ① 링크 ID ─────────────────────────────────────────────────────────── */
  function linkInfo(href) {
    var subId = '';
    var m = (href || '').match(/[?&]subId=([^&#]+)/i);
    if (m) { try { subId = decodeURIComponent(m[1]); } catch (e) { subId = m[1]; } }
    var host = hostOf(href);
    var path = pathOf(href);
    var code = '';
    if (/(^|\.)coupang\.com$/i.test(host)) {
      var mc = path.match(/\/a\/([^\/?#]+)/i);
      if (mc) code = mc[1];
      else { var csegs = path.split('/').filter(function (x) { return !!x; }); code = csegs.length ? csegs[csegs.length - 1] : 'coupang'; }
    } else if (/coupa\.ng$/i.test(host)) {
      var cn = path.split('/').filter(function (x) { return !!x; });
      code = cn.length ? cn[cn.length - 1] : host;
    } else if (/gmarket\.co\.kr$/i.test(host)) {
      var mg = path.match(/\/gate\/curator\/([^\/?#]+)/i);
      if (mg) code = mg[1];
      else { var gsegs = path.split('/').filter(function (x) { return !!x; }); code = gsegs.length ? gsegs[gsegs.length - 1] : 'gmarket'; }
    } else if (/gift-link\.kakao\.com/i.test(host)) {
      var mk = path.match(/\/c\/([^\/?#]+)/i);
      if (mk) code = mk[1];
    } else if (/silverbin\.co\.kr/i.test(host)) {
      code = path.replace(/^\/+|\/+$/g, '') || 'root';
    } else {
      /* KKday /kkday.com/ko/product/{id}, 클룩 3ha.in/r/{id}·klook.com/... → 마지막 경로 조각 */
      var segs = path.split('/').filter(function (x) { return !!x; });
      code = segs.length ? segs[segs.length - 1] : host;
    }
    code = code.slice(0, 100);
    var id = (subId || code || '(미상)').slice(0, 100);
    return { subId: subId.slice(0, 100), code: code, id: id, host: host };
  }

  /* ── ③ 유입 채널 ───────────────────────────────────────────────────────── */
  function inflowInfo() {
    var params = queryAll();
    var utm = (params.utm_source || params.utm_medium || '').toLowerCase();
    if (utm) {
      var map = [
        [/google/, '검색:Google'], [/naver/, '검색:네이버'], [/daum/, '검색:다음'], [/bing/, '검색:Bing'],
        [/threads/, 'SNS:스레드'], [/^(x|twitter)$/, 'SNS:X'], [/instagram/, 'SNS:인스타그램'],
        [/facebook|fb/, 'SNS:페이스북'], [/youtube/, 'SNS:유튜브'], [/kakao/, 'SNS:카카오'],
        [/medium/, '브리지:미디엄'], [/velog/, '브리지:벨로그'], [/substack/, '브리지:서브스택'],
        [/tistory/, '내부:티스토리'], [/blogger|blogspot/, '내부:블로거'], [/naverblog/, '내부:네이버'],
        [/internal/, '내부:기타'], [/email|newsletter/, '뉴스레터']
      ];
      for (var i = 0; i < map.length; i++) if (map[i][0].test(utm)) return { inflow: map[i][1], source: utm.slice(0, 100) };
      return { inflow: 'UTM:' + utm.slice(0, 40), source: utm.slice(0, 100) };
    }
    var ref = (typeof document !== 'undefined' && document.referrer) || '';
    var host = hostOf(ref);
    if (!host) return { inflow: '직접', source: 'direct' };
    var RULES = [
      [/(^|\.)google\.[a-z.]+$/, '검색:Google'],
      [/(^|\.)naver\.com$/, '검색:네이버'],
      [/(^|\.)daum\.net$/, '검색:다음'],
      [/(^|\.)bing\.com$/, '검색:Bing'],
      [/(^|\.)threads\.(net|com)$/, 'SNS:스레드'],
      [/(^|\.)instagram\.com$/, 'SNS:인스타그램'],
      [/(^|\.)(x\.com|twitter\.com|t\.co)$/, 'SNS:X'],
      [/(^|\.)facebook\.com$/, 'SNS:페이스북'],
      [/(^|\.)youtube\.com$/, 'SNS:유튜브'],
      [/(^|\.)(kakao\.com|kko\.to)$/, 'SNS:카카오'],
      [/(^|\.)medium\.com$/, '브리지:미디엄'],
      [/(^|\.)velog\.io$/, '브리지:벨로그'],
      [/(^|\.)substack\.com$/, '브리지:서브스택'],
      [/(^|\.)tistory\.com$/, '내부:티스토리'],
      [/(^|\.)blogspot\.com$/, '내부:블로거'],
      [/(^|\.)wordpress\.com$/, '내부:워드프레스'],
      [/(^|\.)silverbin\.synology\.me$/, '내부:나스 WP'],
      [/(^|\.)github\.io$/, '내부:GitHub Pages'],
      [/(^|\.)blog\.naver\.com$/, '내부:네이버'],
      [/(^|\.)silverbin\.co\.kr$/, '내부:자사몰']
    ];
    for (var j = 0; j < RULES.length; j++) if (RULES[j][0].test(host)) return { inflow: RULES[j][1], source: host };
    var own = (location && location.hostname ? location.hostname.toLowerCase().replace(/^www\./, '') : '');
    if (own && host === own) return { inflow: '내부:같은채널', source: host };
    return { inflow: '기타:' + host.slice(0, 40), source: host.slice(0, 100) };
  }

  function channelOf(articleUrl) {
    var host = hostOf(articleUrl);
    if (/(^|\.)silverbin\.synology\.me$/.test(host)) return 'nas_wp';
    if (/(^|\.)github\.io$/.test(host)) return 'gh';
    if (/(^|\.)tistory\.com$/.test(host)) return 'ts';
    if (/(^|\.)blogspot\.com$/.test(host)) return 'bg';
    if (/(^|\.)wordpress\.com$/.test(host)) return 'wp';
    if (/(^|\.)blog\.naver\.com$/.test(host)) return 'nv';
    if (/(^|\.)silverbin\.co\.kr$/.test(host)) return 'shop';
    return 'other';
  }

  function postOf(articleUrl) {
    var path = pathOf(articleUrl).replace(/\/+$/, '');
    var segs = path.split('/').filter(function (x) { return !!x; });
    if (segs.length) segs[segs.length - 1] = segs[segs.length - 1].replace(/\.html?$/i, '');
    var last = segs.length ? segs[segs.length - 1] : '';
    if (!last) return 'root';
    /* 티스토리 숫자 편번호는 그대로, 블로거는 날짜/슬러그 조합 */
    var yi = -1;
    for (var i = 0; i < segs.length; i++) if (/^20\d\d$/.test(segs[i])) { yi = i; break; }
    if (yi > 0) return last;   /* 나스 WP 하위 폴더 설치: /wordpress/2026/12/17/slug → slug */
    if (segs.length >= 3 && yi === 0) return segs.slice(-2).join('/');
    return last;
  }

  function isoKst(d) {
    var t = new Date(d.getTime() + 9 * 3600 * 1000);
    var s = t.toISOString();               /* YYYY-MM-DDTHH:mm:ss.sssZ (UTC 로 옮긴 KST 값) */
    return s.slice(0, 19) + '+09:00';
  }

  /* ── 기존 4개 파라미터 추출 (v1 그대로) ──────────────────────────────── */
  function articleUrl() {
    var c = document.querySelector('link[rel="canonical"]');
    var u = (c && c.href) || location.href;
    return u.split('#')[0].replace(/[?&](utm_[^&]+|fbclid|gclid)=[^&]*/g, '').replace(/[?&]$/, '');
  }

  function siteOf(a, href) {
    var v = a.getAttribute('data-aff-site');
    if (v) return v;
    for (var i = 0; i < SITE_MAP.length; i++) if (SITE_MAP[i][0].test(href)) return SITE_MAP[i][1];
    return '기타';
  }

  function partnerOf(href) {
    for (var i = 0; i < PARTNER_MAP.length; i++) if (PARTNER_MAP[i][0].test(href)) return PARTNER_MAP[i][1];
    return 'other';
  }

  function productOf(a) {
    var v = a.getAttribute('data-aff-product');
    if (v) return v.slice(0, 100);
    var t = (a.textContent || '').replace(/\s+/g, ' ').trim();
    t = t.replace(/^(쿠팡에서|자사몰에서|지금|바로)\s*/, '').replace(/\s*(보기|확인|구매|가격 확인|최저가)$/, '').trim();
    if (t && t.length >= 2) return t.slice(0, 100);
    var el = a;
    for (var i = 0; i < 6 && el; i++) {
      var prev = el.previousElementSibling;
      while (prev) {
        var h = prev.matches && prev.matches('h2,h3,h4') ? prev : (prev.querySelector ? prev.querySelector('h2,h3,h4') : null);
        if (h && h.textContent.trim()) return h.textContent.replace(/\s+/g, ' ').trim().slice(0, 100);
        prev = prev.previousElementSibling;
      }
      el = el.parentElement;
    }
    return '(미지정)';
  }

  function allAff() {
    return Array.prototype.slice.call(document.querySelectorAll('a[href]')).filter(function (a) {
      return AFF_RE.test(a.getAttribute('href') || '');
    });
  }

  function positionOf(a, list) {
    var v = a.getAttribute('data-aff-position');
    if (v) return v;
    if (a.closest('table')) return '제품 비교표';
    var i = list.indexOf(a);
    if (i === 0) return '본문 상단';
    if (i === list.length - 1) return '본문 하단';
    return '제품 설명 아래';
  }

  function logEntry(entry) {
    var log = (window.__sbAffLog = window.__sbAffLog || []);
    log.push(entry);
    if (log.length > MAX_LOG) log.shift();
  }

  function buildPayload(a, list, href) {
    var link = linkInfo(href);
    var flow = inflowInfo();
    var art = articleUrl();
    return {
      affiliate_product_name: productOf(a),
      affiliate_site: siteOf(a, href),
      affiliate_article_url: art,
      affiliate_link_position: positionOf(a, list),
      affiliate_link_id: link.id,
      affiliate_subid: link.subId || '(없음)',
      affiliate_link_code: link.code || '(없음)',
      affiliate_click_time: isoKst(new Date()),
      affiliate_inflow: flow.inflow,
      affiliate_inflow_source: flow.source,
      affiliate_channel: channelOf(art),
      affiliate_post: postOf(art),
      affiliate_traffic_class: 'reader',
      affiliate_partner: partnerOf(href),
      link_url: href,
      page_location: (location && location.href) || '',
      transport_type: 'beacon'
    };
  }

  function send(a, ev) {
    var href = (a && a.getAttribute && a.getAttribute('href')) || '';
    if (!href || !AFF_RE.test(href)) return false;

    /* 분리 1 — 내부·테스트·검증·봇 */
    var tr = classifyTraffic();
    if (!tr.ok) {
      logEntry({ sent: false, reason: tr.cls + ':' + tr.reason, href: href.slice(0, 120) });
      return false;
    }
    /* 분리 2 — 스크립트가 만든 클릭 */
    if (ev && ev.isTrusted === false) {
      logEntry({ sent: false, reason: 'automation:untrusted-click', href: href.slice(0, 120) });
      return false;
    }
    /* 분리 3 — 중복·반복 */
    var now = Date.now();
    if (href === lastHref && now - lastAt < ANCHOR_DEBOUNCE_MS) {   /* 같은 앵커 연타 */
      logEntry({ sent: false, reason: 'duplicate:rapid', href: href.slice(0, 120) });
      return false;
    }
    var prev = seen[href] || 0;
    if (prev && now - prev < DUP_WINDOW_MS) {
      logEntry({ sent: false, reason: 'duplicate:rapid', href: href.slice(0, 120) });
      return false;
    }
    if (prev && now - prev < SEEN_TTL_MS) {
      logEntry({ sent: false, reason: 'repeat:same-link', href: href.slice(0, 120) });
      return false;
    }
    seen[href] = now;
    lastHref = href;
    lastAt = now;

    var list = allAff();
    var payload = buildPayload(a, list, href);
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'affiliate_click', payload);
    }
    logEntry({ sent: true, reason: 'reader', payload: payload });
    return true;
  }

  document.addEventListener('click', function (e) {
    var a = e && e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    send(a, e);
  }, true);

  /* 수동 점검용 — 실제 사람이 클릭하는 것과 같게 보내려면 페이지 URL 에 ?sb_test=1 대신
   * 별도 창을 열기 전에 window.__sbAffDebug = true 로 두고 이 함수를 부른다.
   * 기본은 드롭(automation:manual) — 검증 트래픽이 합산되지 않는다. */
  window.__sbAffFire = function (sel) {
    var a = document.querySelector(sel);
    if (!a) return false;
    var forced = window.__sbAffDebug === true;
    var fake = { isTrusted: forced };
    return send(a, fake);
  };
  window.__sbAffClassify = function () { return classifyTraffic(); };
  window.__sbAffLinkInfo = function (href) { return linkInfo(href); };
  window.__sbAffInflow = function () { return inflowInfo(); };
})();
