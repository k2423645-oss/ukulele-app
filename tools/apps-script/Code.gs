/**
 * 우쿨렐레 앱 — 신청곡 저장소(구글 시트) + 자료실 PDF 저장소(구글 드라이브) · Apps Script 웹 앱 · SPEC 7.5·7.6
 *
 * 이 파일은 공개 저장소에 있어요. 관리자 키를 여기에 쓰지 마세요.
 * 관리자 키는 Apps Script 편집기 → 프로젝트 설정 → 스크립트 속성 "ADMIN_KEY" 에 넣어요 (README 참고).
 *
 * 요청: 모두 POST, 본문은 JSON 문자열 (Content-Type: text/plain — 브라우저 CORS 사전 요청이 생기지 않게)
 *   학생   { action: 'add',  student, title, artist, link }  → 신청 추가 (추가만 가능)
 *          { action: 'mine', student }                       → 그 학생 이름의 신청 목록
 *   관리자 { action: 'list',   adminKey }                      → 전체 목록
 *          { action: 'update', adminKey, id, status?, comment? } → 상태·선생님 한마디 수정
 *          { action: 'delete', adminKey, id }                 → 삭제
 *   자료실 (관리자만, SPEC 7.6)
 *          { action: 'upload', adminKey, name, data(base64) } → 자료실 폴더(스크립트 속성 LIBRARY_FOLDER_ID)에 PDF 저장(10MB 까지),
 *                                                               "링크가 있는 모든 사용자 보기"로 공유 → { id, url, name, size }
 *          { action: 'deleteFile', adminKey, id }             → 자료실 폴더 안의 파일만 휴지통으로
 * 응답: { ok: true, data } 또는 { ok: false, code, error(한국어 안내) }
 *
 * 목록 캐시: 전체 목록을 CacheService 에 30초 보관 (시트를 매번 읽지 않아 응답이 빨라져요).
 *   신청·수정·삭제 때는 바로 캐시를 비워서 앱에는 항상 최신 목록이 보여요.
 *   시트를 직접 고친 내용은 최대 30초 뒤에 앱에 보여요.
 *
 * 드라이브 권한·자료실 폴더: 편집기에서 setupLibrary 를 한 번 실행해 권한을 승인하고 폴더를 연결해요 (README).
 *   폴더는 ID(스크립트 속성 LIBRARY_FOLDER_ID)로만 찾아서, 다른 폴더 안으로 옮기거나 이름을 바꿔도 돼요.
 */

var SHEET_NAME = '신청곡';
var HEADERS = ['id', '신청일', '학생', '곡', '아티스트', '참고링크', '상태', '선생님 한마디'];
var COL = { id: 1, date: 2, student: 3, title: 4, artist: 5, link: 6, status: 7, comment: 8 };
var STATUSES = ['신청됨', '수업 예정', '연습 중', '완료', '보류'];
var LIMITS = { student: 30, title: 50, artist: 50, link: 300, comment: 200 };
var DAILY_PER_STUDENT = 10; // 같은 학생 하루 신청 건수
var DAILY_TOTAL = 200; // 전체 하루 신청 건수 (주소가 공개라 장난 신청이 몰려도 시트가 넘치지 않게)
var MIN_ADMIN_KEY = 16;
var TZ = 'Asia/Seoul';
var CACHE_SECONDS = 30; // 목록 캐시 시간
var CACHE_GEN = 'rows-gen'; // 캐시 세대: 쓰기 때마다 새 값 → 그 전에 읽던 목록은 다시 쓰이지 않음
var FOLDER_NAME = 'KIMSISO 자료실'; // setupLibrary 가 처음 찾거나 만들 때만 쓰는 이름
var FOLDER_PROP = 'LIBRARY_FOLDER_ID'; // 자료실 폴더 ID (스크립트 속성). 업로드·삭제는 이 ID 로만 찾는다
var MAX_FILE_BYTES = 10 * 1024 * 1024; // 10MB
var MAX_FILE_NAME = 100;

function doGet() {
  return json_({ ok: true, data: { service: 'song-requests' } });
}

