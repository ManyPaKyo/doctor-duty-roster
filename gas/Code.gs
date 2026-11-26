/**
 * Consult ENT · เลิงนกทา — Google Apps Script Web App
 * Bind this script to the destination spreadsheet, then deploy/update it as a Web App.
 */
const APP_TIME_ZONE = 'Asia/Bangkok';
const DATA_PREFIX = 'เวร_';
const SETTINGS_SHEET = 'ตั้งค่าแอป';
const ROSTER_HEADERS = ['วันที่', 'วัน', 'เช้า', 'บ่าย', 'ดึก', 'หมายเหตุ'];
const WEEKDAYS_TH = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

function doGet(e) {
  const params = (e && e.parameter) || {};
  const callback = validCallback_(params.callback);
  try {
    const ss = getSpreadsheet_();
    if (String(params.meta || '') === '1') {
      return output_({ ok: true, spreadsheetName: ss.getName() }, callback);
    }
    const month = parseInt(params.month, 10);
    const year = parseInt(params.year, 10);
    if (!Number.isInteger(month) || month < 0 || month > 11 || !Number.isInteger(year)) {
      throw new Error('ต้องระบุ month (0-11) และ year (พ.ศ.)');
    }
    migrateRosterTabs_(ss);
    let sheet = ss.getSheetByName(rosterName_(year, month));
    if (!sheet) {
      sheet = ss.getSheetByName(DATA_PREFIX + year + '_' + String(month + 1).padStart(2, '0')) || ss.getSheetByName(String(month + 1) + '-' + year);
      if (sheet) sheet.setName(rosterName_(year, month));
    }
    if (!sheet) sheet = findLegacySheet_(ss);
    const settings = readSettings_(ss, year, month);
    const shifts = sheet ? readRoster_(sheet, year, month) : [];
    return output_({ ok: true, month: month, year: year, spreadsheetName: ss.getName(), doctors: settings.doctors, ratePerShift: settings.ratePerShift, shifts: shifts }, callback);
  } catch (err) {
    return output_({ ok: false, error: message_(err) }, callback);
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const payload = JSON.parse(e && e.postData && e.postData.contents || '{}');
    const month = Number(payload.month);
    const year = Number(payload.year);
    if (!Number.isInteger(month) || month < 0 || month > 11 || !Number.isInteger(year)) {
      throw new Error('ข้อมูลเดือนหรือปีไม่ถูกต้อง');
    }
    const ss = getSpreadsheet_();
    migrateRosterTabs_(ss);
    const sheet = getOrCreateRoster_(ss, year, month);
    const doctors = Array.isArray(payload.doctors) ? payload.doctors : [];
    const byId = {};
    doctors.forEach(function (doctor) {
      if (typeof doctor === 'string') byId[doctor] = doctor;
      else if (doctor && doctor.id) byId[String(doctor.id)] = String(doctor.name || doctor.id);
    });
    const days = Array.isArray(payload.shifts) ? payload.shifts : [];
    const rows = days.map(function (day) {
      const date = String(day.date || '');
      const parts = date.split('-').map(Number);
      const gregorianYear = parts[0] > 2400 ? parts[0] - 543 : parts[0];
      const dateValue = parts.length === 3 && parts.every(Number.isFinite)
        ? String(parts[2]).padStart(2, '0') + '-' + String(parts[1]).padStart(2, '0') + '-' + String(gregorianYear + 543)
        : '';
      const weekdayDate = dateValue ? new Date(Date.UTC(gregorianYear, parts[1] - 1, parts[2])) : null;
      const weekday = weekdayDate ? WEEKDAYS_TH[weekdayDate.getUTCDay()] : '';
      const shifts = day.shifts || {};
      return [dateValue, weekday, displayDoctor_(shifts.morning, byId), displayDoctor_(shifts.afternoon, byId), displayDoctor_(shifts.night, byId), String(day.note || '')];
    });
    sheet.clearContents();
    sheet.getRange(1, 1, 1, ROSTER_HEADERS.length).setValues([ROSTER_HEADERS]);
    if (rows.length) sheet.getRange(2, 1, rows.length, ROSTER_HEADERS.length).setValues(rows);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, ROSTER_HEADERS.length).setFontWeight('bold').setBackground('#e0f2fe');
    sheet.autoResizeColumns(1, ROSTER_HEADERS.length);
    writeSettings_(ss, year, month, doctors, Number(payload.ratePerShift) || 0);
    SpreadsheetApp.flush();
    return output_({ ok: true, message: 'บันทึกตารางเวรแล้ว', month: month, year: year, rows: rows.length });
  } catch (err) {
    return output_({ ok: false, error: message_(err) });
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

function getSpreadsheet_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  throw new Error('ไม่พบ Spreadsheet: ให้ผูกสคริปต์กับ Google Sheet หรือกำหนด Script Property: SPREADSHEET_ID');
}

function rosterName_(year, month) {
  return String(month + 1).padStart(2, '0') + '-' + year;
}

function getOrCreateRoster_(ss, year, month) {
  let sheet = ss.getSheetByName(rosterName_(year, month));
  if (!sheet) sheet = ss.getSheetByName(DATA_PREFIX + year + '_' + String(month + 1).padStart(2, '0'));
  if (!sheet) sheet = ss.getSheetByName(String(month + 1) + '-' + year);
  if (sheet && sheet.getName() !== rosterName_(year, month)) sheet.setName(rosterName_(year, month));
  if (!sheet) sheet = ss.insertSheet(rosterName_(year, month));
  return sheet;
}

function migrateRosterTabs_(ss) {
  ss.getSheets().forEach(function (sheet) {
    const match = sheet.getName().match(/^เวร_(\d{4})_(\d{1,2})$/);
    if (!match) return;
    const target = String(Number(match[2])).padStart(2, '0') + '-' + match[1];
    if (!ss.getSheetByName(target)) sheet.setName(target);
  });
}

