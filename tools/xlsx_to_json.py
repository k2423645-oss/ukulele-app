#!/usr/bin/env python3
"""초기 DB 변환기: 엑셀 템플릿(학생/단체반/수업일정/수업기록/레슨곡) → out/*.json (schemaVersion 6)
레슨곡 시트는 옛 형식 그대로 songs.json 으로 쓰고, 앱이 가져올 때 자료실(악보)로 옮긴다 (SPEC 4.6).

사용법:
    python tools/xlsx_to_json.py 학생DB_템플릿.xlsx out/ [--mask-phone]

- '예시)'로 시작하는 셀이 있는 행은 건너뜁니다.
- 결과는 앱의 "처음 설정하기"/"데이터 가져오기"에서 선택하면 앱이 암호화해서 올립니다 (SPEC 7.4).
- 결과 파일에는 연락처 원문과 학생 비밀번호 원문(연락처 뒤 4자리)이 들어 있습니다.
  → 절대 커밋·공유하지 말고, 가져오기가 끝나면 out/ 폴더를 지우세요.
- --mask-phone 을 주면 연락처를 뒤 4자리만 남기고 가립니다 (비밀번호는 그대로 만들어짐).
- 오류가 1건이라도 있으면 파일을 쓰지 않고 종료합니다(exit 1).
"""
import json
import os
import re
import sys
from datetime import date, datetime, timedelta, timezone

try:
    import openpyxl
except ImportError:
    sys.exit("openpyxl이 필요합니다: pip install openpyxl")

# 출력이 파이프·파일로 갈 때 Windows 기본 인코딩(cp949)에서 멈추지 않도록 (표현 못 하는 글자는 ?)
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(errors="replace")
    except AttributeError:
        pass

DEFAULT_DURATION = 50
DEFAULT_REPEAT_WEEKS = 8
MAX_REPEAT_WEEKS = 26  # SPEC 4.3: 반복은 최대 26주(반년)
SEOUL = timezone(timedelta(hours=9))  # 날짜·시각은 Asia/Seoul 고정

STATUS_MAP = {
    "수업 완료": "completed",
    "당일 취소": "same_day_cancel",
    "사전 취소": "advance_cancel",
    "결석": "no_show",
    "보강 완료": "makeup_done",
}

errors, warnings = [], []


def err(sheet, row, msg):
    errors.append(f"[오류] {sheet} {row}행: {msg}")


def warn(sheet, row, msg):
    warnings.append(f"[경고] {sheet} {row}행: {msg}")


def s(v):
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    if isinstance(v, (datetime, date)):
        return v.strftime("%Y-%m-%d")
    return str(v).strip()


def rows(wb, name):
    if name not in wb.sheetnames:
        warnings.append(f"[경고] '{name}' 시트가 없습니다 - 건너뜀")
        return []
    ws = wb[name]
    header = [s(c.value) for c in ws[1]]
    out = []
    for r_idx, r in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
        vals = [s(v) for v in r]
        if not any(vals):
            continue
        if any(v.startswith("예시)") for v in vals):
            continue
        out.append((r_idx, dict(zip(header, vals))))
    return out


def parse_date(v, sheet, row, field, required=True):
    if not v:
        if required:
            err(sheet, row, f"'{field}'이(가) 비어 있습니다")
        return None
    m = re.match(r"^(\d{4})[-./](\d{1,2})[-./](\d{1,2})", v)
    if not m:
        err(sheet, row, f"'{field}' 형식이 잘못됐습니다: {v} (예: 2026-03-02)")
        return None
    try:
        return date(int(m[1]), int(m[2]), int(m[3])).isoformat()
    except ValueError:
        err(sheet, row, f"'{field}'이(가) 존재하지 않는 날짜입니다: {v}")
        return None


def parse_time(v, sheet, row):
    if re.match(r"^\d{1,2}:\d{2}(:\d{2})?$", v or ""):
        h, m = v.split(":")[:2]
        if int(h) < 24 and int(m) < 60:
            return f"{int(h):02d}:{m}"
    # 엑셀이 시간을 소수(0.6667)로 준 경우
    try:
        f = float(v)
        if 0 <= f < 1:
            mins = round(f * 24 * 60)
            return f"{mins // 60:02d}:{mins % 60:02d}"
    except (TypeError, ValueError):
        pass
    err(sheet, row, f"'시작' 시간 형식이 잘못됐습니다: {v} (예: 16:00)")
    return None