function doPost(e) {
  var action = '';
  try {
    var body;
    try {
      body = JSON.parse((e && e.postData && e.postData.contents) || '');
    } catch (err) {
      throw userError_('BAD_REQUEST', '요청 형식이 맞지 않아요.');
    }
    if (!body || typeof body !== 'object') throw userError_('BAD_REQUEST', '요청 형식이 맞지 않아요.');
    action = String(body.action || '');
    switch (action) {
      case 'add':
        return json_({ ok: true, data: add_(body) });
      case 'mine':
        return json_({ ok: true, data: mine_(body) });
      case 'list':
        requireAdmin_(body);
        return json_({ ok: true, data: readAll_() });
      case 'update':
        requireAdmin_(body);
        return json_({ ok: true, data: update_(body) });
      case 'delete':
        requireAdmin_(body);
        return json_({ ok: true, data: remove_(body) });
      case 'upload':
        requireAdmin_(body);
        return json_({ ok: true, data: upload_(body) });
      case 'deleteFile':
        requireAdmin_(body);
        return json_({ ok: true, data: deleteFile_(body) });
      default:
        throw userError_('BAD_REQUEST', '알 수 없는 요청이에요.');
    }
  } catch (err) {
    if (err && err.userMessage) return json_({ ok: false, code: err.code, error: err.userMessage });
    if (action === 'upload' || action === 'deleteFile')
      return json_({ ok: false, code: 'SERVER', error: '자료실 파일을 처리하지 못했어요. 드라이브 권한을 승인했는지 확인하고 잠시 후 다시 시도해 주세요.' });
    return json_({ ok: false, code: 'SERVER', error: '신청곡을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.' });
  }
}

// ───────── 동작 ─────────

function add_(body) {
  var student = text_(body.student, '학생 이름', LIMITS.student, true);
  var title = text_(body.title, '곡', LIMITS.title, true);
  var artist = text_(body.artist, '아티스트', LIMITS.artist, false);
  var link = link_(body.link);
  return withLock_(function () {
    var now = new Date();
    var today = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
    var rows = readSheet_(); // 하루 건수는 캐시가 아니라 시트에서
    var todays = rows.filter(function (r) {
      return r.date.slice(0, 10) === today;
    });
    var mine = todays.filter(function (r) {
      return r.student === student;
    });
    if (mine.length >= DAILY_PER_STUDENT) throw userError_('LIMIT', '신청곡은 하루에 ' + DAILY_PER_STUDENT + '곡까지 신청할 수 있어요. 내일 다시 신청해 주세요.');
    if (todays.length >= DAILY_TOTAL) throw userError_('LIMIT', '오늘은 신청이 많아서 더 받을 수 없어요. 내일 다시 신청해 주세요.');
    var row = {
      id: 'r' + Utilities.getUuid().replace(/-/g, '').slice(0, 11),
      date: Utilities.formatDate(now, TZ, 'yyyy-MM-dd HH:mm'),
      student: student,
      title: title,
      artist: artist,
      link: link,
      status: STATUSES[0],
      comment: '',
    };
    sheet_().appendRow([row.id, row.date, row.student, row.title, row.artist, row.link, row.status, row.comment].map(cell_));
    invalidate_();
    return row;
  });
}

function mine_(body) {
  var student = text_(body.student, '학생 이름', LIMITS.student, true);
  return readAll_().filter(function (r) {
    return r.student === student;
  });
}

function update_(body) {
  var id = text_(body.id, 'id', 20, true);
  var status = body.status === undefined ? null : String(body.status);
  if (status !== null && STATUSES.indexOf(status) < 0) throw userError_('INVALID', '상태는 ' + STATUSES.join(' · ') + ' 중에서 골라 주세요.');
  var comment = body.comment === undefined ? null : text_(body.comment, '선생님 한마디', LIMITS.comment, false, true);
  return withLock_(function () {
    var found = find_(id);
    if (status !== null) found.sheet.getRange(found.rowIndex, COL.status).setValue(cell_(status));
    if (comment !== null) found.sheet.getRange(found.rowIndex, COL.comment).setValue(cell_(comment));
    if (status !== null) found.row.status = status;
    if (comment !== null) found.row.comment = comment;
    invalidate_();
    return found.row;
  });
}

function remove_(body) {
  var id = text_(body.id, 'id', 20, true);
  return withLock_(function () {
    var found = find_(id);
    found.sheet.deleteRow(found.rowIndex);
    invalidate_();
    return { id: id };
  });
}