function findLegacySheet_(ss) {
  const sheets = ss.getSheets();
  for (let i = 0; i < sheets.length; i++) {
    const name = sheets[i].getName();
    if (name !== SETTINGS_SHEET && name.indexOf(DATA_PREFIX) !== 0 && sheets[i].getLastRow() > 0) return sheets[i];
  }
  return null;
}

function readRoster_(sheet, year, month) {
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const header = values[0].map(function (v) { return String(v).trim().toLowerCase(); });
  const hasHeader = header.some(function (v) { return ['วันที่', 'วัน', 'เช้า', 'บ่าย', 'ดึก', 'หมายเหตุ', 'date', 'morning'].indexOf(v) >= 0; });
  const start = hasHeader ? 1 : 0;
  const col = function (names, fallback) {
    for (let i = 0; i < names.length; i++) {
      const idx = header.indexOf(names[i].toLowerCase());
      if (idx >= 0) return idx;
    }
    return fallback;
  };
  const dateCol = col(['วันที่', 'date', 'day'], 0);
  const hasWeekday = col(['วัน', 'weekday', 'day of week'], -1) >= 0;
  const morningCol = col(['เช้า', 'morning', 'am'], hasWeekday ? 2 : 1);
  const afternoonCol = col(['บ่าย', 'afternoon', 'pm'], hasWeekday ? 3 : 2);
  const nightCol = col(['ดึก', 'night'], hasWeekday ? 4 : 3);
  const noteCol = col(['หมายเหตุ', 'note', 'notes'], hasWeekday ? 5 : 4);
  const result = [];
  values.slice(start).forEach(function (row, i) {
    const date = parseDate_(row[dateCol], year, month, i + 1);
    if (!date) return;
    const storedYear = date.getFullYear();
    const normalizedYear = storedYear > 2400 ? storedYear - 543 : storedYear;
    if (normalizedYear !== year - 543 || date.getMonth() !== month) return;
    result.push({ day: date.getDate(), date: String(date.getDate()).padStart(2, '0') + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(normalizedYear + 543), morning: cellText_(row[morningCol]), afternoon: cellText_(row[afternoonCol]), night: cellText_(row[nightCol]), note: cellText_(row[noteCol]) });
  });
  return result;
}

function parseDate_(value, year, month, fallbackDay) {
  if (value instanceof Date && !isNaN(value.getTime())) return new Date(value.getFullYear(), value.getMonth(), value.getDate(), 12, 0, 0);
  if (typeof value === 'number' && value >= 1 && value <= 31) return new Date(year - 543, month, value, 12, 0, 0);
  const text = String(value || '').trim();
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), 12, 0, 0);
  const numeric = text.match(/^(\d{1,2})[/. -](\d{1,2})(?:[/. -](\d{2,4}))?$/);
  if (numeric) {
    const day = Number(numeric[1]);
    const parsedMonth = Number(numeric[2]) - 1;
    const rawYear = Number(numeric[3] || year);
    const gregorianYear = rawYear > 2400 ? rawYear - 543 : rawYear;
    return new Date(gregorianYear, parsedMonth, day, 12, 0, 0);
  }
  if (fallbackDay >= 1 && fallbackDay <= 31) return new Date(year - 543, month, fallbackDay, 12, 0, 0);
  return null;
}

function cellText_(value) {
  return value instanceof Date ? Utilities.formatDate(value, APP_TIME_ZONE, 'yyyy-MM-dd') : String(value == null ? '' : value).trim();
}

function displayDoctor_(idOrName, byId) {
  const key = String(idOrName || '').trim();
  return key ? (byId[key] || key) : '';
}

function readSettings_(ss, year, month) {
  const sheet = ss.getSheetByName(SETTINGS_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return { doctors: [], ratePerShift: 1200 };
  const values = sheet.getDataRange().getValues();
  for (let i = 1; i < values.length; i++) {
    if (Number(values[i][0]) === year && Number(values[i][1]) === month) {
      let doctors = [];
      try { doctors = JSON.parse(values[i][3] || '[]'); } catch (ignore) {}
      return { doctors: doctors, ratePerShift: Number(values[i][2]) || 1200 };
    }
  }
  return { doctors: [], ratePerShift: 1200 };
}

function writeSettings_(ss, year, month, doctors, rate) {
  let sheet = ss.getSheetByName(SETTINGS_SHEET);
  if (!sheet) sheet = ss.insertSheet(SETTINGS_SHEET);
  if (sheet.getLastRow() === 0) sheet.appendRow(['ปี พ.ศ.', 'เดือน (0-11)', 'เรต/เวร', 'รายชื่อแพทย์ JSON', 'อัปเดตเมื่อ']);
  const values = sheet.getDataRange().getValues();
  let row = -1;
  for (let i = 1; i < values.length; i++) if (Number(values[i][0]) === year && Number(values[i][1]) === month) { row = i + 1; break; }
  const data = [year, month, rate, JSON.stringify(doctors), new Date()];
  if (row < 0) sheet.appendRow(data); else sheet.getRange(row, 1, 1, data.length).setValues([data]);
}

function validCallback_(callback) {
  const value = String(callback || '');
  return /^[A-Za-z_$][\w$.]*$/.test(value) ? value : '';
}

function output_(data, callback) {
  const body = JSON.stringify(data);
  if (callback) return ContentService.createTextOutput(callback + '(' + body + ');').setMimeType(ContentService.MimeType.JAVASCRIPT);
  return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON);
}

function message_(err) {
  return err && err.message ? err.message : String(err);
}