def to_int(v, sheet, row, field, default=0):
    if v == "":
        return default
    try:
        return int(float(v))
    except ValueError:
        err(sheet, row, f"'{field}'은(는) 숫자여야 합니다: {v}")
        return default


def digits(v):
    return re.sub(r"\D", "", v or "")


def mask(phone):
    d = digits(phone)
    if len(d) < 4:
        return ""
    return "***-****-" + d[-4:]


def split_names(v):
    return [x.strip() for x in re.split(r"[,，、]", v or "") if x.strip()]


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    keep_phone = "--mask-phone" not in sys.argv
    if len(args) != 2:
        sys.exit(__doc__)
    src, outdir = args
    wb = openpyxl.load_workbook(src, data_only=True)
    now = datetime.now(SEOUL).isoformat(timespec="seconds")

    # ---------- 학생 ----------
    students, by_key = [], {}
    login_seen, name_count = {}, {}
    st_rows = rows(wb, "학생")
    for _, r in st_rows:
        name_count[r.get("이름", "")] = name_count.get(r.get("이름", ""), 0) + 1

    for i, (row, r) in enumerate(st_rows, start=1):
        name = r.get("이름", "")
        if not name:
            err("학생", row, "'이름'이 비어 있습니다")
            continue
        login = r.get("로그인ID") or name
        lkey = login.lower()
        if lkey in login_seen:
            err("학생", row, f"로그인ID '{login}'이(가) {login_seen[lkey]}행과 중복됩니다 (동명이인이면 로그인ID를 다르게 적어 주세요)")
        login_seen[lkey] = row
        phone, gphone = r.get("연락처", ""), r.get("보호자 연락처", "")
        pin_src = digits(phone) or digits(gphone)
        if len(pin_src) < 4:
            err("학생", row, "연락처(또는 보호자 연락처)에 숫자 4자리 이상이 필요합니다 (비밀번호용)")
            pin = None
        else:
            pin = pin_src[-4:]
            if not digits(phone):
                warn("학생", row, f"'{name}' 연락처가 없어 보호자 연락처 뒤 4자리를 비밀번호로 씁니다")
        status = {"수강중": "active", "휴강": "paused", "종료": "ended", "": "active"}.get(r.get("상태", ""))
        if status is None:
            err("학생", row, f"'상태' 값이 잘못됐습니다: {r.get('상태')}")
        sid = f"s_{i:03d}"
        stu = {
            "id": sid,
            "loginId": login,
            "name": name,
            "phone": phone if keep_phone else mask(phone),
            "guardianPhone": gphone if keep_phone else mask(gphone),
            "gender": r.get("성별", ""),
            "registeredAt": parse_date(r.get("등록일", ""), "학생", row, "등록일"),
            "status": status,
            "openingLessonCount": to_int(r.get("지금까지 수업 횟수", ""), "학생", row, "지금까지 수업 횟수"),
            "openingRemaining": to_int(r.get("현재 잔여 회차", ""), "학생", row, "현재 잔여 회차"),
            "memo": r.get("메모", ""),
            "_groupNames": split_names(r.get("단체반", "")),
            "pin": pin,  # 원문 4자리 — 앱이 암호화 파일(admin.enc) 안에만 보관 (schemaVersion 3)
            "createdAt": now,
        }
        if r.get("현재 잔여 회차", "") == "":
            err("학생", row, "'현재 잔여 회차'가 비어 있습니다 (없으면 0)")
        students.append(stu)
        by_key[login] = sid
        if name_count.get(name, 0) == 1:
            by_key.setdefault(name, sid)

    def find_student(key, sheet, row):
        key = key.replace("예시)", "").strip()
        if key in by_key:
            return by_key[key]
        if name_count.get(key, 0) > 1:
            err(sheet, row, f"'{key}'은(는) 동명이인입니다. 로그인ID로 적어 주세요")
        else:
            err(sheet, row, f"학생 '{key}'을(를) [학생] 시트에서 찾을 수 없습니다")
        return None

    # ---------- 단체반 ----------
    groups, group_by_name = [], {}
    for i, (row, r) in enumerate(rows(wb, "단체반"), start=1):
        gname = r.get("단체반명", "")
        if not gname:
            err("단체반", row, "'단체반명'이 비어 있습니다")
            continue
        if gname in group_by_name:
            err("단체반", row, f"단체반명 '{gname}'이(가) 중복됩니다")
        ids = [x for x in (find_student(n, "단체반", row) for n in split_names(r.get("학생 이름", ""))) if x]
        g = {"id": f"g_{i:03d}", "name": gname, "studentIds": ids, "memo": r.get("메모", ""), "status": "active"}
        groups.append(g)
        group_by_name[gname] = g
    # 학생 시트의 '단체반' 열도 반영
    for stu in students:
        for gname in stu.pop("_groupNames"):
            g = group_by_name.get(gname)
            if not g:
                warnings.append(f"[경고] 학생 '{stu['name']}'의 단체반 '{gname}'이(가) [단체반] 시트에 없어 새로 만듭니다")
                g = {"id": f"g_{len(groups) + 1:03d}", "name": gname, "studentIds": [], "memo": "", "status": "active"}
                groups.append(g)
                group_by_name[gname] = g
            if stu["id"] not in g["studentIds"]:
                g["studentIds"].append(stu["id"])

    # ---------- 수업일정 ----------
    sessions = []
    for i, (row, r) in enumerate(rows(wb, "수업일정"), start=1):
        d0 = parse_date(r.get("날짜", ""), "수업일정", row, "날짜")
        start = parse_time(r.get("시작", ""), "수업일정", row)
        dur = to_int(r.get("수업 시간(분)", ""), "수업일정", row, "수업 시간(분)", DEFAULT_DURATION)
        kind, target = r.get("대상 구분", ""), r.get("대상", "")
        group_id, student_ids = None, []
        if kind == "단체":
            g = group_by_name.get(target.replace("예시)", "").strip())
            if not g:
                err("수업일정", row, f"단체반 '{target}'을(를) 찾을 수 없습니다")
            else:
                group_id, student_ids = g["id"], list(g["studentIds"])
        elif kind == "개인":
            sid = find_student(target, "수업일정", row)
            student_ids = [sid] if sid else []
        else:
            err("수업일정", row, "'대상 구분'은 개인/단체 중 하나여야 합니다")
        repeat = r.get("반복", "") or "없음"
        step = {"없음": 0, "매주": 7, "격주": 14}.get(repeat)
        if step is None:
            err("수업일정", row, f"'반복' 값이 잘못됐습니다: {repeat}")
            step = 0
        if not (d0 and start):
            continue
        dates = [d0]
        series_id = None
        if step:
            series_id = f"series_{i:03d}"
            end = parse_date(r.get("반복 종료일", ""), "수업일정", row, "반복 종료일", required=False)
            first = date.fromisoformat(d0)
            last = date.fromisoformat(end) if end else first + timedelta(weeks=DEFAULT_REPEAT_WEEKS - 1)
            if not end:
                warn("수업일정", row, f"반복 종료일이 없어 {DEFAULT_REPEAT_WEEKS}주({last.isoformat()}까지)로 만듭니다")
            if last < first:
                err("수업일정", row, "반복 종료일이 시작 날짜보다 빠릅니다")
                continue
            limit = first + timedelta(weeks=MAX_REPEAT_WEEKS) - timedelta(days=1)
            if last > limit:
                warn("수업일정", row, f"반복은 최대 {MAX_REPEAT_WEEKS}주까지라 {limit.isoformat()}까지만 만듭니다")
                last = limit
            dates, cur = [], first
            while cur <= last:
                dates.append(cur.isoformat())
                cur += timedelta(days=step)
        for d in dates:
            sessions.append({
                "id": f"ses_{len(sessions) + 1:05d}",
                "date": d,
                "start": start,
                "durationMin": dur,
                "type": "group" if group_id else "private",
                "groupId": group_id,
                "studentIds": student_ids,
                "seriesId": series_id,
                "location": r.get("장소", ""),
                "memo": r.get("메모", ""),
                "state": "scheduled",
            })

    # ---------- 수업기록 (과거 이관분: imported=true → 회차 재차감 안 함) ----------
    logs = []
    for row, r in rows(wb, "수업기록"):
        sid = find_student(r.get("학생", ""), "수업기록", row)
        d = parse_date(r.get("날짜", ""), "수업기록", row, "날짜")
        st = STATUS_MAP.get(r.get("상태", ""))
        if not st:
            err("수업기록", row, f"'상태' 값이 잘못됐습니다: {r.get('상태')}")
        if sid and d and st:
            logs.append({
                "id": f"log_{len(logs) + 1:05d}",
                "studentId": sid,
                "sessionId": None,
                "date": d,
                "status": st,
                "progress": r.get("진도·곡", ""),
                "comment": r.get("코멘트", ""),
                "imported": True,
                "label": r.get("회차표기", ""),  # 선택 열 (없으면 빈칸 = 자동 번호) — schemaVersion 4
                "excludeFromCount": False,
                "noDeduct": False,
                "createdAt": now,
            })

    # ---------- 레슨곡 ----------
    songs = []
    for i, (row, r) in enumerate(rows(wb, "레슨곡"), start=1):
        title = r.get("제목", "")
        if not title:
            err("레슨곡", row, "'제목'이 비어 있습니다")
            continue
        aud_raw = split_names(r.get("공개 대상", ""))
        audience = {"type": "all", "studentIds": [], "groupIds": []}
        if aud_raw and aud_raw != ["전체"]:
            audience["type"] = "selected"
            for n in aud_raw:
                if n in group_by_name:
                    audience["groupIds"].append(group_by_name[n]["id"])
                else:
                    sid = find_student(n, "레슨곡", row)
                    if sid:
                        audience["studentIds"].append(sid)
        sheets = []
        if r.get("악보 링크"):
            url = r["악보 링크"]
            if not re.match(r"^https://", url):
                err("레슨곡", row, f"'악보 링크'는 https:// 로 시작해야 합니다: {url}")
            sheets.append({"url": url, "name": "악보"})
        video = r.get("참고 영상", "")
        if video and not re.match(r"^https://", video):
            err("레슨곡", row, f"'참고 영상'은 https:// 로 시작해야 합니다: {video}")
        songs.append({
            "id": f"song_{i:03d}",
            "startDate": parse_date(r.get("적용 시작일", ""), "레슨곡", row, "적용 시작일"),
            "title": title,
            "artist": r.get("아티스트", ""),
            "body": r.get("내용", ""),
            "sheets": sheets,
            "videoUrl": video,
            "audience": audience,
            "createdAt": now,
        })

    settings = {
        "appName": "KIMSISO Ukulele",
        "labels": {"songs": "레슨곡"},
        "timezone": "Asia/Seoul",
        "defaultDurationMin": DEFAULT_DURATION,
        "lowRemainingThreshold": 1,
        "deductRules": {
            "completed": True,
            "same_day_cancel": True,
            "advance_cancel": False,
            "no_show": True,
            "makeup_done": True,
        },
        "schemaVersion": 6,  # 2: groups.status · 3: students.pin 원문(암호화 파일 안) · 4: lessonLogs.label·excludeFromCount·noDeduct · 5: 자료실(materials) · 6: 자료실 분류 2개
    }

    # ---------- 결과 ----------
    for m in warnings:
        print(m)
    for m in errors:
        print(m)
    print(f"\n학생 {len(students)} · 단체반 {len(groups)} · 수업일정 {len(sessions)} · 수업기록 {len(logs)} · 레슨곡 {len(songs)}(가져오면 자료실로)")
    if errors:
        print(f"오류 {len(errors)}건: 파일을 쓰지 않았습니다. 엑셀을 고친 뒤 다시 실행하세요.")
        sys.exit(1)

    os.makedirs(outdir, exist_ok=True)
    out = {
        "students.json": students,
        "groups.json": groups,
        "sessions.json": sessions,
        "lessonLogs.json": logs,
        "credits.json": [],
        "songs.json": songs,  # 레슨곡 → 앱이 가져올 때 자료실로 옮김
        "settings.json": settings,
    }
    for fn, data in out.items():
        with open(os.path.join(outdir, fn), "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
    print(f"완료 → {outdir} (경고 {len(warnings)}건)")
    print("주의: 이 파일들에는 연락처·학생 비밀번호 원문이 있어요. 커밋·공유하지 말고, 앱에서 가져오기를 마치면 지우세요.")


if __name__ == "__main__":
    main()