// ───────── 자료실 (구글 드라이브) ─────────

/** PDF 1개 저장 → 링크가 있는 모든 사용자 보기로 공유 */
function upload_(body) {
  var name = text_(body.name, '파일 이름', 300, true).replace(/[\\/:*?"<>|]/g, '_');
  if (!/\.pdf$/i.test(name)) throw userError_('NOT_PDF', 'PDF 파일만 올릴 수 있어요.');
  if (name.length > MAX_FILE_NAME) name = name.slice(0, MAX_FILE_NAME - 4) + '.pdf';
  var data = typeof body.data === 'string' ? body.data.replace(/\s/g, '') : '';
  if (!data) throw userError_('REQUIRED', '파일을 선택해 주세요.');
  // base64 4글자 = 3바이트 → 디코딩 전에 크기부터 막기
  if (Math.floor((data.length * 3) / 4) - 2 > MAX_FILE_BYTES) throw userError_('TOO_LARGE', '파일은 10MB 까지 올릴 수 있어요.');
  var bytes;
  try {
    bytes = Utilities.base64Decode(data);
  } catch (err) {
    throw userError_('BAD_REQUEST', '파일을 읽지 못했어요. 다시 선택해 주세요.');
  }
  if (bytes.length > MAX_FILE_BYTES) throw userError_('TOO_LARGE', '파일은 10MB 까지 올릴 수 있어요.');
  if (!isPdf_(bytes)) throw userError_('NOT_PDF', 'PDF 파일만 올릴 수 있어요.');
  var file = folder_().createFile(Utilities.newBlob(bytes, 'application/pdf', name));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { id: file.getId(), url: 'https://drive.google.com/file/d/' + file.getId() + '/view', name: name, size: bytes.length };
}

/** 자료실 폴더(LIBRARY_FOLDER_ID) 바로 안의 파일만 휴지통으로 (관리자 키가 새도 다른 드라이브 파일은 못 지우게) */
function deleteFile_(body) {
  var id = text_(body.id, '파일 id', 200, true);
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw userError_('INVALID', '파일 id 가 맞지 않아요.');
  var file;
  try {
    file = DriveApp.getFileById(id);
  } catch (err) {
    throw userError_('NOT_FOUND', '드라이브에서 파일을 찾을 수 없어요. 이미 지워졌을 수 있어요.');
  }
  var folderId = folder_().getId(); // LIBRARY_FOLDER_ID 의 폴더 (이름이 아니라 ID 로 비교)
  var parents = file.getParents();
  var inFolder = false;
  while (parents.hasNext()) if (parents.next().getId() === folderId) inFolder = true; // 바로 위 폴더가 자료실 폴더일 때만
  if (!inFolder) throw userError_('FORBIDDEN_FILE', '자료실 폴더에 있는 파일만 지울 수 있어요.');
  file.setTrashed(true);
  return { id: id };
}

/** PDF 파일 머리 "%PDF-" (바이트는 -128~127 일 수 있음) */
function isPdf_(bytes) {
  var sig = [0x25, 0x50, 0x44, 0x46, 0x2d];
  if (bytes.length < sig.length) return false;
  for (var i = 0; i < sig.length; i++) if ((bytes[i] & 0xff) !== sig[i]) return false;
  return true;
}

/**
 * 자료실 폴더 — 스크립트 속성 LIBRARY_FOLDER_ID 의 폴더 ID 로만 찾는다.
 * 폴더를 다른 폴더 안으로 옮기거나 이름을 바꿔도 ID 는 그대로라 계속 같은 폴더를 쓴다.
 * 이름으로 찾거나 새로 만들지 않는다 (그건 편집기에서 setupLibrary 를 실행할 때만).
 */
function folder_() {
  var id = PropertiesService.getScriptProperties().getProperty(FOLDER_PROP);
  if (!id) throw userError_('LIBRARY_NOT_READY', '자료실 폴더가 아직 연결되지 않았어요. Apps Script 편집기에서 setupLibrary 를 한 번 실행해 주세요.');
  var f;
  try {
    f = DriveApp.getFolderById(id);
  } catch (err) {
    throw userError_('LIBRARY_MISSING', '자료실 폴더를 열 수 없어요. 폴더가 완전히 지워졌거나 드라이브 권한이 없을 수 있어요. README "자료실 폴더 다시 연결하기"를 봐 주세요.');
  }
  if (f.isTrashed()) throw userError_('LIBRARY_TRASHED', '자료실 폴더가 드라이브 휴지통에 있어요. 휴지통에서 복원해 주세요.');
  return f;
}

/**
 * 편집기에서 실행 (README "드라이브 권한 다시 승인하기"): 드라이브 권한 승인 창을 띄우고 자료실 폴더를 연결한다.
 * 웹 앱 요청으로는 불리지 않는다. 여러 번 실행해도 된다.
 * - LIBRARY_FOLDER_ID 가 있으면: 그 폴더를 그대로 쓴다 (이름·위치가 바뀌었어도). 새로 만들지 않는다.
 *   열 수 없거나 휴지통에 있으면 멈추고 안내한다 (다른 폴더로 바꾸지 않음).
 * - 없으면: 내 드라이브에서 "KIMSISO 자료실"(내 소유, 휴지통 제외)을 이름으로 찾아 하나면 그 ID 를 저장,
 *   여러 개면 멈추고 ID 를 직접 넣게 안내, 하나도 없으면 새로 만들어 저장.
 */
function setupLibrary() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty(FOLDER_PROP);
  if (id) {
    var f;
    try {
      f = DriveApp.getFolderById(id);
    } catch (err) {
      throw new Error('스크립트 속성 LIBRARY_FOLDER_ID(' + id + ')의 폴더를 열 수 없어요. 올바른 폴더 ID 로 바꾸거나, 속성을 지운 뒤 다시 실행해 주세요.');
    }
    if (f.isTrashed()) throw new Error('자료실 폴더 "' + f.getName() + '"가 휴지통에 있어요. 드라이브 휴지통에서 복원한 뒤 다시 실행해 주세요.');
    Logger.log('이미 연결된 자료실 폴더를 그대로 써요: ' + f.getName() + ' (ID ' + f.getId() + ', ' + f.getUrl() + ')');
    return f.getId();
  }
  var me = Session.getEffectiveUser().getEmail();
  var found = [];
  var it = DriveApp.getFoldersByName(FOLDER_NAME);
  while (it.hasNext()) {
    var g = it.next();
    var owner = g.getOwner();
    if (!g.isTrashed() && owner && owner.getEmail() === me) found.push(g); // 공유받은 남의 폴더는 제외
  }
  if (found.length > 1) {
    throw new Error(
      '"' + FOLDER_NAME + '" 폴더가 ' + found.length + '개 있어요. 쓸 폴더의 ID 를 스크립트 속성 LIBRARY_FOLDER_ID 에 직접 넣은 뒤 다시 실행해 주세요.\n' +
        found.map(function (x) { return '- ' + x.getUrl(); }).join('\n')
    );
  }
  var folder = found.length ? found[0] : DriveApp.createFolder(FOLDER_NAME);
  props.setProperty(FOLDER_PROP, folder.getId());
  Logger.log((found.length ? '있던 폴더를 연결했어요: ' : '새 폴더를 만들어 연결했어요: ') + folder.getName() + ' (ID ' + folder.getId() + ', ' + folder.getUrl() + ')');
  return folder.getId();
}

// ───────── 시트 ─────────

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
  }
  return sh;
}

/**
 * 전체 목록 (최근 신청이 위로) — 30초 캐시.
 * 세대(CACHE_GEN)를 먼저 읽고 시트를 읽은 뒤 그 세대 이름으로 넣는다.
 * 그 사이에 쓰기가 있었으면 세대가 바뀌어 있어서, 이전 목록은 다시 읽히지 않는다.
 */
function readAll_() {
  var cache = cache_();
  if (!cache) return readSheet_();
  var gen, hit;
  try {
    gen = cache.get(CACHE_GEN);
    if (!gen) {
      gen = Utilities.getUuid();
      cache.put(CACHE_GEN, gen, 21600); // 6시간 (최대)
    }
    hit = cache.get('rows-' + gen);
    if (hit) return JSON.parse(hit);
  } catch (err) {
    return readSheet_(); // 캐시가 잠시 안 되면 시트에서
  }
  var rows = readSheet_();
  try {
    cache.put('rows-' + gen, JSON.stringify(rows), CACHE_SECONDS);
  } catch (err) {
    // 목록이 캐시 한도(100KB)보다 크면 캐시 없이
  }
  return rows;
}

/** 신청·수정·삭제 뒤: 캐시 비우기 (새 세대로 바꾸고 이전 목록 삭제) */
function invalidate_() {
  var cache = cache_();
  if (!cache) return;
  try {
    var old = cache.get(CACHE_GEN);
    cache.put(CACHE_GEN, Utilities.getUuid(), 21600);
    if (old) cache.remove('rows-' + old);
  } catch (err) {
    // 캐시가 잠시 안 되면 30초 뒤 저절로 비워짐
  }
}

function cache_() {
  try {
    return CacheService.getScriptCache();
  } catch (err) {
    return null;
  }
}

/** 시트에서 바로 읽기 (최근 신청이 위로) */
function readSheet_() {
  var values = sheet_().getDataRange().getValues();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var r = toRow_(values[i]);
    if (r.id) out.push(r);
  }
  return out.reverse();
}

function find_(id) {
  var sh = sheet_();
  var values = sh.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][COL.id - 1]) === id) return { sheet: sh, rowIndex: i + 1, row: toRow_(values[i]) };
  }
  throw userError_('NOT_FOUND', '신청곡을 찾을 수 없어요. 이미 지워졌을 수 있어요.');
}

function toRow_(v) {
  return {
    id: str_(v[COL.id - 1]),
    date: v[COL.date - 1] instanceof Date ? Utilities.formatDate(v[COL.date - 1], TZ, 'yyyy-MM-dd HH:mm') : str_(v[COL.date - 1]),
    student: str_(v[COL.student - 1]),
    title: str_(v[COL.title - 1]),
    artist: str_(v[COL.artist - 1]),
    link: str_(v[COL.link - 1]),
    status: STATUSES.indexOf(str_(v[COL.status - 1])) >= 0 ? str_(v[COL.status - 1]) : STATUSES[0],
    comment: str_(v[COL.comment - 1]),
  };
}

function str_(v) {
  return v === null || v === undefined ? '' : String(v);
}

/** 사용자가 쓴 글은 항상 글자로 저장: 앞에 ' 를 붙이면 시트가 수식(=…)·날짜(3/4)로 바꾸지 않아요 */
function cell_(v) {
  return v === '' ? '' : "'" + v;
}

// ───────── 검사 ─────────

function text_(v, label, max, required, multiline) {
  var s = v === null || v === undefined ? '' : String(v);
  s = multiline ? s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ') : s.replace(/[\u0000-\u001F\u007F]/g, ' ');
  s = s.trim();
  if (required && !s) throw userError_('REQUIRED', label + '을(를) 입력해 주세요.');
  if (s.length > max) throw userError_('TOO_LONG', label + '은(는) ' + max + '자까지 쓸 수 있어요.');
  return s;
}

function link_(v) {
  var s = text_(v, '참고링크', LIMITS.link, false);
  if (s && !/^https:\/\/[^\s\/?#]+\.[^\s]+$/i.test(s)) throw userError_('INVALID', '참고링크는 https:// 로 시작하는 주소만 쓸 수 있어요.');
  return s;
}

function requireAdmin_(body) {
  var key = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY') || '';
  if (key.length < MIN_ADMIN_KEY) throw userError_('NOT_CONFIGURED', '시트의 스크립트 속성에 관리자 키(ADMIN_KEY)가 아직 없어요.');
  if (!safeEqual_(String(body.adminKey || ''), key)) throw userError_('FORBIDDEN', '관리자 키가 맞지 않아요. 설정에서 다시 확인해 주세요.');
}

/** 글자 하나씩 비교 시간을 같게 (키를 한 글자씩 맞혀 보기 어렵게) */
function safeEqual_(a, b) {
  var diff = a.length ^ b.length;
  for (var i = 0; i < b.length; i++) diff |= (a.charCodeAt(i) || 0) ^ b.charCodeAt(i);
  return diff === 0;
}

// ───────── 공통 ─────────

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw userError_('BUSY', '신청이 몰리고 있어요. 잠시 후 다시 시도해 주세요.');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function userError_(code, message) {
  return { code: code, userMessage: message };
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
